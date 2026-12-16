// LiveDeck Desktop: membungkus server LiveDeck dalam satu aplikasi Windows. Tidak perlu Node.js, CMD, atau browser.
// - Server tetap berjalan sebagai proses anak di bawah pengawas (scripts/supervisor.js): macet/crash dipulihkan otomatis.
// - Panel kontrol tampil di jendela aplikasi sendiri; overlay untuk OBS/TikTok LIVE Studio tetap berupa alamat lokal (/overlay).
// - Menutup jendela menyembunyikannya ke tray agar overlay tidak mati di tengah live (bisa diubah di dialog pertama).
"use strict";
const { app, BrowserWindow, Tray, Menu, shell, dialog, nativeImage, clipboard, session } = require("electron");
const path = require("path"), fs = require("fs"), http = require("http"), { spawn, execFile } = require("child_process");
const { findFreePort, fitBounds, readJson, writeJson } = require("./helpers");
const { createSupervisor } = require("../scripts/supervisor");
const connLib = require("../src/connection");

if (!app.requestSingleInstanceLock()) { app.quit(); return; }   // sudah ada LiveDeck yang berjalan: yang itu saja yang dibuka (lihat second-instance)

const ROOT = path.join(__dirname, "..");
const DEV = process.argv.includes("--dev");
const SHOT = (process.argv.find(a => a.startsWith("--smoke-shot=")) || "").slice(13);   // hanya untuk uji otomatis: simpan tangkapan layar lalu keluar
const ICON = path.join(ROOT, "build", "icon.png");
const DEFAULT_PORT = 8080;
app.setAppUserModelId("id.caswan.livedeck");

const dataDir = process.env.LIVEDECK_DATA_DIR || path.join(app.getPath("userData"), "data");
const prefsFile = path.join(app.getPath("userData"), "prefs.json");
fs.mkdirSync(dataDir, { recursive: true });
const prefs = readJson(prefsFile, {});
const savePrefs = () => writeJson(prefsFile, prefs);
const plog = msg => { try { fs.appendFile(path.join(dataDir, "log.txt"), new Date().toISOString().replace("T", " ").slice(0, 19) + " INFO [aplikasi] " + msg + "\n", () => {}); } catch (e) {} };

let win = null, tray = null, sup = null, port = 0, quitting = false, stderrLines = 0;
const origin = () => "http://127.0.0.1:" + port;
const overlayUrl = () => "http://localhost:" + port + "/overlay";

// ---------- server ----------
const healthz = p => new Promise(res => {
  const req = http.get({ host: "127.0.0.1", port: p, path: "/healthz", timeout: 4000, headers: { Host: "127.0.0.1:" + p } }, r => { r.resume(); res(r.statusCode === 200); });
  req.on("timeout", () => { req.destroy(); res(false); }); req.on("error", () => res(false));
});
async function waitReady(p, maxMs) {
  const t0 = Date.now();
  while (!quitting && Date.now() - t0 < maxMs) { if (await healthz(p)) return true; await new Promise(r => setTimeout(r, 400)); }
  return false;
}
function startServer() {
  const serverFile = path.join(ROOT, "src", "server.js");
  sup = createSupervisor({
    log: plog,
    health: () => healthz(port),
    spawnChild: () => {
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1", LIVEDECK_SUPERVISED: "1", LIVEDECK_PARENT_PID: String(process.pid), DATA_DIR: dataDir, PORT: String(port), NO_BROWSER: "1" };
      delete env.HOST; delete env.ALLOW_LAN;   // variabel umum di PC pengembang; jangan sampai membuka server ke jaringan/mengubah alamat
      const c = spawn(process.execPath, [serverFile], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env });
      c.stdout.on("data", () => {});   // selalu dikuras agar anak tidak tertahan; catatan lengkap ditulis server sendiri ke data/log.txt
      c.stderr.on("data", d => { if (stderrLines++ < 20) plog("[server stderr] " + String(d).slice(0, 400).replace(/\s+/g, " ")); });
      return c;
    },
    onGiveUp: () => {
      if (quitting) return;
      dialog.showErrorBox("LiveDeck berhenti", "Server LiveDeck berhenti berulang kali dan tidak bisa dipulihkan.\n\nCatatan ada di:\n" + path.join(dataDir, "log.txt") + "\n\nTutup LiveDeck lalu buka lagi. Jika terus terjadi, kirim file catatan itu saat melapor.");
      quitApp();
    },
  });
  sup.start();
}

