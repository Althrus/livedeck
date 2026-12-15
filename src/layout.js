// Layout overlay: katalog widget, tema, posisi/ukuran per kanvas, validasi ketat, penyimpanan dan preset.
// Semua yang datang dari editor/preset diimpor dilewatkan sanitizer di sini (hanya kunci dikenal, rentang dibatasi).
const fs = require("fs"), path = require("path");

const CANVASES = {
  portrait: { w: 1080, h: 1920, label: "Portrait 9:16 (TikTok)" },
  landscape: { w: 1920, h: 1080, label: "Landscape 16:9" },
  square: { w: 1080, h: 1080, label: "Square 1:1" }
};

const FONTS = {
  default: { label: "Outfit + Poppins", head: '"Outfit",system-ui,sans-serif', body: '"Poppins",system-ui,sans-serif' },
  system: { label: "Font sistem", head: "system-ui,-apple-system,Segoe UI,Roboto,sans-serif", body: "system-ui,-apple-system,Segoe UI,Roboto,sans-serif" },
  mono: { label: "Monospace", head: 'ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace', body: 'ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace' }
};

// Widget yang bisa diatur. `opts` mendefinisikan opsi khusus widget (editor membuat formnya dari sini).
// Kontributor: tambahkan widget baru = tambah entri di sini + elemen `w-<id>` di overlay.html + posisi bawaan di DEFAULT_POS.
const WIDGETS = {
  live: { label: "Penanda LIVE", z: 5, opts: [{ key: "text", type: "text", label: "Teks", def: "LIVE", max: 12 }] },
  viewers: { label: "Viewers", z: 5, opts: [{ key: "showTotal", type: "bool", label: "Tampilkan total penonton", def: true }] },
  spec: { label: "Spek PC", z: 5, opts: [
    { key: "rotateSec", type: "number", label: "Ganti kartu tiap (detik)", min: 2, max: 60, def: 5 },
    { key: "marquee", type: "bool", label: "Nama panjang berjalan (marquee)", def: true },
    { key: "cpu", type: "bool", label: "Tampilkan CPU", def: true }, { key: "gpu", type: "bool", label: "Tampilkan GPU", def: true }, { key: "ram", type: "bool", label: "Tampilkan RAM", def: true }] },
  goal: { label: "Target gift", z: 5, opts: [{ key: "label", type: "text", label: "Judul", def: "Target Gift", max: 24 }, { key: "showBar", type: "bool", label: "Tampilkan bar progres", def: true }] },
  tops: { label: "Top gifter", z: 5, opts: [{ key: "title", type: "text", label: "Judul", def: "Top gifter", max: 24 }, { key: "rows", type: "number", label: "Jumlah baris", min: 1, max: 5, def: 3 }] },
  topl: { label: "Top liker", z: 5, opts: [{ key: "title", type: "text", label: "Judul", def: "Top liker", max: 24 }, { key: "rows", type: "number", label: "Jumlah baris", min: 1, max: 5, def: 3 }] },
  poll: { label: "Polling", z: 5, opts: [] },
  msg: { label: "Balasan chat", z: 6, opts: [] },
  alert: { label: "Popup alert", z: 10, opts: [{ key: "speed", type: "number", label: "Lama tampil (kali)", min: 0.5, max: 3, step: 0.1, def: 1 }] },
  conn: { label: "Penanda koneksi", z: 8, opts: [] },
  boss: { label: "Boss battle", z: 6, opts: [{ key: "showHp", type: "bool", label: "Tampilkan angka HP", def: true }, { key: "showDealers", type: "bool", label: "Tampilkan penyerang teratas", def: true }] },
  war: { label: "Tarik tambang tim", z: 6, opts: [
    { key: "colorA", type: "color", label: "Warna tim pertama", def: "#ff4d5e" }, { key: "colorB", type: "color", label: "Warna tim kedua", def: "#4da3ff" },
    { key: "showHint", type: "bool", label: "Tampilkan petunjuk perintah chat", def: true }, { key: "showWins", type: "bool", label: "Tampilkan jumlah kemenangan", def: true }] },
  jar: { label: "Toples koin", z: 6, opts: [{ key: "showTotal", type: "bool", label: "Tampilkan jumlah di bawah toples", def: true }, { key: "countMarbles", type: "bool", label: "Jumlah = banyak kelereng di toples (nonaktif: total nilai koin)", def: true }, { key: "maxCoins", type: "number", label: "Maks. koin terlihat", min: 40, max: 200, def: 120 }] },
  giftfeed: { label: "Feed gift", z: 5, opts: [
    { key: "title", type: "text", label: "Judul", def: "Gift terbaru", max: 24 },
    { key: "rows", type: "number", label: "Jumlah baris", min: 1, max: 8, def: 4 },
    { key: "showCoins", type: "bool", label: "Tampilkan jumlah koin", def: true },
    { key: "fadeSec", type: "number", label: "Hilang setelah (detik, 0 = tetap)", min: 0, max: 120, def: 0 }] },
  chatfeed: { label: "Feed chat", z: 5, opts: [
    { key: "rows", type: "number", label: "Jumlah baris", min: 2, max: 10, def: 6 },
    { key: "hideLinks", type: "bool", label: "Sembunyikan chat berisi tautan", def: true },
    { key: "fadeSec", type: "number", label: "Hilang setelah (detik, 0 = tetap)", min: 0, max: 120, def: 0 }] }
};
const WIDGET_IDS = Object.keys(WIDGETS);

