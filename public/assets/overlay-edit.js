/* Mode edit overlay (dimuat hanya saat /overlay?edit=1 di dalam iframe editor).
   Menampilkan data contoh, memungkinkan seret/ubah ukuran widget, snap, dan mengirim perubahan ke editor lewat postMessage.
   Editor (induk) adalah sumber kebenaran layout; skrip ini tidak berhubungan langsung dengan server. */
(function () {
  "use strict";
  const ORIGIN = location.origin, parentWin = window.parent;
  const post = m => parentWin.postMessage(Object.assign({ ld: 1 }, m), ORIGIN);
  let sel = null, snapOn = true, gridOn = false, zoom = 1, drag = null, resize = null, rectsQueued = false;

  const css = document.createElement("style");
  css.textContent = `
  html.edit,html.edit body{background:transparent}
  html.edit .w{cursor:move;outline:calc(1px / var(--z,1)) dashed rgba(255,255,255,.22)}
  html.edit .w *{pointer-events:none}
  html.edit .w:hover{outline-color:rgba(255,255,255,.7)}
  html.edit .wGhost{opacity:.3!important;outline-style:dotted}
  #sel{position:fixed;border:calc(2px / var(--z,1)) solid #4da3ff;pointer-events:none;z-index:300;display:none}
  #sel b{position:absolute;left:calc(-2px / var(--z,1));bottom:100%;background:#4da3ff;color:#fff;font:600 calc(12px / var(--z,1))/1 system-ui,sans-serif;padding:calc(4px / var(--z,1)) calc(8px / var(--z,1));border-radius:calc(6px / var(--z,1)) calc(6px / var(--z,1)) 0 0;white-space:nowrap}
  #hnd{position:fixed;width:calc(20px / var(--z,1));height:calc(20px / var(--z,1));background:#4da3ff;border:calc(2px / var(--z,1)) solid #fff;border-radius:50%;z-index:301;cursor:nwse-resize;transform:translate(-50%,-50%);display:none}
  .guide{position:fixed;background:#ff4da3;z-index:299;pointer-events:none}
  #grid{position:fixed;inset:0;pointer-events:none;z-index:1;display:none;background-image:linear-gradient(rgba(255,255,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.08) 1px,transparent 1px);background-size:40px 40px}
  #fx{display:none}`;
  document.head.append(css);
  document.documentElement.classList.add("edit");

  const selBox = document.createElement("div"); selBox.id = "sel"; selBox.innerHTML = "<b></b>";
  const hnd = document.createElement("div"); hnd.id = "hnd";
  const grid = document.createElement("div"); grid.id = "grid";
  document.body.append(grid, selBox, hnd);
  let guides = [];
  const clearGuides = () => { guides.forEach(g => g.remove()); guides = []; };
  function guide(vertical, pos) {
    const g = document.createElement("div"); g.className = "guide";
    if (vertical) { g.style.left = pos + "px"; g.style.top = "0"; g.style.width = "calc(1px / var(--z,1))"; g.style.height = "100%"; }
    else { g.style.top = pos + "px"; g.style.left = "0"; g.style.height = "calc(1px / var(--z,1))"; g.style.width = "100%"; }
    document.body.append(g); guides.push(g);
  }

  // ---------- data contoh agar semua widget terlihat ----------
  const avatar = (a, b) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='100' height='100' fill='url(#g)'/><circle cx='50' cy='40' r='18' fill='#fff' opacity='.85'/><ellipse cx='50' cy='88' rx='30' ry='24' fill='#fff' opacity='.85'/></svg>`);
  const SAMPLE = {
    viewers: 48, total: 1203, likes: 3420, coins: 5810, followers: 37, startedAt: Date.now() - 3725000, goalNow: 3, goalMax: 10,
    top: [{ name: "Dedi Pratama", coins: 1000 }, { name: "Sari Dewi", coins: 120 }, { name: "Budi", coins: 45 }, { name: "Rina", coins: 20 }, { name: "Joko", coins: 5 }],
    topLikes: [{ name: "Joko", likes: 320 }, { name: "Rini", likes: 210 }, { name: "Anto", likes: 90 }, { name: "Mira", likes: 40 }, { name: "Bimo", likes: 12 }],
    poll: { q: "Map apa selanjutnya?", open: true, options: [{ label: "Monaco", votes: 12 }, { label: "Skyway", votes: 7 }, { label: "Las Vegas", votes: 3 }] },
    cfg: { sound: false, volume: 0, showConnDot: true },
    sys: { cpu: 34, cpuTemp: 58, ram: 18.2, ramTotal: 32, gpu: 41, gpuTemp: 62 },
    hw: { cpu: "Ryzen 7 5800X3D Eight-Core Edition", gpu: "RTX 4070 SUPER", ram: "32 GB", ramType: "DDR5" },
    boss: { name: "Naga Api", level: 2, hp: 2140, maxHp: 3900, kills: 1, dealers: [{ name: "Dedi Pratama", dmg: 980 }, { name: "Sari Dewi", dmg: 420 }, { name: "Budi", dmg: 210 }] },
    war: { a: { name: "Merah", cmd: "!merah", wins: 1, members: 14 }, b: { name: "Biru", cmd: "!biru", wins: 0, members: 9 }, p: 62, round: 2, winner: null, endsAt: Date.now() + 95000 },
    jar: { total: 1840, gifts: 210 },
    profile: { theme: {} }, conn: { tiktok: false, obs: true, noTikTok: false }
  };
  function showSamples() {
    renderState(SAMPLE);
    feedInit({
      gift: [{ name: "Joko", gift: "Rose", count: 1, coins: 1, ts: Date.now() }, { name: "Budi", gift: "TikTok", count: 2, coins: 2, ts: Date.now() }, { name: "Sari Dewi", gift: "Galaxy", count: 1, coins: 1000, ts: Date.now() }, { name: "Dedi Pratama", gift: "Lion", count: 1, coins: 29999, ts: Date.now() }],
      chat: [{ name: "rina", text: "halo kak, semangat mainnya!", ts: Date.now() }, { name: "joko99", text: "gas terus 🔥", ts: Date.now() }, { name: "mira", text: "map apa selanjutnya?", ts: Date.now() }, { name: "anto", text: "pertama kali nonton, seru banget", ts: Date.now() }]
    });
    showMsg({ title: "Spek PC", text: "Ryzen 7 5800X · RTX 4070 SUPER · 32 GB" });
    showAlert({ kind: "gift", name: "Sari Dewi", avatar: avatar("#4a90e2", "#7b4ae2"), gift: "Rose", count: 3, coins: 3 });
    document.getElementById("alert").classList.add("show");
    jarFill(45); bossHit({ name: "Sari Dewi", dmg: 420, crit: false }); bossHit({ name: "Dedi", dmg: 1250, crit: true });
  }

  // ---------- seleksi ----------
  const widgetOf = id => document.getElementById("w-" + id);
  function select(id) { sel = id; afterLayout(); }
  function label(id) { return (window.LD_LABELS && window.LD_LABELS[id]) || id; }
  function placeSelection() {
    if (!sel || !widgetOf(sel)) { selBox.style.display = hnd.style.display = "none"; return; }
    const r = widgetOf(sel).getBoundingClientRect(), c = LAYOUT.all[sel];
    Object.assign(selBox.style, { display: "block", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    selBox.firstChild.textContent = label(sel) + (c.locked ? " 🔒" : "");
    hnd.style.display = c.locked ? "none" : "block";
    hnd.style.left = (c.anchor === "right" ? r.left : r.right) + "px"; hnd.style.top = r.bottom + "px";
  }
  function postRects() {
    if (rectsQueued) return; rectsQueued = true;
    requestAnimationFrame(() => {
      rectsQueued = false; const rects = {};
      for (const id of allIds()) { const r = widgetOf(id).getBoundingClientRect(); rects[id] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }
      post({ type: "rects", rects });
    });
  }
  function afterLayout() { placeSelection(); postRects(); }
  window.LD_EDIT = { afterLayout };

  // ---------- snap ----------
  function boxOf(c, w, h, x, y) { const l = c.anchor === "left" ? x : c.anchor === "center" ? x - w / 2 : x - w; return { l, t: y, r: l + w, b: y + h, cx: l + w / 2, cy: y + h / 2 }; }
  function snap(d, nx, ny) {
    const T = 8 / zoom, c = LAYOUT.all[d.id], b = boxOf(c, d.w, d.h, nx, ny), W = innerWidth, H = innerHeight;
    const tx = [0, W / 2, W], ty = [0, H / 2, H];
    for (const id of allIds()) { if (id === d.id) continue; const r = d.others[id]; if (r) { tx.push(r.left, r.left + r.width / 2, r.right); ty.push(r.top, r.top + r.height / 2, r.bottom); } }
    let bx = null, by = null;
    for (const f of [b.l, b.cx, b.r]) for (const t of tx) { const df = t - f; if (Math.abs(df) <= T && (bx === null || Math.abs(df) < Math.abs(bx.df))) bx = { df, t }; }
    for (const f of [b.t, b.cy, b.b]) for (const t of ty) { const df = t - f; if (Math.abs(df) <= T && (by === null || Math.abs(df) < Math.abs(by.df))) by = { df, t }; }
    clearGuides();
    if (bx) { nx += bx.df; guide(true, bx.t); }
    if (by) { ny += by.df; guide(false, by.t); }
    return [nx, ny];
  }

  // ---------- seret & ubah ukuran ----------
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    if (e.target === hnd && sel) {
      const w = widgetOf(sel), r = w.getBoundingClientRect(), c = LAYOUT.all[sel];
      const refX = c.anchor === "left" ? r.left : c.anchor === "center" ? r.left + r.width / 2 : r.right, hx = c.anchor === "right" ? r.left : r.right;
      resize = { id: sel, refX, d0: Math.max(10, Math.abs(hx - refX)), s0: c.scale }; hnd.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    const w = e.target.closest && e.target.closest(".w");
    if (!w) { select(null); post({ type: "select", id: null }); return; }
    const id = w.id.slice(2); select(id); post({ type: "select", id });
    const c = LAYOUT.all[id]; if (c.locked) return;
    const r = w.getBoundingClientRect(), others = {};
    for (const o of allIds()) if (o !== id && !(LAYOUT.all[o] && !LAYOUT.all[o].visible)) others[o] = widgetOf(o).getBoundingClientRect();
    drag = { id, sx: e.clientX, sy: e.clientY, x0: c.x, y0: c.y, w: r.width, h: r.height, others, moved: false };
    w.setPointerCapture(e.pointerId); e.preventDefault();
  });
  document.addEventListener("pointermove", e => {
    if (resize) {
      const c = LAYOUT.all[resize.id], ratio = Math.abs(e.clientX - resize.refX) / resize.d0;
      c.scale = Math.round(Math.min(4, Math.max(0.2, resize.s0 * ratio)) * 100) / 100;
      applyLayout(LAYOUT); post({ type: "change", id: resize.id, patch: { scale: c.scale }, final: false }); return;
    }
    if (!drag) return;
    const c = LAYOUT.all[drag.id];
    let nx = drag.x0 + (e.clientX - drag.sx), ny = drag.y0 + (e.clientY - drag.sy);
    if (!drag.moved && Math.abs(nx - drag.x0) < 2 && Math.abs(ny - drag.y0) < 2) return;
    drag.moved = true;
    if (snapOn && !e.altKey) [nx, ny] = snap(drag, nx, ny); else clearGuides();
    c.x = Math.round(nx); c.y = Math.round(ny);
    applyLayout(LAYOUT); post({ type: "change", id: drag.id, patch: { x: c.x, y: c.y }, final: false });
  });
  function end() {
    if (resize) { const c = LAYOUT.all[resize.id]; post({ type: "change", id: resize.id, patch: { scale: c.scale }, final: true }); resize = null; }
    if (drag) { if (drag.moved) { const c = LAYOUT.all[drag.id]; post({ type: "change", id: drag.id, patch: { x: c.x, y: c.y }, final: true }); } drag = null; }
    clearGuides();
  }
  document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
  document.addEventListener("keydown", e => { post({ type: "key", key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }); if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Delete"].includes(e.key) || ((e.ctrlKey || e.metaKey) && "zyd".includes(e.key.toLowerCase()))) e.preventDefault(); });

  // ---------- pesan dari editor ----------
  addEventListener("message", e => {
    if (e.origin !== ORIGIN || e.source !== parentWin || !e.data || e.data.ld !== 1) return;
    const m = e.data;
    if (m.type === "layout") { window.LD_LABELS = m.labels || window.LD_LABELS; applyLayout(m.layout); if (!window.__sampled) { window.__sampled = true; showSamples(); applyLayout(m.layout); } }
    else if (m.type === "select") select(m.id);
    else if (m.type === "view") {
      snapOn = !!m.snap; gridOn = !!m.grid; zoom = m.zoom || 1;
      grid.style.display = gridOn ? "block" : "none"; document.documentElement.style.setProperty("--z", zoom); afterLayout();
    }
  });
  post({ type: "ready" });
})();
