// Konfigurasi: file .env, pengaturan (data/settings.json), dan profil game (profiles/*.json).
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");

// ---------- .env (tanpa dependensi) ----------
function loadEnvFile(file = path.join(ROOT, ".env")) {
  if (!fs.existsSync(file)) return false;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (!m) continue;
    let v = m[2].trim(); if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
  return true;
}

// ---------- pengaturan yang bisa diubah dari panel ----------
const DEFAULTS = {
  goalMax: 10,          // target gift awal (semua jenis gift dihitung)
  goalStep: 10,         // kenaikan target tiap level
  autoLevel: true,      // target naik otomatis setelah tercapai
  likeStep: 500,        // efek tiap kelipatan likes
  likeUserStep: 100,    // popup tiap penonton mencapai kelipatan likes ini (0 = mati)
  bigGiftCoins: 500,    // gift >= koin ini dianggap gift besar
  specsText: "",        // balasan !spek (kosong = disusun dari CPU · GPU · RAM di bawah)
  joinText: "Ketik !join untuk ikut giveaway",
  greetJoin: true, followAlert: true, sound: true, volume: 50, showConnDot: true,
  bossNames: "Raksasa Besi, Naga Api, Golem Es, Kraken",   // nama boss berurutan (pisahkan dengan koma)
  bossHp: 3000, bossGrowth: 30,       // HP boss pertama dan kenaikan HP tiap level (%)
  bossCoinDmg: 5, bossLikeDmg: 1,     // damage per koin gift dan per like
  warNameA: "Merah", warNameB: "Biru", // nama tim tarik tambang (perintah chat otomatis: !merah, !biru)
  warRoundSec: 0, warPower: 5,        // lama ronde (0 = tanpa batas waktu) dan kekuatan dorongan (1-10)
  profile: null,        // id profil game (null = ikut env PROFILE, lalu "generic")
  cpuName: "", gpuName: "", ramName: "", ramType: "",   // spesifikasi PC, diisi manual (kosong = tidak ditampilkan)
  calib: {}             // hasil kalibrasi HUD per profil: { "<id>": { min, calOn, calOff } }
};

function loadSettings(dir) {
  const S = JSON.parse(JSON.stringify(DEFAULTS));
  const candidates = [path.join(dir, "settings.json"), path.join(ROOT, "settings.json")];   // yang kedua: lokasi lama (v3)
  for (const f of candidates) {
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      if (("hudMin" in j || "calOn" in j || "calOff" in j) && !j.calib) {                       // migrasi kalibrasi lama → profil the-finals
        j.calib = { "the-finals": { min: j.hudMin ?? null, calOn: j.calOn ?? null, calOff: j.calOff ?? null } };
      }
      delete j.hudMin; delete j.calOn; delete j.calOff;
      Object.assign(S, j); break;
    } catch (e) {}
  }
  if (!S.calib || typeof S.calib !== "object") S.calib = {};
  return S;
}
function saveSettings(dir, S) {
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify(S, null, 2)); }
  catch (e) { console.error("settings.json gagal disimpan:", e.message); }
}

// Membersihkan masukan dari panel: hanya kunci dikenal, angka dibatasi rentangnya, string dipotong.
function sanitizeSettings(inp, profileIds = []) {
  const out = {};
  const n = (k, min, max) => { if (inp[k] == null || inp[k] === "") return; const v = Number(inp[k]); if (Number.isFinite(v)) out[k] = Math.round(Math.min(max, Math.max(min, v))); };
  const b = k => { if (typeof inp[k] === "boolean") out[k] = inp[k]; };
  const t = (k, allowEmpty) => { if (typeof inp[k] !== "string") return; const v = inp[k].replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120); if (v || allowEmpty) out[k] = v; };
  n("goalMax", 1, 100000); n("goalStep", 1, 100000); n("likeStep", 10, 1000000); n("likeUserStep", 0, 1000000); n("bigGiftCoins", 1, 10000000); n("volume", 0, 100);
  ["autoLevel", "greetJoin", "followAlert", "sound", "showConnDot"].forEach(b);
  n("bossHp", 10, 100000000); n("bossGrowth", 0, 500); n("bossCoinDmg", 1, 100000); n("bossLikeDmg", 0, 1000); n("warRoundSec", 0, 7200); n("warPower", 1, 10);
  t("joinText"); t("bossNames"); t("warNameA"); t("warNameB"); ["specsText", "cpuName", "gpuName", "ramName", "ramType"].forEach(k => t(k, true));
  if (typeof inp.profile === "string" && profileIds.includes(inp.profile)) out.profile = inp.profile;
  return out;
}

// ---------- profil game ----------
const isRegion = r => Array.isArray(r) && r.length === 4 && r.every(x => typeof x === "number" && x >= 0 && x <= 1) && r[0] < r[2] && r[1] < r[3];
function validateProfile(p) {
  const errs = [];
  if (!p || typeof p !== "object") return ["bukan objek JSON"];
  if (!/^[a-z0-9][a-z0-9-]*$/.test(p.id || "")) errs.push('"id" wajib huruf kecil/angka/strip, contoh "the-finals"');
  if (!p.name || typeof p.name !== "string") errs.push('"name" wajib diisi');
  if (!p.obs || typeof p.obs.gameSource !== "string") errs.push('"obs.gameSource" wajib diisi');
  if (p.obs && (typeof p.obs.sceneMatch !== "string" || typeof p.obs.sceneIdle !== "string")) errs.push('"obs.sceneMatch" dan "obs.sceneIdle" wajib diisi');
  if (p.hud != null) {
    if (!isRegion(p.hud.left) || !isRegion(p.hud.right)) errs.push('"hud.left" dan "hud.right" harus [kiri, atas, kanan, bawah] bernilai 0..1');
    if (p.hud.brightness != null && !(p.hud.brightness >= 0 && p.hud.brightness <= 255)) errs.push('"hud.brightness" harus 0..255');
    if (p.hud.defaultMin != null && !(p.hud.defaultMin > 0 && p.hud.defaultMin < 1)) errs.push('"hud.defaultMin" harus antara 0 dan 1');
  }
  if (p.theme && p.theme.accent != null && !/^#[0-9a-fA-F]{6}$/.test(p.theme.accent)) errs.push('"theme.accent" harus berformat #RRGGBB');
  return errs;
}
function loadProfiles(dir = path.join(ROOT, "profiles")) {
  const map = new Map();
  let files = []; try { files = fs.readdirSync(dir).filter(f => f.endsWith(".json") && !f.startsWith("_")); } catch (e) {}
  for (const f of files) {
    try {
      const p = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), errs = validateProfile(p);
      if (errs.length) { console.error("Profil " + f + " dilewati: " + errs.join("; ")); continue; }
      map.set(p.id, p);
    } catch (e) { console.error("Profil " + f + " tidak bisa dibaca:", e.message); }
  }
  return map;
}

module.exports = { ROOT, loadEnvFile, DEFAULTS, loadSettings, saveSettings, sanitizeSettings, validateProfile, loadProfiles };
