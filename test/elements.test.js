const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const L = require("../src/layout"), EL = require("../public/assets/elements.js");
const { boot, client, until } = require("./helpers");

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const req = (port, method, p, body, headers = {}) => new Promise((res, rej) => {
  const r = http.request({ host: "127.0.0.1", port, path: p, method, headers: { ...(body ? { "Content-Length": body.length } : {}), ...headers } }, x => { const c = []; x.on("data", d => c.push(d)); x.on("end", () => { const b = Buffer.concat(c); let j = null; try { j = JSON.parse(b.toString()); } catch (e) {} res({ status: x.statusCode, headers: x.headers, body: b, json: j }); }); });
  r.on("error", rej); if (body) r.write(body); r.end();
});

test("elemen kustom: skema, batas, id, tipe tak dikenal, jumlah maksimum", () => {
  const el = L.defaultElement("text", "cabc123"); el.opts.fontSize = 9999; el.opts.color = "merah"; el.opts.align = "diagonal"; el.opts.text = "Halo\nDunia\u0007 <b>x</b>"; el.x = 1e9; el.scale = 99; el.name = "N".repeat(100);
  const out = L.sanitizeCustom([el, { id: "BAD!", type: "text" }, { id: "cnotype", type: "hacker" }, { id: "cabc123", type: "shape" }, "bukan objek", null, { id: "cok00001", type: "shape", opts: { w: -5, fill: "#ABCDEF", shape: "kotak" } }], "portrait", []);
  assert.deepEqual(out.map(c => c.id), ["cabc123", "cok00001"]);
  const t = out[0]; assert.equal(t.opts.fontSize, 400); assert.equal(t.opts.color, "#ffffff"); assert.equal(t.opts.align, "center"); assert.equal(t.opts.text, "Halo\nDunia <b>x</b>"); assert.equal(t.x, 8000); assert.equal(t.scale, 8); assert.equal(t.name.length, 30);
  assert.equal(out[1].opts.w, 5); assert.equal(out[1].opts.fill, "#abcdef"); assert.equal(out[1].opts.shape, "rect");
  const many = Array.from({ length: 100 }, (_, i) => ({ id: "c" + String(i).padStart(5, "0"), type: "text" }));
  assert.equal(L.sanitizeCustom(many, "portrait", []).length, L.MAX_CUSTOM);
  assert.equal(L.sanitizeCustom([el, el], "portrait", []).length, 1, "id ganda dibuang");
  assert.deepEqual(L.sanitizeCustom("bukan array", "portrait", [{ id: "cprev001" }]), [{ id: "cprev001" }], "bukan array → tidak mengubah");
  const e2 = JSON.parse('{"id":"cproto01","type":"text","opts":{"__proto__":{"polluted":1}},"__proto__":{"polluted":2}}'); L.sanitizeCustom([e2], "portrait", []); assert.equal({}.polluted, undefined);
});

test("opsi gambar/font/tanggal: hanya sumber yang aman diterima", () => {
  const mk = (type, opts) => L.sanitizeCustom([{ id: "ctest001", type, opts }], "portrait", [])[0].opts;
  for (const bad of ["javascript:alert(1)", "data:text/html;base64,AAAA", "//evil.com/x.png", "/uploads/../../etc/passwd", "/uploads/a b.png", "file:///etc/passwd", "https://x.com/\"onerror=alert(1)", "ftp://x/y.png"]) assert.equal(mk("image", { src: bad }).src, "", bad);
  for (const good of ["/uploads/logo-ab12.png", "https://cdn.example.com/a/b.gif?x=1", "http://localhost:9000/a.png"]) assert.equal(mk("image", { src: good }).src, good, good);
  assert.equal(mk("image", { src: "/uploads/x.png" }).src, "/uploads/x.png"); assert.equal(L.sanitizeCustom([{ id: "ctest001", type: "image", opts: { src: "/uploads/x.png" } }], "portrait", [{ id: "ctest001", type: "image", x: 1, opts: { src: "/uploads/x.png", w: 240 } }])[0].opts.src, "/uploads/x.png");
  assert.equal(mk("text", { font: "u:evil/../x.ttf" }).font, "head"); assert.equal(mk("text", { font: "u:mine-ab12.woff2" }).font, "u:mine-ab12.woff2"); assert.equal(mk("text", { font: "impact" }).font, "impact"); assert.equal(mk("text", { font: "Comic Sans" }).font, "head");
  assert.equal(mk("clock", { target: "2026-12-31 20:00" }).target, "2026-12-31 20:00"); assert.equal(mk("clock", { target: "2026-12-31T20:00" }).target, "2026-12-31 20:00"); assert.equal(mk("clock", { target: "besok" }).target, "");
  assert.equal(mk("social", { platform: "myspace" }).platform, "tiktok"); assert.equal(mk("ticker", { speed: 5, width: 99999 }).speed, 20); assert.equal(mk("shape", { fillAlpha: 0.123 }).fillAlpha, 0.12);
});

