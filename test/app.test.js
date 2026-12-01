const test = require("node:test"), assert = require("node:assert/strict");
const http = require("http"), fs = require("fs"), path = require("path");
const { boot } = require("./helpers");

const get = (port, p) => new Promise((res, rej) => http.get({ host: "127.0.0.1", port, path: p }, r => { let b = ""; r.on("data", d => b += d); r.on("end", () => res({ status: r.statusCode, headers: r.headers, body: b })); }).on("error", rej));
const PUB = path.join(__dirname, "..", "public"), APP = fs.readFileSync(path.join(PUB, "app.html"), "utf8");

test("satu aplikasi: /, /app, dan alamat lama (/panel, /studio, /recap) menyajikan shell yang sama dengan keempat tab", async () => {
  const t = await boot();
  for (const p of ["/", "/app", "/panel", "/studio", "/recap"]) {
    const r = await get(t.port, p);
    assert.equal(r.status, 200, p); assert.match(r.headers["content-type"], /text\/html/, p);
    for (const v of ["v-live", "v-overlay", "v-studio", "v-recap"]) assert.ok(r.body.includes('id="' + v + '"'), p + " harus memuat " + v);
  }
  await t.close();
});

test("/overlay (untuk OBS) dan /editor (ditanam di tab Overlay) tetap halaman terpisah; halaman lama sudah dihapus", async () => {
  const t = await boot();
  const o = await get(t.port, "/overlay"), e = await get(t.port, "/editor");
  assert.equal(o.status, 200); assert.ok(!o.body.includes('id="v-live"'), "overlay tidak boleh berisi GUI");
  assert.equal(e.status, 200); assert.ok(e.body.includes('id="canvasSel"') && e.body.includes("embed"), "editor mendukung mode tertanam");
  for (const f of ["panel.html", "studio.html", "recap.html"]) assert.ok(!fs.existsSync(path.join(PUB, f)), f + " seharusnya sudah digabung");
  assert.equal((await get(t.port, "/panel.html")).status, 404);
  await t.close();
});

test("app.html: tidak ada API berbahaya (innerHTML dsb.) dan semua id yang dipakai skrip ada di markup", () => {
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(APP), "pakai textContent/DOM API saja");
  const ids = new Set([...APP.matchAll(/\sid="([\w-]+)"/g)].map(m => m[1]));
  const dynamic = new Set(F_IDS());      // field Pengaturan dibuat oleh skrip
  const used = [...APP.matchAll(/\$\("([\w-]+)"\)/g)].map(m => m[1]).concat([...APP.matchAll(/\bsv\("(\w+)"\)/g)].map(m => "s_" + m[1]));
  const missing = [...new Set(used)].filter(i => !ids.has(i) && !dynamic.has(i));
  assert.deepEqual(missing, [], "id dipakai skrip tapi tidak ada di markup");
  for (const v of ["live", "overlay", "studio", "recap"]) assert.ok(APP.includes('data-v="' + v + '"') && APP.includes('id="v-' + v + '"'), "tab " + v);
  assert.equal([...APP.matchAll(/\sid="([\w-]+)"/g)].length, ids.size, "tidak ada id ganda");
});

// id "f_profile" dst. dibuat dari daftar F di skrip
function F_IDS() { return [...APP.matchAll(/\["(\w+)","[^"]+","[snbt]"\]/g)].map(m => "f_" + m[1]); }
