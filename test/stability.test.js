// Kestabilan di live yang panjang dan ramai: biaya per event tetap kecil, siaran digabung, klien lambat tidak menumpuk memori,
// kesehatan terpantau, sesi pulih setelah restart.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), http = require("http");
const { boot, client, until, sleep, user, avatar } = require("./helpers");

const QUIET = { staleMs: 1e9 };   // pengawas koneksi TikTok tidak boleh ikut campur
const like = (id, n, count, total) => ({ user: user(id, n, avatar(1)), count, total });
const gift = (id, n, count, d) => ({ user: user(id, n, avatar(1)), repeatCount: count, repeatEnd: 1, gift: { name: "Rose", diamondCount: d, type: 2 } });
const get = (port, p) => new Promise((res, rej) => http.get({ host: "127.0.0.1", port, path: p }, r => { let b = ""; r.on("data", d => b += d); r.on("end", () => res({ status: r.statusCode, body: b })); }).on("error", rej));
const prng = seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

test("daftar teratas (like & gift) selalu sama dengan hasil pengurutan penuh, termasuk urutan saat seri", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), rnd = prng(7), likes = new Map(), coins = new Map();   // Map menjaga urutan pertama muncul
  const check = () => {
    const exp = (m, k) => [...m.values()].sort((a, b) => b[k] - a[k]).slice(0, 5);
    assert.deepEqual(t.app.state.topLikes.map(e => [e.name, e.likes]), exp(likes, "likes").map(e => [e.name, e.likes]), "like");
    assert.deepEqual(t.app.state.top.map(e => [e.name, e.coins]), exp(coins, "coins").map(e => [e.name, e.coins]), "gift");
  };
  for (let i = 0; i < 4000; i++) {
    const id = "u" + Math.floor(rnd() * 120), name = "U" + id.slice(1), c = 1 + Math.floor(rnd() * 3);
    if (rnd() < 0.7) { const e = likes.get(id) || { name, likes: 0 }; e.likes += c; likes.set(id, e); t.live().emit("like", like(id, name, c, 0)); }
    else { const d = 1 + Math.floor(rnd() * 4), e = coins.get(id) || { name, coins: 0 }; e.coins += c * d; coins.set(id, e); t.live().emit("gift", gift(id, name, c, d)); }
    if (i % 400 === 399) check();
  }
  check(); await t.close();
});

test("biaya per event TIDAK lagi membengkak mengikuti jumlah penonton (dulu naik ±20x dari 1.000 ke 50.000 penonton)", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), live = () => t.live(), ms = () => Number(process.hrtime.bigint()) / 1e6;
  let uid = 0; const cost = async target => {
    while (uid < target) { uid++; live().emit("like", like("u" + uid, "P" + uid, 1, uid)); }
    for (let i = 0; i < 300; i++) live().emit("like", like("u" + (1 + (i * 7919) % target), "x", 1, uid));   // pemanasan
    const t0 = ms(); for (let i = 0; i < 1500; i++) live().emit("like", like("u" + (1 + (i * 7919) % target), "x", 1, uid)); return (ms() - t0) / 1500;
  };
  const small = await cost(1000), big = await cost(30000);
  assert.ok(big < small * 4 + 0.05, "biaya per event: " + small.toFixed(3) + " ms (1.000 penonton) → " + big.toFixed(3) + " ms (30.000 penonton)");
  await t.close();
});

test("siaran digabung: ledakan event menghasilkan sedikit snapshot, tetapi hasil akhirnya benar dan tidak ada penundaan berarti", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port); await sleep(100);
  const n0 = c.raw.filter(r => r.includes('"t":"state"')).length, t0 = Date.now();
  for (let i = 0; i < 500; i++) t.live().emit("like", like("u" + i, "P" + i, 2, 2 * (i + 1)));
  assert.ok(await until(() => c.state.likes === 1000, 2000), "snapshot akhir benar: " + c.state.likes);
  const msgs = c.raw.filter(r => r.includes('"t":"state"')).length - n0;
  assert.ok(msgs <= 6, "500 event → " + msgs + " snapshot (bukan 500)"); assert.ok(Date.now() - t0 < 500, "tidak ada penundaan berarti");
  assert.equal(c.state.topLikes.length, 5); c.close(); await t.close();
});

