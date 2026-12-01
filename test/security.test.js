const test = require("node:test"), assert = require("node:assert/strict");
const http = require("http"), os = require("os");
const { boot, client } = require("./helpers");

const get = (port, p, headers = {}, host = "127.0.0.1") => new Promise((res, rej) => http.get({ host, port, path: p, headers }, r => { let b = ""; r.on("data", d => b += d); r.on("end", () => res({ status: r.statusCode, headers: r.headers, body: b })); }).on("error", rej));
const lanIp = () => Object.values(os.networkInterfaces()).flat().find(i => i && i.family === "IPv4" && !i.internal)?.address;

test("hanya mendengarkan localhost secara bawaan dan memberi header keamanan", async () => {
  const t = await boot(); assert.equal(t.app.server.address().address, "127.0.0.1");
  const r = await get(t.port, "/panel"); assert.equal(r.status, 200);
  assert.equal(r.headers["x-content-type-options"], "nosniff"); assert.equal(r.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal((await get(t.port, "/tidak-ada")).status, 404);
  assert.equal(JSON.parse((await get(t.port, "/api/profile")).body).id, "the-finals");
  await t.close();
});

test("Host asing ditolak (anti DNS-rebinding), WebSocket dengan Origin asing ditolak", async () => {
  const t = await boot();
  assert.equal((await get(t.port, "/panel", { Host: "evil.example.com:" + t.port })).status, 403);
  await assert.rejects(client(t.port, { headers: { Origin: "http://evil.example.com" } }), e => e.status === 403);
  await assert.rejects(client(t.port, { headers: { Origin: "http://evil.example.com:" + t.port, Host: "evil.example.com:" + t.port } }), e => e.status === 403);
  const ok = await client(t.port, { headers: { Origin: "http://127.0.0.1:" + t.port } }); assert.ok(ok.state); ok.close();
  const noOrigin = await client(t.port); assert.ok(noOrigin.state); noOrigin.close();   // klien non-browser lokal
  await t.close();
});

test("pesan WebSocket yang terlalu besar diputus", async () => {
  const t = await boot(), c = await client(t.port); let closed = false; c.ws.on("close", () => closed = true);
  c.ws.on("error", () => {}); c.ws.send("x".repeat(400 * 1024)); await new Promise(r => setTimeout(r, 300)); assert.equal(closed, true);
  await t.close();
});

test("mode LAN: perangkat lain wajib token (cookie setelah token benar)", { skip: !lanIp() && "tidak ada antarmuka jaringan non-loopback" }, async () => {
  const t = await boot({ allowLan: true }), ip = lanIp();
  assert.equal(t.app.server.address().address, "0.0.0.0"); assert.match(t.app.token, /^[0-9a-f]{32}$/);
  assert.equal((await get(t.port, "/panel", {}, ip)).status, 403, "tanpa token");
  assert.equal((await get(t.port, "/panel?token=salah", {}, ip)).status, 403, "token salah");
  const ok = await get(t.port, "/panel?token=" + t.app.token, {}, ip); assert.equal(ok.status, 200);
  const cookie = ok.headers["set-cookie"][0]; assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/);
  assert.equal((await get(t.port, "/panel", { Cookie: cookie.split(";")[0] }, ip)).status, 200, "cookie diterima");
  assert.equal((await get(t.port, "/panel", {}, "127.0.0.1")).status, 200, "localhost tanpa token");
  await t.close();
});

// ---- regresi: input cacat tidak boleh menjatuhkan server atau melewati pemeriksaan ----
const net = require("net");
// Mengirim byte mentah dan mengembalikan baris pertama balasan. Selesai begitu baris pertama tiba (tidak menunggu soket
// ditutup) dan sabar menunggu hingga 8 detik, karena di mesin yang lambat/sibuk (mis. Windows saat banyak tes jalan paralel)
// koneksi pertama ke server baru bisa memakan waktu lebih dari satu detik.
const raw = (port, payload, host = "127.0.0.1", ms = 8000) => new Promise(res => {
  const s = net.connect(port, host, () => s.write(payload)); let b = "", done = false, tm;
  const first = () => b.split("\r\n")[0] || "(kosong)";
  const fin = v => { if (done) return; done = true; clearTimeout(tm); s.destroy(); res(v); };
  s.on("data", d => { b += d; if (b.includes("\r\n")) fin(first()); });
  s.on("error", () => fin("ERR")); s.on("close", () => fin(first()));
  tm = setTimeout(() => fin(first()), ms);
});

test("URL cacat (mis. 'GET //') dijawab 400 dan server tetap hidup", async () => {
  const t = await boot();
  assert.match(await raw(t.port, "GET // HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n"), /400/);
  assert.equal((await get(t.port, "/panel")).status, 200, "server masih melayani");
  await t.close();
});

test("/uploads/ dengan %-encoding cacat dijawab 400", async () => {
  const t = await boot();
  assert.equal((await get(t.port, "/uploads/%E0%A4%A")).status, 400);
  assert.equal((await get(t.port, "/panel")).status, 200);
  await t.close();
});

test("request dengan header proxy/tunnel tidak dianggap loopback tepercaya", async () => {
  const t = await boot();
  for (const h of ["X-Forwarded-For", "Forwarded", "X-Real-IP", "CF-Connecting-IP"])
    assert.equal((await get(t.port, "/panel", { [h]: "203.0.113.9" })).status, 403, h);
  assert.equal((await get(t.port, "/panel")).status, 200, "tanpa header proxy tetap boleh");
  await t.close();
});

test("mode LAN: cookie cacat dijawab 403 tanpa menjatuhkan server", { skip: !lanIp() && "tidak ada antarmuka jaringan non-loopback" }, async () => {
  const t = await boot({ allowLan: true }), ip = lanIp();
  assert.equal((await get(t.port, "/panel", { Cookie: "ld_token=%E0%A4%A" }, ip)).status, 403);
  assert.equal((await get(t.port, "/panel?token=" + t.app.token, {}, ip)).status, 200, "server masih melayani");
  await t.close();
});
