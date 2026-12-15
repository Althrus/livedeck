// Pengawas koneksi TikTok.
//
// Masalah yang diselesaikan: library tiktok-live-connector mengirim heartbeat tiap 10 detik tetapi tidak pernah memeriksa
// balasannya dan tidak punya batas waktu data masuk. Kalau soket mati diam-diam (jaringan putus sekejap, TikTok berhenti
// mengirim) tidak ada event "disconnected", jadi aplikasi mengira masih tersambung padahal tidak ada chat/gift/like yang masuk.
//
// Cara kerja: setiap data yang masuk (event apa pun) mencatat waktu terakhir. Pengawas memeriksa tiap beberapa detik; kalau sudah
// terlalu lama tidak ada data, koneksi lama dibuang dan DIBUAT BARU (instance baru, bukan connect() ulang pada instance yang
// mungkin sudah rusak). Sambung ulang memakai jeda yang membesar bertahap agar tidak membanjiri server TikTok.
//
// Modul ini tidak tahu apa pun tentang overlay/state: server memberi create/attach/onChange. Tidak ada rahasia yang dicatat di log.

const DEFAULTS = {
  staleMs: 90000,          // tidak ada data sebanyak ini → dianggap macet
  tickMs: 5000,            // seberapa sering pengawas memeriksa
  retryMs: 15000,          // jeda dasar saat akun belum LIVE
  rateLimitMs: 60000,      // jeda minimal saat dibatasi (HTTP 429)
  staleRetryMs: 2000,      // jeda sebelum sambung ulang karena macet
  maxBackoffMs: 120000,    // batas atas jeda bertahap
  connectTimeoutMs: 30000, // connect() yang menggantung dianggap gagal
};

const msgOf = e => String((e && ((e.exception && e.exception.message) || e.message)) || e || "");
const nameOf = e => String((e && ((e.exception && e.exception.name) || e.name)) || "");
const isOffline = e => /UserOffline|isn't online|is not online|not live|offline/i.test(nameOf(e) + " " + msgOf(e));
const isRate = e => /RateLimit|429|too many requests/i.test(nameOf(e) + " " + msgOf(e));

