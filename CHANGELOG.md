# Changelog

## Unreleased — one app
- Panel, Studio, Recap and the overlay editor are now a single app at `/` (tabs: *Kontrol live*, *Overlay*, *Studio HUD*, *Rekap*) with a status bar that is always visible (TikTok / OBS / server, viewers, coins, gift goal, CPU/GPU/RAM) and a notice when the server connection drops. On narrow screens (phone over LAN) the navigation moves to a bottom bar.
- The *Overlay* tab embeds the editor and shows the OBS Browser Source URL with a copy button. `/overlay` stays a separate, transparent page because OBS needs exactly that.
- `/panel`, `/studio` and `/recap` still work and open the matching tab; `public/panel.html`, `studio.html` and `recap.html` are gone.
- Studio: the exported OBS scene collection now uses the real server port in the Browser Source URL (it was hard-coded to 8080).
- Recap reloads by itself when a new recap is created.
- LAN link printed at startup is now `/?token=…`.
- Tests: `test/app.test.js`.

## Unreleased — gift & chat feeds
- New widgets **Feed gift** (recent gifts) and **Feed chat** (viewer chat on screen). Hidden by default; enable them in the editor. Each is also its own Browser Source (`/overlay?w=giftfeed`, `/overlay?w=chatfeed`).
- Chat feed skips `!commands` and poll votes, strips control characters, caps messages at 120 characters, and can hide messages that contain links. Messages are always rendered as text.
- The server keeps the last 30 items so a refreshed OBS source fills up immediately; the feeds are cleared when a new live room starts.
- Tests: `test/feed.test.js`.

## Unreleased — security hardening
- Server: malformed request URLs (e.g. `GET //`), malformed cookies and bad `%`-encoding in `/uploads/` now get `400`/`403` instead of throwing; the whole HTTP handler and the WebSocket `verifyClient` are wrapped as a safety net.
- Server: requests carrying proxy headers (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`, `CF-Connecting-IP`) are no longer trusted as loopback, so a tunnel on the same PC cannot bypass the token.
- LAN mode: the full token URL is printed to the screen only and is no longer written to `data/log.txt` (the log is meant to be attached to bug reports). `data/token.txt` is created with mode `0600`.
- Tests: regression tests for the cases above in `test/security.test.js`.

## 0.4.0 — custom elements
- Editor: **+ Tambah** custom elements — text (live variables, rotating lines, outline, backgrounds), image/GIF, shape (gradient, glass blur), clock/uptime/countdown, ticker, social badge, progress bar; duplicate (Ctrl+D), lock, hide, animations, align-to-canvas buttons.
- **Uploads**: your own images and fonts (`data/uploads`), asset library, safe by design (content sniffing, no SVG, sandboxed serving, CSRF check).
- Server: layout now carries `custom` elements (validated per type), WebSocket message limit raised to 256 KB, `state.startedAt` for uptime.

## 0.3.0 — interactive mini-games
- **Boss battle**, **team tug-of-war** and **coin jar** widgets (hidden by default; enable in the editor). See `docs/GAMES.md`.
- Widget options can now be colours; demo mode produces realistic gift sizes and team commands.
- Spec card: slightly-too-long names shrink to fit; only very long names scroll.
- README with demo GIF and editor screenshot.

## 0.2.1
- Spec card: long hardware names scroll (marquee) and the card stays until the full text has been shown; option in the editor. CPU names like `12th Gen Intel(R) Core(TM) i9-12900K` are cleaned to `i9-12900K`.
- Panel reports when the game source cannot be read or a required OBS scene is missing; step-by-step guide `docs/AUTO-SCENE.md`.

## 0.2.0 — visual editor
- `/editor`: drag/resize/snap, 3 canvas sizes, themes (5 built-in), per-widget options, undo/redo, presets (save/load/export/import), live updates in OBS, preview on your own game screenshot.
- Every widget available as a standalone Browser Source (`/overlay?w=<id>`).
- Layout engine in the overlay (anchors, scale, opacity, layers), theme variables, Top gifter / Top liker now separate widgets.
- Strict server-side validation of layouts and imported presets; static asset route without path traversal.
- `X-Frame-Options` is now `SAMEORIGIN` (the editor embeds the overlay).

## 0.1.0 — foundation
- Modular code base (`src/`), per-game **profiles** (`profiles/*.json`), `.env` configuration, setup wizard.
- Hardware names detected automatically (no personal data in the repo).
- Local-only server by default, Host/Origin checks, optional token-protected LAN mode.
- Demo mode (`npm run demo`) and automated tests (`npm test`, CI on GitHub Actions).
- Features inherited from the first private version: gift/like/follow/join alerts with profile photos, auto-leveling gift goal, top gifter/liker, giveaway, polling, chat commands, synthesized alert sounds, one-click HUD calibration with automatic scene switching, HUD crop studio for portrait layouts.
