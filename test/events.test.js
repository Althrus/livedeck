const test = require("node:test"), assert = require("node:assert/strict");
const { boot, client, sleep, until, user, avatar } = require("./helpers");

const gift = (id, n, count, d, type, end = 1) => ({ user: user(id, n, avatar(1)), repeatCount: count, repeatEnd: end, gift: { name: "G", diamondCount: d, type, image: { urlList: ["https://x/g.png"] } } });

test("gift (skema v3): streak dihitung sekali, koin, top gifter, avatar", async () => {
  const t = await boot(), c = await client(t.port);
  t.live().emit("gift", gift("a", "Sari", 1, 1, 1, 0));        // streak belum selesai → diabaikan
  t.live().emit("gift", gift("a", "Sari", 3, 1, 1, 1));
  t.live().emit("gift", gift("b", "Dedi", 1, 1000, 2));
  await until(() => c.state.coins === 1003);
  assert.equal(c.state.coins, 1003); assert.equal(c.state.goalNow, 4);
  assert.deepEqual(c.state.top.map(x => x.name), ["Dedi", "Sari"]);
  const big = c.alerts.find(a => a.kind === "gift" && a.name === "Dedi");
  assert.equal(big.big, true); assert.equal(big.avatar, "https://x/a1.jpeg", "memilih URL non-.heic"); assert.equal(big.img, "https://x/g.png");
  c.close(); await t.close();
});

test("target naik level otomatis dan tombol tes target mengisi target", async () => {
  const t = await boot(), c = await client(t.port);
  c.send({ cmd: "testGoal" }); await until(() => c.state.goalMax === 20);
  assert.equal(c.state.goalNow, 10); assert.equal(c.state.goalMax, 20);
  assert.deepEqual(c.alerts.filter(a => a.kind === "goal").map(a => [a.n, a.next]), [[10, 20]]);
  c.send({ cmd: "testGoal" }); await until(() => c.state.goalMax === 30); assert.equal(c.state.goalNow, 20);
  c.send({ cmd: "resetGoal" }); await until(() => c.state.goalNow === 0); assert.equal(c.state.goalMax, 10);
  t.live().emit("gift", gift("a", "A", 25, 1, 2)); await until(() => c.state.goalNow === 25);   // lompatan besar melewati beberapa level
  assert.equal(c.state.goalMax, 30);
  c.close(); await t.close();
});

test("likes: total TikTok, top liker, popup per penonton dan milestone", async () => {
  const t = await boot(), c = await client(t.port);
  t.live().emit("like", { count: 120, total: "120", user: user("l1", "Joko", avatar(2)) });
  t.live().emit("like", { count: 30, total: "600", user: user("l2", "Rini") });
  await until(() => c.state.likes === 600);
  assert.equal(c.state.likes, 600); assert.deepEqual(c.state.topLikes.map(x => x.name), ["Joko", "Rini"]);
  const lu = c.alerts.find(a => a.kind === "likeuser"); assert.equal(lu.name, "Joko"); assert.equal(lu.n, 100); assert.ok(lu.avatar);
  const ms = c.alerts.find(a => a.kind === "likes"); assert.equal(ms.n, 500); assert.equal(ms.name, "Rini");
  c.close(); await t.close();
});

test("follow dihitung sekali per orang (event follow + social) dan sapaan membawa avatar", async () => {
  const t = await boot(), c = await client(t.port);
  t.live().emit("follow", { user: user("f1", "Fani", avatar(3)) });
  t.live().emit("follow", { user: user("f1", "Fani", avatar(3)) });
  t.live().emit("social", { user: user("f1", "Fani"), action: "1" });
  t.live().emit("social", { user: user("f2", "Gita"), action: "follow" });
  t.live().emit("member", { user: user("m1", "Anto", avatar(4)) });
  t.live().emit("member", { user: user("m2", "Bimo") });    // kena batas 1 sapaan / 6 detik
  await until(() => c.alerts.filter(a => a.kind === "greet").length >= 1 && c.state.followers >= 2);
  assert.equal(c.state.followers, 2);
  assert.equal(c.alerts.filter(a => a.kind === "follow").length, 2);
  assert.equal(c.alerts.filter(a => a.kind === "greet").length, 1);
  assert.ok(c.alerts.find(a => a.kind === "follow" && a.name === "Fani").avatar);
  c.close(); await t.close();
});

