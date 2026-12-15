// Koneksi TikTok/OBS dari sisi server: pengawas (macet/putus/belum live), pengaturan lewat GUI, penyimpanan, dan kerahasiaan.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const { boot, client, until, sleep, user, avatar, obsFake, lives, liveCtl } = require("./helpers");

const FAST = { staleMs: 300, tickMs: 30, retryMs: 60, staleRetryMs: 30, maxBackoffMs: 300, connectTimeoutMs: 200 };
const QUIET = { ...FAST, staleMs: 60000 };   // tes yang bukan tentang kemacetan: pengawas tidak boleh ikut campur
const chat = (id, n, text) => ({ user: user(id, n, avatar(1)), comment: text });
const connected = c => c.state && c.state.link && c.state.link.state === "connected" && c.state.conn.tiktok === true;
const save = (c, v) => c.send({ cmd: "saveConnection", c: v });

test("SOKET MACET end-to-end: server membuat koneksi baru sendiri, event baru masuk ke overlay, event koneksi lama diabaikan", async () => {
  const t = await boot({ link: FAST, pingMs: 1e9 }), c = await client(t.port), base = lives.length, first = t.live();
  assert.ok(await until(() => connected(c)), "awalnya tersambung");
  first.emit("chat", chat("a", "Rina", "pesan-awal")); assert.ok(await until(() => c.raw.some(r => r.includes("pesan-awal"))));
  assert.ok(await until(() => lives.length === base + 1, 4000), "pengawas harus membuat instance baru saat tak ada data");
  assert.ok(await until(() => connected(c) && c.state.link.reconnects >= 1, 3000), "tersambung lagi dan tercatat");
  assert.notEqual(t.live(), first); assert.ok(first.disconnected);
  t.live().emit("chat", chat("b", "Joko", "pesan-baru")); first.emit("chat", chat("c", "Lama", "pesan-lama"));
  assert.ok(await until(() => c.raw.some(r => r.includes("pesan-baru"))), "event instance baru sampai ke overlay");
  await sleep(100); assert.ok(!c.raw.some(r => r.includes("pesan-lama")), "event instance lama tidak boleh ikut");
  c.close(); await t.close();
});

test("data yang rutin masuk menjaga koneksi tetap satu instance", async () => {
  const t = await boot({ link: FAST, pingMs: 1e9 }), c = await client(t.port), base = lives.length;
  await until(() => connected(c)); const t0 = Date.now();
  while (Date.now() - t0 < 1000) { t.live().emit("roomUser", { viewerCount: 5 }); await sleep(60); }
  assert.equal(lives.length, base, "tidak ada sambung ulang selama data mengalir"); c.close(); await t.close();
});

test("event 'disconnected' → status turun lalu tersambung lagi otomatis", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port), base = lives.length;
  await until(() => connected(c)); t.live().emit("disconnected", { code: 1006, reason: "abnormal" });
  assert.ok(await until(() => lives.length === base + 1 && connected(c), 3000)); c.close(); await t.close();
});

test("akun belum LIVE: status 'waiting' (bukan tersambung), lalu tersambung begitu live dimulai", async () => {
  liveCtl.fail.push({ name: "UserOfflineError", message: "The requested user isn't online :(" });
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port);
  assert.ok(await until(() => c.state.link && c.state.link.state === "waiting")); assert.equal(c.state.conn.tiktok, false); assert.equal(c.state.link.lastError, "");
  assert.ok(await until(() => connected(c), 3000)); c.close(); await t.close();
});

test("tombol 'Sambungkan ulang' membuat koneksi baru", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port), base = lives.length;
  await until(() => connected(c)); c.send({ cmd: "tiktokReconnect" });
  assert.ok(await until(() => lives.length === base + 1 && connected(c), 3000)); c.close(); await t.close();
});

