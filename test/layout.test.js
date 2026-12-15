const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const L = require("../src/layout");
const { boot, client, until } = require("./helpers");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ld-lay-"));
const get = (port, p) => new Promise((res, rej) => http.get({ host: "127.0.0.1", port, path: p }, r => { let b = ""; r.on("data", d => b += d); r.on("end", () => res({ status: r.statusCode, type: r.headers["content-type"], body: b })); }).on("error", rej));

test("posisi bawaan lengkap dan masuk akal untuk semua kanvas", () => {
  for (const [c, cv] of Object.entries(L.CANVASES)) {
    const w = L.sanitizeWidgets({}, c);
    assert.deepEqual(Object.keys(w).sort(), L.WIDGET_IDS.slice().sort(), c);
    for (const [id, x] of Object.entries(w)) {
      assert.ok(["left", "center", "right"].includes(x.anchor), c + "/" + id);
      assert.ok(x.x >= 0 && x.x <= cv.w && x.y >= 0 && x.y <= cv.h, c + "/" + id + " di dalam kanvas");
      assert.ok(x.scale > 0); assert.equal(x.visible, !["boss", "war", "jar", "chatfeed"].includes(id), id + ": widget opsional (mini-game, feed chat) tersembunyi sampai dinyalakan; feed gift terlihat");
    }
  }
});

test("sanitizer tema: warna, rentang, font, null aksen", () => {
  const t = L.sanitizeTheme({ accent: "#ABCDEF", surface: "red", line: "#12345", text: "#ffffff", radius: 999, cardOpacity: -3, scale: "2.5", font: "comic", scrim: "ya", hack: 1 });
  assert.equal(t.accent, "#abcdef"); assert.equal(t.surface, L.THEME_DEFAULT.surface); assert.equal(t.line, L.THEME_DEFAULT.line); assert.equal(t.text, "#ffffff");
  assert.equal(t.radius, 60); assert.equal(t.cardOpacity, 0.2); assert.equal(t.scale, 2); assert.equal(t.font, "default"); assert.equal(t.scrim, true); assert.equal(t.hack, undefined);
  assert.equal(L.sanitizeTheme({ accent: null }, { ...L.THEME_DEFAULT, accent: "#111111" }).accent, null);
  assert.equal(L.sanitizeTheme({ font: "__proto__" }).font, "default");
  assert.deepEqual(L.sanitizeTheme("bukan objek"), L.THEME_DEFAULT);
});

test("sanitizer widget: batas angka, anchor, opsi sesuai skema, kunci asing dibuang", () => {
  const base = L.sanitizeWidgets({}, "portrait");
  const w = L.sanitizeWidgets({
    goal: { x: 1e9, y: -1e9, scale: 99, opacity: 0, z: 1000, anchor: "diagonal", visible: "ya", locked: true, opts: { label: "  Hai\u0000\u0007  " + "x".repeat(200), showBar: false, evil: "<script>" } },
    tops: { opts: { rows: 99, title: 123 } }, spec: { opts: { rotateSec: "abc", cpu: "nope" } }, alert: { opts: { speed: 0.04 } },
    nonexistent: { x: 5 }
  }, "portrait", base);
  assert.equal(w.goal.x, 6000); assert.equal(w.goal.y, -3000); assert.equal(w.goal.scale, 4); assert.equal(w.goal.opacity, 0.1); assert.equal(w.goal.z, 99);
  assert.equal(w.goal.anchor, base.goal.anchor); assert.equal(w.goal.visible, true); assert.equal(w.goal.locked, true);
  assert.equal(w.goal.opts.label.length, 24); assert.ok(!/[\u0000-\u001f]/.test(w.goal.opts.label)); assert.equal(w.goal.opts.showBar, false); assert.equal(w.goal.opts.evil, undefined);
  assert.equal(w.tops.opts.rows, 5); assert.equal(w.tops.opts.title, "Top gifter"); assert.equal(w.spec.opts.rotateSec, 5); assert.equal(w.spec.opts.cpu, true); assert.equal(w.alert.opts.speed, 0.5);
  assert.equal(w.nonexistent, undefined);
});

test("tidak rentan prototype pollution", () => {
  const evil = JSON.parse('{"__proto__":{"polluted":1},"goal":{"__proto__":{"polluted":2},"opts":{"__proto__":{"polluted":3}}},"theme":{"__proto__":{"polluted":4}}}');
  L.sanitizeWidgets(evil, "portrait"); L.sanitizeTheme(evil.theme);
  assert.equal({}.polluted, undefined); assert.equal(Object.prototype.polluted, undefined);
});

test("penyimpanan: tahan banting, persisten, kanvas terpisah", () => {
  const dir = tmp(); let s = L.createLayoutStore(dir);
  s.set({ canvas: "landscape", widgets: { live: { x: 123, y: 45 } }, theme: { accent: "#00ff00" } }); s.flush();
  s = L.createLayoutStore(dir); const g = s.get();
  assert.equal(g.canvas, "landscape"); assert.equal(g.w, 1920); assert.equal(g.widgets.live.x, 123); assert.equal(g.theme.accent, "#00ff00"); assert.ok(g.theme.fonts.head.includes("Outfit"));
  s.set({ canvas: "portrait" }); assert.equal(s.get().widgets.live.x, 1040, "portrait punya layout sendiri");
  s.set({ canvas: "landscape" }); assert.equal(s.get().widgets.live.x, 123);
  s.resetCanvas("landscape"); assert.equal(s.get().widgets.live.x, 40);
  fs.writeFileSync(path.join(dir, "layout.json"), "{rusak"); assert.equal(L.createLayoutStore(dir).get().canvas, "portrait", "file rusak → bawaan");
  fs.writeFileSync(path.join(dir, "layout.json"), JSON.stringify({ canvas: "../x", layouts: { portrait: { widgets: { goal: { x: "banyak" } } } } }));
  assert.equal(L.createLayoutStore(dir).get().widgets.goal.x, 1040);
});

