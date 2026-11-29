# Adding a widget (for contributors)

A widget is three small pieces. Example: a `clock` widget.

1. **Catalog entry** — `src/layout.js`
   ```js
   // in WIDGETS
   clock: { label: "Clock", z: 5, opts: [
     { key: "format24h", type: "bool", label: "24-hour", def: true },
     { key: "title", type: "text", label: "Title", def: "Local time", max: 24 }
   ] },
   ```
   Option types: `bool`, `number` (`min`, `max`, optional `step`), `text` (`max`). The editor builds the form from this list and the server **validates every value against it** — no extra code needed.
   Add default positions for every canvas in `DEFAULT_POS` (`P(x, y, anchor, scale)`; `anchor` is `left | center | right`, `x/y` are canvas pixels).

2. **Markup** — `public/overlay.html`
   ```html
   <div class="w" id="w-clock"><div id="clock" class="card">…</div></div>
   ```
   The outer `.w` wrapper (id `w-<widget id>`) is positioned and scaled by the layout engine — never set `position`, `left/top` or `transform` on it or on a widget root. Add `"clock"` to the `WIDS` array. Style with the theme variables (`--card-bg --line --text --muted --red --r --f-head --f-body`) so themes work automatically. Read options with `opt("clock", "format24h", true)` and re-apply them in `applyOpts()`.

3. **Sample data** — `public/assets/overlay-edit.js`: make the widget visible in the editor by giving it content in `SAMPLE` / `showSamples()`.

Rules: use `textContent` (never `innerHTML`) for anything that originates from viewers or settings; keep the widget responsive to `prefers-reduced-motion`; add a test in `test/layout.test.js` if you introduce new sanitization.
