# Changelog

## 0.5.1 — redesigned interface
- **New look for the whole panel and the overlay editor.** Shared design system (`public/assets/ui.css`): refined dark palette, Inter/Outfit typography, consistent buttons, inputs, switches, sliders, cards, scrollbars and toasts. Fonts (Inter, Outfit, Poppins; SIL OFL) are now bundled, so the app looks right offline and no longer loads anything from Google Fonts (the stream overlay itself is unchanged).
- **Kontrol live is no longer one endless page.** Five sub-tabs: Ringkasan, Interaksi, Koneksi & PC, Pengaturan, Sistem. A first-run **"Siap live dalam 3 langkah"** checklist (TikTok account, OBS, overlay address) shows what is done and what is next, with one-click actions; the first launch jumps straight to the connection form.
- New sidebar (grouped menu, logo, always-available *Salin alamat overlay* button), page title + status pills + KPI tiles in the header, amber (not red) notice for the optional OBS link, bottom navigation on narrow screens.
- Fixed: the overlay editor preview would have turned opaque white with a dark-themed parent (iframe `color-scheme` mismatch); transparency/checkerboard preview preserved.
- Behaviour, element IDs and the websocket protocol are unchanged; tests: 125 passing (`test/desktop.test.js` covers local fonts, no external font sources, unique IDs and that every ID the script uses exists).

## 0.5.0 — desktop app (.exe)
- **LiveDeck is now a Windows desktop app.** `LiveDeck-Setup-0.5.0.exe` (per-user installer: no admin, folder choice, Desktop + Start menu shortcuts, entry in *Apps & features*, Indonesian UI) and `LiveDeck-Portable-0.5.0.exe` (no install). No Node.js, terminal or browser needed. The panel opens in its own window; `/overlay` is still a local address for OBS / TikTok LIVE Studio (OBS needs exactly that).
- The server is unchanged and still runs as a supervised child process (freeze/crash recovery, session restore). New: it stops by itself if the app dies (`LIVEDECK_PARENT_PID`, `src/parent-watch.js`), so no orphan server keeps port 8080 and the OBS URL never changes by surprise. If 8080 is taken the app picks the next free port and says so once.
- Closing the window hides it to the **tray** (overlay stays alive mid-stream); the first time it asks hide or quit and can remember the choice. Tray menu: open, copy overlay URL, open data folder, open log, quit. Single instance: starting it twice just focuses the running one.
- Data lives in `%APPDATA%\LiveDeck\data` (settings, connection, layout, uploads, log), is kept on uninstall unless you tick it, and survives updates. Window size/position are remembered (and ignored if that monitor is gone).
- Desktop details: right-click Cut/Copy/Paste menu (paste your username/OBS password with the mouse), F5/Ctrl+R reload, F11 fullscreen, Ctrl +/-/0 zoom, external links open in your browser, camera/mic/location permissions denied, server never exposed to the LAN by env vars (`HOST`, `ALLOW_LAN` are stripped).
- Build: `npm run installer` (Linux/macOS/CI, no Wine; `build/installer.nsi` + `build/make-installer.js`) or `npm run dist` (Windows, standard electron-builder). The icon and version info are embedded in `LiveDeck.exe` by `build/after-pack.js` (`resedit`). Icon: `npm run icon`.
- Tests: `test/desktop.test.js` (free-port search, window-bounds fitting, orphan-server stop with a real child, packaging guards). The installer is not code-signed, so Windows SmartScreen shows an unknown-publisher warning.

