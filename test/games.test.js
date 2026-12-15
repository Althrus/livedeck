const test = require("node:test"), assert = require("node:assert/strict");
const { boot, client, until, user, avatar } = require("./helpers");

const gift = (id, n, count, d, type = 2) => ({ user: user(id, n, avatar(1)), repeatCount: count, repeatEnd: 1, gift: { name: "G", diamondCount: d, type, image: { urlList: [] } } });
const fxs = c => { const list = []; c.ws.on("message", r => { const m = JSON.parse(r); if (m.t === "fx") list.push(m); }); return list; };

test("boss: gift dan like memberi damage, penyerang teratas, boss kalah → level naik dan lebih kuat", async () => {
  const t = await boot(), c = await client(t.port), f = fxs(c);
  assert.equal(c.state.boss.level, 1); assert.equal(c.state.boss.maxHp, 3000); assert.equal(c.state.boss.name, "Raksasa Besi");
  t.live().emit("gift", gift("a", "Sari", 2, 10));                        // 20 koin × 5 = 100
  t.live().emit("like", { count: 50, total: "50", user: user("b", "Budi") });   // 50 × 1 = 50
  await until(() => c.state.boss.hp === 2850); assert.equal(c.state.boss.hp, 2850);
  assert.deepEqual(c.state.boss.dealers.map(d => [d.name, d.dmg]), [["Sari", 100], ["Budi", 50]]);
  assert.ok(f.some(x => x.kind === "bossHit" && x.dmg === 100 && x.via === "gift" && x.avatar), "efek pukulan membawa avatar");
  t.live().emit("gift", gift("z", "Sultan", 1, 1000));                    // 5000 > sisa HP → kalah, damage dibatasi sisa HP
  await until(() => c.state.boss.level === 2);
  assert.equal(c.state.boss.name, "Naga Api"); assert.equal(c.state.boss.maxHp, 3900); assert.equal(c.state.boss.hp, 3900); assert.equal(c.state.boss.kills, 1); assert.deepEqual(c.state.boss.dealers, []);
  const down = c.alerts.find(a => a.kind === "bossdown"); assert.equal(down.name, "Raksasa Besi"); assert.equal(down.finisher, "Sultan"); assert.ok(f.some(x => x.kind === "bossDown"));
  assert.ok(f.find(x => x.kind === "bossHit" && x.name === "Sultan").dmg <= 2850, "overkill dibatasi");
  c.send({ cmd: "bossReset" }); await until(() => c.state.boss.level === 1); assert.equal(c.state.boss.hp, 3000);
  c.close(); await t.close();
});

test("boss: pengaturan (HP, pertumbuhan, damage) dan nama boss berputar", async () => {
  const t = await boot(), c = await client(t.port);
  c.send({ cmd: "saveSettings", s: { bossNames: "A, B", bossHp: 100, bossGrowth: 100, bossCoinDmg: 50, bossLikeDmg: 0 } });
  await until(() => c.state.boss.maxHp === 100); assert.equal(c.state.boss.name, "A");
  t.live().emit("like", { count: 999, total: "999", user: user("l", "L") }); await new Promise(r => setTimeout(r, 100)); assert.equal(c.state.boss.hp, 100, "like tidak melukai bila bossLikeDmg = 0");
  t.live().emit("gift", gift("a", "S", 1, 1));                              // 1 × 50
  await until(() => c.state.boss.hp === 50); t.live().emit("gift", gift("a", "S", 1, 1)); await until(() => c.state.boss.level === 2);
  assert.equal(c.state.boss.name, "B"); assert.equal(c.state.boss.maxHp, 200);
  t.live().emit("gift", gift("a", "S", 4, 1)); await until(() => c.state.boss.level === 3); assert.equal(c.state.boss.name, "A", "nama berputar");
  c.close(); await t.close();
});

