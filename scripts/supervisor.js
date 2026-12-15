// Pengawas proses server. Menjalankan server sebagai proses anak lalu memeriksa kesehatannya secara berkala (GET /healthz).
// Jika server berhenti menjawab (terblokir, macet, kehabisan memori) beberapa kali berturut-turut, proses itu dimatikan dan dijalankan ulang;
// jika crash, dijalankan ulang dengan jeda bertahap. Hitungan live tetap berlanjut karena server menyimpan snapshot sesi (src/session.js).
// Modul ini murni logika (spawnChild/health disuntik) supaya bisa diuji tanpa proses sungguhan.
const DEFAULTS = {
  checkMs: 5000,        // seberapa sering memeriksa kesehatan
  failLimit: 4,         // gagal berturut-turut sebelum dimulai ulang (4 x 5 dtk = ±20 dtk tanpa jawaban)
  graceMs: 15000,       // masa start: belum diperiksa
  restartDelayMs: 1000, // jeda sebelum menjalankan ulang
  maxCrashes: 5,        // crash dalam crashWindowMs → menyerah (mis. port sudah dipakai program lain)
  crashWindowMs: 120000,
};

function createSupervisor(ctx) {
  const T = { ...DEFAULTS, ...(ctx.timing || {}) }, now = ctx.now || Date.now, log = ctx.log || (() => {});
  // Proses yang macet/beku TIDAK bisa menjalankan penangan SIGTERM (event loop-nya tidak berjalan), jadi harus dimatikan paksa.
  // (Di Windows kill() selalu paksa.) Saat berhenti normal: SIGTERM dulu, lalu paksa jika belum mati.
  const force = c => { try { c.kill("SIGKILL"); } catch (e) {} };
  const polite = c => { try { c.kill(); } catch (e) {} const t = setTimeout(() => force(c), 1500); if (t.unref) t.unref(); };
  let child = null, stopped = true, startedAt = 0, fails = 0, crashes = [], timer = null, respawnTimer = null, checking = false, restarts = 0, gaveUp = false;

  function spawnIt() {
    const c = ctx.spawnChild(); child = c; startedAt = now(); fails = 0; checking = false;
    c.on("exit", (code, sig) => {
      if (c !== child) return;               // anak lama yang sengaja kita matikan
      child = null; if (stopped) return;
      const t = now(); crashes = crashes.filter(x => t - x < T.crashWindowMs); crashes.push(t);
      if (crashes.length > T.maxCrashes) { gaveUp = true; log("Server berhenti berulang kali (" + crashes.length + "x dalam " + Math.round(T.crashWindowMs / 1000) + " dtk). Pengawas berhenti; periksa data/log.txt (kemungkinan port sudah dipakai program lain)."); ctx.onGiveUp && ctx.onGiveUp(); return; }
      const delay = Math.min(10000, T.restartDelayMs * 2 ** (crashes.length - 1));
      log("Server berhenti (kode " + (code == null ? sig : code) + "). Dijalankan ulang dalam " + Math.round(delay / 100) / 10 + " dtk.");
      respawnTimer = setTimeout(() => { respawnTimer = null; if (!stopped) { restarts++; spawnIt(); } }, delay);
    });
    return c;
  }

  async function check() {
    if (stopped || !child || checking || now() - startedAt < T.graceMs) return;
    const c = child; checking = true; let ok = false;
    try { ok = await ctx.health(); } catch (e) { ok = false; }
    checking = false;
    if (c !== child || stopped) return;
    if (ok) { fails = 0; return; }
    if (++fails < T.failLimit) return;
    log("Server tidak merespons selama ±" + Math.round(fails * T.checkMs / 1000) + " dtk (macet/terblokir). Dimatikan dan dijalankan ulang; hitungan live dilanjutkan dari snapshot terakhir.");
    child = null; restarts++;
    force(c);
    respawnTimer = setTimeout(() => { respawnTimer = null; if (!stopped) spawnIt(); }, T.restartDelayMs);
  }

  return {
    start() { if (!stopped) return; stopped = false; gaveUp = false; spawnIt(); timer = setInterval(check, T.checkMs); if (timer.unref) timer.unref(); },
    stop() { stopped = true; clearInterval(timer); clearTimeout(respawnTimer); timer = respawnTimer = null; const c = child; child = null; if (c) polite(c); },
    status: () => ({ running: !!child, restarts, fails, gaveUp, pid: child && child.pid }),
  };
}
module.exports = { createSupervisor, DEFAULTS };