test("klien yang tidak sanggup membaca tidak menumpuk memori server: snapshot dilewati lalu diputus; klien lain tetap lancar", async () => {
  const WebSocket = require("ws");
  const MAXB = 30000, t = await boot({ link: QUIET, pingMs: 1e9, broadcastMs: 0, maxBuf: MAXB, killBuf: 200000, stuckMs: 800 }), good = await client(t.port);
  const stuck = new WebSocket("ws://127.0.0.1:" + t.port); await new Promise(r => stuck.once("open", r)); stuck._socket.pause();   // berhenti membaca (seperti browser OBS yang membeku)
  await until(() => t.app.wss.clients.size === 2, 3000);
  const t0 = Date.now(); let peak = 0, i = 0;
  while (t.app.wss.clients.size === 2 && Date.now() - t0 < 25000) {   // banjiri sampai buffer kernel penuh, lalu tunggu melewati stuckMs
    for (let k = 0; k < 40; k++, i++) t.live().emit("like", like("u" + (i % 50), "P" + (i % 50), 1, i + 1));
    await sleep(1); for (const c of t.app.wss.clients) peak = Math.max(peak, c.bufferedAmount);
  }
  assert.equal(t.app.wss.clients.size, 1, "klien yang macet diputus server setelah melewati batas waktu");
  assert.ok(peak < 200000 + 60000, "memori yang menumpuk untuk klien macet tetap terbatas: puncak " + peak + " byte (batas putus 200000)");
  assert.ok(await until(() => good.state.likes >= i - 5, 3000), "klien sehat tetap menerima pembaruan: " + good.state.likes + " dari " + i);
  stuck.terminate(); good.close(); await t.close();
});

test("/healthz menjawab 'hidup' dengan data kesehatan; /api/log mengembalikan catatan terbaru", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9, logTail: n => ["baris 1", "baris 2", "baris 3"].slice(-n) }), c = await client(t.port);
  const h = await get(t.port, "/healthz"), j = JSON.parse(h.body);
  assert.equal(h.status, 200); assert.equal(j.ok, true); for (const k of ["lagMs", "rssMB", "evRate", "clients", "uptimeS"]) assert.equal(typeof j[k], "number", k);
  assert.ok(await until(() => c.state.health && c.state.health.rssMB > 0), "kesehatan ikut di state untuk GUI");
  const l = await get(t.port, "/api/log?n=2"); assert.equal(l.status, 200); assert.equal(l.body, "baris 2\nbaris 3");
  c.close(); await t.close();
  const t2 = await boot({ link: QUIET, pingMs: 1e9 }); assert.equal((await get(t2.port, "/api/log")).body, "", "tanpa logger: kosong, bukan galat"); await t2.close();
});

test("pemantau kesehatan mendeteksi program yang terblokir (jeda event loop) dan mencatatnya", async () => {
  const logs = [], orig = console.log; console.log = (...a) => { logs.push(a.join(" ")); orig(...a); };
  try {
    const t = await boot({ link: QUIET, pingMs: 1e9 }); await sleep(1200);
    const t0 = Date.now(); while (Date.now() - t0 < 3000) { /* memblokir seluruh program 3 detik, seperti jendela yang dijeda */ }
    assert.ok(await until(() => t.app.state.health.maxLag >= 1500 || logs.some(l => /tidak responsif/.test(l)), 3000), "jeda terdeteksi");
    assert.ok(logs.some(l => /tidak responsif/.test(l)), "tercatat di log: " + logs.slice(-3).join(" | ")); await t.close();
  } finally { console.log = orig; }
});

