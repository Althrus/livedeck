// Mini-game interaktif untuk penonton: Boss Battle, Tarik Tambang antar tim, dan Toples Koin.
// Logika murni di server (mudah dites); overlay hanya menampilkan state + efek (`fx`).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const cmdOf = name => "!" + String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * deps: { S (pengaturan), state, fx(msg) → kirim efek sekali-jalan ke overlay, alert(msg) → popup besar, broadcast() }
 * user = { id, name, avatar }
 */
function createGames({ S, state, fx, alert, broadcast }) {
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };

  // ================= BOSS BATTLE =================
  // Gift = damage besar (koin × bossCoinDmg), like = damage kecil. Boss kalah → boss berikutnya lebih kuat.
  const boss = { level: 1, hp: 0, maxHp: 0, kills: 0, dealers: new Map() };
  const bossNames = () => { const l = String(S.bossNames || "").split(",").map(s => s.trim()).filter(Boolean); return l.length ? l : ["Boss"]; };
  const bossName = lvl => { const n = bossNames(); return n[(lvl - 1) % n.length]; };
  const hpFor = lvl => Math.max(10, Math.round(S.bossHp * Math.pow(1 + S.bossGrowth / 100, lvl - 1)));
  function publishBoss() {
    state.boss = { name: bossName(boss.level), level: boss.level, hp: boss.hp, maxHp: boss.maxHp, kills: boss.kills,
      dealers: [...boss.dealers.values()].sort((a, b) => b.dmg - a.dmg).slice(0, 3) };
  }
  function spawnBoss() { boss.maxHp = hpFor(boss.level); boss.hp = boss.maxHp; boss.dealers.clear(); publishBoss(); }
  function hitBoss(u, dmg, via) {
    dmg = Math.floor(dmg); if (!(dmg > 0)) return;
    dmg = Math.min(dmg, boss.hp);
    boss.hp -= dmg;
    const e = boss.dealers.get(u.id) || { name: u.name, dmg: 0, avatar: "" }; e.dmg += dmg; e.name = u.name; e.avatar = u.avatar || e.avatar; boss.dealers.set(u.id, e);
    fx({ kind: "bossHit", name: u.name, avatar: u.avatar || "", dmg, via, crit: dmg >= boss.maxHp * 0.1 });
    if (boss.hp <= 0) {
      const down = { kind: "bossdown", name: bossName(boss.level), level: boss.level, finisher: u.name, avatar: u.avatar || "" };
      boss.kills++; boss.level++; spawnBoss();
      alert(down); fx({ kind: "bossDown", name: down.name, level: down.level });
    } else publishBoss();
  }

  // ================= TARIK TAMBANG =================
  // Penonton memilih tim dengan perintah chat (otomatis dari nama tim: "Merah" → !merah). Like dan gift timnya mendorong bar.
  const war = { p: 50, round: 1, winner: null, endsAt: null, wins: { a: 0, b: 0 }, members: new Map() };
  const warCmds = () => ({ a: cmdOf(S.warNameA), b: cmdOf(S.warNameB) });
  const power = () => clamp(S.warPower, 1, 10) / 5;      // 1.0 pada pengaturan bawaan (5)
  function publishWar() {
    const c = warCmds(), m = { a: 0, b: 0 }; for (const v of war.members.values()) m[v]++;
    state.war = { a: { name: S.warNameA, cmd: c.a, wins: war.wins.a, members: m.a }, b: { name: S.warNameB, cmd: c.b, wins: war.wins.b, members: m.b },
      p: Math.round(war.p * 10) / 10, round: war.round, winner: war.winner, endsAt: war.endsAt };
  }
  function startRound() { war.p = 50; war.winner = null; war.endsAt = S.warRoundSec > 0 ? Date.now() + S.warRoundSec * 1000 : null; publishWar(); }
  function endRound(w) {
    if (war.winner !== null || war.ending) return;
    war.ending = true; war.winner = w || "draw"; if (w) war.wins[w]++; publishWar();
    alert({ kind: "warwin", team: w ? (w === "a" ? S.warNameA : S.warNameB) : null, round: war.round, side: w || null });
    broadcast();
    later(() => { war.ending = false; war.round++; startRound(); broadcast(); }, 8000);
  }
  function push(side, units, u) {
    if (war.winner !== null) return;
    units = clamp(units, 0, 25); if (units <= 0) return;
    war.p = clamp(war.p + (side === "a" ? units : -units), 0, 100);
    fx({ kind: "warPush", side, units, name: u.name });
    if (war.p >= 100) endRound("a"); else if (war.p <= 0) endRound("b"); else publishWar();
  }
  const tick = setInterval(() => { if (war.endsAt && war.winner === null && Date.now() >= war.endsAt) endRound(war.p > 50 ? "a" : war.p < 50 ? "b" : null); }, 500);

  // ================= TOPLES KOIN =================
  // Toples: marbles = tingkat tiap kelereng yang ADA di toples (FIFO, maks. JAR_CAP), sama dengan yang tampak di overlay. Label di overlay
  // menampilkan jumlah kelereng ini (bukan total nilai koin, yang bisa sangat berbeda: 1 gift Galaxy = 1.000 koin tetapi hanya 1 kelereng).
  const JAR_CAP = 200, jar = { total: 0, gifts: 0, marbles: [] };
  const publishJar = () => { const tiers = [0, 0, 0, 0]; for (const k of jar.marbles) tiers[k]++; state.jar = { total: jar.total, gifts: jar.gifts, count: jar.marbles.length, tiers }; };

  // ================= pintu masuk dari server =================
  function onGift(g) {
    const user = { id: g.id, name: g.name, avatar: g.avatar };
    const units = g.coins > 0 ? g.coins : g.count;
    hitBoss(user, units * S.bossCoinDmg, "gift");
    const side = war.members.get(g.id); if (side) push(side, units * 0.15 * power(), user);
    const per = g.count ? g.coins / g.count : 0, tier = per >= 500 ? 3 : per >= 50 ? 2 : per >= 5 ? 1 : 0;
    const n = tier === 3 ? Math.min(g.count, 5) : clamp(g.count, 1, 30);   // kelereng yang jatuh untuk gift ini
    fx({ kind: "coins", n, tier, name: g.name, avatar: g.avatar || "" });
    jar.total += g.coins; jar.gifts += g.count;
    for (let i = 0; i < n; i++) jar.marbles.push(tier); while (jar.marbles.length > JAR_CAP) jar.marbles.shift();
    publishJar();
  }
  function onLike(u, count) {
    if (!(count > 0)) return;
    if (S.bossLikeDmg > 0) hitBoss(u, count * S.bossLikeDmg, "like");
    const side = war.members.get(u.id); if (side) push(side, count * 0.02 * power(), u);
  }
  function onChat(u, text) {                  // true bila pesan adalah perintah tim (tidak diproses lagi)
    const c = warCmds(); let side = null;
    if (text === c.a) side = "a"; else if (text === c.b && c.b !== c.a) side = "b";
    if (!side || !u.id) return false;
    war.members.set(u.id, side); publishWar(); return true;
  }
  function command(m) {
    switch (m.cmd) {
      case "bossReset": boss.level = 1; boss.kills = 0; spawnBoss(); fx({ kind: "bossReset" }); break;
      case "testBossHit": hitBoss({ id: "tes", name: "Penonton Tes", avatar: "" }, Math.max(1, Math.round(boss.maxHp * 0.12)), "gift"); break;
      case "warReset": war.members.clear(); war.wins = { a: 0, b: 0 }; war.round = 1; war.ending = false; timers.forEach(clearTimeout); timers.clear(); startRound(); break;
      case "warNewRound": war.ending = false; timers.forEach(clearTimeout); timers.clear(); war.round++; startRound(); break;
      case "testWarPush": { const side = m.side === "b" ? "b" : "a"; push(side, 12, { id: "tes", name: "Penonton Tes" }); break; }
      case "jarReset": jar.total = 0; jar.gifts = 0; jar.marbles = []; publishJar(); fx({ kind: "jarReset" }); break;
      case "testJar": onGift({ id: "tes-jar", name: "Penonton Tes", avatar: "", coins: 20 * (m.tier === 3 ? 500 : 1), count: m.tier === 3 ? 1 : 8 }); break;
      default: return false;
    }
    return true;
  }
  function reset() {            // live baru
    boss.level = 1; boss.kills = 0; spawnBoss();
    war.members.clear(); war.wins = { a: 0, b: 0 }; war.round = 1; war.ending = false; timers.forEach(clearTimeout); timers.clear(); startRound();
    jar.total = 0; jar.gifts = 0; jar.marbles = []; publishJar();
  }
  function refresh() { publishWar(); if (boss.dealers.size === 0 && boss.hp === boss.maxHp) spawnBoss(); else publishBoss(); }   // setelah pengaturan diubah
  function close() { clearInterval(tick); timers.forEach(clearTimeout); timers.clear(); }
  reset();
  // ---------- simpan/pulihkan (dipakai pemulihan sesi: progres boss, tarik tambang, toples tidak hilang saat server dimulai ulang) ----------
  function snapshot() {
    return {
      boss: { level: boss.level, hp: boss.hp, maxHp: boss.maxHp, kills: boss.kills, dealers: [...boss.dealers].sort((a, b) => b[1].dmg - a[1].dmg).slice(0, 50) },
      war: { p: war.p, round: war.round, wins: { a: war.wins.a, b: war.wins.b }, winner: war.winner, members: [...war.members].slice(0, 3000) },
      jar: { total: jar.total, gifts: jar.gifts, marbles: jar.marbles.slice() },
    };
  }
  // d berasal dari file di disk: dianggap tidak tepercaya, semua nilai divalidasi dan dibatasi.
  function restore(d) {
    if (!d || typeof d !== "object") return false;
    const num = (x, lo, hi, def) => { const v = Number(x); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; }, s60 = x => String(x == null ? "" : x).slice(0, 60);
    const b = d.boss;
    if (b && typeof b === "object") {
      boss.level = Math.floor(num(b.level, 1, 100000, 1)); boss.kills = Math.floor(num(b.kills, 0, 1e9, 0));
      boss.maxHp = Math.max(10, Math.floor(num(b.maxHp, 10, 1e12, hpFor(boss.level)))); boss.hp = Math.floor(num(b.hp, 0, boss.maxHp, boss.maxHp)); if (boss.hp <= 0) boss.hp = boss.maxHp;
      boss.dealers.clear();
      for (const p of (Array.isArray(b.dealers) ? b.dealers : []).slice(0, 50)) if (Array.isArray(p) && p[1] && typeof p[1] === "object") boss.dealers.set(s60(p[0]), { name: s60(p[1].name), dmg: Math.floor(num(p[1].dmg, 0, 1e12, 0)), avatar: s60(p[1].avatar) });
      publishBoss();
    }
    const w = d.war;
    if (w && typeof w === "object") {
      war.wins = { a: Math.floor(num(w.wins && w.wins.a, 0, 1e6, 0)), b: Math.floor(num(w.wins && w.wins.b, 0, 1e6, 0)) };
      war.round = Math.floor(num(w.round, 1, 1e6, 1)); war.p = num(w.p, 0, 100, 50);
      war.members.clear();
      for (const p of (Array.isArray(w.members) ? w.members : []).slice(0, 3000)) if (Array.isArray(p) && (p[1] === "a" || p[1] === "b")) war.members.set(s60(p[0]), p[1]);
      // timer ronde tidak ikut tersimpan: jika sedang jeda antar-ronde (sudah ada pemenang) mulai ronde berikutnya; jika tidak, lanjutkan ronde dengan waktu penuh
      if (w.winner !== null && w.winner !== undefined) { war.round++; war.p = 50; }
      war.winner = null; war.ending = false; war.endsAt = S.warRoundSec > 0 ? Date.now() + S.warRoundSec * 1000 : null;
      publishWar();
    }
    const j = d.jar;
    if (j && typeof j === "object") {
      jar.total = num(j.total, 0, 1e12, 0); jar.gifts = Math.floor(num(j.gifts, 0, 1e12, 0));
      jar.marbles = (Array.isArray(j.marbles) ? j.marbles : []).slice(-JAR_CAP).map(t => (t === 1 || t === 2 || t === 3 ? t : 0)); publishJar();
    }
    return true;
  }

  return { onGift, onLike, onChat, command, reset, refresh, close, snapshot, restore, boss, war, jar };
}
module.exports = { createGames, cmdOf };
