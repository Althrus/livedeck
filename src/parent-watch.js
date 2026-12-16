// Dipakai saat server dijalankan oleh aplikasi desktop (LIVEDECK_PARENT_PID): jika aplikasi induk sudah tidak ada (crash, dimatikan lewat
// Task Manager), server ikut berhenti. Tanpa ini server "yatim" bisa terus menahan port 8080 dan alamat overlay di OBS jadi berubah.
function aliveDefault(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } }

function watchParent(pid, onGone, o = {}) {
  const p = Number(pid);
  if (!Number.isInteger(p) || p <= 0 || p === process.pid) return () => {};
  const alive = o.alive || aliveDefault;
  const t = setInterval(() => { if (!alive(p)) { clearInterval(t); onGone(); } }, o.ms || 3000);
  if (t.unref) t.unref();
  return () => clearInterval(t);
}
module.exports = { watchParent };
