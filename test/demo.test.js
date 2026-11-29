const test = require("node:test"), assert = require("node:assert/strict");
const { boot, client, until } = require("./helpers");

test("mode demo membuat event palsu otomatis (tanpa TikTok)", async () => {
  const t = await boot({ demo: true, env: { DEMO_EVERY_MS: 15 } }), c = await client(t.port);
  assert.equal(c.state.conn.noTikTok, true);
  assert.ok(await until(() => c.state.viewers > 0 && c.alerts.length > 3, 5000), "event demo harus mengalir");
  assert.ok(c.alerts.some(a => a.avatar && a.avatar.startsWith("data:image/svg")), "avatar demo berupa SVG data-URI (tanpa jaringan)");
  c.close(); await t.close();
});
