// Gift beruntun (bentuk data ASLI library), toples yang jujur, dan progres game yang tidak hilang saat restart/sambung ulang.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const { boot, client, until, sleep, user, avatar } = require("./helpers");

const QUIET = { staleMs: 1e9 };
// bentuk asli WebcastGiftMessage dari tiktok-live-connector 2.x: giftDetails.{giftName,giftType,diamondCount}, repeatCount kumulatif, repeatEnd 0 → 1, groupId
const real = (id, name, n, end, o = {}) => ({ user: user(id, name, avatar(1)), groupId: o.group || "g1", giftId: 5655, repeatCount: n, repeatEnd: end, giftDetails: { giftName: o.gift || "Rose", giftType: o.type ?? 1, diamondCount: o.per ?? 1 } });
const feeds = c => c.raw.map(r => JSON.parse(r)).filter(m => m.t === "feed" && m.kind === "gift").map(m => m.item);
const alerts = c => c.raw.map(r => JSON.parse(r)).filter(m => m.t === "alert" && m.kind === "gift");

test("STREAK ASLI: 5 Rose beruntun (bingkai 1..5 lalu akhir) tercatat 5 koin, satu entri feed, satu alert (dulu 20 koin)", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 }), c = await client(t.port);
  for (let n = 1; n <= 5; n++) t.live().emit("gift", real("a", "Rina", n, 0));
  await sleep(100); assert.equal(t.app.state.coins, 0, "bingkai tengah belum dihitung");
  t.live().emit("gift", real("a", "Rina", 5, 1));
  assert.ok(await until(() => t.app.state.coins === 5, 1500), "koin: " + t.app.state.coins); await sleep(100);
  assert.equal(t.app.state.coins, 5); assert.equal(feeds(c).length, 1, "satu entri feed"); assert.equal(feeds(c)[0].count, 5); assert.equal(alerts(c).length, 1, "satu alert");
  assert.equal(t.app.state.top[0].coins, 5); assert.equal(t.app.state.jar.gifts, 5); assert.equal(t.app.state.jar.total, 5);
  c.close(); await t.close();
});

test("dua streak berbeda (penonton/groupId berbeda) yang berselang-seling dihitung masing-masing sekali", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 });
  t.live().emit("gift", real("a", "Rina", 1, 0, { group: "A" })); t.live().emit("gift", real("b", "Joko", 1, 0, { group: "B", per: 10, gift: "Finger" }));
  t.live().emit("gift", real("a", "Rina", 2, 0, { group: "A" })); t.live().emit("gift", real("b", "Joko", 3, 0, { group: "B", per: 10, gift: "Finger" }));
  t.live().emit("gift", real("a", "Rina", 3, 1, { group: "A" })); t.live().emit("gift", real("b", "Joko", 3, 1, { group: "B", per: 10, gift: "Finger" }));
  assert.ok(await until(() => t.app.state.coins === 3 + 30)); assert.equal(t.app.state.top.length, 2); await t.close();
});

test("gift non-streak (giftType bukan 1) dihitung langsung walau repeatEnd=0", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 });
  t.live().emit("gift", real("a", "Rina", 1, 0, { type: 2, per: 1000, gift: "Galaxy" })); assert.ok(await until(() => t.app.state.coins === 1000)); await t.close();
});

test("bingkai akhir tidak pernah datang: streak dihitung otomatis sekali; bingkai akhir yang terlambat hanya menambah selisihnya", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9, streakMs: 150 });
  for (let n = 1; n <= 4; n++) t.live().emit("gift", real("a", "Rina", n, 0));
  assert.equal(t.app.state.coins, 0); assert.ok(await until(() => t.app.state.coins === 4, 1500), "dihitung otomatis: " + t.app.state.coins); await sleep(300);
  assert.equal(t.app.state.coins, 4, "hanya sekali");
  t.live().emit("gift", real("a", "Rina", 6, 1)); assert.ok(await until(() => t.app.state.coins === 6, 1000), "akhir terlambat: hanya selisih 2 → total 6");
  await sleep(100); assert.equal(t.app.state.coins, 6); await t.close();
});

test("toples jujur: jumlah kelereng (count/tiers) mengikuti yang jatuh, dibatasi 200 (FIFO), direset bersama toples", async () => {
  const t = await boot({ link: QUIET, pingMs: 1e9 });
  t.live().emit("gift", real("a", "A", 3, 1, { type: 2, per: 1 })); t.live().emit("gift", real("b", "B", 1, 1, { type: 2, per: 1000, gift: "Galaxy" }));
  assert.ok(await until(() => t.app.state.jar.count === 4)); assert.deepEqual(t.app.state.jar.tiers, [3, 0, 0, 1]); assert.equal(t.app.state.jar.total, 1003);
  for (let i = 0; i < 12; i++) t.live().emit("gift", real("c" + i, "C", 30, 1, { type: 2, per: 1 }));
  assert.ok(await until(() => t.app.state.jar.gifts === 3 + 1 + 360)); assert.equal(t.app.state.jar.count, 200, "dibatasi 200");
  await t.close();
});

