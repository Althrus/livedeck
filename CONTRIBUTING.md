# Contributing / Kontribusi

Thanks for helping! Terima kasih sudah ingin berkontribusi.

## Quick start for development

```bash
git clone <your fork>
cd livedeck
npm install
npm run demo      # fake events, no TikTok/OBS needed → http://localhost:8080/overlay
npm test          # runs the whole test-suite (no network, no OBS needed)
npm run app       # the Electron desktop app (electron/main.js) from source; F12 = DevTools
npm run installer # dist/LiveDeck-Setup-x.y.z.exe without Wine (build/installer.nsi); `npm run dist` on Windows
```
The desktop app only wraps the server: it spawns `src/server.js` under `scripts/supervisor.js` (as `ELECTRON_RUN_AS_NODE`), keeps user data in `%APPDATA%\LiveDeck`, and never changes server behaviour. `electron`, `electron-builder` and `resedit` are build tools (devDependencies, pinned to exact versions; use releases at least two weeks old).

## Easiest way to contribute: add a game profile

A profile is one small JSON file in `profiles/`. See [docs/PROFILES.md](docs/PROFILES.md).
Include in your pull request: the JSON, the game's name/version you tested with, and (if possible) a screenshot of the HUD areas.

## Code guidelines

- Keep the app **dependency-light** (Node ≥ 18, CommonJS). Think twice before adding a package.
- Everything user-controlled that arrives over WebSocket must go through `sanitizeSettings` / explicit validation.
- Overlay pages must never insert viewer-provided text with `innerHTML` (use `textContent`).
- Add or update tests in `test/` for behavior changes. `npm test` must pass.
- Do not add features that send input to games (key presses/macros): many games use anti-cheat and users could be banned.
- Heavy features must be optional and off by default (not everyone has a powerful PC).

## Pull requests

Small, focused PRs are easiest to review. Describe *what* and *why*; screenshots help for UI changes.
By contributing you agree that your contribution is licensed under the MIT license.
