# LiveDeck

**An interactive, customizable live-stream overlay for TikTok LIVE** — gift/like/follow alerts with viewer profile photos, goals, leaderboards, giveaways, polls and **automatic OBS scene switching per game**. Built for vertical (1080x1920) streams, runs fully on your own PC.

🇮🇩 [Baca dalam Bahasa Indonesia](README.id.md)

<p align="center"><img src="docs/img/demo.gif" alt="LiveDeck demo: boss battle, tug-of-war, coin jar and alerts" width="340"> &nbsp; <img src="docs/img/editor-elements.png" alt="Visual overlay editor with custom elements" width="520"></p>

> ⚠️ **Unofficial.** LiveDeck reads TikTok LIVE events through the community library [tiktok-live-connector](https://github.com/zerodytrash/TikTok-Live-Connector), which uses TikTok's non-public interfaces. It can break at any time and using it may be subject to TikTok's terms. Not affiliated with TikTok, OBS or any game publisher. Use at your own risk.

## Features

- **Interactive mini-games**: a **boss battle** where gifts and likes are damage, a **team tug-of-war** viewers join from chat, and a **coin jar** with real stacking physics — all optional widgets ([docs/GAMES.md](docs/GAMES.md)).
- **Alerts with name + profile photo**: gifts (big gifts get a special effect), new followers, new viewers, likes (per viewer and global milestones), giveaway winners.
- **Gift and chat feeds** as optional widgets: recent gifts and viewer chat on screen (links and commands filtered).
- **Auto-leveling gift goal** (10 → 20 → 30 …), top gifter and top liker boards, polls voted via chat (`1`–`4`), giveaway from `!join` or from gifters.
- **Chat commands**: `!spek`, `!join`/`!tim`, `!top`, `!liker`, `!target`.
- **Custom elements**: add text (with live variables like `{viewers}`), images/GIFs, shapes with glass blur, clocks & countdowns, scrolling tickers, social badges and progress bars — plus your own **uploaded images and fonts** ([docs/ELEMENTS.md](docs/ELEMENTS.md)).
- **Visual overlay editor** (`/editor`): drag & resize widgets with snapping, three canvas sizes (9:16, 16:9, 1:1), themes, per-widget options, undo/redo, shareable presets, and every widget usable as its own OBS Browser Source. Changes appear live in OBS.
- **PC specs card** (CPU/GPU/RAM): you type the specs yourself under *Kontrol live → Spesifikasi PC*; they rotate on the overlay and answer `!spek`. There is deliberately **no automatic detection and no live load/temperature**: the library that did it ran `nvidia-smi.exe` synchronously without a timeout and froze the whole program while a game loaded the GPU.
- **Game profiles**: one small JSON per game; HUD detection switches OBS between your *match* and *lobby* scenes automatically, with **one-click calibration** (no coordinates to type).
- **One app for everything** (`/`): live control, the visual overlay editor, HUD Crop Studio and the recap card in a single window with a status bar (connections, viewers, coins, gift goal). Works on a phone over LAN too.
- **HUD Crop Studio** (the *Studio HUD* tab): generates an OBS scene collection with a centered 9:16 gameplay crop and the HUD cut out and placed above the chat area.
- Alert sounds (synthesized, no audio files), connection indicator, control panel usable from your phone (opt-in).
- **Demo mode** — try everything without going live.
- Private by default: local-only server, no cloud, no telemetry.

## Quick start (Windows): desktop app

1. Download **`LiveDeck-Setup-x.y.z.exe`** (Releases page) and double-click it. No Node.js, no terminal, no browser, no admin rights needed. Pick a folder (or keep the default) and launch LiveDeck. No-install alternative: `LiveDeck-Portable-x.y.z.exe`.
2. In the LiveDeck window open **Kontrol live → Koneksi**, enter your **TikTok username** (and the OBS password if you set one) and press *Simpan koneksi*. Start your TikTok LIVE; LiveDeck connects and reconnects by itself.
3. In OBS or TikTok LIVE Studio add a Browser Source at `http://localhost:8080/overlay` (1080x1920). The address is also in the **Overlay** tab (copy button) and in the LiveDeck tray icon (right-click → *Salin alamat overlay*).

Closing the window **hides** LiveDeck to the tray so the overlay does not die mid-stream; right-click the tray icon → *Keluar* to quit completely. Settings and data live in `%APPDATA%\LiveDeck` (tray icon → *Buka folder data*) and survive updates. Windows SmartScreen may warn about an unknown publisher because the installer is not code-signed: *More info → Run anyway*.

### Run from source (optional)

1. Install [Node.js](https://nodejs.org) (LTS) and [OBS](https://obsproject.com).
2. Download/clone this repo, double-click **`start-demo.bat`** to see it working with fake events.
3. For a real stream: double-click **`start.bat`**. LiveDeck opens in your browser; on first run, fill in your **TikTok username** (and the OBS password if you set one) under **Kontrol live → Koneksi** and press *Simpan koneksi*. Nothing is asked in the terminal and no file needs editing. Start your TikTok LIVE; LiveDeck connects automatically and reconnects by itself if the link drops.

Linux/macOS: `npm install && npm run demo` / `npm start`.

Then follow [docs/OBS-SETUP.md](docs/OBS-SETUP.md): add `http://localhost:8080/overlay` as a **Browser Source** (1080x1920) and open LiveDeck at `http://localhost:8080/`.

| URL | What |
|---|---|
| `/` | **LiveDeck app**: tabs *Kontrol live* (tests, settings, giveaway, poll, HUD calibration), *Overlay* (visual editor + OBS URL), *Studio HUD* (OBS scene collection export) and *Rekap* (recap card, PNG download) |
| `/overlay` | The overlay itself: the only page OBS needs (Browser Source) |

The old addresses `/panel`, `/studio` and `/recap` still work and open the matching tab. `/editor` is the editor embedded in the *Overlay* tab.

## Configuration

- **Everything is set in the app** (*Kontrol live → Koneksi*): TikTok username, OBS address/password, game source name, path to `obs64.exe`, optional Sign API key. Saved in `data/connection.json` (git-ignored); passwords are never shown again, and changes apply immediately.
- `.env` is now only an optional fallback (and for `PORT`, `ALLOW_LAN`). Values saved in the app win over `.env`. See `.env.example`.

### If the whole app freezes (overlay dead, the page only "buffers")

Two causes are handled, plus a safety net:

- **Do not click inside the CMD window while live.** On Windows, clicking it starts *Select* mode (QuickEdit), which **pauses any program writing to that window** until you press Enter/Esc. If the window title starts with "Select", that is what happened: press Esc. LiveDeck now stops writing to the window after the startup info (everything goes to `data/log.txt` and the app's *Catatan sistem* card) and runs the server as a separate child process, so a click can no longer pause it.
- **Per-event work used to grow with the number of viewers** (every like re-sorted the entire viewer list and re-sent the full state to every client). It is now constant-cost, updates are coalesced (max ~20 snapshots/s) and a client that cannot keep up (e.g. a frozen OBS browser) can no longer pile up memory on the server.
- **Safety net:** `start.bat` runs a supervisor that checks `/healthz` every 5 s. If the server stops answering for ~20 s it is force-killed and restarted automatically, and the live counters (viewers, likes, coins, gift goal, top lists) continue from `data/session.json` if the TikTok room is the same. Use `--no-supervisor` to run without it.

- **Root cause found in a real log: `nvidia-smi` blocked the server.** The system-load library runs `nvidia-smi.exe` synchronously without a timeout, which freezes the whole program for seconds while a game loads the GPU. CPU/GPU/temperature are now read in a separate worker thread, so this can no longer stall the overlay or the app.

The top bar and the *Koneksi* card show server health (memory, event-loop delay, events/s); `data/log.txt` gets a **Kesehatan** line every minute, which shows what happened before a freeze.

### If events stop arriving

The TikTok library sends a heartbeat but never checks the reply, so a silently dead connection can look "connected". LiveDeck watches for this: if **no data at all** arrives for 90 seconds, it drops the old connection and builds a new one, backing off gradually so it does not hammer TikTok. The **data terakhir** counter in the top bar and the status line in *Koneksi* show how long ago data last arrived; every stall and reconnect is also written to `data/log.txt`. The overlay and the app also reconnect to LiveDeck by themselves if it stops sending.

If it keeps happening: press *Sambungkan ulang TikTok*; check `data/log.txt` for the reason (not live, HTTP 429 rate limit, ...); for 429 errors fill in a **Sign API key** under *Koneksi → Lanjutan*. The stall limit can be changed with `TIKTOK_STALE_MS` (milliseconds) in `.env`.
- Everything else (goal, alert thresholds, texts, sound…) is changed in the **panel → Settings** and stored in `data/settings.json`.
- Flags: `--demo`, `--no-tiktok`, `--debug` (print raw TikTok events), `--lan` (see Security).

## Automatic scene switching

Detects whether you are in a match or in the lobby and switches OBS scenes for you. Guide: [docs/AUTO-SCENE.md](docs/AUTO-SCENE.md).

## Customize the look

Open `/editor` — see [docs/EDITOR.md](docs/EDITOR.md). New widgets: [docs/WIDGETS.md](docs/WIDGETS.md).

## Add your game

Copy a file in `profiles/`, edit the OBS source/scene names and the two HUD areas, open a pull request. Guide: [docs/PROFILES.md](docs/PROFILES.md).

## Security

Listens on `127.0.0.1` only; Host/Origin checks; optional token-protected LAN mode. Details in [SECURITY.md](SECURITY.md). **Never commit `.env` or `data/`.**

LiveDeck intentionally has **no feature that sends key presses to games** (anti-cheat can ban accounts).

## Development

```bash
npm test        # automated tests, no network/OBS required
npm run demo
npm run app     # desktop app (Electron) from source
npm run installer   # builds dist/LiveDeck-Setup-x.y.z.exe (Linux/macOS/CI, no Wine); on Windows: npm run dist
```
Architecture overview: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
