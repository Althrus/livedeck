// Aplikasi desktop (Electron): fungsi bantu, penjaga server yatim, dan konfigurasi paket.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), net = require("net"), { spawn } = require("child_process");
const { findFreePort, isFree, fitBounds, readJson, writeJson } = require("../electron/helpers");
const { watchParent } = require("../src/parent-watch");
const ROOT = path.join(__dirname, "..");

test("findFreePort melewati port yang sedang dipakai", async () => {
  const base = 19080, srv = net.createServer(); await new Promise(r => srv.listen(base, "127.0.0.1", r));
  try { assert.equal(await isFree(base), false); assert.equal(await findFreePort(base, 5), base + 1); }
  finally { await new Promise(r => srv.close(r)); }
  assert.equal(await findFreePort(base, 5), base);
});

test("fitBounds: posisi tersimpan dipakai hanya jika masih terlihat di layar", () => {
  const areas = [{ x: 0, y: 0, width: 1920, height: 1040 }], def = { width: 1280, height: 820, minWidth: 900, minHeight: 600 };
  assert.deepEqual(fitBounds(null, areas, def), { width: 1280, height: 820 });
  assert.deepEqual(fitBounds({ x: 100, y: 50, width: 1000, height: 700 }, areas, def), { width: 1000, height: 700, x: 100, y: 50 });
  assert.deepEqual(fitBounds({ x: 3000, y: 50, width: 1000, height: 700 }, areas, def), { width: 1000, height: 700 });          // monitor kedua dicabut
  assert.deepEqual(fitBounds({ x: 10, y: 10, width: 100, height: 100 }, areas, def), { width: 900, height: 600, x: 10, y: 10 }); // tidak lebih kecil dari minimum
  assert.deepEqual(fitBounds({ x: 0, y: 0, width: 9999, height: 9999 }, areas, def), { width: 1920, height: 1040, x: 0, y: 0 });
  assert.deepEqual(fitBounds({ x: "a", y: NaN, width: null }, areas, def), { width: 1280, height: 820 });                        // file rusak
});

test("readJson/writeJson: file rusak tidak menjatuhkan aplikasi", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "ld-prefs-")), f = path.join(d, "sub", "prefs.json");
  assert.deepEqual(readJson(f, { a: 1 }), { a: 1 });
  writeJson(f, { closeAction: "tray" }); assert.deepEqual(readJson(f), { closeAction: "tray" });
  fs.writeFileSync(f, "{rusak"); assert.deepEqual(readJson(f, {}), {});
  fs.rmSync(d, { recursive: true, force: true });
});

test("watchParent memanggil onGone saat induk hilang dan tidak sebelumnya", async () => {
  let up = true, gone = 0;
  const stop = watchParent(4242, () => gone++, { ms: 20, alive: () => up });
  await new Promise(r => setTimeout(r, 70)); assert.equal(gone, 0);
  up = false; await new Promise(r => setTimeout(r, 80)); assert.equal(gone, 1);
  await new Promise(r => setTimeout(r, 80)); assert.equal(gone, 1, "hanya sekali"); stop();
  assert.equal(typeof watchParent("abc", () => {}), "function"); assert.equal(typeof watchParent(process.pid, () => {}), "function");   // masukan tidak valid / diri sendiri: tidak melakukan apa-apa
});

test("server berhenti sendiri jika aplikasi induknya sudah mati (tidak ada server yatim yang menahan port)", async () => {
  const dead = spawn(process.execPath, ["-e", ""]); await new Promise(r => dead.on("exit", r));
  const port = await findFreePort(19200), dir = fs.mkdtempSync(path.join(os.tmpdir(), "ld-orphan-"));
  const c = spawn(process.execPath, [path.join(ROOT, "src", "server.js"), "--no-tiktok"], { stdio: "ignore", env: { ...process.env, PORT: String(port), DATA_DIR: dir, LIVEDECK_PARENT_PID: String(dead.pid) } });
  try {
    const code = await Promise.race([new Promise(r => c.on("exit", r)), new Promise(r => setTimeout(() => r("masih hidup"), 9000))]);
    assert.equal(code, 0, "server harus keluar dengan kode 0");
  } finally { try { c.kill("SIGKILL"); } catch (e) {} fs.rmSync(dir, { recursive: true, force: true }); }
});

test("PAKET: konfigurasi installer lengkap dan kode desktop tidak memakai proses sinkron", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")), b = pkg.build;
  assert.equal(pkg.main, "electron/main.js");
  for (const f of ["electron/main.js", "electron/helpers.js", "build/icon.ico", "build/icon.png", "build/after-pack.js", b.afterPack]) assert.ok(fs.existsSync(path.join(ROOT, f)), f + " harus ada");
  for (const g of ["electron/**", "src/**", "public/**", "profiles/**", "scripts/supervisor.js"]) assert.ok(b.files.includes(g), g + " harus ikut dikemas");
  assert.ok(!b.files.some(g => /^(data|test|docs|\.env)/.test(g)), "data pengguna, tes, dan .env tidak boleh ikut");
  assert.equal(b.nsis.deleteAppDataOnUninstall, false, "uninstall tidak boleh menghapus pengaturan pengguna");
  assert.equal(b.nsis.oneClick, false); assert.equal(b.nsis.perMachine, false, "per pengguna: tidak perlu hak admin");
  for (const k of ["electron", "electron-builder", "resedit"]) assert.match(pkg.devDependencies[k], /^\d+\.\d+\.\d+$/, k + " dipatok ke versi persis");
  for (const k of ["electron", "electron-builder", "resedit"]) assert.ok(!(k in pkg.dependencies), k + " hanya perkakas build, bukan dependensi runtime");
  const ico = fs.readFileSync(path.join(ROOT, "build", "icon.ico")); assert.equal(ico.readUInt16LE(2), 1); assert.ok(ico.readUInt16LE(4) >= 6, "ICO berisi banyak ukuran");
  const code = fs.readFileSync(path.join(ROOT, "electron", "main.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.ok(!/\b(execSync|execFileSync|spawnSync)\b/.test(code), "main.js tidak boleh memblokir dengan proses sinkron");
  assert.ok(/ELECTRON_RUN_AS_NODE/.test(code) && /LIVEDECK_PARENT_PID/.test(code));
  assert.ok(/delete env\.HOST/.test(code) && /delete env\.ALLOW_LAN/.test(code), "server desktop tidak boleh terbuka ke jaringan karena variabel lingkungan");
});
