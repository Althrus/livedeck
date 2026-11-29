// Mencatat console.log / console.error ke data/log.txt (dirotasi di atas 2 MB) agar mudah dikirim saat melapor bug.
const fs = require("fs"), path = require("path");

function installLogger(dir) {
  const file = path.join(dir, "log.txt");
  try { if (fs.existsSync(file) && fs.statSync(file).size > 2e6) fs.renameSync(file, path.join(dir, "log.old.txt")); } catch (e) {}
  const line = (level, a) => {
    try {
      const t = a.map(x => typeof x === "string" ? x : (x && x.stack) || JSON.stringify(x, (k, v) => typeof v === "bigint" ? v.toString() : v)).join(" ");
      fs.appendFileSync(file, new Date().toISOString().replace("T", " ").slice(0, 19) + " " + level + " " + t + "\n");
    } catch (e) {}
  };
  const log = console.log.bind(console), err = console.error.bind(console);
  console.log = (...a) => { log(...a); line("INFO", a); };
  console.error = (...a) => { err(...a); line("ERR ", a); };
  process.on("uncaughtException", e => console.error("uncaughtException:", e));
  process.on("unhandledRejection", e => console.error("unhandledRejection:", e));
  return file;
}
module.exports = { installLogger };
