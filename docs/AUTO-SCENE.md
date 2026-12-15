# Automatic scene switching (match ↔ lobby)

LiveDeck can switch your OBS scene by itself: a scene with cropped HUD pieces while you are **in a match**, and a plain scene in the **lobby/menus**. (Indonesian version with more detail: [AUTO-SCENE.id.md](AUTO-SCENE.id.md).)

## How it works

1. Once per second it asks OBS for a tiny (480×270) screenshot of the game source.
2. It measures the share of **bright** pixels in two areas defined by the game profile (bottom-left and bottom-right HUD).
3. If **both** areas are above the **threshold**, the HUD is visible → *match*; otherwise → *lobby*.
4. A new state must hold for 3 consecutive checks (~3 s) before switching.
5. It switches OBS to the matching scene. It never touches other scenes (e.g. `BRB`) and does not fight manual switches between the two scenes.

Cost: one small screenshot per second. Choose the **Generic** profile to turn detection off.

## Setup

1. **OBS WebSocket**: *Tools → WebSocket Server Settings* → enable, port 4455, set a password; enter it in *Kontrol live → Koneksi*. The panel's **OBS** chip must be lit.
2. **Game source name** must match the profile (`THE FINALS` for the bundled profile) exactly — or set `OBS_GAME_SOURCE` in `.env`.
3. **Two scenes** named as in the profile (`Portrait HUD`, `Lobby`). The game source must exist in **both**. Fastest way: HUD Crop Studio (`/studio`) → download the scene collection → import in OBS.
4. Pick the profile in **Panel → Settings → Game profile**.
5. **Calibrate** (Panel → HUD calibration): press *match* and switch to the game while in a match (5 s delay, samples are taken automatically); then press *lobby* while in the menu. The threshold is set between the two.

The calibration buttons only take samples; they do not switch scenes.

## Checking it

The calibration card shows a live line, e.g. `HUD left 4.1% · right 3.8% · threshold 2.0% → MATCH · OBS scene: Portrait HUD`. In a match both numbers must be above the threshold; in menus below. The panel also warns when the game source cannot be read or a required scene does not exist in OBS. Details are in `data/log.txt`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| OBS chip off | WebSocket disabled, wrong port or password. |
| "Cannot read game source" | Source name mismatch → fix the name or set `OBS_GAME_SOURCE`. |
| "Scene missing in OBS" | Create the scene with exactly that name (or import from the Studio). |
| HUD always 0% | The game source is black / not capturing; make sure it is in both scenes. |
| Wrong detection | Recalibrate. If calibration says match and lobby are "too similar", the profile's HUD areas do not fit your game layout — see [PROFILES.md](PROFILES.md). |
| Never switches though numbers are right | The active scene is neither of the two (e.g. `BRB`). |