test("perintah chat dan giveaway (pemenang membawa avatar)", async () => {
  const t = await boot(), c = await client(t.port), chat = (id, n, text) => t.live().emit("chat", { user: user(id, n, avatar(5)), content: text });
  chat("j1", "Mira", "!join"); chat("j2", "Raka", "!tim"); chat("j1", "Mira", "!join");
  await until(() => c.state.raffle.joiners === 2); assert.equal(c.state.raffle.joiners, 2);
  t.live().emit("gift", gift("g", "Dedi", 1, 50, 2)); await until(() => c.state.top.length === 1);
  chat("x", "X", "!top"); chat("x", "X", "!target"); chat("x", "X", "!liker");
  await until(() => c.alerts.filter(a => a.kind === "msg").length >= 5);
  const msg = title => c.alerts.find(a => a.kind === "msg" && a.title === title);
  assert.match(msg("Top gifter").text, /1\. Dedi 50/); assert.match(msg("Target gift").text, /Tinggal 9 gift lagi menuju 10/); assert.equal(msg("Top liker").text, "Belum ada like.");
  c.send({ cmd: "raffle", source: "join", prize: "Skin" }); await until(() => c.alerts.some(a => a.kind === "winner"));
  const w = c.alerts.find(a => a.kind === "winner"); assert.ok(["Mira", "Raka"].includes(w.name)); assert.equal(w.prize, "Skin"); assert.ok(w.avatar);
  c.send({ cmd: "raffleReset" }); await until(() => c.state.raffle.joiners === 0);
  c.send({ cmd: "raffle", source: "join" }); await until(() => c.toasts.some(x => /Belum ada peserta/.test(x)));
  c.close(); await t.close();
});

test("!spek memakai spesifikasi yang diisi manual atau teks buatan sendiri", async () => {
  const t = await boot({ env: { COMMAND_COOLDOWN_MS: 0 } }), c = await client(t.port);
  c.send({ cmd: "saveSettings", s: { cpuName: "CPU Uji", gpuName: "GPU Uji", ramName: "32 GB", specsText: "" } });
  await until(() => c.state.hwText.includes("CPU Uji")); assert.equal(c.state.hwText, "CPU Uji · GPU Uji · 32 GB");
  t.live().emit("chat", { user: user("a", "A"), content: "!spek" }); await until(() => c.alerts.some(a => a.title === "Spek PC"));
  assert.equal(c.alerts.find(a => a.title === "Spek PC").text, "CPU Uji · GPU Uji · 32 GB");
  c.send({ cmd: "saveSettings", s: { specsText: "Teks sendiri" } }); await until(() => c.state.cfg.specsText === "Teks sendiri");
  c.alerts.length = 0; t.live().emit("chat", { user: user("a", "A"), content: "!spek" }); await until(() => c.alerts.length);
  assert.equal(c.alerts[0].text, "Teks sendiri");
  c.close(); await t.close();
});

test("pengaturan dari panel dibersihkan dan disimpan; profil bisa diganti", async () => {
  const t = await boot(), c = await client(t.port), fs = require("fs");
  c.send({ cmd: "saveSettings", s: { goalMax: 50, goalStep: 25, volume: 999, likeStep: -5, joinText: "  hai  ", hacker: 1, profile: "tidak-ada", calib: { x: 1 }, autoLevel: "ya" } });
  await until(() => c.state.cfg.goalMax === 50);
  const S = c.state.cfg;
  assert.equal(S.goalMax, 50); assert.equal(S.goalStep, 25); assert.equal(S.volume, 100); assert.equal(S.likeStep, 10); assert.equal(S.joinText, "hai");
  assert.equal(S.hacker, undefined); assert.deepEqual(S.calib, {}); assert.equal(S.autoLevel, true); assert.notEqual(S.profile, "tidak-ada");
  assert.equal(c.state.goalMax, 50);
  c.send({ cmd: "saveSettings", s: { profile: "generic" } }); await until(() => c.state.profile.id === "generic");
  assert.equal(c.state.profile.hud, false); assert.equal(c.state.hudCal.enabled, false);
  assert.equal(JSON.parse(fs.readFileSync(t.dataDir + "/settings.json", "utf8")).goalMax, 50);
  c.close(); await t.close();
});

test("polling: satu suara per orang, boleh ganti pilihan", async () => {
  const t = await boot(), c = await client(t.port), chat = (id, text) => t.live().emit("chat", { user: user(id, id), content: text });
  c.send({ cmd: "pollStart", q: "Map?", options: ["A", "B", "C"] }); await until(() => c.state.poll);
  chat("u1", "1"); chat("u2", "no 1"); chat("u3", "#2"); chat("u1", "2"); chat("u3", "2"); chat("u4", "9");
  await until(() => c.state.poll.options[1].votes === 2); assert.deepEqual(c.state.poll.options.map(o => o.votes), [1, 2, 0]);
  c.close(); await t.close();
});
