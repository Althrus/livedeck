// Launcher: buka OBS (opsional) dan LiveDeck di browser, lalu jalankan server di bawah pengawasan.
// Tidak ada pertanyaan di CMD: username TikTok, password OBS, dll. diisi dari GUI (Kontrol live > Koneksi). File .env hanya cadangan opsional.
//
// Server dijalankan sebagai PROSES ANAK. Manfaatnya:
//  - Jika server macet/terblokir/crash, pengawas ini mematikan dan menjalankannya ulang otomatis (lihat scripts/supervisor.js).
//  - Proses anak tidak menempel ke jendela CMD, jadi mengklik jendela ini (mode Select/QuickEdit di Windows) tidak bisa menjedanya.
// --no-supervisor (atau LIVEDECK_NO_SUPERVISOR=1) menjalankan server langsung di proses ini, seperti dulu (untuk debugging).
const fs = require("fs"), path = require("path"), http = require("http"), { spawn, spawnSync } = require("child_process");
const { ROOT, loadEnvFile } = require("../src/config");
const connLib = require("../src/connection");
const { createSupervisor } = require("./supervisor");
const argv = process.argv.slice(2).filter(a => a !== "--no-open");

function plog(msg) {   // catatan pengawas: layar + data/log.txt
  console.log(msg);
  try { fs.appendFile(path.join(ROOT, "data", "log.txt"), new Date().toISOString().replace("T", " ").slice(0, 19) + " INFO [pengawas] " + msg + "\n", () => {}); } catch (e) {}
}

(async () => {
  loadEnvFile();

  const exe = connLib.load(path.join(ROOT, "data")).obsExe || process.env.OBS_EXE;   // lokasi dari GUI diutamakan
  if (exe && fs.existsSync(exe) && process.platform === "win32" && !/obs64\.exe/i.test(spawnSync("tasklist", ["/fi", "imagename eq obs64.exe"], { encoding: "utf8" }).stdout || "")) {
    console.log("Membuka OBS..."); spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: "ignore" }).unref();
  }
  if (!process.argv.includes("--no-open") && !process.env.NO_BROWSER) {
    const url = "http://localhost:" + (process.env.PORT || 8080) + "/";
    setTimeout(() => {
      const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
      try { spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); } catch (e) {}
    }, 3500);
  }

  if (argv.includes("--no-supervisor") || /^(1|true)$/i.test(process.env.LIVEDECK_NO_SUPERVISOR || "")) {
    return require("../src/server").main(argv.filter(a => a !== "--no-supervisor"));
  }

  const port = Number(process.env.PORT) || 8080, host = process.env.HOST && !/^(0\.0\.0\.0|::|localhost)$/.test(process.env.HOST) ? process.env.HOST : "127.0.0.1";
  const health = () => new Promise(res => {
    const req = http.get({ host, port, path: "/healthz", timeout: 4000, headers: { Host: host + ":" + port } }, r => { r.resume(); res(r.statusCode === 200); });
    req.on("timeout", () => { req.destroy(); res(false); }); req.on("error", () => res(false));
  });
  const serverFile = process.env.LIVEDECK_SERVER_FILE || path.join(__dirname, "..", "src", "server.js");
  const sup = createSupervisor({
    log: plog, health,
    timing: Object.fromEntries([["checkMs", "LIVEDECK_CHECK_MS"], ["failLimit", "LIVEDECK_FAIL_LIMIT"], ["graceMs", "LIVEDECK_GRACE_MS"], ["restartDelayMs", "LIVEDECK_RESTART_MS"]].filter(([, e]) => process.env[e]).map(([k, e]) => [k, Number(process.env[e])])),   // hanya untuk pengujian
    spawnChild: () => {
      const c = spawn(process.execPath, [serverFile, ...argv.filter(a => a !== "--no-supervisor")], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, LIVEDECK_SUPERVISED: "1" } });
      c.stdout.on("data", d => process.stdout.write(d)); c.stderr.on("data", d => process.stderr.write(d));   // selalu dikuras agar anak tidak tertahan
      return c;
    },
    onGiveUp: () => process.exit(1),
  });
  const bye = () => { sup.stop(); setTimeout(() => process.exit(0), 200); };
  process.on("SIGINT", bye); process.on("SIGTERM", bye);
  sup.start();
})();
