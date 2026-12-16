// Membuat build/icon.png (512) dan build/icon.ico (16-256) dengan pngjs, tanpa aset luar. Jalankan: node build/make-icon.js
const fs = require("fs"), path = require("path"), { PNG } = require("pngjs");
const N = 512, SS = 3;
const sdRound = (px, py, x, y, w, h, r) => { const dx = Math.abs(px - (x + w / 2)) - (w / 2 - r), dy = Math.abs(py - (y + h / 2)) - (h / 2 - r); return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function shade(px, py) {       // warna RGBA di titik (px,py) pada kanvas 512, atau null di luar ikon
  if (sdRound(px, py, 20, 20, 472, 472, 108) > 0) return null;
  let c = mix([44, 36, 52], [24, 21, 30], py / N);                       // latar gelap ungu-arang (selaras tema aplikasi)
  const L = sdRound(px, py, 128, 118, 74, 276, 20) <= 0 || sdRound(px, py, 128, 320, 252, 74, 20) <= 0;   // huruf L
  if (L) c = [241, 242, 244];
  if (Math.hypot(px - 372, py - 160) <= 46) c = [210, 31, 60];           // titik merah "LIVE"
  else if (Math.hypot(px - 372, py - 160) <= 62) c = mix(c, [210, 31, 60], 0.28);
  return [...c, 255];
}
const big = new PNG({ width: N, height: N });
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const s = shade(x + (i + 0.5) / SS, y + (j + 0.5) / SS); if (s) { r += s[0]; g += s[1]; b += s[2]; a += 1; } }
  const k = (y * N + x) * 4, n = SS * SS;
  big.data[k] = a ? r / a : 0; big.data[k + 1] = a ? g / a : 0; big.data[k + 2] = a ? b / a : 0; big.data[k + 3] = Math.round(255 * a / n);
}
function scale(src, S) {   // box filter dengan alfa terbobot
  const out = new PNG({ width: S, height: S }), f = N / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const k = ((Math.floor(y * f) + j) * N + Math.floor(x * f) + i) * 4, w = src.data[k + 3]; r += src.data[k] * w; g += src.data[k + 1] * w; b += src.data[k + 2] * w; a += w; n++; }
    const o = (y * S + x) * 4; out.data[o] = a ? r / a : 0; out.data[o + 1] = a ? g / a : 0; out.data[o + 2] = a ? b / a : 0; out.data[o + 3] = Math.round(a / n);
  }
  return out;
}
const dir = __dirname, sizes = [16, 24, 32, 48, 64, 128, 256];
fs.writeFileSync(path.join(dir, "icon.png"), PNG.sync.write(big));
const pngs = sizes.map(s => PNG.sync.write(scale(big, s)));
const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = 6 + 16 * sizes.length; const ents = [];
sizes.forEach((s, i) => { const e = Buffer.alloc(16); e[0] = s === 256 ? 0 : s; e[1] = s === 256 ? 0 : s; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(off, 12); off += pngs[i].length; ents.push(e); });
fs.writeFileSync(path.join(dir, "icon.ico"), Buffer.concat([head, ...ents, ...pngs]));
console.log("icon.png + icon.ico dibuat");
