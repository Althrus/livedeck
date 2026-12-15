// Koneksi OBS (WebSocket v5), deteksi HUD dari tangkapan layar, pindah scene otomatis, dan kalibrasi.
const obsLib = require("obs-websocket-js");
const OBSWebSocket = obsLib.OBSWebSocket || obsLib.default || obsLib;
const { PNG } = require("pngjs");
const sleep = ms => new Promise(r => setTimeout(r, ms));

function whiteRatio(png, [x0, y0, x1, y1], bright) {
  let n = 0, t = 0;
  for (let y = Math.floor(y0 * png.height); y < y1 * png.height; y++)
    for (let x = Math.floor(x0 * png.width); x < x1 * png.width; x++) {
      const i = (y * png.width + x) * 4; t++;
      if ((png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3 > bright) n++;
    }
  return t ? n / t : 0;
}

// ctx: { state, S, env, getProfile(), sendAll(msg), toast(text), broadcast(), save() }
function createObsHud(ctx) {
  const { state, S, env } = ctx;
  const obs = new OBSWebSocket();
  const timers = new Set();
  let tickN = 0, missingScenes = [], closed = false, warnedConnect = false, hudLast = null, hudStreak = 0, lastApplied = null, idleBroken = false, hudWarned = false, calibrating = false, tickBusy = false, interval = null;

  const profile = () => ctx.getProfile();
  const gameSource = () => env.OBS_GAME_SOURCE || profile().obs.gameSource;
  const calEntry = () => S.calib[profile().id] || { min: null, calOn: null, calOff: null };   // tidak membuat entri saat dibaca
  const effMin = () => calEntry().min ?? profile().hud?.defaultMin ?? 0.025;
  const confirm = 3;   // jumlah cek berturut-turut (1 cek/detik) sebelum pindah scene

  function refreshState() {
    const p = profile(), c = calEntry();
    state.hudCal = { enabled: !!p.hud, profile: p.id, gameSource: gameSource(), min: effMin(), calOn: c.calOn, calOff: c.calOff };
  }
  function later(fn, ms) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); }

  async function connect() {
    if (closed) return;
    try {
      await obs.connect(env.OBS_URL, env.OBS_PASSWORD || undefined);
      state.conn.obs = true; console.log("OBS tersambung."); ctx.broadcast();
    } catch (e) {
      state.conn.obs = false;
      if (!warnedConnect) { console.log("OBS belum tersambung (aktifkan WebSocket di OBS: Tools > WebSocket Server Settings). Mencoba lagi..."); warnedConnect = true; }
      later(connect, 10000);
    }
  }
  let skipClose = false;
  obs.on("ConnectionClosed", () => { if (closed) return; if (skipClose) { skipClose = false; return; } state.conn.obs = false; ctx.broadcast(); later(connect, 10000); });
  // dipanggil saat URL/password/sumber game OBS diganti dari GUI: putuskan lalu sambung lagi dengan nilai baru
  async function reconnect() {
    if (closed) return;
    timers.forEach(clearTimeout); timers.clear(); warnedConnect = false;
    if (state.conn.obs) skipClose = true;   // penutupan ini disengaja: jangan jadwalkan sambung ulang kedua
    try { await obs.disconnect(); } catch (e) {}
    state.conn.obs = false; ctx.broadcast(); connect();
  }

  async function shot() {
    const r = await obs.call("GetSourceScreenshot", { sourceName: gameSource(), imageFormat: "png", imageWidth: 480, imageHeight: 270 });
    return PNG.sync.read(Buffer.from(r.imageData.split(",")[1], "base64"));
  }
  function ratios(png) {
    const h = profile().hud, b = h.brightness ?? 170;
    return { l: whiteRatio(png, h.left, b), r: whiteRatio(png, h.right, b) };
  }

  async function tick() {
    if (!state.conn.obs || !profile().hud || tickBusy) return;
    tickBusy = true;
    try {
      const { l, r } = ratios(await shot()), min = effMin(), hud = l >= min && r >= min;
      const cur = (await obs.call("GetCurrentProgramScene")).currentProgramSceneName;
      if (tickN++ % 5 === 0) {                                   // cek tiap ±5 detik: scene yang dibutuhkan sudah ada di OBS?
        try { const names = (await obs.call("GetSceneList")).scenes.map(x => x.sceneName); missingScenes = [profile().obs.sceneMatch, profile().obs.sceneIdle].filter(n => !names.includes(n)); } catch (e) {}
      }
      ctx.sendAll({ t: "hud", l, r, hud, min, scene: cur, missing: missingScenes });
      if (hud === hudLast) hudStreak++; else { hudLast = hud; hudStreak = 1; }
      if (hudStreak < confirm) return;
      const { sceneMatch, sceneIdle } = profile().obs, want = hud ? sceneMatch : sceneIdle;
      if (cur === want) { lastApplied = hud; return; }
      if (cur !== sceneMatch && cur !== sceneIdle) { lastApplied = null; return; }   // scene lain (mis. BRB manual): jangan diganggu, nilai ulang saat kembali
      if (hud === lastApplied) return;                       // sudah diterapkan; jangan melawan pindah scene manual
      if (!hud && idleBroken) return;
      try { await obs.call("SetCurrentProgramScene", { sceneName: want }); lastApplied = hud; console.log("Scene:", want); }
      catch (e) {
        if (!hud) { idleBroken = true; console.log('Scene "' + sceneIdle + '" tidak ada di OBS, pindah otomatis ke lobby dimatikan. Buat scenenya lalu jalankan ulang.'); }
        else console.error("Gagal pindah scene:", e.message || e);
      }
    } catch (e) {
      ctx.sendAll({ t: "hud", error: 'Tidak bisa membaca sumber game "' + gameSource() + '" di OBS. Cek nama sumber persis seperti di daftar Sources OBS, lalu isi OBS_GAME_SOURCE di file .env (atau ubah profil game).' });
      if (!hudWarned) { console.log('Deteksi HUD gagal. Cek nama sumber game di OBS (sekarang "' + gameSource() + '"; ubah lewat OBS_GAME_SOURCE atau profil):', e.message || e); hudWarned = true; }
    } finally { tickBusy = false; }
  }

  // Kalibrasi satu klik: jeda 5 detik (untuk pindah ke game), ambil beberapa tangkapan layar, hitung ambang otomatis.
  async function calibrate(mode) {
    if (!profile().hud) return ctx.toast("Profil game ini tidak memakai deteksi HUD.");
    if (!state.conn.obs) return ctx.toast("OBS belum tersambung, kalibrasi tidak bisa dilakukan.");
    if (calibrating) return ctx.toast("Kalibrasi sedang berjalan, tunggu sebentar.");
    calibrating = true;
    try {
      ctx.toast("Pindah ke game sekarang. Pengambilan sampel (" + (mode === "match" ? "MATCH" : "LOBBY/MENU") + ") dimulai dalam 5 detik...");
      await sleep(env.CALIBRATE_DELAY_MS ?? 5000);
      const v = [];
      try { for (let i = 0; i < 5; i++) { v.push(ratios(await shot())); await sleep(env.CALIBRATE_DELAY_MS === 0 ? 0 : 400); } }
      catch (e) { return ctx.toast('Gagal mengambil tangkapan layar. Cek nama sumber game di OBS ("' + gameSource() + '").'); }
      const low = Math.min(...v.map(x => Math.min(x.l, x.r))), high = Math.max(...v.map(x => Math.max(x.l, x.r)));
      const pct = x => (x * 100).toFixed(1) + "%", c = calEntry();
      let on = mode === "match" ? low : c.calOn, off = mode === "lobby" ? high : c.calOff, msg, min, note = "";
      if (on != null && off != null && on <= off * 1.25 + 0.002) {
        // dua nilai bertentangan: salah satunya diambil di kondisi yang keliru. Buang yang lama, simpan yang baru.
        if (mode === "match") {
          if (on < 0.004) return ctx.toast("HUD hampir tidak terdeteksi (" + pct(on) + "). Pastikan sedang di dalam match saat tombol match ditekan. Kalibrasi lama tidak diubah.");
          note = " Nilai lobby lama (" + pct(off) + ") tampak salah dan dihapus, kalibrasi lobby ulang saat di menu."; off = null;
        } else {
          if (off >= 0.004) return ctx.toast("HUD masih terlihat (" + pct(off) + ") saat kalibrasi lobby. Pastikan sedang di menu/lobby. Kalibrasi lama tidak diubah.");
          note = " Nilai match lama (" + pct(on) + ") tampak salah dan dihapus, kalibrasi match ulang saat di dalam match."; on = null;
        }
      }
      if (on != null && off != null) { min = (on + off) / 2; msg = "Kalibrasi selesai. Match " + pct(on) + ", lobby " + pct(off) + " → ambang " + pct(min) + "."; }
      else if (on != null) {
        if (on < 0.004) return ctx.toast("HUD hampir tidak terdeteksi (" + pct(on) + "). Pastikan sedang di dalam match dan nama sumber game benar. Tidak disimpan.");
        min = Math.max(0.004, on * 0.5); msg = "Match " + pct(on) + " → ambang " + pct(min) + "." + (note || " Kalibrasi juga saat di lobby/menu untuk hasil lebih akurat.");
      } else {
        min = Math.min(0.3, Math.max(0.004, off * 2 + 0.005));
        msg = "Lobby " + pct(off) + " → ambang " + pct(min) + "." + (note || " Kalibrasi juga saat di dalam match.") + (off >= 0.1 ? " Peringatan: HUD tampak terlihat saat lobby. Jika kamu sebenarnya di dalam match, ulangi." : "");
      }
      S.calib[profile().id] = { calOn: on, calOff: off, min }; ctx.save(); refreshState(); ctx.broadcast(); ctx.toast(msg); console.log(msg);
    } finally { calibrating = false; }
  }
  function resetCalibration() { delete S.calib[profile().id]; ctx.save(); refreshState(); ctx.broadcast(); ctx.toast("Kalibrasi HUD direset ke bawaan profil."); }
  function onProfileChange() { tickN = 0; missingScenes = []; hudLast = null; hudStreak = 0; lastApplied = null; idleBroken = false; hudWarned = false; refreshState(); }

  function start() { refreshState(); connect(); interval = setInterval(tick, env.HUD_INTERVAL_MS ?? 1000); }
  async function close() {
    closed = true; clearInterval(interval); timers.forEach(clearTimeout); timers.clear();
    try { await obs.disconnect(); } catch (e) {}
  }
  return { start, close, reconnect, calibrate, resetCalibration, onProfileChange, refreshState };
}
module.exports = { createObsHud, whiteRatio };
