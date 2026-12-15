# OBS setup

1. **OBS ≥ 28** already includes WebSocket. Open *Tools → WebSocket Server Settings*, enable the server (port 4455) and set a password. Enter that password in LiveDeck under *Kontrol live → Koneksi* (it is stored in `data/connection.json`, which is git-ignored), never in a file you commit.
2. *Settings → Video*: set Base and Output resolution to **1080x1920** for a vertical TikTok LIVE.
3. Add the overlay: *Sources → + → Browser*, URL `http://localhost:8080/overlay`, width **1080**, height **1920**. Tick **Control audio via OBS** if you want alert sounds in the OBS mixer (add `?mute` to the URL to silence them).
4. Create (or import from the Studio, see below) the scenes named in your game profile, e.g. `Portrait HUD` and `Lobby`, and a game-capture source with the profile's `gameSource` name.
5. Run LiveDeck, open LiveDeck (`http://localhost:8080/`) and do the HUD calibration in the *Kontrol live* tab.

## HUD Crop Studio (the *Studio HUD* tab, or `/studio`)

Generates an OBS scene collection that crops the game's bottom-left and bottom-right HUD and places them above the TikTok chat area on a centered 9:16 gameplay crop, plus a frame PNG. *Scene Collection → Import* to use it. The import format follows OBS' JSON structure; if your OBS version rejects it, please open an issue with the error.