// ---------- OBS otomatis (lokasi diisi di Kontrol live > Koneksi) ----------
function maybeOpenObs() {
  if (process.platform !== "win32") return;
  let exe = ""; try { exe = connLib.load(dataDir).obsExe || ""; } catch (e) {}
  if (!exe || !fs.existsSync(exe)) return;
  execFile("tasklist", ["/fi", "imagename eq obs64.exe"], { windowsHide: true }, (err, out) => {
    if (/obs64\.exe/i.test(out || "")) return;
    try { spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: "ignore" }).on("error", () => {}).unref(); plog("OBS dibuka otomatis"); } catch (e) {}
  });
}

// ---------- jendela ----------
const page = (title, body, spin) => "data:text/html;charset=utf-8," + encodeURIComponent(
  '<!doctype html><meta charset="utf-8"><title>LiveDeck</title><style>html,body{height:100%;margin:0;background:#1d1a20;color:#f1f2f4;font:15px/1.6 system-ui,"Segoe UI",sans-serif}' +
  "body{display:flex;align-items:center;justify-content:center;text-align:center}div{max-width:480px;padding:24px}h1{font-size:20px;margin:16px 0 8px}p{color:#aeabb4;margin:0}" +
  ".s{width:34px;height:34px;margin:0 auto;border:3px solid #322d38;border-top-color:#d21f3c;border-radius:50%;animation:r 1s linear infinite}@keyframes r{to{transform:rotate(360deg)}}</style>" +
  "<div>" + (spin ? '<div class="s"></div>' : "") + "<h1>" + title + "</h1><p>" + body + "</p></div>");

function createWindow() {
  const def = { width: 1280, height: 820, minWidth: 900, minHeight: 600 };
  const { screen } = require("electron");
  const b = fitBounds(prefs.bounds, screen.getAllDisplays().map(d => d.workArea), def);
  win = new BrowserWindow({ ...b, minWidth: def.minWidth, minHeight: def.minHeight, show: false, backgroundColor: "#1d1a20", title: "LiveDeck", icon: ICON, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, devTools: DEV } });
  if (prefs.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.loadURL(page("Memulai LiveDeck…", "Menyiapkan server lokal, sebentar saja.", true));

  let t = null;
  const remember = () => { clearTimeout(t); t = setTimeout(() => { if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return; prefs.maximized = win.isMaximized(); if (!prefs.maximized) prefs.bounds = win.getBounds(); savePrefs(); }, 600); };
  win.on("resize", remember); win.on("move", remember); win.on("maximize", remember); win.on("unmaximize", remember);

  win.on("close", e => {
    if (quitting) return;
    if (prefs.closeAction === "quit") { quitApp(); e.preventDefault(); return; }
    e.preventDefault();
    if (prefs.closeAction === "tray") { win.hide(); return; }
    dialog.showMessageBox(win, { type: "question", title: "Tutup LiveDeck", message: "Sembunyikan LiveDeck, atau keluar sepenuhnya?",
      detail: "Jika sedang live, pilih Sembunyikan: overlay di OBS tetap berjalan dan LiveDeck tetap ada di ikon dekat jam (klik kanan > Keluar untuk menutup).",
      buttons: ["Sembunyikan (overlay tetap jalan)", "Keluar sepenuhnya", "Batal"], defaultId: 0, cancelId: 2, noLink: true, checkboxLabel: "Ingat pilihan saya" })
      .then(r => {
        if (r.response === 2) return;
        if (r.checkboxChecked) { prefs.closeAction = r.response === 0 ? "tray" : "quit"; savePrefs(); }
        if (r.response === 0) win.hide(); else quitApp();
      });
  });

  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: "deny" }; });   // tautan luar dibuka di browser, bukan di jendela ini
  wc.on("will-navigate", (e, url) => { if (url.startsWith("data:")) return; let o = ""; try { o = new URL(url).origin; } catch (x) {} if (o !== origin()) { e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); } });
  wc.on("before-input-event", (e, i) => {
    if (i.type !== "keyDown") return;
    const k = String(i.key).toLowerCase(), c = i.control || i.meta;
    if (k === "f5" || (c && k === "r")) { wc.reload(); e.preventDefault(); }
    else if (k === "f11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (c && (k === "=" || k === "+")) { wc.setZoomLevel(Math.min(3, wc.getZoomLevel() + 0.5)); e.preventDefault(); }
    else if (c && k === "-") { wc.setZoomLevel(Math.max(-3, wc.getZoomLevel() - 0.5)); e.preventDefault(); }
    else if (c && k === "0") { wc.setZoomLevel(0); e.preventDefault(); }
    else if (DEV && (k === "f12" || (c && i.shift && k === "i"))) { wc.toggleDevTools(); e.preventDefault(); }
  });
  wc.on("context-menu", (e, p) => {   // Electron tidak punya menu klik-kanan bawaan: tanpa ini Tempel (username, password OBS) tidak bisa lewat mouse
    const t = [];
    if (p.isEditable) t.push({ role: "cut", label: "Potong", enabled: p.editFlags.canCut }, { role: "copy", label: "Salin", enabled: p.editFlags.canCopy }, { role: "paste", label: "Tempel", enabled: p.editFlags.canPaste }, { type: "separator" }, { role: "selectAll", label: "Pilih semua" });
    else if (p.selectionText) t.push({ role: "copy", label: "Salin" });
    if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
  });
}
const showWindow = () => { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.setToolTip("LiveDeck: overlay berjalan di " + overlayUrl());
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Buka LiveDeck", click: showWindow },
      { label: "Salin alamat overlay (untuk OBS)", click: () => clipboard.writeText(overlayUrl()) },
      { label: "Buka folder data", click: () => shell.openPath(dataDir) },
      { label: "Buka catatan (log)", click: () => shell.openPath(path.join(dataDir, "log.txt")) },
      { type: "separator" },
      { label: "Keluar", click: quitApp },
    ]));
    tray.on("click", showWindow);
  } catch (e) { plog("Ikon tray gagal dibuat: " + e.message); }
}

