// Pembantu tes: mengganti tiktok-live-connector dan obs-websocket-js dengan versi palsu, lalu menyalakan server di port acak.
const Module = require("module"), EE = require("events"), fs = require("fs"), os = require("os"), path = require("path");
const WebSocket = require("ws"), { PNG } = require("pngjs");

const WebcastEvent = { CHAT: "chat", MEMBER: "member", GIFT: "gift", ROOM_USER: "roomUser", SOCIAL: "social", LIKE: "like", FOLLOW: "follow", STREAM_END: "streamEnd" };
const ControlEvent = { CONNECTED: "connected", DISCONNECTED: "disconnected", ERROR: "error" };
let lastLive = null;
// Setiap instance koneksi tercatat di lives; liveCtl mengatur perilaku connect() berikutnya (gagal / menggantung) untuk menguji pengawas koneksi.
const lives = [], liveCtl = { fail: [], hang: 0 };
class FakeLive extends EE {
  constructor(user, options) { super(); this.user = user; this.options = options; this.connects = 0; lastLive = this; lives.push(this); }
  async connect() {
    this.connects++;
    if (liveCtl.hang > 0) { liveCtl.hang--; return new Promise(() => {}); }
    if (liveCtl.fail.length) { const f = liveCtl.fail.shift(); throw Object.assign(new Error(f.message), { name: f.name || "Error" }); }
    this.emit("connected", { roomId: "1" });
  }
  async disconnect() { this.disconnected = true; }
}

const obsFake = { hud: true, scene: "Portrait HUD", sceneCalls: [], connects: [], regions: null, scenes: ["Portrait HUD", "Lobby", "Gameplay", "BRB"], failShot: false };
function makeShot() {
  const p = new PNG({ width: 480, height: 270 }); p.data.fill(20); for (let i = 3; i < p.data.length; i += 4) p.data[i] = 255;
  if (obsFake.hud && obsFake.regions) for (const [x0, y0, x1, y1] of obsFake.regions)
    for (let y = Math.floor(y0 * 270); y < y1 * 270; y++) for (let x = Math.floor(x0 * 480); x < x1 * 480; x++) if ((x + y) % 12 < 6) { const i = (y * 480 + x) * 4; p.data[i] = p.data[i + 1] = p.data[i + 2] = 240; }
  return "data:image/png;base64," + PNG.sync.write(p).toString("base64");
}
class FakeObs extends EE {
  async connect(url, password) { obsFake.connects.push({ url, password }); } async disconnect() {}
  async call(m, a) {
    if (m === "GetSourceScreenshot") { if (obsFake.failShot) throw new Error("No source was found"); return { imageData: makeShot() }; }
    if (m === "GetSceneList") return { scenes: obsFake.scenes.map(sceneName => ({ sceneName })) };
    if (m === "GetCurrentProgramScene") return { currentProgramSceneName: obsFake.scene };
    if (m === "SetCurrentProgramScene") { obsFake.scene = a.sceneName; obsFake.sceneCalls.push(a.sceneName); }
  }
}
const orig = Module._load;
Module._load = function (r, ...a) {
  if (r === "tiktok-live-connector") return { TikTokLiveConnection: FakeLive, WebcastEvent, ControlEvent };
  if (r === "obs-websocket-js") return { OBSWebSocket: FakeObs };
  return orig.call(this, r, ...a);
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(15); } return false; }

const running = new Set();
require("node:test").after(async () => { for (const a of [...running]) { try { await a.close(); } catch (e) {} } });   // tutup server walau tes gagal
async function boot(opts = {}) {
  const { createApp } = require("../src/server");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "livedeck-"));
  const app = createApp({ port: 0, dataDir, username: "tester", ...opts, env: { CALIBRATE_DELAY_MS: 0, COMMAND_COOLDOWN_MS: 0, HUD_INTERVAL_MS: 40, PROFILE: "the-finals", ...(opts.env || {}) } });
  const { port } = await app.start();
  obsFake.regions = [app.obsHud && require("../src/config").loadProfiles().get("the-finals").hud.left, require("../src/config").loadProfiles().get("the-finals").hud.right];
  const handle = { app, port, dataDir, live: () => lastLive, async close() { running.delete(handle); await app.close(); } };
  running.add(handle); return handle;
}

// klien WebSocket yang mengumpulkan pesan
async function client(port, wsOpts = {}) {
  const ws = new WebSocket("ws://127.0.0.1:" + port, wsOpts), c = { ws, state: null, alerts: [], toasts: [], toastRaw: [], huds: [], raw: [] };
  ws.on("message", raw => { c.raw.push(String(raw)); const m = JSON.parse(raw); if (m.t === "toast") c.toastRaw.push(m); if (m.t === "state") c.state = m.s; else if (m.t === "alert") c.alerts.push(m); else if (m.t === "toast") c.toasts.push(m.text); else if (m.t === "hud") c.huds.push(m); });
  c.send = o => ws.send(JSON.stringify(o)); c.close = () => ws.terminate();
  await new Promise((res, rej) => { ws.once("open", res); ws.once("error", rej); ws.once("unexpected-response", (rq, rs) => rej(Object.assign(new Error("HTTP " + rs.statusCode), { status: rs.statusCode }))); });
  await until(() => c.state);
  return c;
}
const user = (id, nickname, extra = {}) => ({ id, nickname, ...extra });
const avatar = n => ({ avatarThumb: { urlList: ["https://x/a" + n + ".heic", "https://x/a" + n + ".jpeg"] } });
module.exports = { boot, client, sleep, until, user, avatar, obsFake, WebcastEvent, ControlEvent, lives, liveCtl };