test("pemulihan sesi: hitungan live dilanjutkan setelah restart bila room sama; direset bila room beda; snapshot basi/rusak diabaikan", async () => {
  const t1 = await boot({ link: QUIET, pingMs: 1e9, sessionMs: 30 }), dir = t1.dataDir;
  t1.live().emit("like", like("a", "Rina", 7, 7)); t1.live().emit("gift", gift("b", "Joko", 3, 5));
  assert.ok(await until(() => fs.existsSync(path.join(dir, "session.json")) && /Joko/.test(fs.readFileSync(path.join(dir, "session.json"), "utf8")), 3000));
  await t1.close();
  const t2 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir });   // room "1" sama (FakeLive)
  assert.equal(t2.app.state.likes, 7); assert.equal(t2.app.state.coins, 15); assert.equal(t2.app.state.top[0].name, "Joko"); assert.equal(t2.app.state.topLikes[0].name, "Rina");
  t2.live().emit("like", like("a", "Rina", 3, 0)); assert.equal(t2.app.state.topLikes[0].likes, 10, "top list berlanjut dari nilai yang dipulihkan"); await t2.close();
  // room berbeda → live baru → direset
  const f = path.join(dir, "session.json"), j = JSON.parse(fs.readFileSync(f, "utf8")); j.roomId = "room-lain"; j.ts = Date.now(); fs.writeFileSync(f, JSON.stringify(j));
  const t3 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); assert.ok(await until(() => t3.app.state.likes === 0 && t3.app.state.top.length === 0, 3000), "room beda → direset"); await t3.close();
  // basi
  j.ts = Date.now() - 16 * 60000; fs.writeFileSync(f, JSON.stringify(j)); const t4 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); assert.equal(t4.app.state.likes, 0, "basi diabaikan"); await t4.close();
  // rusak / isi aneh
  for (const bad of ["bukan json", '{"v":1,"ts":' + Date.now() + ',"state":{"likes":"abc","coins":-5},"gifters":"x"}']) { fs.writeFileSync(f, bad); const t5 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); assert.ok(t5.app.state.likes === 0 && t5.app.state.coins === 0); await t5.close(); }
});

test("session.json tidak memuat rahasia koneksi", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9, sessionMs: 30 }), c = await client(t.port); await sleep(100);
  c.send({ cmd: "saveConnection", c: { tiktokUser: "akun_x", obsPassword: "RAHASIA-OBS-777", signApiKey: "KUNCI-888" } });
  t.live().emit("like", like("a", "Rina", 1, 1)); await sleep(300); await t.close();
  const s = fs.readFileSync(path.join(t.dataDir, "session.json"), "utf8"); assert.ok(!/RAHASIA-OBS-777|KUNCI-888|akun_x/.test(s)); c.close();
});

test("logger mode senyap: tidak menulis ke layar tetapi tetap ke file dan penampung memori", () => {
  const { execFileSync } = require("child_process"), os = require("os"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "livedeck-silent-"));
  const code = `const lg = require(${JSON.stringify(path.join(__dirname, "..", "src", "logger.js"))}).installLogger(${JSON.stringify(dir)});
    console.log("info awal"); lg.setSilent(true); console.log("senyap 1"); console.error("senyap galat"); process.stdout.write("tail=" + JSON.stringify(lg.tail(10).map(x => x.slice(20))));`;
  const out = execFileSync(process.execPath, ["-e", code], { stdio: "pipe" }).toString(), err = ""; void err;
  assert.match(out, /info awal/); assert.ok(!/senyap 1/.test(out.split("tail=")[0]), "tidak ada keluaran layar setelah senyap");
  assert.match(fs.readFileSync(path.join(dir, "log.txt"), "utf8"), /senyap 1[\s\S]*senyap galat/, "tetap tercatat di file");
  assert.match(out, /tail=.*senyap 1.*ERR.*senyap galat/, "dan di penampung memori untuk GUI");
});
