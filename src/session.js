// Snapshot kecil sesi live (angka, target, daftar teratas) di data/session.json, supaya jika LiveDeck dimulai ulang (mis. dipulihkan
// otomatis oleh pengawas karena macet) hitungan live yang sedang berjalan tidak hilang. Hanya dipakai kembali jika masih baru (default
// 15 menit) dan, setelah tersambung, hanya jika room TikTok-nya sama (room berbeda = live baru = hitungan direset seperti biasa).
// Sengaja kecil: tidak menyimpan daftar penonton lengkap (bisa puluhan ribu), hanya 300 teratas.
const fs = require("fs"), path = require("path");
const FILE = "session.json", MAX_AGE_MS = 15 * 60 * 1000, TOP_KEEP = 300;

const n0 = x => { const v = Number(x); return Number.isFinite(v) && v >= 0 ? Math.min(v, 1e12) : 0; };
const ms = x => { const v = Number(x); return Number.isFinite(v) && v >= 0 ? Math.min(v, 1e14) : 0; };   // cap waktu (ms sejak 1970) ±1,8e12, jangan dibatasi seperti hitungan biasa
const s60 = x => String(x == null ? "" : x).slice(0, 60);
const pairs = (arr, key) => (Array.isArray(arr) ? arr : []).slice(0, TOP_KEEP).filter(p => Array.isArray(p) && p[1] && typeof p[1] === "object")
  .map(([id, e]) => [s60(id), { name: s60(e.name), [key]: n0(e[key]), avatar: s60(e.avatar) }]);

function snapshot(c) {
  const top = (map, key) => [...map.entries()].sort((a, b) => b[1][key] - a[1][key]).slice(0, TOP_KEEP);
  const s = c.state;
  return { v: 1, ts: Date.now(), roomId: c.roomId, startedAt: c.startedAt, gifts: c.gifts, roomTotal: c.roomTotal, goalHit: !!c.goalHit, lastLikeStep: c.lastLikeStep,
    state: { viewers: s.viewers, total: s.total, likes: s.likes, peak: s.peak, coins: s.coins, followers: s.followers, goalNow: s.goalNow, goalMax: s.goalMax },
    gifters: top(c.gifters, "coins"), likers: top(c.likers, "likes"), games: c.games || null };
}

// Memeriksa isi file (bisa saja rusak/diedit tangan): hasilnya hanya angka dan teks pendek yang sudah dibersihkan, atau null.
function load(dir, now = Date.now(), maxAge = MAX_AGE_MS) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8"));
    if (!j || j.v !== 1 || now - ms(j.ts) > maxAge || ms(j.ts) > now + 60000) return null;
    const st = j.state || {};
    return { ts: ms(j.ts), roomId: s60(j.roomId), startedAt: ms(j.startedAt), gifts: n0(j.gifts), roomTotal: n0(j.roomTotal), goalHit: !!j.goalHit, lastLikeStep: n0(j.lastLikeStep),
      state: { viewers: n0(st.viewers), total: n0(st.total), likes: n0(st.likes), peak: n0(st.peak), coins: n0(st.coins), followers: n0(st.followers), goalNow: n0(st.goalNow), goalMax: n0(st.goalMax) },
      gifters: pairs(j.gifters, "coins"), likers: pairs(j.likers, "likes"),
      games: j.games && typeof j.games === "object" && JSON.stringify(j.games).length < 400000 ? j.games : null };   // diperiksa ulang oleh games.restore()
  } catch (e) { return null; }
}

const write = (dir, snap, sync) => {
  const f = path.join(dir, FILE), tmp = f + "." + process.pid + ".tmp", data = JSON.stringify(snap);
  if (sync) { fs.writeFileSync(tmp, data); fs.renameSync(tmp, f); return Promise.resolve(); }
  return fs.promises.writeFile(tmp, data).then(() => fs.promises.rename(tmp, f)).catch(() => {});   // tidak memblokir program
};
module.exports = { FILE, MAX_AGE_MS, snapshot, load, save: (d, s) => write(d, s, false), saveSync: (d, s) => { try { return write(d, s, true); } catch (e) {} } };
