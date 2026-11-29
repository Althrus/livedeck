// Menjalankan semua tes (test/*.test.js) dengan node:test; berfungsi di Windows/Linux/macOS dan Node 18+.
const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const dir = path.join(__dirname, "..", "test");
const files = fs.readdirSync(dir).filter(f => f.endsWith(".test.js")).map(f => path.join(dir, f));
const r = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(r.status ?? 1);
