/* Editor layout overlay. Induk dari iframe /overlay?edit=1 — menyimpan model layout (widget bawaan + elemen kustom), riwayat undo,
   pustaka aset, dan mengirim perubahan ke server. Semua teks dari pengguna dipasang lewat textContent (aman dari XSS). */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  const CID = Math.random().toString(36).slice(2);
  const frame = $("frame"), fwin = () => frame.contentWindow;
  let META = null, model = null, sel = null, profileAccent = "#d21f3c", rects = {}, zoom = 1, ws = null, presets = [], assets = [], pickCb = null;
  let view = { grid: false, snap: true }, saveTimer = null, toastTimer = null, hist = [], hi = -1, themeMode = false;
  const FONT_LABELS = { head: "Font judul tema", body: "Font teks tema", system: "Font sistem", mono: "Monospace", serif: "Serif", impact: "Impact (tebal & sempit)" };

  // ---------- model & riwayat ----------
  const snapshot = () => JSON.stringify({ theme: model.theme, widgets: model.widgets, custom: model.custom });
  function commit() {
    const s = snapshot(); if (hist[hi] === s) return;
    hist.splice(hi + 1); hist.push(s); if (hist.length > 100) hist.shift(); hi = hist.length - 1; updUndo();
  }
  function updUndo() { $("bUndo").disabled = hi <= 0; $("bRedo").disabled = hi >= hist.length - 1; }
  function restore(i) {
    hi = i; const o = JSON.parse(hist[hi]); model.theme = o.theme; model.widgets = o.widgets; model.custom = o.custom || [];
    if (sel && !cfgOf(sel)) sel = null; pushLayout(); renderRight(); buildList(); queueSave(); updUndo();
  }
  const undo = () => { if (hi > 0) restore(hi - 1); };
  const redo = () => { if (hi < hist.length - 1) restore(hi + 1); };
  const cfgOf = id => (model && id ? model.widgets[id] || model.custom.find(c => c.id === id) || null : null);
  const W = () => cfgOf(sel);
  const isCustom = id => !!(model && model.custom.some(c => c.id === id));
  const metaOf = id => { const c = cfgOf(id); if (!c) return null; return c.type ? { label: c.name, opts: META.elements[c.type].opts, custom: true } : META.widgets[id]; };
  const cv = () => META.canvases[model.canvas];

  function loadModel(L) {
    model = { canvas: L.canvas, theme: { ...L.theme }, widgets: L.widgets, custom: L.custom || [] }; delete model.theme.fonts;
    if (sel && !cfgOf(sel)) sel = null;
    $("canvasSel").value = model.canvas; hist = []; hi = -1; commit(); fit(); pushLayout(); buildList(); renderRight();
  }

  // ---------- iframe ----------
  function labels() { return { ...Object.fromEntries(Object.entries(META.widgets).map(([k, v]) => [k, v.label])), ...Object.fromEntries(model.custom.map(c => [c.id, c.name])) }; }
  function pushLayout() {
    if (!fwin() || !model) return;
    const t = model.theme, f = META.fonts[t.font] || META.fonts.default;
    const layout = { canvas: model.canvas, w: cv().w, h: cv().h, theme: { ...t, accent: t.accent || profileAccent, fonts: { head: f.head, body: f.body } }, widgets: model.widgets, custom: model.custom };
    fwin().postMessage({ ld: 1, type: "layout", layout, labels: labels() }, location.origin);
  }
  function pushView() { if (fwin()) fwin().postMessage({ ld: 1, type: "view", grid: view.grid, snap: view.snap, zoom }, location.origin); }
  function fit() {
    if (!model) return;
    const box = $("stageWrap").getBoundingClientRect(), c = cv();
    zoom = Math.max(0.05, Math.min((box.width - 40) / c.w, (box.height - 40) / c.h));
    $("canvasBox").style.width = Math.round(c.w * zoom) + "px"; $("canvasBox").style.height = Math.round(c.h * zoom) + "px";
    frame.style.width = c.w + "px"; frame.style.height = c.h + "px"; frame.style.transform = "scale(" + zoom + ")";
    pushView();
  }
  function setSel(id, fromFrame) {
    sel = id; themeMode = false; buildList(); renderRight();
    if (!fromFrame && fwin()) fwin().postMessage({ ld: 1, type: "select", id }, location.origin);
  }
  addEventListener("message", e => {
    if (e.origin !== location.origin || e.source !== fwin() || !e.data || e.data.ld !== 1) return;
    const m = e.data;
    if (m.type === "ready") { pushLayout(); pushView(); if (sel) fwin().postMessage({ ld: 1, type: "select", id: sel }, location.origin); }
    else if (m.type === "select") setSel(m.id, true);
    else if (m.type === "change" && cfgOf(m.id)) { Object.assign(cfgOf(m.id), m.patch); syncInputs(); queueSave(); if (m.final) commit(); }
    else if (m.type === "rects") { rects = m.rects; updUrlBox(); }
    else if (m.type === "key") handleKey(m.key, m.shift, m.ctrl, true);
  });

  // ---------- simpan ke server ----------
  function send(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; }
  function setStatus(t) { $("status").textContent = t; }
  function queueSave() {
    setStatus("Menyimpan…"); clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const t = { ...model.theme }; delete t.fonts;
      setStatus(send({ cmd: "saveLayout", cid: CID, layout: { canvas: model.canvas, theme: t, widgets: model.widgets, custom: model.custom } }) ? "Tersimpan ✓" : "Server terputus");
    }, 250);
  }
  function toast(t) { const e = $("toast"); e.textContent = t; e.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove("show"), 3800); }
  let curWs = null, lastMsg = Date.now();
  function connectWS() {
    const w = ws = curWs = new WebSocket("ws://" + location.host); lastMsg = Date.now();
    ws.onopen = () => { if (w === curWs) setStatus("Tersimpan ✓"); };
    ws.onmessage = e => {
      if (w !== curWs) return; lastMsg = Date.now();
      const m = JSON.parse(e.data);
      if (m.t === "layout" && m.cid !== CID && m.reason !== "init") loadModel(m.layout);
      else if (m.t === "state") { presets = m.s.presets || []; buildPresets(); }
      else if (m.t === "toast" && /[Pp]reset|File dihapus|File tidak/.test(m.text)) toast(m.text);
    };
    ws.onclose = () => { if (w !== curWs) return; setStatus("Server terputus"); setTimeout(connectWS, 2000); };
    ws.onerror = () => ws.close();
  }
  setInterval(() => { if (curWs && Date.now() - lastMsg > (window.LD_WATCHDOG_MS || 20000)) { const o = curWs; curWs = null; o.onmessage = o.onclose = o.onerror = null; try { o.close(); } catch (e) {} setStatus("Server terputus"); connectWS(); } }, Math.min(5000, (window.LD_WATCHDOG_MS || 20000) / 2));

  // ---------- kontrol ----------
  function edited(final) { pushLayout(); queueSave(); if (final) commit(); }
  function bind(input, get, set, opts = {}) {
    const read = () => input.type === "checkbox" ? input.checked : input.type === "number" || input.type === "range" ? (input.value === "" ? null : Number(input.value)) : input.value;
    input.addEventListener("input", () => { const v = read(); if (v === null || (typeof v === "number" && !Number.isFinite(v))) return; set(v); edited(false); if (opts.sync) opts.sync(v); });
    input.addEventListener("change", () => edited(true));
    return input;
  }
  function syncInputs() {
    const c = W(); if (!c) return;
    for (const [k, v] of [["x", c.x], ["y", c.y], ["scale", c.scale], ["scaleN", c.scale]]) { const i = $("f_" + k); if (i && document.activeElement !== i) i.value = v; }
  }
  const newId = () => { let id; do id = "c" + Math.random().toString(36).slice(2, 8); while (!/^c[a-z0-9]{4,10}$/.test(id) || cfgOf(id)); return id; };
  function addElement(type) {
    if (model.custom.length >= META.maxCustom) return toast("Batas " + META.maxCustom + " elemen kustom per kanvas");
    const meta = META.elements[type], n = model.custom.filter(c => c.type === type).length + 1;
    const opts = Object.fromEntries(meta.opts.map(d => [d.key, d.def]));
    const el = { id: newId(), type, name: meta.label + (n > 1 ? " " + n : ""), x: Math.round(cv().w / 2), y: Math.round(cv().h / 2 - 60), anchor: "center", scale: 1, opacity: 1, visible: true, locked: false, z: 12, opts };
    model.custom.push(el); $("addMenu").hidden = true; edited(true); setSel(el.id);
  }
  function duplicate() {
    const c = W(); if (!c || !c.type) return;
    if (model.custom.length >= META.maxCustom) return toast("Batas " + META.maxCustom + " elemen kustom per kanvas");
    const copy = JSON.parse(JSON.stringify(c)); copy.id = newId(); copy.name = (c.name + " (salinan)").slice(0, 30); copy.x += 30; copy.y += 30; copy.locked = false;
    model.custom.push(copy); edited(true); setSel(copy.id);
  }
  function removeSel() {
    const c = W(); if (!c || !c.type) return;
    model.custom = model.custom.filter(x => x.id !== c.id); sel = null; edited(true); buildList(); renderRight();
  }
  function handleKey(key, shift, ctrl, fromFrame) {
    const t = document.activeElement && document.activeElement.tagName;
    if (!fromFrame && /INPUT|TEXTAREA|SELECT/.test(t)) return;
    if (ctrl && key.toLowerCase() === "z" && !shift) return undo();
    if (ctrl && (key.toLowerCase() === "y" || (key.toLowerCase() === "z" && shift))) return redo();
    if (ctrl && key.toLowerCase() === "d") return duplicate();
    if (key === "Escape") return setSel(null);
    const c = W(); if (!c) return;
    const d = shift ? 10 : 1;
    if (key === "ArrowLeft") c.x -= d; else if (key === "ArrowRight") c.x += d; else if (key === "ArrowUp") c.y -= d; else if (key === "ArrowDown") c.y += d;
    else if (key === "Delete" || key === "Backspace") { if (c.type) return removeSel(); c.visible = false; buildList(); renderRight(); } else return;
    syncInputs(); edited(true);
  }
  addEventListener("keydown", e => handleKey(e.key, e.shiftKey, e.ctrlKey || e.metaKey, false));

  // ---------- daftar widget ----------
  function rowFor(id, label, c, icon) {
    return h("div", { class: "row" + (sel === id ? " sel" : "") + (c.visible ? "" : " hidden"), onclick: () => setSel(id) },
      icon ? h("span", { class: "ty" }, icon) : null,
      h("span", { class: "nm" }, label),
      h("button", { class: "ib" + (c.visible ? " act" : ""), title: c.visible ? "Sembunyikan" : "Tampilkan", onclick: ev => { ev.stopPropagation(); c.visible = !c.visible; buildList(); if (sel === id) renderRight(); edited(true); } }, c.visible ? "👁" : "🚫"),
      h("button", { class: "ib" + (c.locked ? " act" : ""), title: c.locked ? "Buka kunci" : "Kunci posisi", onclick: ev => { ev.stopPropagation(); c.locked = !c.locked; buildList(); if (sel === id) renderRight(); edited(true); } }, c.locked ? "🔒" : "🔓"));
  }
  function buildList() {
    const list = $("list"); list.replaceChildren();
    for (const [id, meta] of Object.entries(META.widgets)) list.append(rowFor(id, meta.label, model.widgets[id]));
    const cl = $("clist"); cl.replaceChildren();
    if (!model.custom.length) cl.append(h("div", { class: "hint" }, "Belum ada. Tambah teks, gambar, bentuk, jam, dan lainnya."));
    for (const c of [...model.custom].reverse()) cl.append(rowFor(c.id, c.name, c, META.elements[c.type].icon));
  }

  // ---------- panel kanan ----------
  const field = (label, control, cls) => h("div", { class: "f " + (cls || "") }, h("label", {}, label), control);
  function slider(label, id, get, set, min, max, step) {
    const r = h("input", { type: "range", id: "f_" + id, min, max, step, value: get() }), n = h("input", { type: "number", id: "f_" + id + "N", min, max, step, value: get() });
    bind(r, get, set, { sync: v => { n.value = v; } }); bind(n, get, set, { sync: v => { r.value = v; } });
    return h("div", { class: "f rg" }, h("label", {}, label), n, r);
  }
  const fontOptions = () => [...META.fontKeys.map(k => [k, FONT_LABELS[k] || k]), ...assets.filter(a => a.kind === "font").map(a => ["u:" + a.name, "Unggahan: " + a.name])];
  const toLocalDT = v => (v || "").replace(" ", "T"), fromLocalDT = v => (v || "").replace("T", " ");

  function imageControl(d, get, set) {
    const wrap = h("div", { class: "imgc" }), pv = h("div", { class: "pv" }), inp = h("input", { type: "text", value: get() || "", placeholder: "/uploads/… atau https://…", maxlength: 400 });
    const showPv = () => { pv.replaceChildren(get() ? h("img", { src: get(), alt: "", referrerpolicy: "no-referrer" }) : h("span", { class: "hint" }, "Belum ada gambar")); };
    const apply = url => { set(url); inp.value = url; showPv(); edited(true); };
    inp.addEventListener("change", () => apply(inp.value.trim()));
    const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", hidden: true });
    file.addEventListener("change", async () => { const f = file.files[0]; file.value = ""; if (!f) return; const r = await uploadFile(f); if (r) apply(r.url); });
    wrap.append(pv, inp, h("div", { class: "r" }, h("button", { onclick: () => file.click() }, "Unggah…"), h("button", { onclick: () => openAssets(a => { if (a.kind === "image") { apply(a.url); return true; } toast("Pilih file gambar"); }) }, "Pustaka"), h("button", { onclick: () => apply("") }, "Kosongkan")), file);
    showPv(); return wrap;
  }
  function textareaControl(d, get, set) {
    const ta = h("textarea", { rows: 4, maxlength: d.max || 400 }); ta.value = get();
    bind(ta, get, set);
    const chips = h("div", { class: "chips" });
    for (const v of LDEL.VAR_NAMES.slice(0, 19)) chips.append(h("button", { title: "Sisipkan {" + v + "}", onclick: () => { const s = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, s) + "{" + v + "}" + ta.value.slice(ta.selectionEnd ?? s); set(ta.value); edited(true); ta.focus(); } }, "{" + v + "}"));
    return h("div", {}, h("div", { class: "f w" }, h("label", {}, d.label), ta), chips);
  }
  function optField(d, c) {
    const get = () => c.opts[d.key], set = v => { c.opts[d.key] = v; };
    switch (d.type) {
      case "bool": return field(d.label, bind(h("input", { type: "checkbox", checked: !!get() }), get, set));
      case "number": return field(d.label, bind(h("input", { type: "number", value: get(), min: d.min, max: d.max, step: d.step || 1 }), get, set));
      case "color": return field(d.label, bind(h("input", { type: "color", value: get() }), get, set));
      case "select": { const s = h("select", {}, d.choices.map(o => h("option", { value: o.v, selected: get() === o.v }, o.l))); bind(s, get, set); return field(d.label, s); }
      case "font": { const s = h("select", {}, fontOptions().map(([v, l]) => h("option", { value: v, selected: get() === v }, l))); bind(s, get, set); return field(d.label, s); }
      case "datetime": { const i = h("input", { type: "datetime-local", value: toLocalDT(get()) }); i.addEventListener("input", () => { set(fromLocalDT(i.value)); edited(false); }); i.addEventListener("change", () => edited(true)); return field(d.label, i, "w"); }
      case "image": return h("div", {}, h("div", { class: "f w" }, h("label", {}, d.label)), imageControl(d, get, set));
      case "textarea": return textareaControl(d, get, set);
      default: return field(d.label, bind(h("input", { type: "text", value: get(), maxlength: d.max || 40 }), get, set), "w");
    }
  }
  function alignRow(c) {
    const r = () => rects[sel], C = cv(), M = 40;
    const setX = (fn) => { const b = r(); if (!b) return; const left = fn(b.w); c.x = Math.round(c.anchor === "left" ? left : c.anchor === "center" ? left + b.w / 2 : left + b.w); edited(true); syncInputs(); };
    const setY = (fn) => { const b = r(); if (!b) return; c.y = Math.round(fn(b.h)); edited(true); syncInputs(); };
    const mk = (t, fn) => h("button", { onclick: fn }, t);
    return h("div", {}, h("div", { class: "hint" }, "Rata terhadap kanvas"), h("div", { class: "alignb" },
      mk("⇤ Kiri", () => setX(() => M)), mk("↔ Tengah", () => setX(w => (C.w - w) / 2)), mk("⇥ Kanan", () => setX(w => C.w - M - w)),
      mk("⤒ Atas", () => setY(() => M)), mk("↕ Tengah", () => setY(hh => (C.h - hh) / 2)), mk("⤓ Bawah", () => setY(hh => C.h - M - hh))));
  }
  function renderRight() {
    const box = $("right"); box.replaceChildren();
    if (!sel || themeMode || !cfgOf(sel)) return renderTheme(box);
    const c = W(), meta = metaOf(sel);
    if (c.type) {
      box.append(h("h2", {}, META.elements[c.type].label));
      box.append(field("Nama", bind(h("input", { type: "text", value: c.name, maxlength: 30 }), () => c.name, v => { c.name = String(v).slice(0, 30); }, { sync: () => buildList() }), "w"));
    } else box.append(h("h2", {}, meta.label));
    box.append(field("X (px)", bind(h("input", { type: "number", id: "f_x", value: c.x, step: 1 }), () => c.x, v => c.x = Math.round(v))));
    box.append(field("Y (px)", bind(h("input", { type: "number", id: "f_y", value: c.y, step: 1 }), () => c.y, v => c.y = Math.round(v))));
    const seg = h("div", { class: "seg" });
    for (const [a, t] of [["left", "Kiri"], ["center", "Tengah"], ["right", "Kanan"]]) seg.append(h("button", { class: c.anchor === a ? "on" : "", onclick: () => setAnchor(a) }, t));
    box.append(h("div", { class: "f w" }, h("label", {}, "Titik acuan X (tempat widget \"menempel\")"), seg));
    box.append(alignRow(c));
    box.append(slider("Ukuran", "scale", () => c.scale, v => c.scale = Math.round(v * 100) / 100, c.type ? 0.1 : 0.2, c.type ? 6 : 3, 0.05));
    box.append(slider("Transparansi", "opacity", () => c.opacity, v => c.opacity = v, 0.1, 1, 0.05));
    box.append(field("Lapisan (makin besar makin atas)", bind(h("input", { type: "number", id: "f_z", value: c.z, min: 0, max: 99 }), () => c.z, v => c.z = Math.round(v))));
    if (meta.opts.length) box.append(h("h2", {}, "Opsi"));
    for (const d of meta.opts) box.append(optField(d, c));
    if (c.type) box.append(h("div", { class: "hint" }, "Teks boleh memakai variabel live seperti {viewers}, {likes}, {goal}, {uptime}, {top1}, {boss}."));
    if (c.type) box.append(h("div", { class: "pre" }, h("button", { style: "flex:1", onclick: duplicate }, "Duplikat (Ctrl+D)"), h("button", { style: "flex:1", onclick: () => { if (confirm("Hapus elemen \"" + c.name + "\"?")) removeSel(); } }, "Hapus")));
    box.append(h("h2", {}, "Browser Source terpisah"));
    box.append(h("div", { class: "hint" }, "Pakai elemen ini sebagai sumber OBS sendiri (posisi diatur di OBS)."));
    const url = h("input", { type: "text", id: "urlBox", readonly: true, value: location.origin + "/overlay?w=" + sel });
    box.append(h("div", { class: "url" }, url, h("button", { onclick: () => copy(url.value) }, "Salin")));
    box.append(h("div", { class: "hint", id: "sizeHint" })); updUrlBox();
    box.append(h("button", { style: "width:100%;margin-top:10px", onclick: resetWidget }, c.type ? "Kembalikan opsi ke bawaan" : "Reset widget ini"));
    box.append(h("button", { style: "width:100%;margin-top:6px", onclick: () => { themeMode = true; renderRight(); } }, "Ke pengaturan tema"));
  }
  function setAnchor(a) {
    const c = W(), r = rects[sel]; if (!r) { c.anchor = a; edited(true); return renderRight(); }
    c.x = Math.round(a === "left" ? r.x : a === "center" ? r.x + r.w / 2 : r.x + r.w); c.anchor = a; edited(true); renderRight();
  }
  function updUrlBox() { const el = $("sizeHint"), r = sel && rects[sel]; if (!el || !r) return; el.textContent = "Ukuran Browser Source yang disarankan: " + (r.w + 4) + " × " + (r.h + 4) + " px"; }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("URL disalin"), () => { $("urlBox").select(); toast("Tekan Ctrl+C untuk menyalin"); }); }
  function resetWidget() {
    const c = W(); if (!c) return;
    if (c.type) c.opts = Object.fromEntries(META.elements[c.type].opts.map(d => [d.key, d.def]));
    else model.widgets[sel] = JSON.parse(JSON.stringify(META.defaults[model.canvas][sel]));
    buildList(); renderRight(); edited(true);
  }

  function renderTheme(box) {
    const t = model.theme;
    box.append(h("h2", {}, "Tema"));
    const g = h("div", { class: "themes" });
    for (const th of META.themes) g.append(h("button", { onclick: () => { Object.assign(model.theme, th.theme); renderRight(); edited(true); } }, h("span", { class: "sw", style: "background:" + (th.theme.accent || profileAccent) }), th.name));
    box.append(g);
    box.append(h("h2", {}, "Warna"));
    const colors = h("div", { class: "colors" });
    const col = (label, key) => colors.append(h("label", {}, label), bind(h("input", { type: "color", value: t[key] }), () => t[key], v => t[key] = v));
    colors.append(h("label", {}, "Aksen"), h("div", { style: "display:flex;gap:8px;align-items:center;justify-content:flex-end" },
      h("label", { style: "font-size:12px;color:var(--mu);display:flex;gap:5px;align-items:center" }, bind(h("input", { type: "checkbox", checked: t.accent == null }), () => t.accent == null, v => { t.accent = v ? null : (t.accent || profileAccent); }), "ikut profil game"),
      bind(h("input", { type: "color", value: t.accent || profileAccent }), () => t.accent || profileAccent, v => t.accent = v)));
    col("Latar kartu", "surface"); col("Garis", "line"); col("Teks", "text"); col("Teks redup", "muted");
    box.append(colors);
    box.append(slider("Sudut membulat", "radius", () => t.radius, v => t.radius = Math.round(v), 0, 40, 1));
    box.append(slider("Opasitas kartu", "cardOpacity", () => t.cardOpacity, v => t.cardOpacity = v, 0.2, 1, 0.02));
    box.append(slider("Skala semua widget bawaan", "gscale", () => t.scale, v => t.scale = v, 0.5, 2, 0.05));
    const fs = h("select", {}, Object.entries(META.fonts).map(([k, v]) => h("option", { value: k, selected: t.font === k }, v.label)));
    box.append(field("Font widget bawaan", fs)); fs.addEventListener("change", () => { t.font = fs.value; edited(true); });
    box.append(field("Gradasi gelap di atas layar", bind(h("input", { type: "checkbox", checked: !!t.scrim }), () => t.scrim, v => t.scrim = v)));
    box.append(h("div", { class: "hint" }, "Klik widget di kanvas atau daftar kiri untuk mengatur posisi, ukuran, dan opsinya. Seret untuk memindah, tarik titik biru untuk mengubah ukuran. Panah = geser 1 px (Shift = 10 px). Alt = tanpa snap. Tombol \"+ Tambah\" membuat teks, gambar, bentuk, jam, dan lainnya."));
  }

  // ---------- aset (unggahan) ----------
  async function loadAssets() { try { assets = await fetch("/api/uploads").then(r => r.json()); } catch (e) { assets = []; } }
  async function uploadFile(f) {
    try {
      const r = await fetch("/api/upload?name=" + encodeURIComponent(f.name), { method: "POST", headers: { "Content-Type": f.type || "application/octet-stream" }, body: f });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "Gagal mengunggah");
      await loadAssets(); toast("Terunggah: " + j.name); if (j.kind === "font") renderRight(); return j;
    } catch (e) { toast(e.message || "Gagal mengunggah"); return null; }
  }
  function renderAssets() {
    const g = $("assetGrid"); g.replaceChildren();
    if (!assets.length) g.append(h("div", { class: "hint" }, "Belum ada file. Klik \"Unggah file…\"."));
    for (const a of assets) {
      const th = h("div", { class: "th" }, a.kind === "image" ? h("img", { src: a.url, alt: "" }) : h("span", {}, "Aa"));
      g.append(h("div", { class: "asset", title: a.name, onclick: () => { if (pickCb) { if (pickCb(a)) { pickCb = null; $("assetsDlg").close(); } } } }, th, h("div", { class: "nm" }, a.name),
        h("div", { class: "ac" }, h("span", {}, a.kind === "font" ? "font" : Math.round(a.size / 1024) + " KB"), h("button", { onclick: ev => { ev.stopPropagation(); if (confirm("Hapus " + a.name + "?")) { send({ cmd: "deleteUpload", name: a.name }); setTimeout(async () => { await loadAssets(); renderAssets(); }, 300); } } }, "Hapus"))));
    }
  }
  function openAssets(cb) { pickCb = cb || null; renderAssets(); $("assetsDlg").showModal(); }

  // ---------- preset ----------
  function buildPresets() {
    const box = $("preList"); box.replaceChildren();
    if (!presets.length) box.append(h("div", { class: "hint" }, "Belum ada preset."));
    for (const p of presets) box.append(h("div", { class: "pre" }, h("span", { title: p.name }, p.name),
      h("button", { onclick: () => send({ cmd: "loadPreset", id: p.id, cid: null }) }, "Muat"),
      h("button", { onclick: () => { if (confirm("Hapus preset \"" + p.name + "\"?")) send({ cmd: "deletePreset", id: p.id }); } }, "✕")));
  }
  function exportPreset() {
    const name = $("preName").value.trim() || "preset", t = { ...model.theme }; delete t.fonts;
    const blob = new Blob([JSON.stringify({ livedeck: "preset", version: 1, name, canvas: model.canvas, theme: t, widgets: model.widgets, custom: model.custom }, null, 2)], { type: "application/json" });
    const a = h("a", { href: URL.createObjectURL(blob), download: name.replace(/[^\w-]+/g, "-") + ".livedeck.json" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- inisialisasi ----------
  async function init() {
    const j = u => fetch(u).then(r => r.json());
    let L, P; [META, L, P] = await Promise.all([j("/api/widgets"), j("/api/layout"), j("/api/profile")]);
    await loadAssets();
    profileAccent = (P.theme && P.theme.accent) || "#d21f3c";
    $("canvasSel").replaceChildren(...Object.entries(META.canvases).map(([k, v]) => h("option", { value: k }, v.label + " — " + v.w + "×" + v.h)));
    $("canvasSel").onchange = () => { clearTimeout(saveTimer); setSel(null); send({ cmd: "saveLayout", cid: null, layout: { canvas: $("canvasSel").value } }); };
    $("bGrid").onclick = e => { view.grid = !view.grid; e.target.classList.toggle("on", view.grid); pushView(); };
    $("bSnap").onclick = e => { view.snap = !view.snap; e.target.classList.toggle("on", view.snap); pushView(); };
    $("bUndo").onclick = undo; $("bRedo").onclick = redo;
    $("bTheme").onclick = () => { sel = null; themeMode = true; buildList(); renderRight(); if (fwin()) fwin().postMessage({ ld: 1, type: "select", id: null }, location.origin); };
    const menu = $("addMenu");
    menu.replaceChildren(...Object.entries(META.elements).map(([t, m]) => h("button", { onclick: () => addElement(t) }, h("b", {}, m.icon), m.label)));
    $("bAdd").onclick = () => { menu.hidden = !menu.hidden; };
    $("bAssets").onclick = () => openAssets(null);
    $("aClose").onclick = () => $("assetsDlg").close(); $("aUp").onclick = () => $("aFile").click();
    $("assetsDlg").addEventListener("close", () => { pickCb = null; });
    $("aFile").onchange = async () => { const fs = [...$("aFile").files]; $("aFile").value = ""; for (const f of fs) await uploadFile(f); renderAssets(); };
    $("bgSel").onchange = () => { const v = $("bgSel").value, b = $("canvasBox"); if (v === "img") return $("bgFile").click(); b.className = "bg-" + v; b.style.backgroundImage = ""; };
    $("bgFile").onchange = () => { const f = $("bgFile").files[0]; if (!f) return; const b = $("canvasBox"); b.className = "bg-img"; b.style.backgroundImage = "url(" + URL.createObjectURL(f) + ")"; };
    $("bPreSave").onclick = () => { const n = $("preName").value.trim(); if (!n) return toast("Isi nama preset dulu"); send({ cmd: "savePreset", name: n }); };
    $("bExport").onclick = exportPreset;
    $("bImport").onclick = () => $("impFile").click();
    $("impFile").onchange = async () => {
      const f = $("impFile").files[0]; $("impFile").value = ""; if (!f) return;
      if (f.size > 60000) return toast("File terlalu besar untuk preset");
      try { send({ cmd: "importPreset", cid: null, preset: JSON.parse(await f.text()) }); } catch (e) { toast("File bukan JSON yang valid"); }
    };
    $("bReset").onclick = () => { if (confirm("Kembalikan posisi semua widget bawaan di kanvas ini ke bawaan? (tema dan elemen kustom tidak berubah)")) send({ cmd: "resetLayout", canvas: model.canvas, cid: null }); };
    addEventListener("resize", fit);
    loadModel(L); connectWS(); frame.src = "/overlay?edit=1";
  }
  init().catch(e => { setStatus("Gagal memuat"); console.error(e); });
})();
