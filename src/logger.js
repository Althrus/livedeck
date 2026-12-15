// Mencatat console.log / console.error ke data/log.txt agar mudah dikirim saat melapor bug, dan menyimpan ±300 baris terakhir di memori
// (dibaca GUI: Kontrol live > Catatan sistem).
// - MODE SENYAP: setelah info awal tampil, program berhenti menulis ke jendela CMD (setSilent). Di Windows, mengklik jendela CMD
//   mengaktifkan mode "Select" (QuickEdit) dan MENJEDA program yang sedang menulis ke jendela itu sampai Enter/Esc ditekan: overlay mati,
//   GUI "buffering". Program yang tidak menulis ke jendela tidak bisa dijeda seperti itu. Catatan tetap lengkap di file dan di GUI.
// - Dirotasi saat dimulai DAN selama berjalan (di atas 2 MB file lama menjadi log.old.txt).
// - Pesan yang sama berturut-turut dicatat sekali lalu diringkas ("diulang N×").
// - Rahasia tidak pernah dicatat: kode memanggil console.log hanya dengan pesan, tidak dengan isi pengaturan koneksi.
const fs = require("fs"), path = require("path");

function installLogger(dir, o = {}) {
  const file = path.join(dir, "log.txt"), old = path.join(dir, "log.old.txt");
  const maxBytes = o.maxBytes || 2e6, checkEvery = o.checkEvery || 100, ringMax = o.ringMax || 300;
  const rotate = () => { try { if (fs.existsSync(file) && fs.statSync(file).size > maxBytes) fs.renameSync(file, old); } catch (e) {} };
  rotate();
  const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);
  const write = s => { try { fs.appendFileSync(file, s); } catch (e) {} };
  const ring = [];
  const push = s => { ring.push(s); if (ring.length > ringMax) ring.shift(); };
  let n = 0, last = "", rep = 0, silent = false;
  const line = (level, a) => {
    try {
      const t = a.map(x => typeof x === "string" ? x : (x && x.stack) || JSON.stringify(x, (k, v) => typeof v === "bigint" ? v.toString() : v)).join(" ");
      const key = level + "\u0000" + t;
      if (key === last) { rep++; return; }
      if (rep) { const s = stamp() + " INFO (pesan di atas diulang " + rep + "\u00d7)"; write(s + "\n"); push(s); }
      rep = 0; last = key;
      const s = stamp() + " " + level + " " + t; write(s + "\n"); push(s);
      if (++n % checkEvery === 0) rotate();
    } catch (e) {}
  };
  const log = console.log.bind(console), err = console.error.bind(console);
  console.log = (...a) => { if (!silent) log(...a); line("INFO", a); };
  console.error = (...a) => { if (!silent) err(...a); line("ERR ", a); };
  process.on("uncaughtException", e => console.error("uncaughtException:", e));
  process.on("unhandledRejection", e => console.error("unhandledRejection:", e));
  return {
    file,
    setSilent: v => { silent = !!v; },
    tail: (k = 200) => ring.slice(-Math.max(1, Math.min(ringMax, k | 0))),
  };
}
module.exports = { installLogger };