// x,y dalam piksel kanvas; `anchor` menentukan titik acuan x (tepi kiri / tengah / tepi kanan); y selalu tepi atas.
const P = (x, y, anchor, scale = 1, visible = true) => ({ x, y, anchor, scale, visible });
const DEFAULT_POS = {
  portrait: {
    live: P(1040, 240, "right"), viewers: P(540, 340, "center"), spec: P(1040, 340, "right"), goal: P(1040, 500, "right"),
    tops: P(1040, 640, "right"), topl: P(1040, 775, "right"), poll: P(40, 500, "left"), msg: P(40, 340, "left"),
    alert: P(540, 1250, "center"), conn: P(40, 240, "left"),
    boss: P(40, 900, "left", 1, false), war: P(540, 1010, "center", 1, false), jar: P(1040, 940, "right", 1, false),
    giftfeed: P(1040, 1380, "right", 1, true), chatfeed: P(40, 1380, "left", 1, false)
  },
  landscape: {
    live: P(40, 40, "left", 1.3), viewers: P(40, 110, "left", 1.3), goal: P(40, 215, "left", 1.3), poll: P(40, 335, "left", 1.3), msg: P(40, 640, "left", 1.3),
    spec: P(1880, 40, "right", 1.3), tops: P(1880, 200, "right", 1.3), topl: P(1880, 370, "right", 1.3),
    alert: P(960, 880, "center", 1.1), conn: P(40, 1010, "left", 1.3),
    boss: P(40, 760, "left", 1.2, false), war: P(960, 40, "center", 1.3, false), jar: P(1880, 520, "right", 1.1, false),
    giftfeed: P(1880, 700, "right", 1.2, true), chatfeed: P(40, 820, "left", 1.2, false)
  },
  square: {
    live: P(40, 40, "left"), viewers: P(540, 40, "center"), spec: P(1040, 40, "right"), goal: P(1040, 190, "right"),
    tops: P(1040, 290, "right"), topl: P(1040, 420, "right"), poll: P(40, 190, "left"), msg: P(40, 450, "left"),
    alert: P(540, 900, "center", 0.9), conn: P(40, 110, "left"),
    boss: P(40, 640, "left", 1, false), war: P(540, 720, "center", 1, false), jar: P(1040, 560, "right", 0.9, false),
    giftfeed: P(1040, 700, "right", 0.9, true), chatfeed: P(40, 760, "left", 0.9, false)
  }
};

