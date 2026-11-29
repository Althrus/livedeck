# Game profiles

A profile tells LiveDeck how to work with one game. It is a single JSON file in `profiles/`.
Files starting with `_` are ignored. Invalid profiles are skipped with a message in the console/log.

```json
{
  "id": "the-finals",
  "name": "THE FINALS",
  "author": "your name",
  "version": 1,
  "obs": {
    "gameSource": "THE FINALS",
    "sceneMatch": "Portrait HUD",
    "sceneIdle": "Lobby"
  },
  "hud": {
    "left":  [0.026, 0.815, 0.19, 0.97],
    "right": [0.8,   0.815, 0.975, 0.97],
    "brightness": 170,
    "defaultMin": 0.025
  },
  "theme": { "accent": "#D21F3C" }
}
```

| Field | Meaning |
|---|---|
| `id` | Lower-case letters, digits and dashes. Must be unique. |
| `name` | Shown in the panel. |
| `obs.gameSource` | Name of the game capture **source** in OBS (can be overridden with `OBS_GAME_SOURCE` in `.env`). |
| `obs.sceneMatch` / `obs.sceneIdle` | Scene used while a match is running / in lobby and menus. |
| `hud` | Optional. Remove it (`"hud": null`) if the game has no stable HUD; automatic scene switching is then disabled. |
| `hud.left`, `hud.right` | Two screen areas that contain bright HUD elements only during a match: `[left, top, right, bottom]` as fractions (0–1) of the game picture. They are also used by the **HUD Crop Studio** (`/studio`) to cut the HUD for portrait layouts. |
| `hud.brightness` | Pixels brighter than this (0–255) count as "HUD". |
| `hud.defaultMin` | Fraction of bright pixels that must be present in **both** areas to count as "in match". Users fine-tune it with the one-click calibration in the panel. |
| `theme.accent` | Accent colour `#RRGGBB` used by the overlay. |

## How to find the HUD areas

1. Take a screenshot of the game during a match and one in the lobby/menu.
2. Pick two rectangles that are bright (map, ammo, health, …) in the match screenshot but mostly dark/empty in the menu. Convert pixel positions to fractions (`x / width`, `y / height`).
3. Save the profile, restart LiveDeck, choose it in the panel (Settings → Profile).
4. Open the panel → *HUD calibration*: press **match** while in a match, then **lobby** while in the menu. The panel shows the live HUD readings so you can verify.
5. Open a pull request with your `profiles/<id>.json`.

Calibration results are stored per profile in `data/settings.json`.