test("penyimpanan: elemen kustom per kanvas, set tanpa 'custom' tidak menghapus, dengan 'custom' menggantikan, preset dan reset", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ld-el-")); let s = L.createLayoutStore(dir);
  const a = L.defaultElement("text", "caaaa001"); a.name = "Judul";
  s.set({ custom: [a] }); s.set({ widgets: { goal: { x: 5 } } }); assert.equal(s.get().custom.length, 1, "update widget bawaan tidak menghapus elemen");
  s.set({ canvas: "landscape" }); assert.equal(s.get().custom.length, 0, "tiap kanvas punya elemen sendiri"); s.set({ canvas: "portrait" });
  s.savePreset("dengan elemen"); s.set({ custom: [] }); assert.equal(s.get().custom.length, 0, "daftar kosong = hapus semua");
  s.loadPreset("dengan-elemen"); assert.equal(s.get().custom[0].name, "Judul");
  s.resetCanvas("portrait"); assert.equal(s.get().custom.length, 1, "reset layout tidak menghapus elemen kustom"); assert.equal(s.get().widgets.goal.x, 1040);
  s.flush(); s = L.createLayoutStore(dir); assert.equal(s.get().custom[0].id, "caaaa001"); assert.equal(s.get().custom[0].opts.text, "Teks baru");
});

test("server: layout dengan elemen kustom disiarkan ke overlay dan editor", async () => {
  const t = await boot(), a = await client(t.port), b = await client(t.port), got = [];
  b.ws.on("message", r => { const m = JSON.parse(r); if (m.t === "layout") got.push(m); });
  const e = L.defaultElement("clock", "cclock01"); e.opts.mode = "uptime";
  a.send({ cmd: "saveLayout", cid: "A", layout: { custom: [e] } }); await until(() => got.length);
  assert.equal(got[0].layout.custom[0].type, "clock"); assert.equal(got[0].layout.custom[0].opts.mode, "uptime");
  assert.equal(JSON.parse((await req(t.port, "GET", "/api/layout")).body).custom.length, 1);
  assert.ok(JSON.parse((await req(t.port, "GET", "/api/widgets")).body).elements.bar.opts.length > 5);
  a.close(); b.close(); await t.close();
});

test("unggahan: tipe dari isi file, SVG/palsu/besar ditolak, penyajian aman, hapus", async () => {
  const t = await boot(), P = t.port;
  const ok = await req(P, "POST", "/api/upload?name=" + encodeURIComponent("../../Logo Saya!.png"), PNG, { "Content-Type": "image/png" });
  assert.equal(ok.status, 200); assert.match(ok.json.name, /^logo-saya-[0-9a-f]{8}\.png$/); assert.equal(ok.json.kind, "image"); assert.equal(ok.json.url, "/uploads/" + ok.json.name);
  assert.equal(JSON.parse((await req(P, "GET", "/api/uploads")).body)[0].name, ok.json.name);
  const got = await req(P, "GET", ok.json.url); assert.equal(got.status, 200); assert.equal(got.headers["content-type"], "image/png"); assert.equal(got.headers["x-content-type-options"], "nosniff"); assert.match(got.headers["content-security-policy"], /sandbox/); assert.ok(got.body.equals(PNG));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.equal((await req(P, "POST", "/api/upload?name=x.svg", svg, { "Content-Type": "image/svg+xml" })).status, 400, "SVG ditolak");
  assert.equal((await req(P, "POST", "/api/upload?name=x.png", Buffer.from("<html><script>alert(1)</script></html>"), { "Content-Type": "image/png" })).status, 400, "ekstensi/MIME palsu ditolak");
  assert.equal((await req(P, "POST", "/api/upload?name=x.png", Buffer.alloc(0))).status, 400);
  const woff2 = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(50)]); const f = await req(P, "POST", "/api/upload?name=Mi%20Font.woff2", woff2); assert.equal(f.json.kind, "font"); assert.equal((await req(P, "GET", f.json.url)).headers["content-type"], "font/woff2");
  const big = await req(P, "POST", "/api/upload?name=big.png", Buffer.concat([PNG, Buffer.alloc(9 * 1024 * 1024)])).catch(e => ({ status: "reset" })); assert.ok(big.status === 413 || big.status === "reset", "terlalu besar ditolak: " + big.status);
  assert.equal((await req(P, "POST", "/api/upload", PNG, { Origin: "http://evil.example.com" })).status, 403, "unggahan lintas situs ditolak");
  assert.equal((await req(P, "POST", "/api/upload", PNG, { Origin: "http://127.0.0.1:" + P })).status, 200, "origin sendiri diterima");
  for (const p of ["/uploads/../../etc/passwd", "/uploads/..%2f..%2fpackage.json", "/uploads/%2e%2e/x.png", "/uploads/.env", "/uploads/a.png/../b.png", "/uploads/x.svg", "/uploads/", "/uploads/%00.png"]) assert.equal((await req(P, "GET", p)).status, 404, p);
  const c = await client(P); c.send({ cmd: "deleteUpload", name: ok.json.name }); await until(() => c.toasts.some(x => /dihapus/.test(x)));
  assert.equal((await req(P, "GET", ok.json.url)).status, 404); c.send({ cmd: "deleteUpload", name: "../layout.json" }); await until(() => c.toasts.some(x => /tidak ditemukan/.test(x)));
  c.close(); await t.close();
});

