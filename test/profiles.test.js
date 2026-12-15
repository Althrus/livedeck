const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const { hwText } = require("../src/specs"), cfg = require("../src/config");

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

test("teks spesifikasi dari isian manual: kolom kosong dilewati, tipe RAM menempel pada RAM", () => {
  assert.equal(hwText({ cpu: "a", gpu: "", ram: "64 GB", ramType: "DDR5" }), "a · 64 GB DDR5");
  assert.equal(hwText({ cpu: "", gpu: "", ram: "", ramType: "DDR5" }), "", "tipe RAM tanpa RAM tidak tampil sendirian");
  assert.equal(hwText({ cpu: "Ryzen 7 5800X3D", gpu: "RTX 4070 SUPER", ram: "32 GB", ramType: "" }), "Ryzen 7 5800X3D · RTX 4070 SUPER · 32 GB");
});
