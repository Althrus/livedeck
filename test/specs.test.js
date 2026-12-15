// Spesifikasi PC: diisi MANUAL (tanpa deteksi otomatis). Penjaga: kode server tidak boleh lagi memanggil proses eksternal secara sinkron.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const { boot, client, until, sleep, user } = require("./helpers");

const QUIET = { staleMs: 1e9 }, SRC = path.join(__dirname, "..", "src");

test("PENJAGA: tidak ada library/pembaca hardware otomatis, dan tidak ada panggilan proses SINKRON di src/ (penyebab server membeku)", async () => {
  const deps = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).dependencies;
  assert.ok(!("systeminformation" in deps), "dependensi systeminformation sudah dihapus");
  assert.ok(!fs.readFileSync(path.join(__dirname, "..", "package-lock.json"), "utf8").includes("systeminformation"), "dan dari lockfile");
  for (const f of ["hardware.js", "hardware-client.js", "hardware-worker.js"]) assert.ok(!fs.existsSync(path.join(SRC, f)), f + " sudah dihapus");
  for (const f of fs.readdirSync(SRC).filter(x => x.endsWith(".js"))) {
    const code = fs.readFileSync(path.join(SRC, f), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");   // abaikan komentar
    assert.ok(!/\b(execSync|execFileSync|spawnSync)\b/.test(code), f + ": panggilan proses sinkron memblokir seluruh program");
    assert.ok(!/nvidia-smi|systeminformation/.test(code), f + ": tidak boleh memanggil pembaca hardware");
  }
  const t = await boot({ link: QUIET, pingMs: 1e9 }); await sleep(200);
  assert.ok(!Object.keys(require.cache).some(k => /systeminformation/.test(k)), "library tidak pernah dimuat"); await t.close();
});

test("awalnya kosong: tidak ada spesifikasi, tidak ada data beban sistem, dan !spek memberi tahu belum diisi", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9, env: { COMMAND_COOLDOWN_MS: 0 } }), c = await client(t.port);
  assert.deepEqual(c.state.hw, { cpu: "", gpu: "", ram: "", ramType: "" }); assert.equal(c.state.hwText, ""); assert.equal("sys" in c.state, false, "tidak ada state.sys lagi");
  t.live().emit("chat", { user: user("a", "A"), content: "!spek" }); await until(() => c.alerts.some(a => a.title === "Spek PC"));
  assert.equal(c.alerts.find(a => a.title === "Spek PC").text, "Spesifikasi belum diisi."); c.close(); await t.close();
});

test("isian manual menjadi state.hw/hwText dan balasan !spek; tipe RAM menempel pada RAM", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9, env: { COMMAND_COOLDOWN_MS: 0 } }), c = await client(t.port);
  c.send({ cmd: "saveSettings", s: { cpuName: "Ryzen 7 5800X3D", gpuName: "RTX 4070 SUPER", ramName: "32 GB", ramType: "DDR5 6000 MHz" } });
  assert.ok(await until(() => c.state.hwText === "Ryzen 7 5800X3D · RTX 4070 SUPER · 32 GB DDR5 6000 MHz"), c.state.hwText);
  assert.deepEqual(c.state.hw, { cpu: "Ryzen 7 5800X3D", gpu: "RTX 4070 SUPER", ram: "32 GB", ramType: "DDR5 6000 MHz" });
  t.live().emit("chat", { user: user("a", "A"), content: "!spek" }); await until(() => c.alerts.some(a => a.title === "Spek PC"));
  assert.equal(c.alerts.find(a => a.title === "Spek PC").text, "Ryzen 7 5800X3D · RTX 4070 SUPER · 32 GB DDR5 6000 MHz");
  c.send({ cmd: "saveSettings", s: { specsText: "PC rakitan sendiri" } }); await until(() => c.state.cfg.specsText === "PC rakitan sendiri"); c.alerts.length = 0;
  t.live().emit("chat", { user: user("a", "A"), content: "!spek" }); await until(() => c.alerts.length); assert.equal(c.alerts[0].text, "PC rakitan sendiri", "teks sendiri diutamakan");
  c.send({ cmd: "saveSettings", s: { cpuName: "" } }); assert.ok(await until(() => c.state.hw.cpu === "" && c.state.hwText === "RTX 4070 SUPER · 32 GB DDR5 6000 MHz"), "kolom dikosongkan = dilewati");
  c.close(); await t.close();
});

test("menyimpan spesifikasi tidak menyentuh pengaturan lain, dan sebaliknya (penyimpanan parsial)", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port);
  c.send({ cmd: "saveSettings", s: { goalMax: 777, bossHp: 4321 } }); await until(() => c.state.cfg.goalMax === 777);
  c.send({ cmd: "saveSettings", s: { cpuName: "CPU X", ramName: "16 GB" } }); await until(() => c.state.cfg.cpuName === "CPU X");
  assert.equal(c.state.cfg.goalMax, 777); assert.equal(c.state.cfg.bossHp, 4321, "pengaturan lain utuh");
  c.send({ cmd: "saveSettings", s: { goalMax: 888 } }); await until(() => c.state.cfg.goalMax === 888);
  assert.equal(c.state.cfg.cpuName, "CPU X"); assert.equal(c.state.cfg.ramName, "16 GB", "spesifikasi utuh saat pengaturan lain disimpan"); c.close(); await t.close();
});

test("isian dibersihkan: karakter kontrol → spasi, dipotong 120 karakter, bukan-teks diabaikan, HTML tetap sebagai teks biasa", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port);
  c.send({ cmd: "saveSettings", s: { cpuName: "  CPU\nBaris\u0000Dua\t ", gpuName: "G".repeat(300), ramName: 12345, ramType: { x: 1 }, specsText: "<b>tebal</b> & <script>x</script>" } });
  assert.ok(await until(() => c.state.cfg.cpuName === "CPU Baris Dua"), JSON.stringify(c.state.cfg.cpuName));
  assert.equal(c.state.cfg.gpuName.length, 120); assert.equal(c.state.cfg.ramName, "", "angka diabaikan"); assert.equal(c.state.cfg.ramType, "", "objek diabaikan");
  assert.equal(c.state.cfg.specsText, "<b>tebal</b> & <script>x</script>", "disimpan apa adanya; ditampilkan sebagai teks (textContent), bukan HTML"); c.close(); await t.close();
});

test("spesifikasi bertahan setelah server dimulai ulang", async () => {
  const t1 = await boot({ link: QUIET, pingMs: 1e9 }), dir = t1.dataDir, c = await client(t1.port);
  c.send({ cmd: "saveSettings", s: { cpuName: "CPU Tersimpan", gpuName: "GPU Tersimpan", ramName: "64 GB", ramType: "DDR5" } }); await until(() => c.state.cfg.cpuName === "CPU Tersimpan");
  c.close(); await t1.close();
  const t2 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); assert.equal(t2.app.state.hwText, "CPU Tersimpan · GPU Tersimpan · 64 GB DDR5"); await t2.close();
});
