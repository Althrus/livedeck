// Unggahan gambar dan font untuk elemen kustom. Aman karena: tipe ditentukan dari isi file (magic bytes), bukan nama/ekstensi;
// SVG sengaja tidak diizinkan (bisa memuat skrip); nama file dibuat server; batas ukuran dan jumlah.
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const TYPES = {
  png: { kind: "image", mime: "image/png", max: 8 << 20, test: b => b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpg: { kind: "image", mime: "image/jpeg", max: 8 << 20, test: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  gif: { kind: "image", mime: "image/gif", max: 8 << 20, test: b => b.length > 6 && /^GIF8[79]a$/.test(b.slice(0, 6).toString("latin1")) },
  webp: { kind: "image", mime: "image/webp", max: 8 << 20, test: b => b.length > 12 && b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP" },
  woff2: { kind: "font", mime: "font/woff2", max: 3 << 20, test: b => b.length > 4 && b.slice(0, 4).toString("latin1") === "wOF2" },
  woff: { kind: "font", mime: "font/woff", max: 3 << 20, test: b => b.length > 4 && b.slice(0, 4).toString("latin1") === "wOFF" },
  ttf: { kind: "font", mime: "font/ttf", max: 3 << 20, test: b => b.length > 4 && (b.readUInt32BE(0) === 0x00010000 || b.slice(0, 4).toString("latin1") === "true") },
  otf: { kind: "font", mime: "font/otf", max: 3 << 20, test: b => b.length > 4 && b.slice(0, 4).toString("latin1") === "OTTO" }
};
const MAX_BYTES = Math.max(...Object.values(TYPES).map(t => t.max)), MAX_FILES = 300, MAX_TOTAL = 200 << 20;
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,90}\.(png|jpg|gif|webp|woff2|woff|ttf|otf)$/;
const detect = buf => Object.keys(TYPES).find(ext => TYPES[ext].test(buf)) || null;

function createUploads(dir) {
  const root = path.join(dir, "uploads");
  const list = () => {
    let files = []; try { files = fs.readdirSync(root); } catch (e) { return []; }
    return files.filter(f => NAME_RE.test(f)).map(f => {
      const ext = f.split(".").pop(), st = fs.statSync(path.join(root, f));
      return { name: f, url: "/uploads/" + f, kind: TYPES[ext].kind, size: st.size, t: st.mtimeMs };
    }).sort((a, b) => b.t - a.t);
  };
  function save(buf, original) {
    if (!Buffer.isBuffer(buf) || !buf.length) throw new Error("File kosong");
    const ext = detect(buf);
    if (!ext) throw new Error("Format tidak didukung. Gunakan PNG, JPG, GIF, WebP, atau font WOFF2/WOFF/TTF/OTF (SVG tidak diizinkan).");
    if (buf.length > TYPES[ext].max) throw new Error("File terlalu besar (maks. " + (TYPES[ext].max >> 20) + " MB)");
    const cur = list();
    if (cur.length >= MAX_FILES) throw new Error("Terlalu banyak file di pustaka, hapus beberapa dulu");
    if (cur.reduce((a, f) => a + f.size, 0) + buf.length > MAX_TOTAL) throw new Error("Pustaka penuh (200 MB), hapus beberapa file dulu");
    const base = String(original || "").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || TYPES[ext].kind;
    const name = base + "-" + crypto.randomBytes(4).toString("hex") + "." + ext;
    fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(path.join(root, name), buf);
    return { name, url: "/uploads/" + name, kind: TYPES[ext].kind, size: buf.length };
  }
  const valid = name => typeof name === "string" && NAME_RE.test(name);
  const read = name => { if (!valid(name)) return null; try { return { buf: fs.readFileSync(path.join(root, name)), mime: TYPES[name.split(".").pop()].mime }; } catch (e) { return null; } };
  function remove(name) { if (!valid(name)) return false; try { fs.unlinkSync(path.join(root, name)); return true; } catch (e) { return false; } }
  return { list, save, read, remove, valid };
}
module.exports = { createUploads, detect, MAX_BYTES, TYPES };