function quitApp() { quitting = true; app.quit(); }
app.on("before-quit", () => { quitting = true; if (sup) sup.stop(); });
app.on("window-all-closed", () => {});   // tetap hidup di tray; keluar hanya lewat quitApp()
app.on("second-instance", showWindow);

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === "clipboard-sanitized-write"));   // tombol "Salin URL" boleh; kamera/mikrofon/lokasi dll. ditolak
  session.defaultSession.setPermissionCheckHandler((wc, perm) => perm === "clipboard-sanitized-write");
  port = await findFreePort(Number(process.env.LIVEDECK_PORT) || DEFAULT_PORT);
  if (!port) { dialog.showErrorBox("LiveDeck", "Tidak ada port yang bebas di PC ini (8080 dan sesudahnya). Tutup program lain lalu coba lagi."); return quitApp(); }
  plog("LiveDeck desktop " + app.getVersion() + " mulai; port " + port + "; data: " + dataDir);
  createWindow(); createTray(); startServer(); maybeOpenObs();

  const ok = await waitReady(port, 45000);
  if (quitting) return;
  if (!ok) return win.loadURL(page("LiveDeck belum siap", "Server tidak menjawab dalam 45 detik. Tutup LiveDeck (ikon dekat jam > Keluar) lalu buka lagi. Catatan: " + path.join(dataDir, "log.txt").replace(/&/g, "&amp;").replace(/</g, "&lt;")));
  await win.loadURL(origin() + "/");
  if (SHOT) { await new Promise(r => setTimeout(r, 1500)); fs.writeFileSync(SHOT, (await win.webContents.capturePage()).toPNG()); return quitApp(); }
  if (port !== DEFAULT_PORT && !prefs.portWarned) {
    prefs.portWarned = true; savePrefs();
    dialog.showMessageBox(win, { type: "info", title: "Port berbeda", message: "Port " + DEFAULT_PORT + " sedang dipakai program lain.", detail: "LiveDeck memakai port " + port + ". Alamat overlay untuk OBS menjadi:\n" + overlayUrl() + "\n\n(Mungkin LiveDeck versi lama masih berjalan. Jika sudah ditutup, buka ulang aplikasi ini agar kembali ke port " + DEFAULT_PORT + ".)", buttons: ["Mengerti"] });
  }
});
