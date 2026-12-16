// Fungsi murni untuk aplikasi desktop (tanpa Electron) supaya bisa diuji di Node biasa.
const net = require("net"), fs = require("fs"), path = require("path");

const isFree = (port, host = "127.0.0.1") => new Promise(res => {
  const s = net.createServer(); s.once("error", () => res(false));
  s.listen(port, host, () => s.close(() => res(true)));
});
// Port pertama yang bebas mulai dari `start` (0 jika semua `tries` port berurutan terpakai).
async function findFreePort(start = 8080, tries = 25) {
  for (let i = 0; i < tries; i++) if (await isFree(start + i)) return start + i;
  return 0;
}

// Ukuran/posisi jendela yang tersimpan hanya dipakai jika masih terlihat di salah satu layar saat ini
// (monitor kedua dicabut, resolusi berubah). Selain itu jendela dibuka di tengah dengan ukuran bawaan.
function fitBounds(saved, areas, def) {
  const num = v => typeof v === "number" && Number.isFinite(v);
  const out = { width: def.width, height: def.height };
  if (!saved || typeof saved !== "object" || !areas || !areas.length) return out;
  const maxW = Math.max(...areas.map(a => a.width)), maxH = Math.max(...areas.map(a => a.height));
  if (num(saved.width) && num(saved.height)) {
    out.width = Math.round(Math.min(maxW, Math.max(def.minWidth || 0, saved.width)));
    out.height = Math.round(Math.min(maxH, Math.max(def.minHeight || 0, saved.height)));
  }
  if (num(saved.x) && num(saved.y)) {
    const vis = areas.some(a => {
      const w = Math.min(saved.x + out.width, a.x + a.width) - Math.max(saved.x, a.x), h = Math.min(saved.y + out.height, a.y + a.height) - Math.max(saved.y, a.y);
      return w >= 120 && h >= 80;
    });
    if (vis) { out.x = Math.round(saved.x); out.y = Math.round(saved.y); }
  }
  return out;
}

const readJson = (file, fallback = {}) => { try { const j = JSON.parse(fs.readFileSync(file, "utf8")); return j && typeof j === "object" ? j : fallback; } catch (e) { return fallback; } };
function writeJson(file, obj) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = file + "." + process.pid + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(obj, null, 2)); fs.renameSync(tmp, file); } catch (e) {}
}
module.exports = { isFree, findFreePort, fitBounds, readJson, writeJson };