test("saveConnection: username, OBS, sumber game, API key tersimpan, diterapkan langsung, dan RAHASIA tidak pernah dikirim ke browser", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port), base = lives.length, nObs = obsFake.connects.length;
  await until(() => connected(c));
  save(c, { tiktokUser: "@streamer_id", obsUrl: "ws://192.168.1.5:4455", obsPassword: "SeCrEt-pass-123", obsGameSource: "Game X", signApiKey: "KEY_abc.123", obsExe: "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe" });
  assert.ok(await until(() => lives.length === base + 1), "akun baru → koneksi baru");
  assert.equal(lives.at(-1).user, "streamer_id"); assert.equal(lives.at(-1).options.signApiKey, "KEY_abc.123");
  assert.ok(await until(() => obsFake.connects.slice(nObs).some(x => x.password === "SeCrEt-pass-123" && x.url === "ws://192.168.1.5:4455")), "OBS tersambung ulang dengan nilai baru");
  assert.ok(await until(() => c.state.connCfg.hasObsPassword === true && connected(c)));
  assert.deepEqual(c.state.connCfg, { tiktokUser: "streamer_id", obsUrl: "ws://192.168.1.5:4455", obsGameSource: "Game X", obsExe: "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe", hasObsPassword: true, hasSignKey: true, needsSetup: false });
  const f = path.join(t.dataDir, "connection.json"), j = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(j.tiktokUser, "streamer_id"); assert.equal(j.obsPassword, "SeCrEt-pass-123");
  if (process.platform !== "win32") assert.equal(fs.statSync(f).mode & 0o777, 0o600, "berisi rahasia: hanya pemilik");
  assert.ok(!fs.readdirSync(t.dataDir).some(n => n.endsWith(".tmp")), "tulis atomik tidak meninggalkan file sementara");
  const c2 = await client(t.port); await sleep(100);
  for (const cl of [c, c2]) for (const secret of ["SeCrEt-pass-123", "KEY_abc.123"]) assert.ok(!cl.raw.some(r => r.includes(secret)), "rahasia bocor ke browser: " + secret);
  c2.close(); c.close(); await t.close();
});

test("saveConnection menolak masukan tidak valid dan tidak mengubah apa pun", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port), base = lives.length; await until(() => connected(c));
  const bad = [{ tiktokUser: "a" }, { tiktokUser: "x".repeat(25) }, { tiktokUser: "bad name" }, { tiktokUser: "bad!" }, { tiktokUser: "https://tiktok.com/@x" },
    { obsUrl: "http://x" }, { obsUrl: "ws://" }, { obsUrl: "javascript:alert(1)" }, { obsExe: "obs64.exe" }, { obsExe: "C:\\x\u0000.exe" }, { obsPassword: "a\nb" }, { obsPassword: "x".repeat(129) }, { signApiKey: "ada spasi" }, { obsGameSource: "a\u0000b" }];
  for (const v of bad) { const n = c.toastRaw.length; save(c, v); assert.ok(await until(() => c.toastRaw.length > n), "harus ada pesan galat untuk " + JSON.stringify(v)); }
  await sleep(150); assert.equal(lives.length, base, "tidak ada sambung ulang"); assert.ok(!fs.existsSync(path.join(t.dataDir, "connection.json")), "tidak ada yang tersimpan");
  assert.equal(c.state.connCfg.tiktokUser, "tester"); c.close(); await t.close();
});

test("password/API key: null = jangan diubah, string kosong = hapus; OBS tidak disambung ulang jika OBS tak berubah", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port); await until(() => connected(c));
  save(c, { obsPassword: "pw1", signApiKey: "k1" }); assert.ok(await until(() => c.state.connCfg.hasObsPassword && c.state.connCfg.hasSignKey));
  const n = obsFake.connects.length; save(c, { tiktokUser: "orang_lain", obsPassword: null, signApiKey: null });
  assert.ok(await until(() => c.state.connCfg.tiktokUser === "orang_lain")); await sleep(150);
  assert.ok(c.state.connCfg.hasObsPassword && c.state.connCfg.hasSignKey, "null = tetap"); assert.equal(obsFake.connects.length, n, "OBS tidak berubah → tidak disambung ulang");
  save(c, { obsPassword: "", signApiKey: "" }); assert.ok(await until(() => !c.state.connCfg.hasObsPassword && !c.state.connCfg.hasSignKey));
  assert.ok(await until(() => obsFake.connects.length === n + 1), "OBS disambung ulang tepat sekali"); assert.equal(obsFake.connects.at(-1).password, undefined);
  c.close(); await t.close();
});

test("belum ada username: server tetap jalan (tidak keluar), menampilkan 'needsSetup', lalu menyambung setelah diisi dari GUI", async () => {
  const base = lives.length, t = await boot({ link: QUIET, pingMs: 1e9, username: "" }), c = await client(t.port);
  assert.equal(c.state.conn.needsSetup, true); assert.equal(c.state.connCfg.needsSetup, true); assert.equal(c.state.link.state, "off"); assert.equal(lives[base].connects, 0, "belum menyambung ke mana pun");
  save(c, { tiktokUser: "baru_isi" }); assert.ok(await until(() => connected(c) && c.state.conn.needsSetup === false, 3000));
  assert.equal(lives.at(-1).user, "baru_isi"); assert.equal(c.state.connCfg.needsSetup, false);
  save(c, { tiktokUser: "" }); assert.ok(await until(() => c.state.link.state === "off" && c.state.conn.needsSetup === true && c.state.conn.tiktok === false), "dikosongkan → berhenti");
  c.close(); await t.close();
});

