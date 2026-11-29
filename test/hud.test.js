const test = require("node:test"), assert = require("node:assert/strict");
const { boot, client, sleep, until, obsFake } = require("./helpers");

const stored = c => c.state.hudCal;
async function calibrate(c, mode, hudVisible) {
  obsFake.hud = hudVisible; const n = c.toasts.length;
  c.send({ cmd: "calibrate", mode }); await until(() => c.toasts.length > n + 1 || (c.toasts.length > n && !/dimulai/.test(c.toasts[n])), 4000); await sleep(60);
  return c.toasts.slice(n).filter(x => !/dimulai dalam/.test(x)).join(" | ");
}

test("kalibrasi: urutan benar menghasilkan ambang di antara match dan lobby", async () => {
  const t = await boot(), c = await client(t.port);
  const m1 = await calibrate(c, "match", true); assert.match(m1, /Match \d/);
  const m2 = await calibrate(c, "lobby", false); assert.match(m2, /Kalibrasi selesai/);
  const h = stored(c); assert.ok(h.calOn > 0.3); assert.equal(h.calOff, 0); assert.ok(h.min > h.calOff && h.min < h.calOn);
  c.send({ cmd: "calibReset" }); await until(() => stored(c).calOn == null); assert.equal(stored(c).min, 0.025);
  c.close(); await t.close();
});

test("kalibrasi: nilai salah ditolak/dibuang dan tidak memblokir kalibrasi berikutnya", async () => {
  const t = await boot(), c = await client(t.port);
  await calibrate(c, "lobby", true);                                        // salah: HUD masih terlihat
  const bad = stored(c); assert.ok(bad.calOff > 0.3, "nilai lobby salah sempat tersimpan sendirian");
  const fix = await calibrate(c, "match", true);                           // match benar → nilai lobby lama yang salah dibuang
  assert.match(fix, /tampak salah dan dihapus/); assert.equal(stored(c).calOff, null); assert.ok(stored(c).calOn > 0.3);
  await calibrate(c, "lobby", false); assert.equal(stored(c).calOff, 0);
  const keep = stored(c).min;
  const rej1 = await calibrate(c, "match", false);                          // match ditekan saat di lobby → ditolak
  assert.match(rej1, /hampir tidak terdeteksi/); assert.equal(stored(c).min, keep);
  const rej2 = await calibrate(c, "lobby", true);                           // lobby ditekan saat HUD terlihat → ditolak
  assert.match(rej2, /HUD masih terlihat/); assert.equal(stored(c).min, keep); assert.equal(stored(c).calOff, 0);
  c.close(); await t.close();
});

test("pindah scene otomatis mengikuti HUD, tidak macet, dan tidak mengganggu scene lain", async () => {
  obsFake.scene = "Portrait HUD"; obsFake.sceneCalls.length = 0; obsFake.hud = true;
  const t = await boot(), c = await client(t.port);
  for (const [hud, want] of [[false, "Lobby"], [true, "Portrait HUD"], [false, "Lobby"], [true, "Portrait HUD"]]) {
    obsFake.hud = hud; assert.ok(await until(() => obsFake.scene === want, 3000), "harus pindah ke " + want);
  }
  obsFake.scene = "BRB"; obsFake.hud = false; await sleep(400); assert.equal(obsFake.scene, "BRB", "scene manual tidak diganggu");
  obsFake.scene = "Lobby"; obsFake.hud = true; assert.ok(await until(() => obsFake.scene === "Portrait HUD", 3000), "dinilai ulang saat kembali ke scene kita");
  assert.ok(c.huds.length > 3); assert.equal(c.huds.at(-1).scene.length > 0, true);
  c.close(); await t.close();
});

test("profil tanpa HUD: tidak ada pindah scene dan kalibrasi ditolak", async () => {
  obsFake.scene = "Gameplay"; obsFake.sceneCalls.length = 0; obsFake.hud = false;
  const t = await boot({ env: { PROFILE: "generic" } }), c = await client(t.port);
  assert.equal(c.state.profile.id, "generic"); assert.equal(c.state.hudCal.enabled, false);
  await sleep(300); assert.equal(obsFake.sceneCalls.length, 0);
  c.send({ cmd: "calibrate", mode: "match" }); await until(() => c.toasts.length); assert.match(c.toasts[0], /tidak memakai deteksi HUD/);
  c.close(); await t.close();
});

test("panel diberi tahu jika scene belum ada di OBS atau sumber game salah", async () => {
  obsFake.scene = "Portrait HUD"; obsFake.hud = true; obsFake.failShot = false; const keep = obsFake.scenes.slice();
  obsFake.scenes = ["Portrait HUD"];                                           // scene "Lobby" belum dibuat
  const t = await boot(), c = await client(t.port);
  assert.ok(await until(() => c.huds.some(h => h.missing && h.missing.includes("Lobby")), 3000), "melaporkan scene Lobby tidak ada");
  assert.deepEqual(c.huds.at(-1).missing, ["Lobby"]);
  obsFake.scenes = keep; obsFake.failShot = true;                              // sumber game tidak ditemukan
  assert.ok(await until(() => c.huds.some(h => h.error && /THE FINALS/.test(h.error)), 3000), "melaporkan nama sumber game salah");
  obsFake.failShot = false;
  assert.ok(await until(() => c.huds.at(-1).hud !== undefined && !c.huds.at(-1).error, 3000), "pulih saat sumber kembali");
  c.close(); await t.close();
});
