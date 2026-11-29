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
  const jar = { total: 0, gifts: 0 };
  const publishJar = () => { state.jar = { total: jar.total, gifts: jar.gifts }; };

  // ================= pintu masuk dari server =================
  function onGift(g) {
    const user = { id: g.id, name: g.name, avatar: g.avatar };
    const units = g.coins > 0 ? g.coins : g.count;
    hitBoss(user, units * S.bossCoinDmg, "gift");
    const side = war.members.get(g.id); if (side) push(side, units * 0.15 * power(), user);
    const per = g.count ? g.coins / g.count : 0, tier = per >= 500 ? 3 : per >= 50 ? 2 : per >= 5 ? 1 : 0;
    fx({ kind: "coins", n: tier === 3 ? Math.min(g.count, 3) : clamp(g.count, 1, 12), tier, name: g.name, avatar: g.avatar || "" });
    jar.total += g.coins; jar.gifts += g.count; publishJar();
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
      case "jarReset": jar.total = 0; jar.gifts = 0; publishJar(); fx({ kind: "jarReset" }); break;
      case "testJar": onGift({ id: "tes-jar", name: "Penonton Tes", avatar: "", coins: 20 * (m.tier === 3 ? 500 : 1), count: m.tier === 3 ? 1 : 8 }); break;
      default: return false;
    }
    return true;
  }
  function reset() {            // live baru
    boss.level = 1; boss.kills = 0; spawnBoss();
    war.members.clear(); war.wins = { a: 0, b: 0 }; war.round = 1; war.ending = false; timers.forEach(clearTimeout); timers.clear(); startRound();
    jar.total = 0; jar.gifts = 0; publishJar();
  }
  function refresh() { publishWar(); if (boss.dealers.size === 0 && boss.hp === boss.maxHp) spawnBoss(); else publishBoss(); }   // setelah pengaturan diubah
  function close() { clearInterval(tick); timers.forEach(clearTimeout); timers.clear(); }
  reset();
  return { onGift, onLike, onChat, command, reset, refresh, close, boss, war, jar };
}
module.exports = { createGames, cmdOf };
