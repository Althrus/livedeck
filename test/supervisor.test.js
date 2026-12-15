// Pengawas proses (scripts/supervisor.js): server yang macet/terblokir/crash dimatikan lalu dijalankan ulang otomatis.
const test = require("node:test"), assert = require("node:assert/strict");
const EE = require("node:events"), http = require("http"), net = require("net"), fs = require("fs"), os = require("os"), path = require("path");
const { spawn } = require("child_process");
const { createSupervisor } = require("../scripts/supervisor");

const sleep = ms => new Promise(r => setTimeout(r, ms)), until = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(10); } return false; };
const FAST = { checkMs: 20, failLimit: 3, graceMs: 40, restartDelayMs: 10, maxCrashes: 3, crashWindowMs: 5000 };

// ---- unit: anak palsu ----
function fake(health) {
  const w = { kids: [], logs: [], ok: true, giveUp: 0 };
  w.sup = createSupervisor({ timing: FAST, log: m => w.logs.push(m), onGiveUp: () => w.giveUp++, health: async () => (typeof health === "function" ? health(w) : w.ok),
    spawnChild: () => { const c = new EE(); c.pid = 1000 + w.kids.length; c.kill = sig => { c.killed = true; c.signal = sig; setImmediate(() => c.emit("exit", null, sig || "SIGTERM")); }; w.kids.push(c); return c; } });
  return w;
}

test("sehat: tidak ada yang dimatikan atau dijalankan ulang", async () => {
  const w = fake(); w.sup.start(); await sleep(400); assert.equal(w.kids.length, 1); assert.equal(w.sup.status().restarts, 0); w.sup.stop();
});
test("masa start (grace): kegagalan sebelum graceMs tidak dihitung", async () => {
  const w = fake(); w.ok = false; w.sup.start(); await sleep(30); assert.equal(w.kids.length, 1); assert.equal(w.kids[0].killed, undefined); w.sup.stop();
});
test("tidak merespons beberapa kali berturut-turut → dimatikan dan dijalankan ulang, dicatat di log", async () => {
  const w = fake(); w.ok = false; w.sup.start();
  assert.ok(await until(() => w.kids.length === 2), "anak baru dijalankan"); assert.ok(w.kids[0].killed, "anak lama dimatikan"); assert.equal(w.kids[0].signal, "SIGKILL", "proses macet dimatikan PAKSA (SIGTERM tak bisa jalan di proses beku)");
  assert.equal(w.sup.status().restarts, 1); assert.ok(w.logs.some(m => /tidak merespons/.test(m)), w.logs.join(" | ")); w.sup.stop();
});
test("gangguan singkat (gagal 2x lalu pulih) tidak memicu restart", async () => {
  let n = 0; const w = fake(() => ++n > 2); w.sup.start(); await sleep(500); assert.equal(w.kids.length, 1); assert.equal(w.sup.status().restarts, 0); w.sup.stop();
});
test("crash → dijalankan ulang dengan jeda; terlalu sering crash → menyerah (tidak membuat badai proses)", async () => {
  const w = fake(); w.sup.start();
  for (let i = 0; i < 3; i++) { assert.ok(await until(() => w.kids.length === i + 1 && !w.kids[i].exited)); w.kids[i].exited = true; w.kids[i].emit("exit", 1, null); await sleep(5); }
  assert.ok(await until(() => w.kids.length === 4)); w.kids[3].emit("exit", 1, null);   // crash ke-4 > maxCrashes(3)
  assert.ok(await until(() => w.giveUp === 1), "menyerah"); const n = w.kids.length; await sleep(300); assert.equal(w.kids.length, n, "tidak ada proses baru setelah menyerah"); assert.ok(w.logs.some(m => /berhenti berulang/.test(m)));
});
test("stop(): anak dimatikan dan tidak dijalankan ulang", async () => {
  const w = fake(); w.sup.start(); await sleep(60); w.sup.stop(); assert.ok(w.kids[0].killed); await sleep(200); assert.equal(w.kids.length, 1);
});