const THEME_DEFAULT = { accent: null, surface: "#252128", line: "#322d38", text: "#f1f2f4", muted: "#aeabb4", radius: 20, cardOpacity: 0.94, font: "default", scrim: true, scale: 1 };
const THEMES = [
  { id: "dark", name: "Dark (bawaan)", theme: { ...THEME_DEFAULT } },
  { id: "light", name: "Light", theme: { ...THEME_DEFAULT, accent: "#d21f3c", surface: "#ffffff", line: "#e3e0e8", text: "#1d1a20", muted: "#6b6772", cardOpacity: 0.96, scrim: false } },
  { id: "neon", name: "Neon", theme: { ...THEME_DEFAULT, accent: "#00e5ff", surface: "#0b0f1a", line: "#1c2a4a", text: "#e8f6ff", muted: "#7aa0c8", radius: 8, cardOpacity: 0.9 } },
  { id: "sunset", name: "Sunset", theme: { ...THEME_DEFAULT, accent: "#ff7a3d", surface: "#2a1a2e", line: "#4a2c4f", text: "#fff3e8", muted: "#d8a9b8", radius: 28 } },
  { id: "mono", name: "Mono", theme: { ...THEME_DEFAULT, accent: "#ffffff", surface: "#000000", line: "#2a2a2a", text: "#ffffff", muted: "#9a9a9a", radius: 0, cardOpacity: 0.85, font: "mono" } }
];

// ---------- sanitizer ----------
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const num = (v, min, max, dec = 0) => { const n = Number(v); if (v === null || v === "" || typeof v === "boolean" || !Number.isFinite(n)) return null; const f = 10 ** dec; return Math.round(clamp(n, min, max) * f) / f; };
const hex = v => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null);
const str = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : null);
const isObj = o => o && typeof o === "object" && !Array.isArray(o);

