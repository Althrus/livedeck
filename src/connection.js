// Pengaturan koneksi yang diisi lewat GUI (bukan lewat CMD/.env): username TikTok, URL + password OBS, sumber game, Sign API key.
// Disimpan di data/connection.json (folder data/ sudah masuk .gitignore). Rahasia (password OBS, API key) TIDAK PERNAH dikirim
// kembali ke browser: GUI hanya diberi tahu "sudah diisi atau belum" (lihat publicView). Nilai di sini mengalahkan .env.
const fs = require("fs"), path = require("path");

const FILE = "connection.json";
const EMPTY = { tiktokUser: "", signApiKey: "", obsUrl: "", obsPassword: "", obsGameSource: "", obsExe: "" };

const RX = {
  user: /^[A-Za-z0-9._]{2,24}$/,
  url: /^wss?:\/\/[^\s/?#]+(\/[^\s]*)?$/,
  key: /^[\w.\-:+=/]{1,200}$/,
};
const noCtl = s => !/[\u0000-\u001f\u007f]/.test(s);

// Memeriksa masukan dari GUI. undefined/null = "jangan diubah"; "" = kosongkan. Mengembalikan { ok, value } atau { ok:false, error }.
function validate(input, current = EMPTY) {
  const inp = input && typeof input === "object" ? input : {};
  const out = { ...EMPTY, ...current };
  const str = k => (typeof inp[k] === "string" ? inp[k] : undefined);

  let v = str("tiktokUser");
  if (v !== undefined) {
    v = v.trim().replace(/^@/, "");
    if (v && !RX.user.test(v)) return { ok: false, error: "Username TikTok tidak valid (hanya huruf, angka, titik, garis bawah; 2-24 karakter)." };
    out.tiktokUser = v;
  }
  v = str("obsUrl");
  if (v !== undefined) {
    v = v.trim();
    if (v && (v.length > 200 || !RX.url.test(v))) return { ok: false, error: "Alamat OBS tidak valid. Contoh: ws://127.0.0.1:4455" };
    out.obsUrl = v;
  }
  v = str("obsPassword");
  if (v !== undefined) {
    if (v.length > 128 || !noCtl(v)) return { ok: false, error: "Password OBS tidak valid (maks. 128 karakter, tanpa karakter kontrol)." };
    out.obsPassword = v;
  }
  v = str("signApiKey");
  if (v !== undefined) {
    v = v.trim();
    if (v && !RX.key.test(v)) return { ok: false, error: "Sign API key tidak valid (tanpa spasi, maks. 200 karakter)." };
    out.signApiKey = v;
  }
  v = str("obsExe");   // lokasi obs64.exe untuk dibuka otomatis saat LiveDeck dijalankan (dibaca scripts/start.js)
  if (v !== undefined) {
    v = v.trim();
    if (v && (v.length > 260 || !noCtl(v) || !/^([A-Za-z]:[\\/]|\\\\|\/)/.test(v))) return { ok: false, error: "Lokasi OBS harus berupa path lengkap, mis. C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe" };
    out.obsExe = v;
  }
  v = str("obsGameSource");
  if (v !== undefined) {
    v = v.trim();
    if (v.length > 80 || !noCtl(v)) return { ok: false, error: "Nama sumber game OBS tidak valid (maks. 80 karakter)." };
    out.obsGameSource = v;
  }
  return { ok: true, value: out };
}

function load(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8"));
    // setiap kolom divalidasi ulang; kolom rusak diabaikan (file ini bisa saja diedit tangan)
    let cur = { ...EMPTY };
    for (const k of Object.keys(EMPTY)) { const r = validate({ [k]: j && j[k] }, cur); if (r.ok) cur = r.value; }
    return cur;
  } catch (e) { return { ...EMPTY }; }
}

function save(dir, c) {
  const f = path.join(dir, FILE), tmp = f + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(c, null, 2), { mode: 0o600 });   // berisi rahasia: hanya pemilik yang boleh membaca (berlaku di Linux/macOS)
  fs.renameSync(tmp, f);
}

// Yang boleh dilihat browser: tanpa password dan tanpa API key.
const publicView = (c, needsSetup) => ({
  tiktokUser: c.tiktokUser, obsUrl: c.obsUrl, obsGameSource: c.obsGameSource, obsExe: c.obsExe || "",
  hasObsPassword: !!c.obsPassword, hasSignKey: !!c.signApiKey, needsSetup: !!needsSetup,
});

module.exports = { FILE, EMPTY, validate, load, save, publicView };