test("variabel live dan format waktu", () => {
  const S = { viewers: 1234, total: 5000, likes: 99, coins: 1500, followers: 7, startedAt: 1000000, goalNow: 3, goalMax: 10, top: [{ name: "Dedi", coins: 1200 }], topLikes: [{ name: "Joko", likes: 40 }], boss: { name: "Naga", hp: 500, maxHp: 1000, level: 2 }, war: { a: { name: "Merah", wins: 2 }, b: { name: "Biru", wins: 1 } } };
  const now = new Date(2026, 11, 5, 14, 7, 9).getTime(), V = EL.varsFrom(S, now + 0);
  assert.equal(V.viewers, "1.234"); assert.equal(V.goal, "3/10"); assert.equal(V.goalleft, "7"); assert.equal(V.top1, "Dedi"); assert.equal(V.top2, "-"); assert.equal(V.top1coins, "1.200"); assert.equal(V.liker1, "Joko"); assert.equal(V.bosshp, "500/1.000"); assert.equal(V.team1, "Merah"); assert.equal(V.score1, "2"); assert.equal(V.time, "14:07:09"); assert.match(V.date, /2026/);
  assert.equal(EL.expandVars("{viewers} penonton · {tidakada} · {goal}", V), "1.234 penonton · {tidakada} · 3/10");
  assert.equal(EL.expandVars("{__proto__} {constructor}", V), "{__proto__} {constructor}", "kunci prototipe tidak bocor");
  assert.equal(EL.expandVars(null, V), ""); assert.deepEqual(EL.varsFrom(null, now).viewers, "0");
  assert.equal(EL.clockText({ mode: "time", hour12: false, seconds: true }, now), "14:07:09"); assert.equal(EL.clockText({ mode: "time", hour12: true, seconds: false }, now), "2:07 PM");
  assert.equal(EL.clockText({ mode: "uptime", seconds: true }, 1000000 + 3725000, { startedAt: 1000000 }), "01:02:05");
  const o = { mode: "countdown", seconds: true, target: "2026-12-07 14:07", endText: "Mulai!" }; assert.equal(EL.clockText(o, now), "1 hari 23:59:51"); assert.equal(EL.clockText(o, new Date(2026, 11, 8).getTime()), "Mulai!"); assert.equal(EL.clockText({ ...o, target: "" }, now), "—");
  assert.deepEqual(EL.barValue({ source: "followers", max: 100 }, { followers: 25 }), { cur: 25, max: 100, pct: 25 }); assert.equal(EL.barValue({ source: "boss", max: 1 }, S).pct, 50); assert.equal(EL.barValue({ source: "manual", value: 500, max: 100 }, {}).pct, 100); assert.equal(EL.barValue({ source: "goal", max: 1 }, { goalNow: 0, goalMax: 0 }).pct, 0);
  assert.match(EL.fontFace("u:mine-ab12.woff2"), /url\("\/uploads\/mine-ab12\.woff2"\)/); assert.equal(EL.fontFace("u:x\";}body{x:y"), "", "nama font berbahaya tidak menjadi CSS"); assert.match(EL.fontFamily("u:a.ttf"), /LDF_/);
});