function sanitizeTheme(inp, base = THEME_DEFAULT) {
  const out = { ...THEME_DEFAULT, ...base };
  if (!isObj(inp)) return out;
  if (inp.accent === null || inp.accent === "") out.accent = null; else if (hex(inp.accent)) out.accent = hex(inp.accent);
  for (const k of ["surface", "line", "text", "muted"]) if (hex(inp[k])) out[k] = hex(inp[k]);
  const r = num(inp.radius, 0, 60); if (r !== null) out.radius = r;
  const o = num(inp.cardOpacity, 0.2, 1, 2); if (o !== null) out.cardOpacity = o;
  const s = num(inp.scale, 0.5, 2, 2); if (s !== null) out.scale = s;
  if (typeof inp.font === "string" && Object.prototype.hasOwnProperty.call(FONTS, inp.font)) out.font = inp.font;
  if (typeof inp.scrim === "boolean") out.scrim = inp.scrim;
  return out;
}
const schemaDefaults = schema => { const o = {}; for (const d of schema) o[d.key] = d.def; return o; };
const defaultOpts = id => schemaDefaults(WIDGETS[id].opts);
const strMulti = (v, max) => (typeof v === "string" ? v.replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : null);
const imgSrc = v => (v === "" ? "" : typeof v === "string" && (/^\/uploads\/[a-z0-9._-]{1,90}$/i.test(v) || /^https?:\/\/[^\s"'<>\\]{1,400}$/i.test(v)) ? v : null);
const FONT_KEYS = ["head", "body", "system", "mono", "serif", "impact"];
const fontKey = v => (typeof v === "string" && (FONT_KEYS.includes(v) || /^u:[a-z0-9._-]{1,90}\.(woff2?|ttf|otf)$/i.test(v)) ? v : null);
// Satu sanitizer untuk semua tipe opsi (widget bawaan dan elemen kustom). Nilai tak valid diabaikan (dipakai nilai sebelumnya/bawaan).
function sanitizeBySchema(schema, inp, base) {
  const out = { ...schemaDefaults(schema), ...(isObj(base) ? base : {}) };
  if (!isObj(inp)) return out;
  for (const d of schema) {
    const v = inp[d.key];
    switch (d.type) {
      case "bool": if (typeof v === "boolean") out[d.key] = v; break;
      case "number": { const n = num(v, d.min, d.max, d.step && d.step < 0.1 ? 2 : d.step && d.step < 1 ? 1 : 0); if (n !== null) out[d.key] = n; break; }
      case "color": { const cc = hex(v); if (cc) out[d.key] = cc; break; }
      case "text": { const t = str(v, d.max || 40); if (t !== null && (t !== "" || d.allowEmpty)) out[d.key] = t; break; }
      case "textarea": { const t = strMulti(v, d.max || 400); if (t !== null) out[d.key] = t; break; }
      case "select": if (typeof v === "string" && d.choices.some(c => c.v === v)) out[d.key] = v; break;
      case "image": { const t = imgSrc(v); if (t !== null) out[d.key] = t; break; }
      case "font": { const t = fontKey(v); if (t !== null) out[d.key] = t; break; }
      case "datetime": if (v === "" || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(v))) out[d.key] = v.replace("T", " "); break;
    }
  }
  return out;
}
const sanitizeOpts = (id, inp, base) => sanitizeBySchema(WIDGETS[id].opts, inp, base);
function defaultWidget(canvas, id) {
  const p = DEFAULT_POS[canvas][id] || P(40, 40, "left");
  return { x: p.x, y: p.y, anchor: p.anchor, scale: p.scale, opacity: 1, visible: p.visible !== false, locked: false, z: WIDGETS[id].z, opts: defaultOpts(id) };
}
function sanitizeWidget(id, inp, base) {
  const out = { ...base, opts: { ...base.opts } };
  if (!isObj(inp)) return out;
  const x = num(inp.x, -3000, 6000), y = num(inp.y, -3000, 6000), sc = num(inp.scale, 0.2, 4, 2), op = num(inp.opacity, 0.1, 1, 2), z = num(inp.z, 0, 99);
  if (x !== null) out.x = x; if (y !== null) out.y = y; if (sc !== null) out.scale = sc; if (op !== null) out.opacity = op; if (z !== null) out.z = z;
  if (["left", "center", "right"].includes(inp.anchor)) out.anchor = inp.anchor;
  if (typeof inp.visible === "boolean") out.visible = inp.visible;
  if (typeof inp.locked === "boolean") out.locked = inp.locked;
  out.opts = sanitizeOpts(id, inp.opts, out.opts);
  return out;
}
function sanitizeWidgets(inp, canvas, base) {
  const out = {};
  for (const id of WIDGET_IDS) out[id] = sanitizeWidget(id, isObj(inp) ? inp[id] : null, (base && base[id]) || defaultWidget(canvas, id));
  return out;
}

// ---------- elemen kustom (teks, gambar, bentuk, jam, teks berjalan, bar, sosmed) ----------
const ch = (...a) => a.map(x => (Array.isArray(x) ? { v: x[0], l: x[1] } : { v: x, l: x }));
const WEIGHTS = ch("400", "600", "700", "800", "900");
const ANIM = { key: "anim", type: "select", label: "Animasi", choices: ch(["none", "Tidak ada"], ["pulse", "Berdenyut"], ["float", "Melayang"], ["glow", "Bercahaya"], ["shake", "Bergetar"], ["blink", "Berkedip"], ["spin", "Berputar"]), def: "none" };
const TYPO = [{ key: "fontSize", type: "number", label: "Ukuran huruf (px)", min: 8, max: 400, def: 48 }, { key: "weight", type: "select", label: "Ketebalan", choices: WEIGHTS, def: "800" }, { key: "font", type: "font", label: "Font", def: "head" }, { key: "color", type: "color", label: "Warna teks", def: "#ffffff" }];
const MAX_CUSTOM = 40;
const ELEMENTS = {
  text: { label: "Teks", icon: "T", opts: [
    { key: "text", type: "textarea", label: "Teks (boleh banyak baris; variabel: {viewers} {likes} {goal} …)", max: 400, def: "Teks baru" },
    ...TYPO,
    { key: "align", type: "select", label: "Rata teks", choices: ch(["left", "Kiri"], ["center", "Tengah"], ["right", "Kanan"]), def: "center" },
    { key: "italic", type: "bool", label: "Miring", def: false }, { key: "uppercase", type: "bool", label: "HURUF BESAR", def: false },
    { key: "letterSpacing", type: "number", label: "Jarak huruf (px)", min: -5, max: 40, def: 0 }, { key: "lineHeight", type: "number", label: "Tinggi baris", min: 0.8, max: 3, step: 0.1, def: 1.2 },
    { key: "width", type: "number", label: "Lebar maks. (px, 0 = otomatis)", min: 0, max: 1800, def: 0 },
    { key: "stroke", type: "number", label: "Garis tepi huruf (px)", min: 0, max: 20, def: 0 }, { key: "strokeColor", type: "color", label: "Warna garis tepi", def: "#000000" },
    { key: "shadow", type: "bool", label: "Bayangan", def: true },
    { key: "bg", type: "select", label: "Latar", choices: ch(["none", "Tanpa latar"], ["card", "Kartu tema"], ["color", "Warna sendiri"]), def: "none" },
    { key: "bgColor", type: "color", label: "Warna latar", def: "#000000" }, { key: "pad", type: "number", label: "Padding latar (px)", min: 0, max: 100, def: 16 }, { key: "radius", type: "number", label: "Sudut latar (px)", min: 0, max: 100, def: 16 },
    { key: "rotateSec", type: "number", label: "Putar baris tiap (detik, 0 = tampil semua)", min: 0, max: 60, def: 0 }, ANIM] },
  image: { label: "Gambar / GIF", icon: "▣", opts: [
    { key: "src", type: "image", label: "Gambar", def: "" },
    { key: "w", type: "number", label: "Lebar (px)", min: 10, max: 2400, def: 240 }, { key: "h", type: "number", label: "Tinggi (px)", min: 10, max: 2400, def: 240 },
    { key: "fit", type: "select", label: "Penyesuaian", choices: ch(["contain", "Muat utuh"], ["cover", "Penuhi (potong)"], ["fill", "Regangkan"]), def: "contain" },
    { key: "radius", type: "number", label: "Sudut membulat (%, 50 = lingkaran)", min: 0, max: 50, def: 0 },
    { key: "border", type: "number", label: "Garis tepi (px)", min: 0, max: 30, def: 0 }, { key: "borderColor", type: "color", label: "Warna garis tepi", def: "#ffffff" },
    { key: "shadow", type: "bool", label: "Bayangan", def: false }, ANIM] },
  shape: { label: "Bentuk / panel", icon: "◼", opts: [
    { key: "shape", type: "select", label: "Bentuk", choices: ch(["rect", "Persegi panjang"], ["ellipse", "Elips / lingkaran"]), def: "rect" },
    { key: "w", type: "number", label: "Lebar (px)", min: 5, max: 3000, def: 300 }, { key: "h", type: "number", label: "Tinggi (px)", min: 5, max: 3000, def: 120 },
    { key: "fill", type: "color", label: "Warna isi", def: "#252128" }, { key: "fillAlpha", type: "number", label: "Opasitas isi", min: 0, max: 1, step: 0.05, def: 1 },
    { key: "gradient", type: "bool", label: "Gradasi", def: false }, { key: "fill2", type: "color", label: "Warna gradasi kedua", def: "#d21f3c" }, { key: "angle", type: "number", label: "Sudut gradasi (°)", min: 0, max: 360, def: 90 },
    { key: "border", type: "number", label: "Garis tepi (px)", min: 0, max: 40, def: 0 }, { key: "borderColor", type: "color", label: "Warna garis tepi", def: "#d21f3c" },
    { key: "radius", type: "number", label: "Sudut membulat (px)", min: 0, max: 300, def: 20 },
    { key: "blur", type: "number", label: "Blur latar (efek kaca, px)", min: 0, max: 40, def: 0 }, ANIM] },
  clock: { label: "Jam / hitung mundur", icon: "◷", opts: [
    { key: "mode", type: "select", label: "Mode", choices: ch(["time", "Jam"], ["date", "Tanggal"], ["datetime", "Tanggal + jam"], ["uptime", "Lama live berjalan"], ["countdown", "Hitung mundur"]), def: "time" },
    { key: "label", type: "text", label: "Teks sebelum waktu (opsional)", max: 40, def: "", allowEmpty: true },
    { key: "hour12", type: "bool", label: "Format 12 jam", def: false }, { key: "seconds", type: "bool", label: "Tampilkan detik", def: true },
    { key: "target", type: "datetime", label: "Target hitung mundur", def: "" }, { key: "endText", type: "text", label: "Teks saat hitung mundur selesai", max: 40, def: "Mulai!" },
    ...TYPO, { key: "shadow", type: "bool", label: "Bayangan", def: true }, ANIM] },
  ticker: { label: "Teks berjalan", icon: "⇢", opts: [
    { key: "text", type: "textarea", label: "Teks (variabel boleh dipakai)", max: 400, def: "Jangan lupa follow & share! • Ketik !join untuk ikut giveaway" },
    { key: "sep", type: "text", label: "Pemisah", max: 12, def: "   •   ", allowEmpty: true },
    { key: "speed", type: "number", label: "Kecepatan (px/detik)", min: 20, max: 400, def: 90 }, { key: "dir", type: "select", label: "Arah", choices: ch(["left", "Ke kiri"], ["right", "Ke kanan"]), def: "left" },
    { key: "width", type: "number", label: "Lebar (px)", min: 100, max: 3000, def: 700 },
    { key: "fontSize", type: "number", label: "Ukuran huruf (px)", min: 8, max: 200, def: 32 }, { key: "weight", type: "select", label: "Ketebalan", choices: WEIGHTS, def: "700" }, { key: "font", type: "font", label: "Font", def: "body" }, { key: "color", type: "color", label: "Warna teks", def: "#ffffff" },
    { key: "bg", type: "color", label: "Warna latar", def: "#000000" }, { key: "bgAlpha", type: "number", label: "Opasitas latar", min: 0, max: 1, step: 0.05, def: 0.55 }, { key: "radius", type: "number", label: "Sudut membulat (px)", min: 0, max: 100, def: 40 }, ANIM] },
  social: { label: "Akun sosmed", icon: "@", opts: [
    { key: "platform", type: "select", label: "Platform", choices: ch(["tiktok", "TikTok"], ["instagram", "Instagram"], ["youtube", "YouTube"], ["discord", "Discord"], ["x", "X"], ["twitch", "Twitch"], ["whatsapp", "WhatsApp"], ["facebook", "Facebook"], ["github", "GitHub"], ["custom", "Lainnya (tanpa nama)"]), def: "tiktok" },
    { key: "handle", type: "text", label: "Nama akun / tautan", max: 60, def: "@username" },
    { key: "size", type: "number", label: "Ukuran (px)", min: 14, max: 160, def: 38 },
    { key: "style", type: "select", label: "Gaya", choices: ch(["pill", "Kapsul"], ["plain", "Teks saja"]), def: "pill" },
    { key: "showPlatform", type: "bool", label: "Tampilkan nama platform", def: true }, ANIM] },
  bar: { label: "Bar progres", icon: "▰", opts: [
    { key: "label", type: "text", label: "Judul", max: 40, def: "Target Follower", allowEmpty: true },
    { key: "source", type: "select", label: "Sumber nilai", choices: ch(["followers", "Pengikut baru"], ["likes", "Likes"], ["coins", "Koin gift"], ["viewers", "Viewers"], ["goal", "Target gift"], ["boss", "HP boss"], ["manual", "Manual (diisi sendiri)"]), def: "followers" },
    { key: "max", type: "number", label: "Nilai target", min: 1, max: 100000000, def: 100 }, { key: "value", type: "number", label: "Nilai saat ini (mode manual)", min: 0, max: 100000000, def: 0 },
    { key: "color", type: "color", label: "Warna bar", def: "#d21f3c" }, { key: "w", type: "number", label: "Lebar (px)", min: 80, max: 2400, def: 380 }, { key: "h", type: "number", label: "Tinggi bar (px)", min: 6, max: 120, def: 26 },
    { key: "fontSize", type: "number", label: "Ukuran huruf (px)", min: 8, max: 80, def: 22 },
    { key: "showLabel", type: "bool", label: "Tampilkan judul", def: true }, { key: "showText", type: "bool", label: "Tampilkan angka", def: true }, ANIM] }
};
const ELEMENT_TYPES = Object.keys(ELEMENTS);
const elementSchema = type => ELEMENTS[type].opts;
function defaultElement(type, id, canvas = "portrait") {
  const cv = CANVASES[canvas] || CANVASES.portrait;
  return { id, type, name: ELEMENTS[type].label, x: Math.round(cv.w / 2), y: Math.round(cv.h / 2), anchor: "center", scale: 1, opacity: 1, visible: true, locked: false, z: 12, opts: schemaDefaults(elementSchema(type)) };
}
function sanitizeCustom(arr, canvas, prevList = []) {
  if (!Array.isArray(arr)) return prevList;
  const out = [], seen = new Set();
  for (const it of arr) {
    if (out.length >= MAX_CUSTOM) break;
    if (!isObj(it) || typeof it.type !== "string" || !Object.prototype.hasOwnProperty.call(ELEMENTS, it.type)) continue;
    if (typeof it.id !== "string" || !/^c[a-z0-9]{4,10}$/.test(it.id) || seen.has(it.id)) continue;
    seen.add(it.id);
    const prev = prevList.find(p => p.id === it.id && p.type === it.type), base = prev || defaultElement(it.type, it.id, canvas), w = { ...base, opts: base.opts };
    const x = num(it.x, -4000, 8000), y = num(it.y, -4000, 8000), sc = num(it.scale, 0.1, 8, 2), op = num(it.opacity, 0.05, 1, 2), z = num(it.z, 0, 99);
    if (x !== null) w.x = x; if (y !== null) w.y = y; if (sc !== null) w.scale = sc; if (op !== null) w.opacity = op; if (z !== null) w.z = z;
    if (["left", "center", "right"].includes(it.anchor)) w.anchor = it.anchor;
    if (typeof it.visible === "boolean") w.visible = it.visible;
    if (typeof it.locked === "boolean") w.locked = it.locked;
    w.name = str(it.name, 30) || base.name;
    w.opts = sanitizeBySchema(elementSchema(it.type), it.opts, base.opts);
    out.push(w);
  }
  return out;
}
const slug = name => String(name || "").trim().toLowerCase().replace(/[^a-z0-9 _-]/g, "").replace(/\s+/g, "-").slice(0, 40);

// ---------- penyimpanan ----------
function createLayoutStore(dir) {
  const file = path.join(dir, "layout.json"), presetDir = path.join(dir, "presets");
  let store = { canvas: "portrait", theme: { ...THEME_DEFAULT }, layouts: {}, custom: {} }, timer = null, dirty = false;

  function load() {
    try {
      const j = JSON.parse(fs.readFileSync(file, "utf8"));
      if (CANVASES[j.canvas]) store.canvas = j.canvas;
      store.theme = sanitizeTheme(j.theme);
      for (const c of Object.keys(CANVASES)) if (isObj(j.layouts) && isObj(j.layouts[c])) { store.layouts[c] = sanitizeWidgets(j.layouts[c].widgets, c); store.custom[c] = sanitizeCustom(j.layouts[c].custom, c, []); }
    } catch (e) {}
  }
  load();
  const widgetsOf = c => store.layouts[c] || (store.layouts[c] = sanitizeWidgets({}, c));
  const customOf = c => store.custom[c] || (store.custom[c] = []);
  function persist() { dirty = true; if (timer) return; timer = setTimeout(flush, 400); }
  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return; dirty = false;
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ version: 1, canvas: store.canvas, theme: store.theme, layouts: Object.fromEntries(Object.keys(CANVASES).filter(c => store.layouts[c] || (store.custom[c] && store.custom[c].length)).map(c => [c, { widgets: widgetsOf(c), custom: customOf(c) }])) }, null, 2)); }
    catch (e) { console.error("layout.json gagal disimpan:", e.message); }
  }
  function get() {
    const c = store.canvas, th = { ...store.theme, fonts: { head: FONTS[store.theme.font].head, body: FONTS[store.theme.font].body } };
    return { version: 1, canvas: c, w: CANVASES[c].w, h: CANVASES[c].h, theme: th, widgets: widgetsOf(c), custom: customOf(c) };
  }
  // payload dari editor: { canvas?, theme?, widgets? } — hanya kanvas aktif yang diubah widgetnya
  function set(p) {
    if (!isObj(p)) return;
    if (typeof p.canvas === "string" && CANVASES[p.canvas]) store.canvas = p.canvas;
    if ("theme" in p) store.theme = sanitizeTheme(p.theme, store.theme);
    if ("widgets" in p) store.layouts[store.canvas] = sanitizeWidgets(p.widgets, store.canvas, widgetsOf(store.canvas));
    if ("custom" in p) store.custom[store.canvas] = sanitizeCustom(p.custom, store.canvas, customOf(store.canvas));   // daftar lengkap: yang tidak dikirim = dihapus
    persist();
  }
  function resetCanvas(c) { if (!CANVASES[c]) c = store.canvas; store.layouts[c] = sanitizeWidgets({}, c); store.canvas = c; persist(); }

  // ----- preset (tema + layout satu kanvas) -----
  const exportPreset = (name) => ({ livedeck: "preset", version: 1, name: str(name, 40) || "preset", canvas: store.canvas, theme: store.theme, widgets: widgetsOf(store.canvas), custom: customOf(store.canvas) });
  function applyPreset(p) {
    if (!isObj(p) || (!isObj(p.widgets) && !isObj(p.theme))) throw new Error("Preset tidak valid");
    if (typeof p.canvas === "string" && CANVASES[p.canvas]) store.canvas = p.canvas;
    if (isObj(p.theme)) store.theme = sanitizeTheme(p.theme, THEME_DEFAULT);
    if (isObj(p.widgets)) store.layouts[store.canvas] = sanitizeWidgets(p.widgets, store.canvas);
    if (Array.isArray(p.custom)) store.custom[store.canvas] = sanitizeCustom(p.custom, store.canvas, []);
    persist();
  }
  function listPresets() {
    let files = []; try { files = fs.readdirSync(presetDir).filter(f => f.endsWith(".json")); } catch (e) {}
    return files.map(f => { try { const j = JSON.parse(fs.readFileSync(path.join(presetDir, f), "utf8")); return { id: f.slice(0, -5), name: str(j.name, 40) || f.slice(0, -5), canvas: CANVASES[j.canvas] ? j.canvas : "portrait" }; } catch (e) { return null; } }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  }
  function savePreset(name) {
    const id = slug(name); if (!id) throw new Error("Nama preset kosong");
    fs.mkdirSync(presetDir, { recursive: true }); fs.writeFileSync(path.join(presetDir, id + ".json"), JSON.stringify(exportPreset(String(name)), null, 2)); return id;
  }
  function loadPreset(id) {
    const s = slug(id); if (!s || s !== id) throw new Error("Preset tidak ditemukan");
    applyPreset(JSON.parse(fs.readFileSync(path.join(presetDir, s + ".json"), "utf8")));
  }
  function deletePreset(id) { const s = slug(id); if (!s || s !== id) return; try { fs.unlinkSync(path.join(presetDir, s + ".json")); } catch (e) {} }

  return { get, set, resetCanvas, flush, exportPreset, applyPreset, listPresets, savePreset, loadPreset, deletePreset, close: flush };
}

