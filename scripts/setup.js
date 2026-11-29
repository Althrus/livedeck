// Wizard setup di terminal: membuat file .env (akun TikTok, password OBS, profil game).
const fs = require("fs"), path = require("path"), readline = require("readline");
const { ROOT, loadProfiles } = require("../src/config");
const envFile = path.join(ROOT, ".env");
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = q => new Promise(r => rl.question(q, a => r(a.trim())));

(async () => {
  console.log("\n=== LiveDeck setup ===\n(Tekan Enter untuk memakai nilai bawaan di dalam kurung.)\n");
  let cur = {};
  if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) cur[m[1]] = m[2]; }
  const profiles = [...loadProfiles().values()];
  console.log("Profil game tersedia:"); profiles.forEach((p, i) => console.log("  " + (i + 1) + ". " + p.name + "  (" + p.id + ")"));
  const pi = await ask("Pilih profil [" + (cur.PROFILE || "generic") + "]: ");
  const profile = /^\d+$/.test(pi) && profiles[+pi - 1] ? profiles[+pi - 1].id : (profiles.find(p => p.id === pi) ? pi : (cur.PROFILE || "generic"));
  const user = await ask("Username TikTok tanpa @ [" + (cur.TIKTOK_USER || "") + "]: ") || cur.TIKTOK_USER || "";
  const pass = await ask("Password OBS WebSocket (kosongkan jika tidak ada) [" + (cur.OBS_PASSWORD ? "tersimpan" : "") + "]: ") || cur.OBS_PASSWORD || "";
  const src = await ask("Nama sumber game di OBS (kosongkan = pakai bawaan profil) [" + (cur.OBS_GAME_SOURCE || "") + "]: ") || cur.OBS_GAME_SOURCE || "";
  const exe = await ask("Lokasi obs64.exe untuk dibuka otomatis (opsional) [" + (cur.OBS_EXE || "") + "]: ") || cur.OBS_EXE || "";
  const lines = ["# Dibuat oleh `npm run setup`. File ini rahasia: jangan di-commit (sudah ada di .gitignore).",
    "TIKTOK_USER=" + user, "PROFILE=" + profile, "OBS_URL=" + (cur.OBS_URL || "ws://127.0.0.1:4455"), "OBS_PASSWORD=" + pass,
    "OBS_GAME_SOURCE=" + src, "OBS_EXE=" + exe, "PORT=" + (cur.PORT || "8080")];
  fs.writeFileSync(envFile, lines.join("\n") + "\n");
  console.log("\n.env tersimpan. Jalankan dengan: npm start\n");
  rl.close();
})();
