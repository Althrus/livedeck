# Architecture

```
TikTok LIVE ──(tiktok-live-connector)──▶ src/server.js ──WebSocket──▶ public/overlay.html  (OBS Browser Source)
                                              │  ▲                └─▶ public/app.html      (satu aplikasi: kontrol, editor, studio, rekap)
OBS ◀──(obs-websocket-js)── src/obs-hud.js ───┘  └─ commands {cmd:…} from the app
        screenshot → HUD detection → scene switch
```

| File | Role |
|---|---|
| `src/server.js` | `createApp(opts)`: HTTP/WS server, event handlers (gift, like, follow, chat…), state, panel commands, security checks. `main()` reads `.env`/CLI flags. |
| `src/tiktok-link.js` | TikTok connection supervisor: stall watchdog (no data for N s → build a fresh connection), backoff reconnect, not-live / 429 handling, status for the UI. |
| `scripts/supervisor.js` | Process supervisor used by `start.js`: runs the server as a child, checks `/healthz`, force-kills and restarts it if it stops answering or crashes. |
| `src/specs.js` | Builds the PC-specs text (`CPU · GPU · RAM [type]`) from the fields typed in the app. No hardware detection: it used a library that blocked the event loop. |
| `src/session.js` | Small snapshot of the running live (`data/session.json`) so counters survive a restart; ignored when stale (15 min), corrupt, or for a different TikTok room. No secrets. |
| `src/connection.js` | Connection settings saved from the app (`data/connection.json`): TikTok username, OBS URL/password, game source, OBS path, Sign API key. Validated; secrets are never sent back to the browser. |
| `src/config.js` | `.env` loader, settings (defaults, load/save, `sanitizeSettings`), profile loader and validator. |
| `src/obs-hud.js` | OBS connection, HUD detection per profile, automatic scene switching, calibration. |
| `src/uploads.js` | Image/font uploads: content-based type detection, limits, safe names. Served from `/uploads/<name>` with a sandbox CSP. |
| `src/games.js` | Boss battle, tug-of-war and coin-jar logic (pure, unit-tested). Receives gifts/likes/chat from the server; publishes `state.boss/war/jar` and one-shot `fx` messages. |
| `src/layout.js` | Widget catalog, themes, per-canvas default positions, strict sanitizers, `layout.json` + presets store. |
| `src/demo.js` | Fake event generator (`--demo`). |
| `src/logger.js` | Mirrors console output to `data/log.txt`. |
| `profiles/*.json` | Per-game profiles ([docs/PROFILES.md](PROFILES.md)). |
| `public/*.html` | Overlay, panel, editor, recap card, HUD crop studio (plain HTML/JS, no build step). |
| `public/assets/` | `elements.js` (renderers + live variables for custom elements, unit-tested), `jar-physics.js` (coin physics, also unit-tested in Node), `editor.js` (editor UI + undo + autosave), `overlay-edit.js` (edit mode inside the overlay iframe). |
| `test/` | `node:test` suite with fake TikTok/OBS (no network needed). |

## Messages (server → pages)

- `{t:"state", s:{…}}` — full state: viewers, goal, leaderboards, poll, settings (`cfg`), PC specs typed in the app (`hw`), profile, HUD calibration (`hudCal`), connection flags.
- `{t:"alert", kind:"gift|follow|greet|likes|likeuser|goal|winner|msg", …}` — one-shot popups (viewer `name`, `avatar` URL, …).
- `{t:"hud", l, r, hud, min, scene}` — live HUD readings for the panel.
- `{t:"fx", kind:"bossHit|bossDown|coins|warPush|…"}` — one-shot effects for the mini-game widgets (floating damage numbers, falling coins, …).
- `{t:"toast", text}` — messages for the panel.
- `{t:"layout", layout, cid, reason}` — theme + widget positions of the active canvas (sent on connect and whenever the editor saves; `cid` identifies the editor tab that saved, `reason` = init/save/load/reset).

## Editor protocol

`/editor` embeds `/overlay?edit=1` in an iframe. The editor page owns the layout model and undo history and sends it to the iframe with `postMessage` (`layout`, `select`, `view`). The iframe renders sample data, handles drag/resize/snap and reports `select`, `change` (x/y/scale, `final` at pointer-up), `rects` and `key` back. Messages are only accepted from the same origin and the parent window. The editor persists with `{cmd:"saveLayout"}` (debounced); the server validates everything in `src/layout.js` and rebroadcasts `layout` to the real overlays.

## TikTok field mapping (tiktok-live-connector v2 / proto v3)

viewers = `total`, total viewers = `totalUser`, chat text = `content`, gift = `gift.{name,diamondCount,type,image.urlList}` + `repeatCount/repeatEnd`, likes = `count`/`total`, user = `user.{id,nickname,avatarThumb.urlList}`. Run with `--debug` to print raw events when something does not match.