test("tarik tambang: pilih tim lewat chat, like/gift tim mendorong bar, pemenang, ronde baru", async () => {
  const t = await boot({ env: { COMMAND_COOLDOWN_MS: 0 } }), c = await client(t.port), chat = (id, n, x) => t.live().emit("chat", { user: user(id, n, avatar(2)), content: x });
  assert.equal(c.state.war.a.cmd, "!merah"); assert.equal(c.state.war.b.cmd, "!biru"); assert.equal(c.state.war.p, 50);
  chat("a", "Ani", "!merah"); chat("b", "Bob", "!BIRU"); chat("c", "Cici", "!merah"); chat("d", "Netral", "gg");
  await until(() => c.state.war.a.members === 2); assert.equal(c.state.war.b.members, 1);
  assert.equal(c.alerts.filter(a => a.kind === "msg").length, 0, "perintah tim tidak membalas/mengganggu");
  t.live().emit("like", { count: 100, total: "100", user: user("a", "Ani") });   // 100 × 0.02 = +2 untuk merah
  t.live().emit("like", { count: 100, total: "200", user: user("d", "Netral") }); // tanpa tim → tidak berpengaruh
  await until(() => c.state.war.p === 52); assert.equal(c.state.war.p, 52);
  t.live().emit("gift", gift("b", "Bob", 1, 100));                                // 100 × 0.15 = 15 → dibatasi 25 → -15 untuk biru
  await until(() => c.state.war.p === 37); assert.equal(c.state.war.p, 37);
  for (let i = 0; i < 3; i++) t.live().emit("gift", gift("b", "Bob", 1, 100));
  await until(() => c.state.war.winner === "b"); assert.equal(c.state.war.p, 0); assert.equal(c.state.war.b.wins, 1);
  const w = c.alerts.find(a => a.kind === "warwin"); assert.equal(w.team, "Biru");
  t.live().emit("like", { count: 1000, total: "x", user: user("a", "Ani") }); await new Promise(r => setTimeout(r, 80)); assert.equal(c.state.war.p, 0, "ronde selesai: dorongan diabaikan");
  c.send({ cmd: "warNewRound" }); await until(() => c.state.war.winner === null); assert.equal(c.state.war.p, 50); assert.equal(c.state.war.round, 2); assert.equal(c.state.war.b.wins, 1);
  c.send({ cmd: "warReset" }); await until(() => c.state.war.b.wins === 0); assert.equal(c.state.war.a.members, 0);
  c.close(); await t.close();
});

test("tarik tambang: nama tim kustom mengubah perintah; ronde berbatas waktu", async () => {
  const t = await boot(), c = await client(t.port);
  c.send({ cmd: "saveSettings", s: { warNameA: "Tim Naga!", warNameB: "Tim Harimau", warRoundSec: 1 } });
  await until(() => c.state.war.a.cmd === "!timnaga"); assert.equal(c.state.war.b.cmd, "!timharimau");
  c.send({ cmd: "warNewRound" }); await until(() => c.state.war.endsAt); t.live().emit("chat", { user: user("a", "A"), content: "!timnaga" });
  t.live().emit("like", { count: 100, total: "1", user: user("a", "A") });
  await until(() => c.state.war.winner === "a", 4000); assert.equal(c.alerts.find(a => a.kind === "warwin").team, "Tim Naga!");
  c.close(); await t.close();
});

test("toples koin: jumlah dan tingkat koin dari gift, total tersimpan, reset", async () => {
  const t = await boot(), c = await client(t.port), f = fxs(c);
  t.live().emit("gift", gift("a", "A", 3, 1, 1));          // 1 koin/gift → tier 0, 3 koin
  t.live().emit("gift", gift("b", "B", 1, 30));            // tier 1
  t.live().emit("gift", gift("c", "C", 1, 100));           // tier 2
  t.live().emit("gift", gift("d", "D", 1, 1000));          // tier 3 (besar)
  t.live().emit("gift", gift("e", "E", 50, 1, 1));         // 50 gift kecil → dibatasi 30 kelereng per gift
  await until(() => c.state.jar.gifts === 56);
  const coins = f.filter(x => x.kind === "coins"); assert.deepEqual(coins.map(x => [x.tier, x.n]), [[0, 3], [1, 1], [2, 1], [3, 1], [0, 30]]);
  assert.equal(c.state.jar.total, 3 + 30 + 100 + 1000 + 50);
  assert.equal(c.state.jar.count, 36, "label di overlay = jumlah kelereng yang ADA (3+1+1+1+30), bukan total nilai koin"); assert.deepEqual(c.state.jar.tiers, [33, 1, 1, 1]);
  c.send({ cmd: "jarReset" }); await until(() => c.state.jar.total === 0); assert.ok(f.some(x => x.kind === "jarReset")); assert.equal(c.state.jar.count, 0);
  c.send({ cmd: "testJar", tier: 3 }); await until(() => c.state.jar.total > 0); assert.equal(f.at(-1).tier, 3);
  c.close(); await t.close();
});