// ---- integrasi: proses sungguhan yang event loop-nya dibekukan ----
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const DUMMY = `const http = require("http"); const port = Number(process.env.PORT);
http.createServer((q, r) => { r.writeHead(200, { "Content-Type": "application/json" }); r.end(JSON.stringify({ ok: true, pid: process.pid })); }).listen(port, "127.0.0.1");
if (process.env.HANG_AFTER_MS) setTimeout(() => { for (;;) {} }, Number(process.env.HANG_AFTER_MS));   // membekukan seluruh event loop selamanya`;
const ask = port => new Promise(res => { const q = http.get({ host: "127.0.0.1", port, path: "/healthz", timeout: 400 }, r => { let b = ""; r.on("data", d => b += d); r.on("end", () => { try { res(JSON.parse(b)); } catch (e) { res(null); } }); }); q.on("timeout", () => { q.destroy(); res(null); }); q.on("error", () => res(null)); });
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };

test("SERVER SUNGGUHAN YANG TERBLOKIR: pengawas mendeteksi, mematikan proses beku, dan menjalankan yang baru yang menjawab", async () => {
  const port = await freePort(), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ld-sup-")), "dummy.js"); fs.writeFileSync(file, DUMMY);
  let spawned = 0; const logs = [];
  const sup = createSupervisor({ timing: { checkMs: 100, failLimit: 3, graceMs: 250, restartDelayMs: 50 }, log: m => logs.push(m),
    health: async () => !!(await ask(port)),
    spawnChild: () => { spawned++; return spawn(process.execPath, [file], { stdio: "ignore", env: { ...process.env, PORT: String(port), ...(spawned === 1 ? { HANG_AFTER_MS: "500" } : {}) } }); } });
  sup.start();
  try {
    assert.ok(await until(async () => (await ask(port)) !== null, 3000), "anak pertama menjawab"); const pid1 = (await ask(port)).pid;
    assert.ok(await until(async () => (await ask(port)) === null, 3000), "anak pertama lalu membeku (tidak menjawab lagi)");
    assert.ok(await until(async () => { const a = await ask(port); return a && a.pid !== pid1; }, 8000), "pengawas menjalankan proses baru yang menjawab");
    assert.equal(alive(pid1), false, "proses yang beku benar-benar dimatikan"); assert.equal(sup.status().restarts, 1); assert.ok(logs.some(m => /tidak merespons/.test(m)), logs.join(" | "));
  } finally { sup.stop(); }
});

test("start.js sungguhan: proses server hidup di bawah pengawas; jika proses server mati mendadak, otomatis hidup lagi", async () => {
  const port = await freePort(), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ld-start-")), "dummy.js"); fs.writeFileSync(file, DUMMY);
  const p = spawn(process.execPath, [path.join(__dirname, "..", "scripts", "start.js"), "--no-open"], { stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: String(port), NO_BROWSER: "1", LIVEDECK_SERVER_FILE: file, LIVEDECK_GRACE_MS: "300", LIVEDECK_CHECK_MS: "150", LIVEDECK_FAIL_LIMIT: "3", LIVEDECK_RESTART_MS: "100" } });
  let out = ""; p.stdout.on("data", d => out += d); p.stderr.on("data", d => out += d);
  try {
    assert.ok(await until(async () => (await ask(port)) !== null, 5000), "server menjawab lewat pengawas"); const a = await ask(port);
    assert.notEqual(a.pid, p.pid, "server berjalan sebagai proses anak, terpisah dari pengawas");
    process.kill(a.pid, "SIGKILL");   // crash mendadak
    assert.ok(await until(async () => { const b = await ask(port); return b && b.pid !== a.pid; }, 8000), "dijalankan ulang otomatis"); assert.match(out, /Server berhenti/);
  } finally { p.kill("SIGKILL"); const b = await ask(port); if (b) { try { process.kill(b.pid, "SIGKILL"); } catch (e) {} } }
});