const catalog = () => ({
  canvases: CANVASES,
  widgets: Object.fromEntries(WIDGET_IDS.map(id => [id, { label: WIDGETS[id].label, opts: WIDGETS[id].opts }])),
  themes: THEMES, themeDefault: THEME_DEFAULT,
  fonts: Object.fromEntries(Object.entries(FONTS).map(([k, v]) => [k, { label: v.label, head: v.head, body: v.body }])),
  elements: Object.fromEntries(ELEMENT_TYPES.map(t => [t, { label: ELEMENTS[t].label, icon: ELEMENTS[t].icon, opts: ELEMENTS[t].opts }])), fontKeys: FONT_KEYS, maxCustom: MAX_CUSTOM,
  defaults: Object.fromEntries(Object.keys(CANVASES).map(c => [c, Object.fromEntries(WIDGET_IDS.map(id => [id, defaultWidget(c, id)]))]))
});

module.exports = { ELEMENTS, ELEMENT_TYPES, MAX_CUSTOM, FONT_KEYS, sanitizeCustom, defaultElement, sanitizeBySchema, CANVASES, FONTS, WIDGETS, WIDGET_IDS, THEMES, THEME_DEFAULT, DEFAULT_POS, sanitizeTheme, sanitizeWidgets, sanitizeWidget, defaultWidget, createLayoutStore, catalog, slug };