test("live baru mereset boss, tarik tambang, dan toples; pengaturan mini-game dibersihkan", async () => {
  const t = await boot(), c = await client(t.port);
  t.live().emit("gift", gift("a", "A", 1, 10)); await until(() => c.state.jar.total === 10);
  t.live().emit("chat", { user: user("a", "A"), content: "!merah" }); await until(() => c.state.war.a.members === 1);
  t.live().emit("gift", gift("a", "A", 1, 700)); await until(() => c.state.boss.level >= 2);
  t.live().emit("streamEnd"); t.live().emit("connected", { roomId: "baru" });
  await until(() => c.state.jar.total === 0); assert.equal(c.state.boss.level, 1); assert.equal(c.state.war.a.members, 0); assert.equal(c.state.boss.kills, 0);
  c.send({ cmd: "saveSettings", s: { bossHp: -5, bossGrowth: 99999, bossCoinDmg: "x", warPower: 99, warRoundSec: -1, warNameA: "  " + "N".repeat(300), bossNames: 5 } });
  await until(() => c.state.cfg.bossGrowth === 500); const S = c.state.cfg;
  assert.equal(S.bossHp, 10); assert.equal(S.bossCoinDmg, 5); assert.equal(S.warPower, 10); assert.equal(S.warRoundSec, 0); assert.equal(S.warNameA.length, 120); assert.equal(S.bossNames, "Raksasa Besi, Naga Api, Golem Es, Kraken");
  c.close(); await t.close();
});

test("widget mini-game ada di katalog dengan opsi warna tervalidasi", () => {
  const L = require("../src/layout"), base = L.sanitizeWidgets({}, "portrait");
  assert.ok(L.WIDGETS.boss && L.WIDGETS.war && L.WIDGETS.jar);
  const w = L.sanitizeWidgets({ war: { opts: { colorA: "#00FF00", colorB: "biru", showHint: false } }, jar: { opts: { maxCoins: 9999 } } }, "portrait", base);
  assert.equal(w.war.opts.colorA, "#00ff00"); assert.equal(w.war.opts.colorB, "#4da3ff"); assert.equal(w.war.opts.showHint, false); assert.equal(w.jar.opts.maxCoins, 200);
});

test("fisika toples: 120 koin campuran menetap di dalam toples tanpa saling menembus dan cukup ringan", () => {
  const P = require("../public/assets/jar-physics.js"), W = { L: 26, R: 334, BOT: 378 }, radii = [11, 14, 17, 26];
  const B = Array.from({ length: 120 }, (_, i) => { const r = radii[i % 7 === 0 ? 3 : i % 3]; return { x: W.L + r + 14 + Math.random() * (W.R - W.L - 2 * r - 28), y: -r - i * 14, vx: (Math.random() - 0.5) * 60, vy: 260, r, px: 0, py: 0, a: 0 }; });
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < 900; f++) P.step(B, 1 / 60, W);          // 15 detik simulasi
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 900;
  let out = 0, fast = 0, maxOverlap = 0;
  for (const b of B) { if (b.x - b.r < W.L - 1 || b.x + b.r > W.R + 1 || b.y + b.r > W.BOT + 1) out++; if (Math.hypot(b.vx, b.vy) > 40) fast++; }
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) maxOverlap = Math.max(maxOverlap, B[i].r + B[j].r - Math.hypot(B[i].x - B[j].x, B[i].y - B[j].y));
  assert.equal(out, 0, "semua koin di dalam toples"); assert.equal(fast, 0, "semua koin sudah diam"); assert.ok(maxOverlap < 1.5, "tumpang tindih maks " + maxOverlap.toFixed(2) + " px");
  assert.ok(ms < 8, "langkah fisika " + ms.toFixed(2) + " ms (anggaran 16 ms/frame di browser; Node ikut sandbox lambat)");
  assert.ok(B.every(b => Number.isFinite(b.x) && Number.isFinite(b.y)));
});
