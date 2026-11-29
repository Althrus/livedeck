// Launcher: pasang .env jika belum ada, buka OBS (opsional) dan panel, lalu jalankan server.
const fs = require("fs"), path = require("path"), { spawn, spawnSync } = require("child_process");
const { ROOT, loadEnvFile } = require("../src/config");
const argv = process.argv.slice(2);

(async () => {
  const demoOnly = argv.includes("--demo") || argv.includes("--no-tiktok");
  if (!fs.existsSync(path.join(ROOT, ".env")) && !demoOnly) {
    if (process.stdin.isTTY) { spawnSync(process.execPath, [path.join(__dirname, "setup.js")], { stdio: "inherit" }); }
    else { console.log("File .env belum ada. Jalankan: npm run setup"); process.exit(1); }
  }
  loadEnvFile();

  const exe = process.env.OBS_EXE;
  if (exe && fs.existsSync(exe) && process.platform === "win32" && !/obs64\.exe/i.test(spawnSync("tasklist", ["/fi", "imagename eq obs64.exe"], { encoding: "utf8" }).stdout || "")) {
    console.log("Membuka OBS..."); spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: "ignore" }).unref();
  }
  if (!argv.includes("--no-open") && !process.env.NO_BROWSER) {
    const url = "http://localhost:" + (process.env.PORT || 8080) + "/panel";
    setTimeout(() => {
      const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
      try { spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); } catch (e) {}
    }, 3500);
  }
  require("../src/server").main(argv.filter(a => a !== "--no-open"));
})();