## Unreleased — root cause of the freezes, gift/jar fixes
- **Root cause of the server freezing for 2-12 s at a time (found in a real `data/log.txt`): the automatic PC-specs reader.** `systeminformation`'s `graphics()` runs `nvidia-smi.exe` with `execFileSync` and **no timeout**, which blocks the whole Node event loop; while a game loads the GPU, `nvidia-smi` takes seconds. **Removed completely**: no automatic detection of CPU/GPU/RAM and no live CPU/GPU load or temperature any more; the `systeminformation` dependency is gone. PC specs are now **typed in manually** (*Kontrol live → Spesifikasi PC*: CPU, GPU, RAM, RAM type, optional `!spek` text). A test fails the build if a synchronous process call (`execSync`/`execFileSync`/`spawnSync`) or the library ever returns to `src/`.
- **Fix: streak gifts were counted once per frame.** The code read `gd.type ?? d.giftType`, but the real field is `giftDetails.giftType`, so 5 Roses in a row were recorded as 20 coins (1+2+3+4+5+5). This inflated the coin jar, gift goal, boss damage, top gifters and the gift feed. Only the final frame counts now; if TikTok never sends it, the streak is counted automatically after 12 s (and a late final frame only adds the difference).
- **Coin jar label now equals the number of marbles in the jar** (option *Jumlah = banyak kelereng di toples*; turn it off to show the total coin value as before). Up to 30 marbles (5 for big gifts) per gift; the exact marbles per tier are restored when the overlay reloads.
- **Boss, tug-of-war and jar progress now survive a restart** (saved in `data/session.json` with the other counters; restored only for the same TikTok room, validated on load). A normal TikTok disconnect/reconnect in the same room never reset anything.
- **Gift feed is visible by default** (it was hidden and easy to miss). The chat feed stays hidden by default because its content comes from viewers.
- Tests: `test/specs.test.js`, `test/gifts-games.test.js` (the old hardware-name tests were removed with the feature).

## Unreleased — freezes and self-healing
- **Fix: server stops answering (overlay dead, page only "buffers").** Measured cause #1: every like re-sorted the *entire* viewer list for the top 5 and re-serialized the full state per client, so cost grew with the number of viewers (5,000 likes with 20,000 viewers: ~10 s CPU before, ~1.4 s now; ~7x fewer messages). Top lists are now maintained incrementally, broadcasts are coalesced (max ~20/s), JSON is built once for all clients, and a client that cannot read (frozen OBS browser) no longer piles up memory (snapshots are skipped, then it is dropped after 30 s).
- **Likely cause #2 (Windows): clicking the CMD window pauses the program** (QuickEdit/Select mode blocks anything writing to the window). After the startup info the console is silent; everything is in `data/log.txt` and the new *Catatan sistem* card in the app. The server runs as a child process of the launcher, detached from the console.
- **Supervisor (`scripts/supervisor.js`)**: `start.bat` checks `/healthz` every 5 s; a server that stops answering (~20 s) is force-killed and restarted; crashes are restarted with backoff (gives up after 5 in 2 min). Live counters continue from `data/session.json` (same TikTok room, < 15 min).
- Health: event-loop lag, memory and events/s in the app; a **Kesehatan** line per minute and a warning on any >1.5 s stall in `data/log.txt`.
- GPU/temperature probes (PowerShell on Windows) now run every 6 s instead of 3 s and never overlap; the log is rotated while running and repeated lines are collapsed.
- Tests: `test/stability.test.js`, `test/supervisor.test.js` (including a real child whose event loop is frozen).

## Unreleased — connection stability and in-app setup
- **Fix: events silently stop after a while** while the terminal still says "connected". The TikTok library sends a heartbeat but never checks the reply, so a dead socket is never reported. New supervisor (`src/tiktok-link.js`): if no data arrives for 90 s the old connection is dropped and a **fresh connection** is built; reconnects back off gradually; "not live", HTTP 429 and hanging `connect()` calls are handled; every stall/reconnect is logged. Tune with `TIKTOK_STALE_MS`.
- The overlay, the app and the editor now detect a dead connection to LiveDeck itself (the server sends a heartbeat every 5 s) and reconnect on their own.
- The system-load reading can no longer hang the status broadcast.
- The app shows the TikTok link status (connected / waiting for live / rate limited) and how long ago data last arrived, plus a *Sambungkan ulang TikTok* button.
- **TikTok username, OBS URL/password, game source, `obs64.exe` path and an optional Sign API key are now entered in the app** (*Kontrol live → Koneksi*), saved in `data/connection.json`, applied immediately, and never sent back to the browser. `start.bat` no longer asks anything in the terminal; without a username LiveDeck still starts and shows a setup prompt. `.env` is now an optional fallback.
- Tests: `test/link.test.js`, `test/connection.test.js`.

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
