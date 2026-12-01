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
- **Hardware card** detected automatically (CPU/GPU/RAM) with live load — no configuration.
- **Game profiles**: one small JSON per game; HUD detection switches OBS between your *match* and *lobby* scenes automatically, with **one-click calibration** (no coordinates to type).
- **One app for everything** (`/`): live control, the visual overlay editor, HUD Crop Studio and the recap card in a single window with a status bar (connections, viewers, coins, gift goal). Works on a phone over LAN too.
- **HUD Crop Studio** (the *Studio HUD* tab): generates an OBS scene collection with a centered 9:16 gameplay crop and the HUD cut out and placed above the chat area.
- Alert sounds (synthesized, no audio files), connection indicator, control panel usable from your phone (opt-in).
- **Demo mode** — try everything without going live.
- Private by default: local-only server, no cloud, no telemetry.

## Quick start (Windows)

1. Install [Node.js](https://nodejs.org) (LTS) and [OBS](https://obsproject.com).
2. Download/clone this repo, double-click **`start-demo.bat`** to see it working with fake events.
3. For a real stream: double-click **`start.bat`** (first run asks for your TikTok username, game profile and OBS password and saves them in `.env`). Start your TikTok LIVE; the server connects automatically.

Linux/macOS: `npm install && npm run demo` / `npm start`.

Then follow [docs/OBS-SETUP.md](docs/OBS-SETUP.md): add `http://localhost:8080/overlay` as a **Browser Source** (1080x1920) and open LiveDeck at `http://localhost:8080/`.

| URL | What |
|---|---|
| `/` | **LiveDeck app**: tabs *Kontrol live* (tests, settings, giveaway, poll, HUD calibration), *Overlay* (visual editor + OBS URL), *Studio HUD* (OBS scene collection export) and *Rekap* (recap card, PNG download) |
| `/overlay` | The overlay itself: the only page OBS needs (Browser Source) |

The old addresses `/panel`, `/studio` and `/recap` still work and open the matching tab. `/editor` is the editor embedded in the *Overlay* tab.

## Configuration

- `.env` (created by `npm run setup`): TikTok username, OBS password, profile, port. See `.env.example`.
- Everything else (goal, alert thresholds, texts, sound, hardware names…) is changed in the **panel → Settings** and stored in `data/settings.json`.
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
```
Architecture overview: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
