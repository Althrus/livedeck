// LiveDeck — server: HTTP + WebSocket, event TikTok → state → overlay/panel, perintah panel, keamanan lokal.
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), crypto = require("crypto");
const { TikTokLiveConnection, WebcastEvent, ControlEvent } = require("tiktok-live-connector");
const { WebSocketServer } = require("ws");
const cfg = require("./config");
const { hwText } = require("./specs");
const { createObsHud } = require("./obs-hud");
const { startDemo } = require("./demo");
const layoutLib = require("./layout");
const { createGames } = require("./games");
const { createUploads, MAX_BYTES } = require("./uploads");
const { createLink } = require("./tiktok-link");
const connLib = require("./connection");
const sessionLib = require("./session");

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const fmtN = n => (+n || 0).toLocaleString("id-ID");
const isLoop = a => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(a || "");

/**
 * createApp(opts) — membuat satu instance server (dipakai start normal dan tes).
 * opts: { port, host, dataDir, username, noTikTok, demo, debug, allowLan, env: {OBS_URL, OBS_PASSWORD, OBS_GAME_SOURCE, PROFILE, ...} }
 */
function createApp(opts = {}) {
  const env = { OBS_URL: "ws://127.0.0.1:4455", ...(opts.env || {}) };
  const port = opts.port ?? 8080, allowLan = !!opts.allowLan, host = opts.host ?? (allowLan ? "0.0.0.0" : "127.0.0.1");
  const dataDir = path.resolve(opts.dataDir || path.join(cfg.ROOT, "data"));
  fs.mkdirSync(dataDir, { recursive: true });
  const noTikTok = !!(opts.noTikTok || opts.demo), optUser = (opts.username || "").replace("@", "");
  // pengaturan koneksi dari GUI (data/connection.json) diutamakan; .env/argumen hanya cadangan
  const C = connLib.load(dataDir), baseEnv = { ...env };
  const userNow = () => C.tiktokUser || optUser;
  const applyConnEnv = () => { env.OBS_URL = C.obsUrl || baseEnv.OBS_URL; env.OBS_PASSWORD = C.obsPassword || baseEnv.OBS_PASSWORD || ""; env.OBS_GAME_SOURCE = C.obsGameSource || baseEnv.OBS_GAME_SOURCE || ""; };
  applyConnEnv();
  const dbg = (tag, d) => { if (opts.debug) console.log("[debug] " + tag + ":", JSON.stringify(d, (k, v) => typeof v === "bigint" ? v.toString() : v)?.slice(0, 600)); };

  // ---------- pengaturan & profil ----------
  const S = cfg.loadSettings(dataDir);
  const layoutStore = layoutLib.createLayoutStore(dataDir);
  const uploads = createUploads(dataDir);
  const profiles = cfg.loadProfiles();
  if (!profiles.size) throw new Error("Tidak ada profil game valid di folder profiles/");
  const profileId = () => (profiles.has(S.profile) ? S.profile : profiles.has(env.PROFILE) ? env.PROFILE : profiles.has("generic") ? "generic" : [...profiles.keys()][0]);
  const getProfile = () => profiles.get(profileId());
  const save = () => cfg.saveSettings(dataDir, S);
  const profileInfo = () => { const p = getProfile(); return { id: p.id, name: p.name, theme: p.theme || {}, hud: !!p.hud }; };

  const state = {
    viewers: 0, total: 0, likes: 0, goalNow: 0, goalMax: S.goalMax, peak: 0, coins: 0, followers: 0,
    top: [], topLikes: [], raffle: { joiners: 0, last: null }, poll: null, cfg: S,
    hw: { cpu: "", gpu: "", ram: "", ramType: "" }, hwText: "", profile: profileInfo(), profiles: [...profiles.values()].map(p => ({ id: p.id, name: p.name })),
    boss: null, war: null, jar: null, startedAt: Date.now(), hudCal: null, presets: layoutStore.listPresets(), conn: { tiktok: false, obs: false, noTikTok, needsSetup: false }, link: null, connCfg: null
  };
  const stats = { startedAt: Date.now(), gifts: 0 };
  const seen = new Set(), gifters = new Map(), likers = new Map(), joiners = new Map(), followed = new Set(), greeted = new Set(), voters = new Map();
  let stopped = false, recap = null, goalHit = false, lastLikeStep = 0, lastGreet = 0, pollTimer = null, statusTimer = null, pingTimer = null, healthTimer = null, sessionTimer = null, bcTimer = null, stopDemo = null, link = null;
  const timers = () => [pollTimer, statusTimer, pingTimer, healthTimer, sessionTimer, bcTimer];

  // ---------- keamanan: hanya localhost; mode LAN wajib token ----------
  const TOKEN = allowLan ? (() => {
    const f = path.join(dataDir, "token.txt");
    try { return fs.readFileSync(f, "utf8").trim(); } catch (e) {}
    const t = crypto.randomBytes(16).toString("hex"); try { fs.writeFileSync(f, t, { mode: 0o600 }); } catch (e) {} return t;
  })() : null;
  const tokenOk = t => { if (!TOKEN || typeof t !== "string") return false; const a = Buffer.from(t), b = Buffer.from(TOKEN); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const cookieOf = (req, k) => {
    const m = (req.headers.cookie || "").split(/;\s*/).find(c => c.startsWith(k + "="));
    if (!m) return "";
    try { return decodeURIComponent(m.slice(k.length + 1)); } catch (e) { return ""; }   // cookie cacat (%) tidak boleh menjatuhkan server
  };
  const PROXY_HEADERS = ["x-forwarded-for", "x-forwarded-host", "forwarded", "x-real-ip", "cf-connecting-ip"];
  function hostOk(h) {   // tolak Host asing (mencegah DNS rebinding)
    const name = (h || "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
    if (["localhost", "127.0.0.1", "::1"].includes(name)) return true;
    return allowLan && (/^\d{1,3}(\.\d{1,3}){3}$/.test(name) || name === os.hostname().toLowerCase() || name.endsWith(".local"));
  }
  function authorized(req, queryToken) {
    if (!hostOk(req.headers.host)) return false;
    const proxied = PROXY_HEADERS.some(h => req.headers[h]);   // tunnel (ngrok, cloudflared) tampak dari 127.0.0.1: jangan dipercaya
    if (isLoop(req.socket.remoteAddress) && !proxied) return true;
    return allowLan && (tokenOk(queryToken) || tokenOk(cookieOf(req, "ld_token")));
  }

  // ---------- HTTP + WebSocket ----------
  // satu aplikasi (Kontrol, Overlay, Studio, Rekap) di "/"; alamat lama tetap hidup dan membuka tab yang sama. /overlay = halaman transparan untuk OBS, /editor = editor yang ditanam di tab Overlay
  const APP = "app.html", PAGES = { "/": APP, "/app": APP, "/panel": APP, "/studio": APP, "/recap": APP, "/overlay": "overlay.html", "/editor": "editor.html" };
  const ASSET_TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2" };
  const pub = path.join(cfg.ROOT, "public");
  const handle = (req, res) => {
    let u; try { u = new URL(req.url, "http://localhost"); } catch (e) { res.writeHead(400, { "Content-Type": "text/plain" }); return res.end("Bad Request"); }
    if (!authorized(req, u.searchParams.get("token"))) { res.writeHead(403, { "Content-Type": "text/plain" }); return res.end("Forbidden"); }
    const hdr = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN", "Cache-Control": "no-store" };
    if (TOKEN && tokenOk(u.searchParams.get("token"))) hdr["Set-Cookie"] = "ld_token=" + TOKEN + "; Path=/; HttpOnly; SameSite=Strict";
    const json = o => { res.writeHead(200, { ...hdr, "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/healthz") return json({ ok: true, pid: process.pid, ...health });   // dipakai pengawas (scripts/start.js): menjawab = server hidup dan tidak terblokir
    if (u.pathname === "/api/log") { const n = Number(u.searchParams.get("n")) || 200; res.writeHead(200, { ...hdr, "Content-Type": "text/plain; charset=utf-8" }); return res.end((opts.logTail ? opts.logTail(n) : []).join("\n")); }
    if (u.pathname === "/recap.json") return json(recap);
    if (u.pathname === "/api/profile") return json(getProfile());
    if (u.pathname === "/api/profiles") return json(state.profiles);
    if (u.pathname === "/api/widgets") return json(layoutLib.catalog());
    if (u.pathname === "/api/uploads") return json(uploads.list());
    if (u.pathname.startsWith("/uploads/")) {     // file unggahan: tipe dari isi file; CSP sandbox agar tidak bisa dieksekusi
      let name; try { name = decodeURIComponent(u.pathname.slice(9)); } catch (e) { res.writeHead(400, hdr); return res.end(); }
      const f = uploads.read(name);
      if (!f) { res.writeHead(404, hdr); return res.end(); }
      res.writeHead(200, { ...hdr, "Content-Type": f.mime, "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "public, max-age=300" }); return res.end(f.buf);
    }
    if (u.pathname === "/api/upload" && req.method === "POST") {
      const origin = req.headers.origin;       // tolak unggahan lintas situs (CSRF)
      if (origin) { let ok = false; try { ok = new URL(origin).host === req.headers.host; } catch (e) {} if (!ok) { res.writeHead(403, hdr); return res.end("Forbidden"); } }
      const chunks = []; let size = 0, dead = false;
      req.on("data", c => { if (dead) return; size += c.length; if (size > MAX_BYTES) { dead = true; res.writeHead(413, { ...hdr, "Content-Type": "application/json", Connection: "close" }); res.end(JSON.stringify({ error: "File terlalu besar" })); req.destroy(); } else chunks.push(c); });
      req.on("end", () => {
        if (dead) return;
        try { const r = uploads.save(Buffer.concat(chunks), u.searchParams.get("name") || ""); res.writeHead(200, { ...hdr, "Content-Type": "application/json" }); res.end(JSON.stringify(r)); }
        catch (e) { res.writeHead(400, { ...hdr, "Content-Type": "application/json" }); res.end(JSON.stringify({ error: e.message })); }
      });
      return;
    }
    if (u.pathname === "/api/layout") return json(layoutStore.get());
    if (u.pathname.startsWith("/assets/")) {   // hanya file .js/.css langsung di public/assets (tanpa subfolder / path traversal)
      const name = u.pathname.slice(8), type = ASSET_TYPES[path.extname(name)];
      if (!type || !/^[A-Za-z0-9._-]+$/.test(name) || name.startsWith(".")) { res.writeHead(404, hdr); return res.end(); }
      try { const b = fs.readFileSync(path.join(pub, "assets", name)); res.writeHead(200, { ...hdr, "Content-Type": type, ...(name.endsWith(".woff2") ? { "Cache-Control": "public, max-age=604800" } : {}) }); return res.end(b); }
      catch (e) { res.writeHead(404, hdr); return res.end(); }
    }
    const f = PAGES[u.pathname]; if (!f) { res.writeHead(404, hdr); return res.end(); }
    let body; try { body = fs.readFileSync(path.join(pub, f)); } catch (e) { res.writeHead(500, hdr); return res.end(f + " tidak ditemukan"); }
    res.writeHead(200, { ...hdr, "Content-Type": "text/html; charset=utf-8" }); res.end(body);
  };
  const server = http.createServer((req, res) => {
    try { handle(req, res); }
    catch (e) { console.error("request gagal:", e && e.message); try { if (!res.headersSent) res.writeHead(500); res.end(); } catch (_) {} }
  });
  const wss = new WebSocketServer({
    server, maxPayload: 256 * 1024,
    verifyClient: ({ req, origin }, cb) => {
      let ok = false;
      try { ok = authorized(req, null) && (!origin || (() => { try { return new URL(origin).host === req.headers.host; } catch (e) { return false; } })()); } catch (e) {}
      cb(ok, 403, "Forbidden");
    }
  });
  // Klien yang tidak sanggup membaca (mis. browser OBS sedang berat) membuat data menumpuk di memori server. Di atas MAX_BUF pesan
  // "snapshot" (state/ping/hud/feed) dilewati (yang berikutnya menggantikannya); di atas KILL_BUF kliennya diputus (nanti menyambung ulang
  // dan mendapat state terbaru). Pesan diskret seperti alert tetap dikirim sampai batas KILL_BUF.
  const MAX_BUF = opts.maxBuf || 1 << 20, KILL_BUF = opts.killBuf || 16 << 20, STUCK_MS = opts.stuckMs || 30000, SNAP = new Set(["state", "ping", "hud", "feed"]);
  const sendRaw = (ws, data, t) => {
    if (ws.readyState !== 1) return;
    const b = ws.bufferedAmount, n = Date.now();
    if (b > KILL_BUF) { try { ws.terminate(); } catch (e) {} return; }
    if (b > MAX_BUF) {                                    // tidak sanggup membaca: snapshot dilewati (memori tetap terbatas)...
      if (!ws._over) ws._over = n; else if (n - ws._over > STUCK_MS) { try { ws.terminate(); } catch (e) {} return; }   // ...dan jika berlangsung terlalu lama, diputus (nanti menyambung ulang dan mendapat state terbaru)
      if (SNAP.has(t)) return;
    } else ws._over = 0;
    ws.send(data);
  };
  const sendTo = (ws, m) => sendRaw(ws, JSON.stringify(m), m.t);
  const sendAll = m => { const d = JSON.stringify(m); wss.clients.forEach(ws => sendRaw(ws, d, m.t)); };
  // connCfg = nilai yang SEDANG dipakai (GUI atau .env); rahasia hanya sebagai ya/tidak
  // Setiap event (like/chat/gift) memanggil broadcast(). Di live ramai itu ratusan kali per detik, masing-masing membuat ulang JSON seluruh state.
  // Digabung: perubahan yang datang berdekatan dikirim sebagai SATU snapshot (maks. 1 per BC_MS), tanpa menunda saat sepi.
  const BC_MS = opts.broadcastMs ?? 50; let bcDirty = false, bcLast = 0;
  function flushBroadcast() {
    bcTimer = null; if (!bcDirty || stopped) return; bcDirty = false; bcLast = Date.now();
    state.link = link ? link.status() : null; state.connCfg = connLib.publicView({ tiktokUser: userNow(), obsUrl: env.OBS_URL, obsGameSource: env.OBS_GAME_SOURCE, obsExe: C.obsExe || baseEnv.OBS_EXE, obsPassword: env.OBS_PASSWORD, signApiKey: C.signApiKey || env.SIGN_API_KEY }, state.conn.needsSetup); health.rssMB = Math.round(process.memoryUsage.rss() / 1048576); health.clients = wss.clients.size; health.uptimeS = Math.round(process.uptime());
    state.health = { ...health };
    sendAll({ t: "state", s: state });
  }
  const broadcast = () => { bcDirty = true; if (!bcTimer) { bcTimer = setTimeout(flushBroadcast, Math.max(0, bcLast + BC_MS - Date.now())); if (bcTimer.unref) bcTimer.unref(); } };
  const alert = a => sendAll({ t: "alert", ...a });
  const toast = text => sendAll({ t: "toast", text });
  // feed gift & chat: buffer kecil di server agar overlay yang baru dimuat (refresh OBS) langsung terisi; isi dari penonton = tidak tepercaya, jadi dipotong
  const FEED_MAX = 30; let feedSeq = 0; const feed = { gift: [], chat: [] };
  const pushFeed = (kind, item) => { const it = { id: ++feedSeq, ts: Date.now(), ...item }, l = feed[kind]; l.push(it); if (l.length > FEED_MAX) l.shift(); sendAll({ t: "feed", kind, item: it }); };
  const clearFeed = () => { feed.gift.length = 0; feed.chat.length = 0; sendAll({ t: "feedInit", gift: [], chat: [] }); };
  const sendLayout = (cid, reason) => sendAll({ t: "layout", layout: layoutStore.get(), cid: cid || null, reason: reason || "save" });
  wss.on("connection", ws => { ws.on("error", e => dbg("ws error", String(e && e.message))); sendTo(ws, { t: "state", s: state }); sendTo(ws, { t: "feedInit", gift: feed.gift, chat: feed.chat }); sendTo(ws, { t: "layout", layout: layoutStore.get(), cid: null, reason: "init" }); ws.on("message", raw => { try { command(JSON.parse(raw)); } catch (e) { console.error("perintah gagal:", e); } }); });

  const obsHud = createObsHud({ state, S, env, getProfile, sendAll, toast, broadcast, save });
  const games = createGames({ S, state, fx: m => sendAll({ t: "fx", ...m }), alert, broadcast });

  // ---------- spesifikasi PC (manual, dari pengaturan) ----------
  function applyHw() {
    const hw = { cpu: S.cpuName, gpu: S.gpuName, ram: S.ramName, ramType: S.ramType };   // hanya dari pengaturan (diisi manual)
    state.hw = hw; state.hwText = hwText(hw);
  }

  // ---------- gift, top gifter, target ----------
  // Dulu: setiap like/gift mengurutkan SELURUH daftar penonton untuk mengambil 5 teratas (biaya naik sebanding jumlah penonton → program
  // makin lambat selama live). Karena nilai hanya bertambah, cukup menjaga 5 teratas: biayanya tetap kecil berapa pun jumlah penonton.
  // Urutan seri sama seperti sebelumnya (yang lebih dulu muncul di atas).
  const order = new WeakMap(); let orderSeq = 0;
  const rank = e => { let r = order.get(e); if (r === undefined) { r = ++orderSeq; order.set(e, r); } return r; };
  function createTop(key, n = 5) {
    const list = [];
    return {
      get: () => list.slice(), clear: () => { list.length = 0; },
      update(e) {
        rank(e); const i = list.indexOf(e); if (i >= 0) list.splice(i, 1);
        let p = 0; while (p < list.length && (list[p][key] > e[key] || (list[p][key] === e[key] && rank(list[p]) < rank(e)))) p++;
        if (p < n) { list.splice(p, 0, e); if (list.length > n) list.pop(); }
      },
    };
  }
  const tops = { gift: createTop("coins"), like: createTop("likes") };
  const levelFor = n => { let m = Math.max(1, S.goalMax); const st = Math.max(1, S.goalStep); while (n >= m) m += st; return m; };
  function checkGoal() {
    if (state.goalNow < state.goalMax) return;
    if (S.autoLevel) { const reached = state.goalMax; state.goalMax = levelFor(state.goalNow); alert({ kind: "goal", n: reached, next: state.goalMax }); }
    else if (!goalHit) { goalHit = true; alert({ kind: "goal", n: state.goalMax }); }
  }
  function onGift(g) {
    stats.gifts += g.count; state.coins += g.coins;
    pushFeed("gift", { name: String(g.name || "").slice(0, 40), gift: String(g.gift || "gift").slice(0, 30), count: g.count, coins: g.coins });
    state.goalNow = S.autoLevel ? state.goalNow + g.count : Math.min(state.goalMax, state.goalNow + g.count);
    const e = gifters.get(g.id) || { name: g.name, coins: 0 }; e.coins += g.coins; e.name = g.name; e.avatar = g.avatar || e.avatar || ""; gifters.set(g.id, e);
    tops.gift.update(gifters.get(g.id)); state.top = tops.gift.get();
    alert({ kind: "gift", name: g.name, avatar: g.avatar || "", gift: g.gift, count: g.count, coins: g.coins, img: g.img, big: g.coins > 0 && g.coins >= S.bigGiftCoins });
    games.onGift({ id: g.id, name: g.name, avatar: g.avatar, coins: g.coins, count: g.count });
    checkGoal(); broadcast();
  }
  function onFollow(d) {
    track(d.user ?? d);
    const id = uidOf(d.user ?? d); if (!id || followed.has(id)) return;
    followed.add(id); state.followers++;
    if (S.followAlert) alert({ kind: "follow", name: nameOf(d.user ?? d), avatar: avatarOf(d.user ?? d) });
    broadcast();
  }

  // ---------- perintah dari panel ----------
  function makeRecap() {
    recap = { startedAt: stats.startedAt, endedAt: Date.now(), peak: state.peak, total: state.total, likes: state.likes, coins: state.coins, gifts: stats.gifts, followers: state.followers, top: tops.gift.get() };
    try { fs.writeFileSync(path.join(dataDir, "recap-latest.json"), JSON.stringify(recap, null, 2)); } catch (e) {}
    return recap;
  }
  function raffle(source, prize) {
    const pool = source === "gifters" ? [...gifters.values()].map(g => ({ name: g.name, avatar: g.avatar || "" })) : [...joiners.values()];
    if (!pool.length) return toast(source === "gifters" ? "Belum ada gifter untuk diundi." : "Belum ada peserta. Penonton harus mengetik !join di chat.");
    const w = pool[Math.floor(Math.random() * pool.length)];
    state.raffle.last = w.name; alert({ kind: "winner", name: w.name, avatar: w.avatar, prize: String(prize || "").slice(0, 40) }); toast("Pemenang: " + w.name); broadcast();
  }
  function command(m) {
    switch (m.cmd) {
      case "testGift": onGift({ id: "tes", name: "Penonton Tes", gift: "Rose", count: 1 + Math.floor(Math.random() * 3), coins: 1, img: "" }); break;
      case "testBigGift": onGift({ id: "tes-besar", name: "Sultan Tes", gift: "Galaxy", count: 1, coins: Math.max(S.bigGiftCoins, 1000), img: "" }); break;
      case "testFollow": alert({ kind: "follow", name: "Pengikut Tes" }); break;
      case "testGoal": goalHit = false; state.goalNow = Math.max(state.goalNow, state.goalMax); checkGoal(); broadcast(); break;   // isi target sampai penuh, naik level seperti saat live
      case "resetGoal": state.goalNow = 0; state.goalMax = S.goalMax; goalHit = false; broadcast(); break;
      case "say": alert({ kind: "msg", title: m.title || "Info", text: String(m.text || "").slice(0, 120) }); break;
      case "pollStart": {
        const opts2 = (m.options || []).map(s => String(s).trim()).filter(Boolean).slice(0, 4); if (opts2.length < 2) return;
        voters.clear(); state.poll = { q: String(m.q || "Polling").slice(0, 60), open: true, options: opts2.map(l => ({ label: l.slice(0, 30), votes: 0 })) }; broadcast(); break; }
      case "pollEnd":
        if (state.poll) { state.poll.open = false; broadcast(); clearTimeout(pollTimer); pollTimer = setTimeout(() => { state.poll = null; broadcast(); }, 12000); } break;
      case "recap": makeRecap(); alert({ kind: "msg", title: "Rekap", text: "Rekap dibuat. Lihat di tab Rekap." }); break;
      case "saveConnection": {   // username TikTok, URL/password OBS, sumber game, Sign API key (rahasia tidak pernah dikirim balik ke browser)
        const r = connLib.validate(m.c || {}, C);
        if (!r.ok) { toast(r.error); break; }
        const old = { ...C }; Object.assign(C, r.value);
        try { connLib.save(dataDir, C); } catch (e) { Object.assign(C, old); toast("Gagal menyimpan pengaturan koneksi: " + e.message); break; }
        applyConnEnv();
        if (["obsUrl", "obsPassword", "obsGameSource"].some(k => old[k] !== C[k])) { obsHud.reconnect(); obsHud.refreshState(); }
        if (!noTikTok && (old.tiktokUser !== C.tiktokUser || old.signApiKey !== C.signApiKey)) {
          state.conn.needsSetup = !userNow();
          if (!userNow()) { link.stop(); state.conn.tiktok = false; }
          else if (link.running) link.setTarget(target()); else link.start(target());
        }
        console.log("Pengaturan koneksi disimpan" + (userNow() ? " (TikTok: @" + userNow() + ")" : "") + ".");
        toast("Koneksi tersimpan."); broadcast(); break;
      }
      case "tiktokReconnect":
        if (noTikTok) toast("Mode tes: koneksi TikTok dilewati.");
        else if (!userNow()) toast("Isi username TikTok dulu di bagian Koneksi.");
        else link.reconnect();
        broadcast(); break;
      case "saveSettings": {
        const before = profileId();
        Object.assign(S, cfg.sanitizeSettings(m.s || {}, [...profiles.keys()]));
        state.goalMax = S.autoLevel ? levelFor(state.goalNow) : S.goalMax;
        if (!S.autoLevel) state.goalNow = Math.min(state.goalNow, state.goalMax);
        if (profileId() !== before) { state.profile = profileInfo(); obsHud.onProfileChange(); }
        applyHw(); games.refresh(); save(); broadcast(); toast("Pengaturan tersimpan."); break; }
      case "deleteUpload": toast(uploads.remove(String(m.name || "")) ? "File dihapus." : "File tidak ditemukan."); break;
      case "saveLayout": layoutStore.set(m.layout); sendLayout(m.cid); break;
      case "resetLayout": layoutStore.resetCanvas(m.canvas); sendLayout(m.cid, "reset"); break;
      case "savePreset": try { layoutStore.savePreset(m.name); state.presets = layoutStore.listPresets(); broadcast(); toast("Preset tersimpan."); } catch (e) { toast(e.message); } break;
      case "loadPreset": try { layoutStore.loadPreset(m.id); sendLayout(m.cid, "load"); toast("Preset dimuat."); } catch (e) { toast("Preset tidak ditemukan."); } break;
      case "deletePreset": layoutStore.deletePreset(m.id); state.presets = layoutStore.listPresets(); broadcast(); break;
      case "importPreset": try { layoutStore.applyPreset(m.preset); sendLayout(m.cid, "load"); toast("Preset diimpor."); } catch (e) { toast("File preset tidak valid."); } break;
      case "raffle": raffle(m.source === "gifters" ? "gifters" : "join", m.prize); break;
      case "raffleReset": joiners.clear(); state.raffle = { joiners: 0, last: null }; broadcast(); toast("Peserta giveaway direset."); break;
      case "calibrate": obsHud.calibrate(m.mode === "lobby" ? "lobby" : "match"); break;
      case "calibReset": obsHud.resetCalibration(); break;
      default: if (games.command(m)) broadcast();
    }
  }

  // ---------- TikTok ----------
  const cool = {};
  // Semua pendengar event dicatat di sini dan dipasang ulang pada TIAP instance koneksi baru (pengawas koneksi membuat instance baru saat macet)
  const reg = []; let live = null;
  let evWin = 0;   // jumlah event TikTok yang diproses (dibaca pemantau kesehatan)
  const on = (ev, fn) => { if (ev) reg.push([ev, (...a) => { evWin++; return fn(...a); }]); };
  let roomTotal = 0, lastRoomId = null;
  const uidOf = u => String(u?.id ?? u?.userId ?? u?.displayId ?? u?.uniqueId ?? u?.nickname ?? "");
  const nameOf = u => u?.nickname || u?.displayId || u?.uniqueId || "Seseorang";
  const avatarOf = u => {
    const im = u?.avatarThumb ?? u?.avatarMedium ?? u?.avatarLarge ?? u?.profilePicture;
    const l = im?.urlList ?? (u?.profilePictureUrl ? [u.profilePictureUrl] : []);
    return l.find(x => !/\.heic/i.test(x)) ?? l[0] ?? "";
  };
  function track(u) {                       // catat penonton unik dari event apa pun
    const id = uidOf(u);
    if (!id || id === "undefined" || id === "null") return;
    seen.add(id); state.total = Math.max(state.total, seen.size, roomTotal);
  }
  on(WebcastEvent.ROOM_USER, d => {
    dbg("roomUser", d);
    const v = d.viewerCount ?? d.total; if (v != null) state.viewers = num(v);
    const tu = num(d.totalUser); if (tu > roomTotal) roomTotal = tu;
    state.total = Math.max(state.total, roomTotal, seen.size); state.peak = Math.max(state.peak, state.viewers); broadcast();
  });
  on(WebcastEvent.MEMBER, d => {
    const u = d.user ?? d, id = uidOf(u); track(u);
    if (S.greetJoin && id && !greeted.has(id) && Date.now() - lastGreet > 6000) { greeted.add(id); lastGreet = Date.now(); alert({ kind: "greet", name: nameOf(u), avatar: avatarOf(u) }); }
    broadcast();
  });
  on(WebcastEvent.FOLLOW, d => { dbg("follow", d); onFollow(d); });
  on(WebcastEvent.SOCIAL, d => { if (/follow/i.test(String(d.action ?? d.displayType ?? ""))) { dbg("social-follow", d); onFollow(d); } });
  on(WebcastEvent.LIKE, d => {
    dbg("like", d); const u = d.user ?? {}; track(u);
    const add = num(d.count ?? d.likeCount), tot = num(d.total ?? d.totalLikeCount);
    state.likes = tot > 0 ? Math.max(state.likes, tot) : state.likes + add;   // total dari TikTok bila ada, kalau tidak jumlahkan sendiri
    const id = uidOf(u);
    if (id && add > 0) games.onLike({ id, name: nameOf(u), avatar: avatarOf(u) }, add);
    if (id && add > 0) {
      const e = likers.get(id) || { name: nameOf(u), likes: 0, avatar: "" }, before = e.likes;
      e.likes += add; e.name = nameOf(u); e.avatar = avatarOf(u) || e.avatar; likers.set(id, e); tops.like.update(e); state.topLikes = tops.like.get();
      const st = S.likeUserStep;
      if (st > 0 && Math.floor(e.likes / st) > Math.floor(before / st)) alert({ kind: "likeuser", name: e.name, avatar: e.avatar, n: Math.floor(e.likes / st) * st });
    }
    const step = Math.floor(state.likes / S.likeStep);
    if (step > lastLikeStep) { lastLikeStep = step; alert({ kind: "likes", n: step * S.likeStep, name: id ? nameOf(u) : "", avatar: avatarOf(u) }); }
    broadcast();
  });
  // Gift beruntun (streak, giftType 1): TikTok mengirim bingkai dengan repeatCount KUMULATIF (1,2,3,...) dan repeatEnd=0, lalu satu bingkai
  // akhir dengan repeatEnd=1. Hanya hasil akhirnya yang dihitung. Dulu pengecekan membaca field yang salah (gd.type / d.giftType; yang benar
  // giftDetails.giftType), jadi SETIAP bingkai ikut dihitung: 5 Rose beruntun tercatat 20 koin (1+2+3+4+5+5) dan merusak toples, target,
  // damage boss, dan top gifter. Jika bingkai akhir tidak pernah datang, streak dihitung otomatis setelah STREAK_MS (tanpa menghitung dua kali
  // bila bingkai akhir datang terlambat).
  const STREAK_MS = opts.streakMs || 12000, streaks = new Map(), counted = new Map();
  const streakKey = (d, gd) => String(uidOf(d.user ?? d) || "") + "|" + String(d.groupId ?? d.giftId ?? gd.giftName ?? gd.name ?? "");
  function commitGift(d, gd, count) {
    const per = num(gd.diamondCount ?? d.diamondCount), u = d.user ?? {};
    onGift({ id: uidOf(u) || "anon", name: nameOf(u), avatar: avatarOf(u), gift: gd.name ?? gd.giftName ?? d.giftName ?? "gift", count,
      coins: per * count, img: gd.image?.urlList?.[0] ?? d.giftPictureUrl ?? gd.giftImage?.imageUrl?.[0] ?? gd.giftImage?.giftPictureUrl ?? "" });
  }
  on(WebcastEvent.GIFT, d => {
    dbg("gift", d); track(d.user ?? d);
    const gd = d.gift ?? d.giftDetails ?? {}, type = gd.giftType ?? gd.type ?? d.giftType, key = streakKey(d, gd), total = num(d.repeatCount) || 1;
    if (type === 1 && !d.repeatEnd) {                         // bingkai tengah streak: simpan yang terbaru, jangan dihitung dulu
      const old = streaks.get(key); if (old) clearTimeout(old.timer);
      const st = { d, gd }; st.timer = setTimeout(() => {      // bingkai akhir tak kunjung datang: hitung sendiri
        streaks.delete(key); const n = num(st.d.repeatCount) || 1; counted.set(key, { n, until: Date.now() + 60000 });
        const c = setTimeout(() => counted.delete(key), 61000); if (c.unref) c.unref();
        commitGift(st.d, st.gd, n);
      }, STREAK_MS);
      if (st.timer.unref) st.timer.unref(); streaks.set(key, st); return;
    }
    const old = streaks.get(key); if (old) { clearTimeout(old.timer); streaks.delete(key); }
    let count = total; const done = counted.get(key);
    if (done && Date.now() < done.until) { counted.delete(key); count = total - done.n; if (count <= 0) return; }   // sudah dihitung oleh pengaman waktu
    commitGift(d, gd, count);
  });
  on(WebcastEvent.CHAT, d => {
    const u = d.user ?? d; track(u); broadcast();
    const raw = String(d.comment ?? d.content ?? d.text ?? "");
    const t = raw.normalize("NFKC").replace(/[\uFE0F\u20E3\u200B-\u200D]/g, "").trim().toLowerCase(), now = Date.now();
    dbg("chat", { raw, t, uid: uidOf(u) });
    const msg = raw.replace(/[\u0000-\u001f\u007f\u200B\uFEFF\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);   // teks untuk feed (emoji tetap utuh)
    const isVote = !!(state.poll && state.poll.open && /^(?:no\.?|nomor|vote|pilih|opsi|#)?\s*[1-4][\s.!]*$/.test(t));
    if (msg && !msg.startsWith("!") && !isVote) pushFeed("chat", { name: nameOf(u).slice(0, 40), text: msg, link: /(https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|id|co|io|xyz|me|ly|gg|tv)\b)/i.test(msg) });
    if (games.onChat({ id: uidOf(u), name: nameOf(u), avatar: avatarOf(u) }, t)) { broadcast(); return; }   // perintah tim tarik tambang
    const say = (k, title, text) => { if (now - (cool[k] || 0) > (env.COMMAND_COOLDOWN_MS ?? 10000)) { cool[k] = now; alert({ kind: "msg", title, text }); } };
    if (t === "!spek") say("spek", "Spek PC", S.specsText || state.hwText || "Spesifikasi belum diisi.");
    else if (t === "!tim" || t === "!join") {
      const id = uidOf(u); if (id) { joiners.set(id, { name: nameOf(u), avatar: avatarOf(u) }); state.raffle.joiners = joiners.size; broadcast(); }   // peserta giveaway
      say("join", "Join", S.joinText);
    }
    else if (t === "!top") { const g = tops.gift.get().slice(0, 3); say("top", "Top gifter", g.length ? g.map((x, i) => (i + 1) + ". " + x.name + " " + fmtN(x.coins)).join(" · ") : "Belum ada gift. Jadilah yang pertama!"); }
    else if (t === "!liker") { const g = tops.like.get().slice(0, 3); say("liker", "Top liker", g.length ? g.map((x, i) => (i + 1) + ". " + x.name + " " + fmtN(x.likes)).join(" · ") : "Belum ada like."); }
    else if (t === "!target") { const sisa = Math.max(0, state.goalMax - state.goalNow); say("target", "Target gift", sisa ? "Tinggal " + sisa + " gift lagi menuju " + state.goalMax : "Target tercapai!"); }
    else if (state.poll && state.poll.open) {
      const m = t.match(/^(?:no\.?|nomor|vote|pilih|opsi|#)?\s*([1-4])[\s.!]*$/);   // "1", "no 1", "#2", "vote 3", "1️⃣"
      if (!m) return;
      const i = +m[1] - 1, uid = uidOf(u);
      if (!uid || !state.poll.options[i]) return;
      const prev = voters.get(uid);
      if (prev === i) return;
      if (prev != null) state.poll.options[prev].votes--;       // boleh ganti pilihan, tetap 1 suara per orang
      state.poll.options[i].votes++; voters.set(uid, i); broadcast();
    }
  });
  on(WebcastEvent.STREAM_END, () => { makeRecap(); console.log("Live selesai. Rekap: http://localhost:" + port + "/#/recap"); });
  on(ControlEvent.CONNECTED, s => {
    state.conn.tiktok = true;
    const rid = String(s?.roomId ?? "");
    if (rid !== lastRoomId) {              // live baru: reset hitungan sesi sebelumnya (reconnect di room sama tidak direset)
      lastRoomId = rid; stats.startedAt = Date.now(); state.startedAt = stats.startedAt; stats.gifts = 0;
      seen.clear(); gifters.clear(); likers.clear(); tops.gift.clear(); tops.like.clear(); joiners.clear(); followed.clear(); greeted.clear(); roomTotal = 0;
      Object.assign(state, { viewers: 0, total: 0, likes: 0, peak: 0, coins: 0, followers: 0, goalNow: 0, goalMax: S.goalMax, top: [], topLikes: [], raffle: { joiners: 0, last: null } });
      goalHit = false; lastLikeStep = 0; recap = null; games.reset(); clearFeed();
    }
    const ri = s?.roomInfo || {}, rc = ri.user_count ?? ri.stats?.user_count ?? ri.stats?.viewer_count;
    if (rc != null) { state.viewers = Number(rc); state.peak = Math.max(state.peak, state.viewers); }
    const tc = Number(ri.stats?.total_user ?? ri.total_user ?? 0); if (tc > roomTotal) roomTotal = tc;
    state.total = Math.max(state.total, roomTotal, seen.size);
    console.log("TikTok tersambung ke room", s.roomId); broadcast();
  });
  on(ControlEvent.ERROR, e => { if (String((e && e.exception && e.exception.message) || e).includes("isn't online")) return; console.error("Error:", e); });
  on(ControlEvent.DISCONNECTED, () => { state.conn.tiktok = false; broadcast(); if (!noTikTok && !stopped) makeRecap(); });   // sambung ulang ditangani pengawas koneksi (tiktok-link.js)
  const target = () => ({ username: userNow(), signApiKey: C.signApiKey || env.SIGN_API_KEY || "" });
  link = createLink({
    create: t => new TikTokLiveConnection(t.username || "tidak_dipakai", t.signApiKey ? { signApiKey: t.signApiKey } : {}),
    attach: l => { live = l; for (const [ev, fn] of reg) l.on(ev, fn); },
    events: { DISCONNECTED: ControlEvent.DISCONNECTED, ERROR: ControlEvent.ERROR },
    activityEvents: [...Object.values(WebcastEvent || {}), ControlEvent.DECODED_DATA, ControlEvent.WEBSOCKET_DATA, ControlEvent.RAW_DATA],   // data apa pun yang masuk = koneksi hidup
    onChange: st => { if (!noTikTok) state.conn.tiktok = st.state === "connected"; if (!stopped) broadcast(); },
    log: m => console.log(m),
    timing: { ...(env.TIKTOK_STALE_MS ? { staleMs: Number(env.TIKTOK_STALE_MS) } : {}), ...(opts.link || {}) },
  });
  link.prepare(target());   // instance dibuat sekarang agar langsung bisa dipakai (tes/demo); koneksi sebenarnya dimulai di start()

  // ---------- kesehatan server: jeda event loop, memori, laju event; dicatat tiap menit ke log ----------
  // Jika program pernah macet, baris "Kesehatan" di data/log.txt menunjukkan apa yang terjadi sebelumnya (memori naik? jeda membesar?).
  const v8 = require("v8");
  const health = { lagMs: 0, maxLag: 0, evRate: 0, rssMB: 0, heapMB: 0, clients: 0, uptimeS: 0 };
  let hLast = Date.now(), hMin = 0, evMin = 0;
  function healthTick() {
    const n = Date.now(), lag = Math.max(0, n - hLast - 1000); hLast = n;
    health.lagMs = lag; health.maxLag = Math.max(health.maxLag, lag); health.evRate = evWin; evMin += evWin; evWin = 0;
    health.rssMB = Math.round(process.memoryUsage.rss() / 1048576); health.clients = wss.clients.size; health.uptimeS = Math.round(process.uptime());
    if (lag > 1500) console.log("\u26a0 Server sempat tidak responsif \u00b1" + Math.round(lag) + " ms (proses terblokir atau beban terlalu berat).");
    if (++hMin >= 60) {
      hMin = 0; health.heapMB = Math.round(v8.getHeapStatistics().used_heap_size / 1048576);
      console.log("Kesehatan: memori " + health.rssMB + " MB (heap " + health.heapMB + " MB), jeda terburuk " + Math.round(health.maxLag) + " ms, " + evMin + " event/menit, " + health.clients + " klien, penonton unik " + seen.size);
      health.maxLag = 0; evMin = 0;
    }
  }
  healthTimer = setInterval(healthTick, 1000); if (healthTimer.unref) healthTimer.unref();

  // ---------- pemulihan sesi: hitungan live yang sedang berjalan tidak hilang jika program dimulai ulang ----------
  let sessionSig = "";
  const sessionSnap = () => sessionLib.snapshot({ state, roomId: lastRoomId || "", startedAt: stats.startedAt, gifts: stats.gifts, roomTotal, goalHit, lastLikeStep, gifters, likers, games: games.snapshot() });
  function saveSession(sync) {
    try {
      if (opts.demo || stopped && !sync) return;
      const snap = sessionSnap(), sig = JSON.stringify({ ...snap, ts: 0 });
      if (sig === sessionSig && !sync) return; sessionSig = sig;
      if (sync) sessionLib.saveSync(dataDir, snap); else sessionLib.save(dataDir, snap);
    } catch (e) {}
  }
  if (opts.restoreSession !== false && !opts.demo) {
    const snap = sessionLib.load(dataDir);
    if (snap) {
      Object.assign(state, snap.state); lastRoomId = snap.roomId || null; roomTotal = snap.roomTotal; stats.startedAt = snap.startedAt || stats.startedAt; stats.gifts = snap.gifts;
      state.startedAt = stats.startedAt; goalHit = snap.goalHit; lastLikeStep = snap.lastLikeStep;
      for (const [id, e] of snap.gifters) { gifters.set(id, e); tops.gift.update(e); } for (const [id, e] of snap.likers) { likers.set(id, e); tops.like.update(e); }
      state.top = tops.gift.get(); state.topLikes = tops.like.get();
      if (snap.games) games.restore(snap.games);   // progres boss, tarik tambang, dan toples ikut pulih
      console.log("Sesi live sebelumnya dipulihkan (" + Math.round((Date.now() - snap.ts) / 1000) + " dtk lalu). Hitungan dilanjutkan jika room TikTok-nya sama.");
    }
  }
  sessionTimer = setInterval(() => saveSession(false), opts.sessionMs || 10000); if (sessionTimer.unref) sessionTimer.unref();

  // ---------- start / close ----------
  async function start() {
    await new Promise((res, rej) => { server.once("error", rej); server.listen(port, host, res); });
    const realPort = server.address().port, base = "http://localhost:" + realPort;
    console.log("LiveDeck : " + base + "/   (Kontrol, Overlay, Studio HUD, Rekap)\nOBS     : " + base + "/overlay   (tambahkan sebagai Browser Source)");
    if (allowLan) {
      const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === "IPv4" && !i.internal).map(i => i.address);
      // token hanya ke layar (process.stdout), bukan console.log: logger menyalin console ke data/log.txt yang biasa dilampirkan di laporan bug
      console.log("Mode LAN aktif. Panel dari HP/PC lain: " + ips.map(ip => "http://" + ip + ":" + realPort + "/?token=<token di data/token.txt>").join("  "));
      process.stdout.write("Tautan lengkap (jangan dibagikan): " + ips.map(ip => "http://" + ip + ":" + realPort + "/?token=" + TOKEN).join("  ") + "\n");
    }
    applyHw(); obsHud.start();
    statusTimer = setInterval(broadcast, 3000); if (statusTimer.unref) statusTimer.unref();   // menyegarkan status/kesehatan di aplikasi walau sepi event
    pingTimer = setInterval(() => sendAll({ t: "ping", ts: Date.now() }), opts.pingMs || 5000); if (pingTimer.unref) pingTimer.unref();
    if (opts.demo) { console.log("Mode demo: event palsu dibuat otomatis."); state.conn.tiktok = true; stopDemo = startDemo((ev, data) => live.emit(ev, data), WebcastEvent, { everyMs: env.DEMO_EVERY_MS }); }
    else if (noTikTok) console.log("Mode tes: koneksi TikTok dilewati.");
    else if (!userNow()) { state.conn.needsSetup = true; console.log("Belum ada username TikTok. Buka " + base + "/ lalu isi di Kontrol live > Koneksi."); broadcast(); }
    else link.start(target());
    return { port: realPort };
  }
  async function close() {
    saveSession(true); stopped = true; if (stopDemo) stopDemo(); link.stop(); for (const s of streaks.values()) clearTimeout(s.timer);
    timers().forEach(t => t && clearTimeout(t)); layoutStore.close(); games.close(); await obsHud.close();
    wss.clients.forEach(ws => ws.terminate()); await new Promise(r => wss.close(() => r())); await new Promise(r => server.close(() => r()));
  }
  return { start, close, state, S, wss, get live() { return live; }, link, command, obsHud, server, layout: layoutStore, games, uploads, token: TOKEN };
}

// ---------- jalankan langsung ----------
function main(argv = process.argv.slice(2)) {
  cfg.loadEnvFile();
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(cfg.ROOT, "data"));
  fs.mkdirSync(dataDir, { recursive: true });
  const lg = require("./logger").installLogger(dataDir);
  const flag = f => argv.includes(f);
  const username = argv.find(a => !a.startsWith("--")) || process.env.TIKTOK_USER || "";
  const demo = flag("--demo"), noTikTok = flag("--no-tiktok");
  const app = createApp({
    port: Number(process.env.PORT) || 8080, host: process.env.HOST || undefined, dataDir, username, noTikTok, demo, debug: flag("--debug"),
    allowLan: flag("--lan") || /^(1|true)$/i.test(process.env.ALLOW_LAN || ""), logTail: lg.tail,
    env: { OBS_URL: process.env.OBS_URL || "ws://127.0.0.1:4455", OBS_PASSWORD: process.env.OBS_PASSWORD || "", OBS_GAME_SOURCE: process.env.OBS_GAME_SOURCE || "", PROFILE: process.env.PROFILE || "", OBS_EXE: process.env.OBS_EXE || "", SIGN_API_KEY: process.env.SIGN_API_KEY || "", TIKTOK_STALE_MS: process.env.TIKTOK_STALE_MS || "" }
  });
  if (process.env.LIVEDECK_PARENT_PID) require("./parent-watch").watchParent(process.env.LIVEDECK_PARENT_PID, () => {
    console.log("Aplikasi LiveDeck sudah tertutup; server ikut berhenti.");
    Promise.resolve().then(() => app.close()).catch(() => {}).then(() => process.exit(0));
  });
  app.start().then(() => {
    if (flag("--verbose") || /^(1|true)$/i.test(process.env.LOG_CONSOLE || "")) return;
    // Setelah info awal, jangan menulis lagi ke jendela CMD: di Windows, mengklik jendela itu (mode Select/QuickEdit) menjeda program yang menulis ke sana.
    console.log("Jendela ini hanya menampilkan info awal. Catatan lengkap ada di data/log.txt dan di aplikasi (Kontrol live > Catatan sistem). Saat live, jangan klik di dalam jendela ini.");
    lg.setSilent(true);
  }).catch(e => { console.error("Server gagal dimulai:", e.code === "EADDRINUSE" ? "port sudah dipakai (tutup instance lain atau ubah PORT di .env)" : e); process.exit(1); });
  return app;
}
module.exports = { createApp, main };
if (require.main === module) main();