test("PROGRES GAME TIDAK HILANG: boss, tarik tambang, dan toples pulih setelah server dimulai ulang (room sama)", async () => {
  const t1 = await boot({ link: QUIET, pingMs: 1e9, sessionMs: 30 }), dir = t1.dataDir, c = await client(t1.port);
  t1.live().emit("chat", { user: user("w1", "Pendukung", avatar(1)), comment: "!merah" });
  t1.live().emit("gift", real("g", "Gifter", 1, 1, { type: 2, per: 200, gift: "Lion" })); t1.live().emit("gift", real("h", "H", 7, 1, { type: 2, per: 1 }));
  for (let i = 0; i < 3; i++) c.send({ cmd: "testWarPush", side: "a" });
  assert.ok(await until(() => c.state.boss.hp < c.state.boss.maxHp && c.state.war.p > 50 && c.state.jar.count === 8, 3000), "keadaan awal terbentuk");
  const before = { boss: { ...c.state.boss }, war: { ...c.state.war }, jar: { ...c.state.jar } };
  assert.ok(await until(() => /"games"/.test(fs.existsSync(path.join(dir, "session.json")) ? fs.readFileSync(path.join(dir, "session.json"), "utf8") : ""), 3000));
  await sleep(150); c.close(); await t1.close();
  const t2 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }), s = t2.app.state;
  assert.equal(s.boss.hp, before.boss.hp, "HP boss"); assert.equal(s.boss.maxHp, before.boss.maxHp); assert.equal(s.boss.level, before.boss.level); assert.equal(s.boss.dealers[0].name, before.boss.dealers[0].name);
  assert.equal(s.war.p, before.war.p, "posisi tarik tambang"); assert.equal(s.war.a.members, before.war.a.members, "anggota tim"); assert.equal(s.war.winner, null);
  assert.equal(s.jar.count, before.jar.count, "kelereng"); assert.deepEqual(s.jar.tiers, before.jar.tiers); assert.equal(s.jar.total, before.jar.total);
  await t2.close();
});

test("PUTUS LALU SAMBUNG ULANG sungguhan di room yang SAMA tidak mereset game; room BERBEDA (live baru) mereset", async () => {
  const t = await boot({ link: { ...QUIET, retryMs: 50 }, pingMs: 1e9 });
  t.live().emit("gift", real("g", "Gifter", 1, 1, { type: 2, per: 200 })); t.live().emit("gift", real("h", "H", 5, 1, { type: 2, per: 1 }));
  t.live().emit("chat", { user: user("w1", "Pendukung", avatar(1)), comment: "!merah" }); t.app.command({ cmd: "testWarPush", side: "a" });
  const s0 = { hp: t.app.state.boss.hp, cnt: t.app.state.jar.count, p: t.app.state.war.p, members: t.app.state.war.a.members };
  assert.ok(s0.hp < t.app.state.boss.maxHp && s0.cnt === 6 && s0.p > 50 && s0.members === 1, JSON.stringify(s0));
  const old = t.live(); old.emit("disconnected", { code: 1006 });                    // TikTok putus...
  assert.ok(await until(() => t.live() !== old && t.app.link.status().state === "connected", 4000), "...pengawas menyambung ulang dengan instance BARU (room sama: '1')");
  assert.equal(t.app.state.boss.hp, s0.hp, "HP boss tetap"); assert.equal(t.app.state.jar.count, s0.cnt, "toples tetap");
  assert.equal(t.app.state.war.p, s0.p, "posisi tarik tambang tetap"); assert.equal(t.app.state.war.a.members, s0.members, "anggota tim tetap");
  t.live().emit("connected", { roomId: "room-lain" });                                // live BARU
  assert.equal(t.app.state.boss.hp, t.app.state.boss.maxHp, "live baru: boss kembali penuh"); assert.equal(t.app.state.jar.count, 0, "live baru: toples kosong"); assert.equal(t.app.state.war.p, 50);
  await t.close();
});

test("data game di session.json yang rusak/berbahaya dibersihkan atau diabaikan, server tetap jalan", async () => {
  const t1 = await boot({ link: QUIET, pingMs: 1e9, sessionMs: 30 }), dir = t1.dataDir; await sleep(100); await t1.close();
  const f = path.join(dir, "session.json"), j = JSON.parse(fs.readFileSync(f, "utf8")); j.ts = Date.now();
  j.games = { boss: { level: "x", hp: -50, maxHp: 1e30, kills: -4, dealers: "bukan array" }, war: { p: 9999, round: -3, wins: { a: "a", b: null }, winner: "a", members: [["u", "z"], "x", ["v", "a"]] }, jar: { total: -1, gifts: "?", marbles: [9, 1, "x", 3, 2] } };
  fs.writeFileSync(f, JSON.stringify(j));
  const t2 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }), s = t2.app.state;
  assert.ok(s.boss.level >= 1 && s.boss.hp > 0 && s.boss.hp <= s.boss.maxHp && Number.isFinite(s.boss.maxHp), JSON.stringify(s.boss));
  assert.ok(s.war.p >= 0 && s.war.p <= 100 && s.war.round >= 1 && s.war.winner === null, JSON.stringify(s.war)); assert.equal(s.war.a.members, 1, "hanya anggota valid");
  assert.equal(s.jar.count, 5); assert.deepEqual(s.jar.tiers, [2, 1, 1, 1], "tingkat tak valid jadi 0"); assert.ok(s.jar.total >= 0);
  fs.writeFileSync(f, JSON.stringify({ ...j, games: "teks" })); const t3 = await boot({ link: QUIET, pingMs: 1e9, dataDir: dir }); assert.equal(t3.app.state.jar.count, 0);
  await t2.close(); await t3.close();
});