test("pengaturan GUI bertahan setelah restart dan mengalahkan username/.env", async () => {
  const t1 = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t1.port); await until(() => connected(c));
  save(c, { tiktokUser: "dari_gui", obsPassword: "pw-gui" }); await until(() => c.state.connCfg.tiktokUser === "dari_gui"); c.close(); await t1.close();
  const n = obsFake.connects.length, t2 = await boot({ link: QUIET, pingMs: 1e9, dataDir: t1.dataDir, username: "dari_opsi", env: { OBS_PASSWORD: "pw-env" } });
  assert.equal(lives.at(-1).user, "dari_gui", "GUI mengalahkan argumen/.env"); assert.ok(await until(() => obsFake.connects.slice(n).some(x => x.password === "pw-gui")), "password GUI mengalahkan .env");
  await t2.close();
  const t3 = await boot({ link: QUIET, pingMs: 1e9, env: { OBS_PASSWORD: "pw-env" } }); assert.ok(await until(() => obsFake.connects.some(x => x.password === "pw-env")), ".env tetap dipakai bila GUI kosong"); await t3.close();
});

test("file connection.json yang rusak/diedit tangan tidak membuat server gagal start", async () => {
  const fsx = require("fs"), os = require("os"), dir = fsx.mkdtempSync(path.join(os.tmpdir(), "livedeck-bad-"));
  fsx.writeFileSync(path.join(dir, "connection.json"), '{"tiktokUser":"bad name!!","obsUrl":123,"obsPassword":{"x":1}}');
  const t = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); assert.equal(lives.at(-1).user, "tester", "kolom rusak diabaikan, kembali ke cadangan");
  fsx.writeFileSync(path.join(dir, "connection.json"), "bukan json"); const t2 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); await t.close(); await t2.close();
});

test("mode tes (tanpa TikTok): menyimpan pengaturan tidak memulai koneksi TikTok", async () => {
  const base = lives.length, t = await boot({ noTikTok: true, pingMs: 1e9 }), c = await client(t.port);
  save(c, { tiktokUser: "orang" }); assert.ok(await until(() => c.state.connCfg.tiktokUser === "orang")); await sleep(150);
  assert.equal(lives.length, base + 1); assert.equal(lives.at(-1).connects, 0); assert.ok(fs.existsSync(path.join(t.dataDir, "connection.json")));
  c.close(); await t.close();
});

test("detak (ping) dikirim berkala ke klien agar overlay/GUI bisa mendeteksi koneksi yang mati", async () => {
  const t = await boot({ link: QUIET, pingMs: 60 }), c = await client(t.port);
  assert.ok(await until(() => c.raw.filter(r => r.includes('"t":"ping"')).length >= 3, 2000), "ada detak berulang");
  assert.ok(await until(() => c.raw.filter(r => r.includes('"t":"state"')).length >= 2, 6000), "snapshot status disegarkan berkala walau sepi event");
  c.close(); await t.close();
});

test("log.txt: pesan yang sama berturut-turut diringkas (dicatat sekali + jumlah pengulangan)", () => {
  const { execFileSync } = require("child_process"), os = require("os"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "livedeck-log-"));
  const code = `require(${JSON.stringify(path.join(__dirname, "..", "src", "logger.js"))}).installLogger(${JSON.stringify(dir)});
    for (let i = 0; i < 500; i++) console.error("peringatan yang sama terus"); console.log("selesai");`;
  execFileSync(process.execPath, ["-e", code], { stdio: "pipe" });
  const log = fs.readFileSync(path.join(dir, "log.txt"), "utf8");
  assert.equal((log.match(/peringatan yang sama terus/g) || []).length, 1, "500 pesan sama dicatat sekali");
  assert.match(log, /diulang 499/); assert.match(log, /selesai/);
});

test("log.txt: dirotasi SELAMA berjalan (live berjam-jam), file aktif tetap kecil", () => {
  const { execFileSync } = require("child_process"), os = require("os"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "livedeck-log-"));
  const code = `require(${JSON.stringify(path.join(__dirname, "..", "src", "logger.js"))}).installLogger(${JSON.stringify(dir)}, { maxBytes: 3000, checkEvery: 5 });
    for (let i = 0; i < 300; i++) console.log("baris unik nomor " + i + " " + "x".repeat(30)); console.log("selesai");`;
  execFileSync(process.execPath, ["-e", code], { stdio: "pipe" });
  assert.ok(fs.existsSync(path.join(dir, "log.old.txt")), "file lama dirotasi saat melewati batas");
  assert.ok(fs.statSync(path.join(dir, "log.txt")).size < 6000, "log aktif kecil: " + fs.statSync(path.join(dir, "log.txt")).size);
  assert.match(fs.readFileSync(path.join(dir, "log.txt"), "utf8"), /selesai/);
});
