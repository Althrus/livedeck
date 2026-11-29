/* Fisika koin untuk widget Toples (position-based dynamics: stabil untuk tumpukan padat, tanpa library).
   Dipakai overlay di browser (window.JarPhysics) dan dites di Node (require). */
(function (root) {
  "use strict";
  // bodies: [{x,y,vx,vy,r,px,py,a}]  bounds: {L, R, BOT} (dinding kiri/kanan dan lantai, piksel)  dt: detik
  function step(B, dt, W) {
    const G = 2400, SUB = 4, IT = 7, h = dt / SUB, n = B.length, L = W.L, R = W.R, BOT = W.BOT;
    for (let s = 0; s < SUB; s++) {
      for (let i = 0; i < n; i++) { const b = B[i]; b.px = b.x; b.py = b.y; b.vy += G * h; b.x += b.vx * h; b.y += b.vy * h; }
      for (let k = 0; k < IT; k++) {
        for (let i = 0; i < n; i++) {
          const p = B[i];
          for (let j = i + 1; j < n; j++) {
            const q = B[j], dx = q.x - p.x, dy = q.y - p.y, rr = p.r + q.r;
            if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
            const d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2) || 0.0001, nx = dx / d, ny = dy / d, ov = rr - d, w1 = 1 / (p.r * p.r), w2 = 1 / (q.r * q.r), ws = w1 + w2;
            p.x -= nx * ov * w1 / ws; p.y -= ny * ov * w1 / ws; q.x += nx * ov * w2 / ws; q.y += ny * ov * w2 / ws;
            if (nx < 0.12 && nx > -0.12 && (p.vy > 80 || q.vy > 80)) { const jt = (Math.random() - 0.5) * 0.8; p.x -= jt; q.x += jt; }   // pecah tumpukan lurus: koin menggelinding jadi gundukan
          }
        }
        for (let i = 0; i < n; i++) {
          const b = B[i];
          if (b.x - b.r < L) b.x = L + b.r; else if (b.x + b.r > R) b.x = R - b.r;
          if (b.y + b.r > BOT) b.y = BOT - b.r;
        }
      }
      for (let i = 0; i < n; i++) {
        const b = B[i];
        b.vx = (b.x - b.px) / h; b.vy = (b.y - b.py) / h;
        b.vx *= 0.992; b.vy *= 0.998;                       // redaman
        if (b.y + b.r >= BOT - 0.5) b.vx *= 0.85;           // gesekan lantai
        if (Math.abs(b.vx) < 3) b.vx = 0;
        b.a += b.vx * h / b.r * 0.7;                         // koin berputar saat menggelinding
      }
    }
  }
  const api = { step };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.JarPhysics = api;
})(typeof window !== "undefined" ? window : this);