test("preset: simpan, daftar, muat, hapus, nama berbahaya, impor tidak valid", () => {
  const dir = tmp(), s = L.createLayoutStore(dir);
  s.set({ theme: { accent: "#123456" }, widgets: { goal: { x: 77 } } });
  const id = s.savePreset("Preset Saya!!"); assert.equal(id, "preset-saya");
  s.set({ theme: { accent: "#ffffff" }, widgets: { goal: { x: 5 } } });
  s.loadPreset("preset-saya"); assert.equal(s.get().widgets.goal.x, 77); assert.equal(s.get().theme.accent, "#123456");
  assert.deepEqual(s.listPresets().map(p => p.id), ["preset-saya"]);
  assert.throws(() => s.savePreset("   "), /kosong/);
  const safe = s.savePreset("../../etc"); assert.equal(safe, "etc"); assert.ok(fs.existsSync(path.join(dir, "presets", "etc.json")), "nama dibersihkan, file tetap di folder presets");
  for (const bad of ["../layout", "..\\x", "a/b", "/etc/passwd", ""]) assert.throws(() => s.loadPreset(bad), undefined, bad);
  s.flush(); s.set({ theme: { accent: "#222222" } }); s.flush();
  s.deletePreset("../layout"); assert.ok(fs.existsSync(path.join(dir, "layout.json")), "deletePreset tidak bisa menghapus file di luar presets/");
  s.deletePreset("etc");
  assert.throws(() => s.applyPreset(null)); assert.throws(() => s.applyPreset({ foo: 1 })); assert.throws(() => s.applyPreset([]));
  s.deletePreset("preset-saya"); assert.deepEqual(s.listPresets(), []);
  assert.equal(L.slug("../../Etc/Passwd"), "etcpasswd");
});

test("server: layout dikirim saat konek, saveLayout disiarkan, reset, preset lewat WebSocket", async () => {
  const t = await boot(), a = await client(t.port), b = await client(t.port);
  const init = a.alerts; // (tidak dipakai) — pastikan pesan layout awal diterima
  const lay = []; a.ws.on("message", r => { const m = JSON.parse(r); if (m.t === "layout") lay.push(m); });
  b.ws.on("message", r => { const m = JSON.parse(r); if (m.t === "layout") lay.push({ ...m, to: "b" }); });
  a.send({ cmd: "saveLayout", cid: "A", layout: { theme: { accent: "#ff0000" }, widgets: { viewers: { x: 321, scale: 1.5 } } } });
  await until(() => lay.length >= 2);
  const m = lay.find(x => x.to === "b"); assert.equal(m.cid, "A"); assert.equal(m.layout.widgets.viewers.x, 321); assert.equal(m.layout.widgets.viewers.scale, 1.5); assert.equal(m.layout.theme.accent, "#ff0000");
  a.send({ cmd: "savePreset", name: "Uji" }); await until(() => a.state.presets.length === 1); assert.equal(a.state.presets[0].id, "uji");
  a.send({ cmd: "saveLayout", cid: "A", layout: { widgets: { viewers: { x: 1 } } } }); a.send({ cmd: "loadPreset", id: "uji", cid: null });
  await until(() => lay.filter(x => x.reason === "load").length >= 1); assert.equal(t.app.layout.get().widgets.viewers.x, 321);
  a.send({ cmd: "loadPreset", id: "../../x", cid: null }); await until(() => a.toasts.some(x => /tidak ditemukan/.test(x)));
  a.send({ cmd: "importPreset", preset: "bukan objek" }); await until(() => a.toasts.some(x => /tidak valid/.test(x)));
  a.send({ cmd: "resetLayout", canvas: "portrait", cid: null }); await until(() => lay.some(x => x.reason === "reset")); assert.equal(t.app.layout.get().widgets.viewers.x, 540);
  a.send({ cmd: "deletePreset", id: "uji" }); await until(() => a.state.presets.length === 0);
  t.app.layout.flush(); assert.ok(fs.existsSync(path.join(t.dataDir, "layout.json")));
  a.close(); b.close(); await t.close();
});

test("server: editor, API, dan file aset (tanpa path traversal)", async () => {
  const t = await boot();
  assert.equal((await get(t.port, "/editor")).status, 200);
  const cat = JSON.parse((await get(t.port, "/api/widgets")).body); assert.ok(cat.widgets.goal && cat.canvases.portrait && cat.themes.length >= 4 && cat.fonts.mono.head && cat.defaults.landscape.live);
  assert.equal(JSON.parse((await get(t.port, "/api/layout")).body).canvas, "portrait");
  const js = await get(t.port, "/assets/overlay-edit.js"); assert.equal(js.status, 200); assert.match(js.type, /javascript/);
  assert.equal((await get(t.port, "/assets/editor.js")).status, 200);
  for (const p of ["/assets/../src/server.js", "/assets/..%2Fsrc%2Fserver.js", "/assets/%2e%2e/package.json", "/assets/.env", "/assets/nope.js", "/assets/editor.html", "/assets/", "/assets/sub/x.js"])
    assert.equal((await get(t.port, p)).status, 404, p);
  await t.close();
});
