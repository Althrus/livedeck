// Membuat installer Windows (LiveDeck-Setup-x.y.z.exe) dari Linux/macOS/CI tanpa Wine:
//   1) electron-builder --dir mengemas aplikasi ke dist/win-unpacked (ikon + info versi ditanam oleh build/after-pack.js)
//   2) makensis mengompilasi build/installer.nsi. makensis dicari di NSISDIR, cache electron-builder, atau PATH (apt install nsis).
// Di Windows pakai `npm run dist` (installer standar electron-builder).
const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
const ROOT = path.join(__dirname, ".."), pkg = require("../package.json");
const run = (cmd, args, env) => { const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env }, shell: process.platform === "win32" }); if (r.status !== 0) { console.error("Gagal: " + cmd + " " + args.join(" ")); process.exit(r.status || 1); } };

function findNsis() {
  if (process.env.NSISDIR && fs.existsSync(path.join(process.env.NSISDIR, "Include", "MUI2.nsh"))) return process.env.NSISDIR;
  const cache = path.join(os.homedir(), ".cache", "electron-builder");
  const stack = fs.existsSync(cache) ? fs.readdirSync(cache).filter(d => /^nsis-\d/.test(d)).map(d => path.join(cache, d)) : [];
  for (const d of stack) for (const s of fs.readdirSync(d)) { const p = path.join(d, s); if (fs.existsSync(path.join(p, "Include", "MUI2.nsh"))) return p; }
  return null;
}

run("npx", ["electron-builder", "--win", "--x64", "--dir"]);
const nsis = findNsis(), bin = nsis && path.join(nsis, process.platform === "darwin" ? "mac" : "linux", "makensis");
const out = path.join(ROOT, "dist", "LiveDeck-Setup-" + pkg.version + ".exe");
const args = ["-V2", "-DVERSION=" + pkg.version, "-DSRC=" + path.join(ROOT, "dist", "win-unpacked").replace(/\\/g, "/"), "-DICON=" + path.join(ROOT, "build", "icon.ico").replace(/\\/g, "/"), "-DOUT=" + out.replace(/\\/g, "/"), path.join(ROOT, "build", "installer.nsi")];
if (bin && fs.existsSync(bin)) run(bin, args, { NSISDIR: nsis }); else run("makensis", args);
console.log("\nInstaller siap: " + out + " (" + Math.round(fs.statSync(out).size / 1048576) + " MB)");