function createLink(ctx) {
  const T = { ...DEFAULTS, ...(ctx.timing || {}) };
  const now = ctx.now || Date.now, log = ctx.log || (() => {});
  const st = { state: "off", username: "", since: now(), lastDataAt: 0, connectedAt: 0, reconnects: 0, attempt: 0, nextRetryAt: 0, lastError: "", lastDisconnect: "" };
  let live = null, fresh = false, builtFor = "", target = { username: "", signApiKey: "" }, running = false, gen = 0, retryTimer = null, wdTimer = null, lastLogged = "", sameCount = 0;

  const set = (state, extra) => { st.state = state; st.since = now(); Object.assign(st, extra || {}); ctx.onChange && ctx.onChange(status()); };
  const status = () => ({ ...st, staleMs: T.staleMs, retryInMs: st.nextRetryAt ? Math.max(0, st.nextRetryAt - now()) : 0, quietMs: st.lastDataAt ? now() - st.lastDataAt : null });
  const say = msg => { if (msg === lastLogged && ++sameCount % 10) return; if (msg !== lastLogged) sameCount = 0; lastLogged = msg; log(msg); };   // pesan sama tidak dibanjirkan

  function touch() {
    st.lastDataAt = now();
    if (st.state === "connected" && st.attempt) st.attempt = 0;   // data benar-benar mengalir → jeda bertahap direset
  }

  // buang instance (pendengar dilepas supaya event lama tidak ikut terhitung / duplikat), putuskan sebaik mungkin tanpa menunggu
  function abandon(l) {
    if (!l) return;
    try { l.removeAllListeners(); l.on("error", () => {}); } catch (e) {}
    try { Promise.resolve(l.disconnect && l.disconnect()).catch(() => {}); } catch (e) {}
  }

  const key = t => (t.username || "") + "\u0000" + (t.signApiKey || "");
  function build() {
    builtFor = key(target);
    const l = ctx.create(target);
    ctx.attach(l);
    for (const ev of ctx.activityEvents || []) if (ev) l.on(ev, touch);
    l.on(ctx.events.DISCONNECTED, info => {
      if (l !== live || !running) return;
      const why = info && (info.code != null || info.reason) ? "kode " + info.code + (info.reason ? ", " + info.reason : "") : "tanpa keterangan";
      st.lastDisconnect = why; say("TikTok terputus (" + why + "). Menyambung ulang...");
      retry("terputus", "other");
    });
    l.on(ctx.events.ERROR, e => { const m = msgOf(e); if (m && !isOffline(e)) st.lastError = m.slice(0, 200); });
    return l;
  }

  // dipanggil server saat start: buat instance sekarang (tes/demo butuh instance walau tidak tersambung), sambungkan nanti di start()
  function prepare(t) { target = { ...target, ...t }; live = build(); fresh = true; return live; }

  function launch() {
    if (!running) return;
    clearTimeout(retryTimer); retryTimer = null; st.nextRetryAt = 0;
    if (!target.username) { set("off", { lastError: "" }); return; }
    const myGen = ++gen;
    if (!fresh || builtFor !== key(target)) { abandon(live); live = build(); }   // instance siap-pakai hanya bila akunnya masih sama
    fresh = false;
    const l = live;
    set("connecting", { username: target.username });
    let to; const timeout = new Promise((_, rej) => { to = setTimeout(() => rej(Object.assign(new Error("connect() tidak selesai dalam " + Math.round(T.connectTimeoutMs / 1000) + " dtk"), { name: "ConnectTimeout" })), T.connectTimeoutMs); });
    Promise.race([Promise.resolve().then(() => l.connect()), timeout]).then(() => {
      clearTimeout(to);
      if (myGen !== gen || !running) return;
      st.lastDataAt = now(); st.connectedAt = now(); st.lastError = "";
      set("connected");
    }, err => {
      clearTimeout(to);
      if (myGen !== gen || !running) return;
      abandon(l);
      const kind = isOffline(err) ? "offline" : isRate(err) ? "rate" : "other";
      retry(msgOf(err), kind);
    });
  }

  function retry(reason, kind) {
    if (!running) return;
    const myGen = gen; gen++;   // hasil connect() instance lama (jika masih jalan) tidak boleh mengubah status lagi
    if (live) abandon(live);
    live = null; fresh = false;
    st.attempt++;
    let delay = kind === "offline" ? T.retryMs : kind === "rate" ? Math.max(T.rateLimitMs, T.retryMs * 2 ** (st.attempt - 1))
      : kind === "stale" ? Math.min(T.maxBackoffMs, T.staleRetryMs * 2 ** (st.attempt - 1)) : Math.min(T.maxBackoffMs, T.retryMs * 2 ** Math.min(st.attempt - 1, 4));
    if (kind === "other" && st.attempt === 1) delay = Math.min(delay, 5000);   // putus sesekali: coba lagi cepat
    st.nextRetryAt = now() + delay;
    const who = "@" + target.username;
    if (kind === "offline") say(who + " belum LIVE. Menunggu live dimulai (cek lagi tiap " + Math.round(delay / 1000) + " dtk).");
    else if (kind === "rate") say("TikTok/server penanda tangan membatasi permintaan (429). Menunggu " + Math.round(delay / 1000) + " dtk. Jika sering terjadi, isi Sign API key di GUI (Kontrol live > Koneksi).");
    else if (kind === "stale") say("Tidak ada data dari TikTok. Menyambung ulang dalam " + Math.round(delay / 1000) + " dtk (percobaan " + st.attempt + ").");
    else say("Gagal tersambung ke TikTok: " + (String(reason || "tanpa keterangan").replace(/[.\s]+$/, "")) + ". Mencoba lagi dalam " + Math.round(delay / 1000) + " dtk.");
    set("waiting", { lastError: kind === "offline" ? "" : String(reason || "").slice(0, 200), reconnects: st.reconnects + (kind === "stale" ? 1 : 0) });
    retryTimer = setTimeout(launch, delay);
    void myGen;
  }

  function watchdog() {
    if (!running || st.state !== "connected") return;
    const quiet = now() - st.lastDataAt;
    if (quiet > T.staleMs) {
      say("TikTok: tidak ada data selama " + Math.round(quiet / 1000) + " dtk padahal tampak tersambung (soket macet). Membuang koneksi lama.");
      retry("macet", "stale");
    }
  }

  function start(t) {
    if (running) return;
    target = { ...target, ...t }; running = true;
    wdTimer = setInterval(watchdog, T.tickMs); if (wdTimer.unref) wdTimer.unref();
    launch();
  }
  function stop() {
    running = false; gen++; clearTimeout(retryTimer); clearInterval(wdTimer); retryTimer = null; wdTimer = null;
    if (live) abandon(live);
    live = null; fresh = false; st.nextRetryAt = 0; set("off");
  }
  // ganti akun / API key: sambungkan ulang dari awal
  function setTarget(t) {
    const next = { ...target, ...t };
    if (next.username === target.username && next.signApiKey === target.signApiKey) return false;
    target = next; st.attempt = 0; st.lastError = "";
    if (!running) return true;
    gen++; if (live) abandon(live); live = null; fresh = false; clearTimeout(retryTimer);
    launch(); return true;
  }
  // tombol "Sambungkan ulang" di GUI
  function reconnect() {
    if (!running) return false;
    say("Sambung ulang TikTok diminta pengguna.");
    st.attempt = 0; gen++; if (live) abandon(live); live = null; fresh = false; clearTimeout(retryTimer);
    launch(); return true;
  }

  return { prepare, start, stop, setTarget, reconnect, status, get live() { return live; }, get running() { return running; } };
}

module.exports = { createLink, DEFAULTS, isOffline, isRate };
