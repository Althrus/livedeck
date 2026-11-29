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
