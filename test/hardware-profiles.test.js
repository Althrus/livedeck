const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const hw = require("../src/hardware"), cfg = require("../src/config");

test("nama CPU/GPU dirapikan", () => {
  assert.equal(hw.cleanCpu("Intel(R) Core(TM) i9-12900K CPU @ 3.20GHz"), "i9-12900K");
  assert.equal(hw.cleanCpu("Core™ i9-12900K"), "i9-12900K");
  assert.equal(hw.cleanCpu("AMD Ryzen 7 5800X 8-Core Processor"), "Ryzen 7 5800X");
  assert.equal(hw.cleanCpu("Intel(R) Core(TM) Ultra 7 155H"), "Core Ultra 7 155H");
  assert.equal(hw.cleanGpu("NVIDIA GeForce RTX 4070 SUPER"), "RTX 4070 SUPER");
  assert.equal(hw.cleanGpu("AMD Radeon RX 7800 XT"), "Radeon RX 7800 XT");
  assert.equal(hw.cleanGpu("Intel(R) UHD Graphics 770"), "UHD Graphics 770");
});
test("GPU terpisah dipilih di atas GPU bawaan prosesor", () => {
  const g = hw.pickGpu([{ vendor: "Intel", model: "UHD Graphics 770", vram: 128 }, { vendor: "NVIDIA", model: "NVIDIA GeForce RTX 4070 SUPER", vram: 12282 }]);
  assert.match(g.model, /4070/);
  assert.equal(hw.pickGpu([]), null);
});
test("teks hardware", () => assert.equal(hw.hwText({ cpu: "a", gpu: "", ram: "64 GB", ramType: "DDR5" }), "a · 64 GB DDR5"));

test("semua profil yang dikirim valid", () => {
  const map = cfg.loadProfiles(); assert.ok(map.has("generic")); assert.ok(map.has("the-finals"));
  for (const p of map.values()) assert.deepEqual(cfg.validateProfile(p), [], p.id);
});
test("profil yang salah ditolak dengan pesan jelas", () => {
  const ok = JSON.parse(fs.readFileSync(path.join(cfg.ROOT, "profiles/the-finals.json"), "utf8"));
  const bad = (patch) => cfg.validateProfile({ ...ok, ...patch });
  assert.ok(bad({ id: "Bad Id" }).length); assert.ok(bad({ name: "" }).length); assert.ok(bad({ obs: {} }).length);
  assert.ok(bad({ hud: { left: [0.5, 0.5, 0.2, 0.9], right: ok.hud.right } }).length, "kiri > kanan");
  assert.ok(bad({ hud: { left: [0, 0, 2, 1], right: ok.hud.right } }).length, "di luar 0..1");
  assert.ok(bad({ theme: { accent: "red" } }).length);
  assert.deepEqual(bad({ hud: null }), []);
});
test("migrasi kalibrasi lama (v3) ke profil the-finals", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "ld-mig-"));
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ goalMax: 12, hudMin: 0.05, calOn: 0.2, calOff: 0.01 }));
  const S = cfg.loadSettings(dir); assert.equal(S.goalMax, 12); assert.deepEqual(S.calib["the-finals"], { min: 0.05, calOn: 0.2, calOff: 0.01 }); assert.equal(S.hudMin, undefined);
});
test(".env dibaca tanpa menimpa variabel yang sudah ada", () => {
  const f = path.join(require("os").tmpdir(), "ld-env-" + Date.now()); fs.writeFileSync(f, '# komentar\nLD_A=1\nLD_B="dua kata"\nLD_C=\n');
  process.env.LD_A = "sudah"; cfg.loadEnvFile(f);
  assert.equal(process.env.LD_A, "sudah"); assert.equal(process.env.LD_B, "dua kata"); assert.equal(process.env.LD_C, "");
});

test("nama CPU format 'Nth Gen' (Windows) dirapikan", () => {
  for (const [raw, want] of [
    ["12th Gen Intel(R) Core(TM) i9-12900K", "i9-12900K"], ["Gen Intel(R) Core(TM) i9-12900K", "i9-12900K"],
    ["13th Gen Intel(R) Core(TM) i7-13700KF", "i7-13700KF"], ["11th Gen Intel(R) Core(TM) i5-11400 @ 2.60GHz", "i5-11400"],
    ["Intel(R) Core(TM) i5-10400F CPU @ 2.90GHz", "i5-10400F"], ["AMD Ryzen 9 7950X3D 16-Core Processor", "Ryzen 9 7950X3D"], ["Intel(R) Core(TM) Ultra 9 185H", "Core Ultra 9 185H"]
  ]) assert.equal(hw.cleanCpu(raw), want, raw);
});
