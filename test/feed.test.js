const test = require("node:test"), assert = require("node:assert/strict");
const { boot, client, until, user, avatar } = require("./helpers");
const L = require("../src/layout");

// klien yang juga mengumpulkan pesan "feed" / "feedInit"
async function feedClient(port) {
  const c = await client(port); c.feed = []; c.init = [];
  c.ws.on("message", raw => { const m = JSON.parse(raw); if (m.t === "feed") c.feed.push(m); else if (m.t === "feedInit") c.init.push(m); });
  return c;
}
const chat = (id, n, text) => ({ user: user(id, n, avatar(1)), comment: text });
const gift = (id, n, count, d) => ({ user: user(id, n, avatar(1)), repeatCount: count, repeatEnd: 1, gift: { name: "Rose", diamondCount: d, type: 2 } });

test("katalog: feed gift (terlihat bawaan) & feed chat (tersembunyi: isinya dari penonton) ada di semua kanvas, opsi divalidasi", () => {
  for (const id of ["giftfeed", "chatfeed"]) {
    assert.ok(L.WIDGET_IDS.includes(id), id);
    for (const c of Object.keys(L.CANVASES)) assert.equal(L.DEFAULT_POS[c][id].visible, id === "giftfeed", id + "/" + c);
  }
  const w = L.sanitizeWidgets({ giftfeed: { opts: { rows: 99, title: "x".repeat(80), fadeSec: -5, evil: 1 } }, chatfeed: { opts: { rows: 0, hideLinks: "ya" } } }, "portrait");
  assert.equal(w.giftfeed.opts.rows, 8); assert.equal(w.giftfeed.opts.title.length, 24); assert.equal(w.giftfeed.opts.fadeSec, 0); assert.equal(w.giftfeed.opts.evil, undefined);
  assert.equal(w.chatfeed.opts.rows, 2); assert.equal(typeof w.chatfeed.opts.hideLinks, "boolean");
});

test("gift masuk ke feed gift (nama dan jenis gift dipotong), gift streak belum selesai diabaikan", async () => {
  const t = await boot(), c = await feedClient(t.port);
  t.live().emit("gift", { ...gift("a", "N".repeat(100), 1, 1), repeatEnd: 0, gift: { name: "Rose", diamondCount: 1, type: 1 } });   // streak belum selesai
  t.live().emit("gift", gift("b", "Sari", 3, 5));
  await until(() => c.feed.length >= 1);
  assert.equal(c.feed.length, 1); const it = c.feed[0].item;
  assert.equal(c.feed[0].kind, "gift"); assert.equal(it.name, "Sari"); assert.equal(it.count, 3); assert.equal(it.coins, 15); assert.equal(it.gift, "Rose");
  t.live().emit("gift", gift("c", "N".repeat(100), 1, 1)); await until(() => c.feed.length >= 2);
  assert.equal(c.feed[1].item.name.length, 40);
  c.close(); await t.close();
});

test("chat masuk ke feed; perintah (!), suara polling, dan pesan kosong tidak masuk; teks dibersihkan dan dibatasi", async () => {
  const t = await boot(), c = await feedClient(t.port);
  t.live().emit("chat", chat("a", "Rina", "halo kak 🔥"));
  t.live().emit("chat", chat("b", "Joko", "!spek"));
  t.live().emit("chat", chat("c", "Mira", "   \u0000\u200B  "));
  t.live().emit("chat", chat("d", "Anto", "a\n\nb\t" + "x".repeat(300)));
  await until(() => c.feed.length >= 2);
  assert.deepEqual(c.feed.map(f => f.item.name), ["Rina", "Anto"]);
  assert.equal(c.feed[0].item.text, "halo kak 🔥");
  assert.ok(!/[\n\t\u0000]/.test(c.feed[1].item.text)); assert.equal(c.feed[1].item.text.length, 120); assert.ok(c.feed[1].item.text.startsWith("a b "));
  c.send({ cmd: "pollStart", q: "Pilih", options: ["A", "B"] }); await until(() => c.state.poll && c.state.poll.open);
  const n = c.feed.length;
  t.live().emit("chat", chat("e", "Bimo", "1")); t.live().emit("chat", chat("f", "Bimo2", "vote 2")); t.live().emit("chat", chat("g", "Rini", "setuju sama kak"));
  await until(() => c.feed.length > n);
  assert.deepEqual(c.feed.slice(n).map(f => f.item.name), ["Rini"], "angka suara polling tidak membanjiri feed");
  c.close(); await t.close();
});

test("chat berisi tautan ditandai link=true agar bisa disembunyikan overlay", async () => {
  const t = await boot(), c = await feedClient(t.port);
  for (const [i, s] of ["cek https://spam.example/x", "kunjungi www.promo.id", "follow gue di toko.com ya", "gas terus bang"].entries()) t.live().emit("chat", chat("u" + i, "U" + i, s));
  await until(() => c.feed.length >= 4);
  assert.deepEqual(c.feed.map(f => f.item.link), [true, true, true, false]);
  c.close(); await t.close();
});

test("klien baru menerima buffer feed; buffer dibatasi 30; live baru (room baru) mengosongkannya", async () => {
  const t = await boot(), a = await feedClient(t.port);
  for (let i = 0; i < 40; i++) t.live().emit("chat", chat("u" + i, "U" + i, "pesan " + i));
  await until(() => a.feed.length >= 40);
  const msgs = [], ws = new (require("ws"))("ws://127.0.0.1:" + t.port);   // pasang pendengar sebelum koneksi terbuka agar feedInit pertama tidak terlewat
  ws.on("message", raw => msgs.push(JSON.parse(raw)));
  await until(() => msgs.some(m => m.t === "feedInit"));
  const init = msgs.find(m => m.t === "feedInit");
  assert.equal(init.chat.length, 30); assert.equal(init.chat[29].text, "pesan 39"); assert.equal(init.chat[0].text, "pesan 10");
  const before = a.init.length; t.live().emit("connected", { roomId: "room-baru" });
  await until(() => a.init.length > before);
  assert.deepEqual(a.init[a.init.length - 1], { t: "feedInit", gift: [], chat: [] });
  ws.terminate(); a.close(); await t.close();
});
