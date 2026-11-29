/* Elemen kustom overlay: variabel live ({viewers}, {goal}, …) dan penggambar tiap tipe (teks, gambar, bentuk, jam, teks berjalan, sosmed, bar).
   Dipakai overlay di browser (window.LDEL); bagian murni (varsFrom, expandVars, clockText, …) juga dites di Node.
   Aturan keamanan: semua teks dari pengguna/penonton hanya lewat textContent, tidak pernah innerHTML. */
(function (root) {
  "use strict";
  const pad2 = n => String(n).padStart(2, "0");
  const fmtN = n => (+n || 0).toLocaleString("id-ID");
  const PLATFORMS = {
    tiktok: { n: "TikTok", c: "#fe2c55" }, instagram: { n: "Instagram", c: "#e1306c" }, youtube: { n: "YouTube", c: "#ff0000" }, discord: { n: "Discord", c: "#5865f2" },
    x: { n: "X", c: "#8899a6" }, twitch: { n: "Twitch", c: "#9146ff" }, whatsapp: { n: "WhatsApp", c: "#25d366" }, facebook: { n: "Facebook", c: "#1877f2" }, github: { n: "GitHub", c: "#8b949e" }, custom: { n: "", c: "#d21f3c" }
  };
  const FONTS = {
    head: "var(--f-head)", body: "var(--f-body)", system: "system-ui,-apple-system,Segoe UI,Roboto,sans-serif",
    mono: 'ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace', serif: 'Georgia,"Times New Roman",serif', impact: 'Impact,Haettenschweiler,"Arial Narrow Bold",sans-serif'
  };
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const fontFamily = key => (FONTS[key] ? FONTS[key] : /^u:/.test(key || "") ? '"LDF_' + hash(key) + '",var(--f-body)' : FONTS.body);
  const fontFace = key => (/^u:[a-z0-9._-]+$/i.test(key || "") ? '@font-face{font-family:"LDF_' + hash(key) + '";src:url("/uploads/' + key.slice(2) + '");font-display:swap}' : "");
  const rgba = (h, a) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h || ""); return m ? "rgba(" + parseInt(m[1], 16) + "," + parseInt(m[2], 16) + "," + parseInt(m[3], 16) + "," + a + ")" : h; };

  // ---------- variabel live ----------
  function durText(ms, seconds, days) {
    const s = Math.max(0, Math.floor(ms / 1000)), dd = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    const hours = days ? hh : hh + dd * 24;
    return (days && dd > 0 ? dd + " hari " : "") + pad2(hours) + ":" + pad2(mm) + (seconds === false ? "" : ":" + pad2(ss));
  }
  function varsFrom(s, now) {
    s = s || {}; const top = s.top || [], tl = s.topLikes || [], b = s.boss || {}, w = s.war || null, d = new Date(now);
    const V = {
      viewers: fmtN(s.viewers), total: fmtN(s.total), likes: fmtN(s.likes), coins: fmtN(s.coins), followers: fmtN(s.followers),
      goal: (s.goalNow || 0) + "/" + (s.goalMax || 0), goalnow: fmtN(s.goalNow), goalmax: fmtN(s.goalMax), goalleft: fmtN(Math.max(0, (s.goalMax || 0) - (s.goalNow || 0))),
      boss: b.name || "", bosshp: b.hp != null ? fmtN(b.hp) + "/" + fmtN(b.maxHp) : "", bosslevel: b.level != null ? String(b.level) : "",
      team1: w ? w.a.name : "", team2: w ? w.b.name : "", score1: w ? String(w.a.wins) : "", score2: w ? String(w.b.wins) : "",
      time: pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()),
      date: d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      uptime: durText(now - (s.startedAt || now), true)
    };
    for (let i = 0; i < 3; i++) {
      V["top" + (i + 1)] = (top[i] && top[i].name) || "-"; V["top" + (i + 1) + "coins"] = top[i] ? fmtN(top[i].coins) : "0";
      V["liker" + (i + 1)] = (tl[i] && tl[i].name) || "-"; V["liker" + (i + 1) + "likes"] = tl[i] ? fmtN(tl[i].likes) : "0";
    }
    return V;
  }
  const expandVars = (text, V) => String(text == null ? "" : text).replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(V, k) ? String(V[k]) : m));
  const VAR_NAMES = ["viewers", "total", "likes", "coins", "followers", "goal", "goalnow", "goalmax", "goalleft", "boss", "bosshp", "bosslevel", "team1", "team2", "score1", "score2", "time", "date", "uptime",
    "top1", "top2", "top3", "top1coins", "top2coins", "top3coins", "liker1", "liker2", "liker3", "liker1likes", "liker2likes", "liker3likes"];

  // ---------- jam / hitung mundur ----------
  function parseTarget(t) { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(t || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : null; }
  function clockText(o, now, S) {
    const d = new Date(now);
    const timeStr = () => { let h = d.getHours(), ap = ""; if (o.hour12) { ap = h >= 12 ? " PM" : " AM"; h = h % 12 || 12; } return (o.hour12 ? String(h) : pad2(h)) + ":" + pad2(d.getMinutes()) + (o.seconds ? ":" + pad2(d.getSeconds()) : "") + ap; };
    const dateStr = () => d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    switch (o.mode) {
      case "date": return dateStr();
      case "datetime": return dateStr() + " · " + timeStr();
      case "uptime": return durText(now - ((S && S.startedAt) || now), o.seconds);
      case "countdown": { const t = parseTarget(o.target); if (t === null) return "—"; const ms = t - now; return ms <= 0 ? o.endText : durText(ms, o.seconds, true); }
      default: return timeStr();
    }
  }
  function barValue(o, S) {
    S = S || {}; let cur = 0, max = o.max;
    if (o.source === "followers") cur = S.followers; else if (o.source === "likes") cur = S.likes; else if (o.source === "coins") cur = S.coins; else if (o.source === "viewers") cur = S.viewers;
    else if (o.source === "goal") { cur = S.goalNow; max = S.goalMax; } else if (o.source === "boss") { cur = S.boss ? S.boss.hp : 0; max = S.boss ? S.boss.maxHp : 1; } else cur = o.value;
    cur = +cur || 0; max = +max || 1;
    return { cur, max, pct: Math.max(0, Math.min(100, cur / max * 100)) };
  }

  // ---------- penggambar DOM (hanya di browser) ----------
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const typo = (st, o) => { st.fontFamily = fontFamily(o.font); st.fontSize = o.fontSize + "px"; st.fontWeight = o.weight; st.color = o.color; };
  const TYPES = {
    text: {
      build(root, o) {
        const t = el("div", "ce-t"), st = t.style; typo(st, o);
        st.textAlign = o.align; st.fontStyle = o.italic ? "italic" : "normal"; st.textTransform = o.uppercase ? "uppercase" : "none"; st.letterSpacing = o.letterSpacing + "px"; st.lineHeight = o.lineHeight;
        st.whiteSpace = o.width > 0 ? "pre-wrap" : "pre"; if (o.width > 0) { st.width = o.width + "px"; st.overflowWrap = "anywhere"; }
        if (o.stroke > 0) { st.webkitTextStroke = o.stroke + "px " + o.strokeColor; st.paintOrder = "stroke fill"; }
        st.textShadow = o.shadow ? "0 2px 6px rgba(0,0,0,.55),0 0 2px rgba(0,0,0,.4)" : "none";
        if (o.bg !== "none") { st.padding = o.pad + "px"; st.borderRadius = o.radius + "px"; if (o.bg === "card") { st.background = "var(--card-bg)"; st.border = "1px solid var(--line)"; } else st.background = o.bgColor; }
        root.append(t); root._t = t;
      },
      update(root, o, V, S, now) {
        const txt = expandVars(o.text, V); let show = txt;
        if (o.rotateSec > 0) { const lines = txt.split("\n").filter(l => l.trim() !== ""); if (lines.length > 1) show = lines[Math.floor(now / (o.rotateSec * 1000)) % lines.length]; }
        if (root._t.textContent !== show) root._t.textContent = show;
      }
    },
    image: {
      build(root, o, ctx) {
        const box = el("div", "ce-i"), st = box.style; st.width = o.w + "px"; st.height = o.h + "px"; st.borderRadius = o.radius + "%"; st.overflow = "hidden";
        if (o.border > 0) st.border = o.border + "px solid " + o.borderColor;
        if (o.shadow) st.boxShadow = "0 8px 24px rgba(0,0,0,.5)";
        if (o.src) { const im = new Image(); im.referrerPolicy = "no-referrer"; im.draggable = false; im.alt = ""; im.src = o.src; im.style.cssText = "width:100%;height:100%;display:block;object-fit:" + o.fit; im.onerror = () => { im.style.display = "none"; }; box.append(im); }
        else if (ctx.edit) { st.border = "2px dashed rgba(255,255,255,.5)"; st.display = "grid"; st.placeItems = "center"; st.color = "rgba(255,255,255,.7)"; st.font = "600 22px system-ui,sans-serif"; box.textContent = "Pilih gambar"; }
        root.append(box);
      }
    },
    shape: {
      build(root, o) {
        const d = el("div", "ce-s"), st = d.style; st.width = o.w + "px"; st.height = o.h + "px";
        st.background = o.gradient ? "linear-gradient(" + o.angle + "deg," + rgba(o.fill, o.fillAlpha) + "," + rgba(o.fill2, o.fillAlpha) + ")" : rgba(o.fill, o.fillAlpha);
        st.borderRadius = o.shape === "ellipse" ? "50%" : o.radius + "px"; if (o.border > 0) st.border = o.border + "px solid " + o.borderColor;
        if (o.blur > 0) { st.backdropFilter = "blur(" + o.blur + "px)"; st.webkitBackdropFilter = "blur(" + o.blur + "px)"; }
        root.append(d);
      }
    },
    clock: {
      build(root, o) {
        const c = el("div", "ce-c"), st = c.style; typo(st, o); st.whiteSpace = "pre"; st.textShadow = o.shadow ? "0 2px 6px rgba(0,0,0,.55),0 0 2px rgba(0,0,0,.4)" : "none";
        root.append(c); root._c = c;
      },
      update(root, o, V, S, now) { const t = (o.label ? o.label + " " : "") + clockText(o, now, S); if (root._c.textContent !== t) root._c.textContent = t; }
    },
    ticker: {
      build(root, o) {
        const box = el("div", "ce-k"), st = box.style; st.width = o.width + "px"; st.overflow = "hidden"; st.background = rgba(o.bg, o.bgAlpha); st.borderRadius = o.radius + "px"; st.padding = ".35em 0";
        typo(st, o); st.whiteSpace = "pre";
        const track = el("div", "ce-kt"); track.style.cssText = "display:inline-flex;white-space:pre;will-change:transform";   // pre: spasi di pemisah tidak hilang
        box.append(track); root.append(box); root._k = track; root._full = null; root._at = 0;
      },
      update(root, o, V, S, now) {
        if (root._at && now - root._at < 4000) return;           // dibatasi: teks berubah → animasi mulai ulang
        const full = expandVars(o.text, V).replace(/\s*\n+\s*/g, "  ") + o.sep; if (full === root._full) return;
        root._full = full; root._at = now;
        const track = root._k, one = el("span"); one.textContent = full; track.replaceChildren(one);
        requestAnimationFrame(() => {
          const w = one.offsetWidth || 1, n = Math.max(2, Math.ceil(o.width / w) + 1), kids = [one];
          for (let i = 1; i < n; i++) { const c = el("span"); c.textContent = full; kids.push(c); }
          track.replaceChildren(...kids); track.style.setProperty("--tw", w + "px");
          track.style.animation = "ldtick " + (w / o.speed).toFixed(2) + "s linear infinite " + (o.dir === "right" ? "reverse" : "normal");
        });
      }
    },
    social: {
      build(root, o) {
        const P = PLATFORMS[o.platform] || PLATFORMS.custom, box = el("div", "ce-so"), st = box.style;
        st.fontSize = o.size + "px"; st.fontFamily = fontFamily("body"); st.fontWeight = "700"; st.color = "var(--text)"; st.display = "inline-flex"; st.alignItems = "center"; st.gap = ".45em"; st.whiteSpace = "nowrap";
        if (o.style === "pill") { st.padding = ".22em .7em .22em .25em"; st.background = "var(--card-bg)"; st.border = "1px solid var(--line)"; st.borderRadius = "999px"; }
        const dot = el("span"); dot.style.cssText = "width:1.5em;height:1.5em;border-radius:50%;display:grid;place-items:center;font-size:.7em;font-weight:800;color:#fff;background:" + P.c; dot.textContent = (P.n || o.handle || "@").trim().charAt(0).toUpperCase();
        const h = el("span"); h.textContent = o.handle; box.append(dot);
        if (o.showPlatform && P.n) { const p = el("span"); p.style.cssText = "font-size:.6em;font-weight:600;color:var(--muted)"; p.textContent = P.n; box.append(p); }
        box.append(h); root.append(box);
      }
    },
    bar: {
      build(root, o) {
        const box = el("div", "ce-b"), st = box.style; st.width = o.w + "px"; st.fontFamily = fontFamily("head"); st.fontWeight = "800"; st.fontSize = o.fontSize + "px"; st.color = "var(--text)";
        const row = el("div"); row.style.cssText = "display:flex;justify-content:space-between;gap:12px;margin-bottom:.3em;text-shadow:0 2px 4px rgba(0,0,0,.5)";
        const l = el("span"), v = el("span"); l.textContent = o.showLabel ? o.label : ""; row.append(l, v);
        const track = el("div"); track.style.cssText = "height:" + o.h + "px;background:var(--line);border-radius:999px;overflow:hidden";
        const fill = el("i"); fill.style.cssText = "display:block;height:100%;width:0;border-radius:999px;transition:width .6s ease;background:" + o.color; track.append(fill);
        box.append(row, track); root.append(box); root._v = v; root._f = fill;
      },
      update(root, o, V, S) { const b = barValue(o, S); root._f.style.width = b.pct + "%"; const t = o.showText ? fmtN(b.cur) + " / " + fmtN(b.max) : ""; if (root._v.textContent !== t) root._v.textContent = t; }
    }
  };
  function build(c, ctx) {
    const root = document.createElement("div"), o = c.opts;
    root.className = "ce ce-" + c.type + (o.anim && o.anim !== "none" ? " an-" + o.anim : "");
    if (TYPES[c.type]) TYPES[c.type].build(root, o, ctx || {});
    return root;
  }
  function update(root, c, V, S, now) { const T = TYPES[c.type]; if (T && T.update && root) T.update(root, c.opts, V, S, now); }

  const api = { PLATFORMS, FONTS, VAR_NAMES, fontFamily, fontFace, varsFrom, expandVars, clockText, barValue, durText, parseTarget, build, update };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LDEL = api;
})(typeof window !== "undefined" ? window : this);
