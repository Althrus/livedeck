// Pengawas koneksi TikTok (src/tiktok-link.js): soket macet, putus, akun belum LIVE, dibatasi (429), connect() menggantung.
const test = require("node:test"), assert = require("node:assert/strict");
const EE = require("node:events");
const { createLink } = require("../src/tiktok-link");

const EV = { DISCONNECTED: "disconnected", ERROR: "error" }, ACT = ["chat", "gift", "like", "roomUser", "decodedData"];
const sleep = ms => new Promise(r => setTimeout(r, ms)), until = async (fn, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(10); } return false; };
const FAST = { staleMs: 150, tickMs: 20, retryMs: 40, rateLimitMs: 160, staleRetryMs: 20, maxBackoffMs: 200, connectTimeoutMs: 100 };

// dunia palsu: tiap create() menghasilkan instance baru; ctl mengatur hasil connect() berikutnya
function world(timing = {}) {
  const w = { lives: [], ctl: { fail: [], hang: 0 }, handled: [], statuses: [], logs: [] };
  w.link = createLink({
    create: t => { const l = new EE(); l.user = t.username; l.key = t.signApiKey; l.connects = 0;
      l.connect = async () => { l.connects++; if (w.ctl.hang > 0) { w.ctl.hang--; return new Promise(() => {}); } if (w.ctl.fail.length) { const f = w.ctl.fail.shift(); throw Object.assign(new Error(f.message), { name: f.name || "Error" }); } l.emit("connected", {}); };
      l.disconnect = async () => { l.disconnected = true; }; w.lives.push(l); return l; },
    attach: l => { l.on("chat", d => w.handled.push({ from: l, d })); },
    events: EV, activityEvents: ACT, onChange: s => w.statuses.push(s.state), log: m => w.logs.push(m), timing: { ...FAST, ...timing },
  });
  return w;
}

test("tersambung: instance dibuat, connect() dipanggil, status 'connected'", async () => {
  const w = world(); w.link.start({ username: "kiki" });
  assert.ok(await until(() => w.link.status().state === "connected"));
  assert.equal(w.lives.length, 1); assert.equal(w.lives[0].user, "kiki"); assert.equal(w.lives[0].connects, 1);
  w.link.stop(); assert.equal(w.link.status().state, "off");
});

test("data yang terus masuk tidak memicu sambung ulang", async () => {
  const w = world(); w.link.start({ username: "a" }); await until(() => w.link.status().state === "connected");
  const l = w.lives[0], t0 = Date.now();
  while (Date.now() - t0 < 600) { l.emit("roomUser", {}); await sleep(40); }   // 4x staleMs, tetapi selalu ada data
  assert.equal(w.lives.length, 1, "tidak boleh ada instance baru"); assert.equal(w.link.status().state, "connected");
  w.link.stop();
});

test("SOKET MACET: tampak tersambung tapi tak ada data → instance lama dibuang, instance baru dibuat dan menerima event", async () => {
  const w = world(); w.link.start({ username: "a" }); await until(() => w.link.status().state === "connected");
  const old = w.lives[0]; old.emit("chat", { n: 1 });                 // satu data, lalu senyap total
  assert.ok(await until(() => w.lives.length === 2, 2000), "pengawas harus membuat instance baru");
  assert.ok(await until(() => w.link.status().state === "connected" && w.link.status().reconnects === 1), "tersambung kembali");
  assert.ok(old.disconnected, "instance lama diputus"); assert.equal(old.listenerCount("chat"), 0, "pendengar lama dilepas (tidak ada event ganda)");
  const fresh = w.lives[1]; fresh.emit("chat", { n: 2 }); old.emit("chat", { n: 3 });
  assert.deepEqual(w.handled.map(h => h.d.n), [1, 2], "event dari instance baru diterima, dari yang lama diabaikan");
  assert.ok(w.logs.some(m => /tidak ada data/i.test(m)), "tercatat di log");
  w.link.stop();
});

test("macet berulang: jeda sambung ulang membesar (tidak membanjiri server TikTok)", async () => {
  const w = world({ staleMs: 60, staleRetryMs: 20, maxBackoffMs: 400 }); w.link.start({ username: "a" });
  const gaps = []; let last = Date.now(), n = 1;
  while (gaps.length < 4 && Date.now() - last < 3000) { if (w.lives.length > n) { gaps.push(Date.now() - last); last = Date.now(); n = w.lives.length; } await sleep(5); }
  assert.ok(gaps.length >= 3, "dibuat beberapa instance: " + gaps);
  assert.ok(gaps[gaps.length - 1] > gaps[0], "jeda akhir lebih panjang dari awal: " + gaps.join(","));
  w.link.stop();
});

test("event 'disconnected' dari TikTok → sambung ulang otomatis", async () => {
  const w = world(); w.link.start({ username: "a" }); await until(() => w.link.status().state === "connected");
  w.lives[0].emit("disconnected", { code: 1006, reason: "abnormal" });
  assert.ok(await until(() => w.lives.length === 2 && w.link.status().state === "connected", 2000));
  assert.ok(w.logs.some(m => /terputus.*1006/.test(m)), w.logs.join(" | "));
  w.link.stop();
});

test("akun belum LIVE: menunggu dan mencoba lagi sampai berhasil (bukan error)", async () => {
  const w = world(); w.ctl.fail.push({ name: "UserOfflineError", message: "The requested user isn't online :(" }, { name: "UserOfflineError", message: "The requested user isn't online :(" });
  w.link.start({ username: "a" });
  assert.ok(await until(() => w.link.status().state === "waiting")); assert.equal(w.link.status().lastError, "", "'belum live' bukan galat");
  assert.ok(await until(() => w.link.status().state === "connected", 3000)); assert.equal(w.lives.length, 3);
  assert.ok(w.logs.some(m => /belum LIVE/.test(m)));
  w.link.stop();
});

