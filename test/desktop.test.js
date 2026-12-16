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

test("UI: panel memakai font lokal (tanpa internet), sistem desain bersama, dan semua ID yang dibutuhkan JS ada", async () => {
  const pub = path.join(ROOT, "public"), app = fs.readFileSync(path.join(pub, "app.html"), "utf8"), ed = fs.readFileSync(path.join(pub, "editor.html"), "utf8"), css = fs.readFileSync(path.join(pub, "assets", "ui.css"), "utf8");
  for (const [n, h] of [["app.html", app], ["editor.html", ed]]) { assert.ok(h.includes('/assets/ui.css'), n + " harus memakai ui.css"); assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(h), n + " tidak boleh memuat font dari internet"); }
  for (const m of css.matchAll(/url\(\/assets\/([\w.-]+\.woff2)\)/g)) assert.ok(fs.existsSync(path.join(pub, "assets", m[1])), m[1] + " harus ada");
  const ids = new Set([...app.matchAll(/ id="([^"]+)"/g)].map(m => m[1])); assert.equal(ids.size, [...app.matchAll(/ id="([^"]+)"/g)].length, "ID tidak boleh dobel");
  for (const m of app.matchAll(/\$\("([A-Za-z0-9_]+)"\)/g)) assert.ok(ids.has(m[1]) || ["f_"].some(p => m[1].startsWith(p)), "JS memakai #" + m[1] + " yang tidak ada di markup");
  for (const g of ["ringkasan", "interaksi", "koneksi", "pengaturan", "sistem"]) { assert.ok(app.includes('data-g="' + g + '"'), g); }
  const cards = [...app.matchAll(/<div class="card[^"]*" data-g="(\w+)"/g)]; assert.ok(cards.length >= 11, "semua kartu Kontrol live harus masuk satu sub-tab");
  // dilayani server dengan tipe yang benar
  const port = await findFreePort(19300), dir = fs.mkdtempSync(path.join(os.tmpdir(), "ld-ui-"));
  const c = spawn(process.execPath, [path.join(ROOT, "src", "server.js"), "--no-tiktok"], { stdio: "ignore", env: { ...process.env, PORT: String(port), DATA_DIR: dir } });
  try {
    const get = p => new Promise((res, rej) => require("http").get({ host: "127.0.0.1", port, path: p }, r => { const b = []; r.on("data", d => b.push(d)); r.on("end", () => res({ s: r.statusCode, t: r.headers["content-type"], n: Buffer.concat(b).length })); }).on("error", rej));
    let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await get("/healthz")).s === 200; } catch (e) { await new Promise(r => setTimeout(r, 150)); } }
    assert.ok(up, "server naik");
    const f = await get("/assets/inter-latin.woff2"); assert.equal(f.s, 200); assert.equal(f.t, "font/woff2"); assert.ok(f.n > 10000);
    const u = await get("/assets/ui.css"); assert.equal(u.s, 200); assert.match(u.t, /text\/css/);
    assert.equal((await get("/assets/..%2Fserver.js")).s, 404); assert.equal((await get("/assets/x.exe")).s, 404);
  } finally { try { c.kill("SIGKILL"); } catch (e) {} fs.rmSync(dir, { recursive: true, force: true }); }
});