test("dibatasi server (HTTP 429): menunggu lebih lama dan memberi petunjuk Sign API key", async () => {
  const w = world(); w.ctl.fail.push({ name: "SignatureRateLimitError", message: "Too many requests (429)" });
  const t0 = Date.now(); w.link.start({ username: "a" });
  assert.ok(await until(() => w.link.status().state === "waiting")); assert.ok(w.link.status().retryInMs >= 100, "jeda panjang: " + w.link.status().retryInMs);
  assert.ok(await until(() => w.link.status().state === "connected", 3000)); assert.ok(Date.now() - t0 >= 150);
  assert.ok(w.logs.some(m => /429/.test(m) && /Sign API key/.test(m)));
  w.link.stop();
});

test("connect() yang menggantung dianggap gagal lalu dicoba lagi dengan instance baru", async () => {
  const w = world(); w.ctl.hang = 1; w.link.start({ username: "a" });
  assert.ok(await until(() => w.link.status().state === "connected", 3000)); assert.equal(w.lives.length, 2);
  assert.ok(w.lives[0].disconnected, "instance yang menggantung dibuang");
  w.link.stop();
});

test("galat umum: dicoba lagi dengan jeda bertahap", async () => {
  const w = world(); w.ctl.fail.push({ message: "boom 1" }, { message: "boom 2" }, { message: "boom 3" });
  const delays = []; const orig = w.link.status; let prev = "";
  w.link.start({ username: "a" });
  const t0 = Date.now(); while (w.link.status().state !== "connected" && Date.now() - t0 < 4000) { const s = w.link.status(); if (s.state === "waiting" && s.retryInMs && String(s.nextRetryAt) !== prev) { prev = String(s.nextRetryAt); delays.push(s.retryInMs); } await sleep(2); }
  assert.equal(w.link.status().state, "connected"); assert.ok(delays.length >= 3, delays.join(","));
  assert.ok(delays[2] >= delays[0], "jeda tidak mengecil: " + delays.join(",")); void orig;
  assert.ok(w.logs.some(m => /boom 1/.test(m)));
  w.link.stop();
});

test("ganti akun: instance baru untuk akun baru; target yang sama tidak menyambung ulang", async () => {
  const w = world(); w.link.start({ username: "lama" }); await until(() => w.link.status().state === "connected");
  assert.equal(w.link.setTarget({ username: "lama", signApiKey: "" }), false); assert.equal(w.lives.length, 1);
  assert.equal(w.link.setTarget({ username: "baru", signApiKey: "k1" }), true);
  assert.ok(await until(() => w.lives.length === 2 && w.link.status().state === "connected"));
  assert.equal(w.lives[1].user, "baru"); assert.equal(w.lives[1].key, "k1"); assert.ok(w.lives[0].disconnected);
  w.link.stop();
});

test("tanpa username: tidak menyambung (status 'off'), lalu menyambung setelah diisi", async () => {
  const w = world(); w.link.start({ username: "" }); await sleep(100);
  assert.equal(w.link.status().state, "off"); assert.equal(w.lives.length, 0);
  w.link.setTarget({ username: "baru" }); assert.ok(await until(() => w.link.status().state === "connected")); assert.equal(w.lives[0].user, "baru");
  w.link.stop();
});

test("reconnect() manual menyambung ulang segera dan mereset jeda", async () => {
  const w = world(); w.link.start({ username: "a" }); await until(() => w.link.status().state === "connected");
  assert.equal(w.link.reconnect(), true); assert.ok(await until(() => w.lives.length === 2 && w.link.status().state === "connected"));
  assert.equal(w.link.status().attempt, 0); w.link.stop();
});

test("stop(): semua timer berhenti dan tidak ada sambungan baru", async () => {
  const w = world(); w.link.start({ username: "a" }); await until(() => w.link.status().state === "connected");
  w.link.stop(); const n = w.lives.length; await sleep(500);
  assert.equal(w.lives.length, n); assert.equal(w.link.status().state, "off"); assert.equal(w.link.running, false);
});

test("instance yang disiapkan (prepare) dipakai sekali untuk start, dibangun ulang jika akunnya berubah", async () => {
  const w = world(); const pre = w.link.prepare({ username: "x" }); assert.equal(w.lives.length, 1);
  w.link.start({ username: "x" }); await until(() => w.link.status().state === "connected"); assert.equal(w.lives.length, 1); assert.equal(pre.connects, 1); w.link.stop();
  const w2 = world(); w2.link.prepare({ username: "x" }); w2.link.start({ username: "y" }); await until(() => w2.link.status().state === "connected");
  assert.equal(w2.lives.length, 2); assert.equal(w2.lives[1].user, "y"); w2.link.stop();
});

test("tahan lama: setelah banyak siklus macet+sambung ulang tidak ada pendengar atau timer yang tertinggal", async () => {
  const w = world({ staleMs: 50, staleRetryMs: 5, maxBackoffMs: 20, tickMs: 10 });
  const timers = () => process.getActiveResourcesInfo().filter(x => x === "Timeout").length, base = timers();
  w.link.start({ username: "a" });
  assert.ok(await until(() => w.lives.length >= 8, 6000), "banyak siklus: " + w.lives.length);
  w.link.stop(); await sleep(50);
  const active = w.lives.filter(l => l.eventNames().some(e => e !== "error")).length;
  assert.equal(active, 0, "tidak ada instance lama yang masih punya pendengar (selain error kosong)");
  assert.ok(w.lives.slice(0, -1).every(l => l.disconnected), "semua instance lama diputus");
  assert.ok(timers() <= base, "timer bersih setelah stop: " + base + " -> " + timers());
});
