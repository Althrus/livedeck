# Overlay editor

Open **`http://localhost:8080/editor`** (or the button in the panel). Every change is saved automatically and appears **live in OBS** — keep your Browser Source running while you edit.

## The canvas

- Pick **Portrait 9:16**, **Landscape 16:9** or **Square 1:1** at the top. Each canvas keeps its own layout, so switching back and forth never loses work. Set your OBS Browser Source to the same size (1080×1920, 1920×1080 or 1080×1080).
- The preview shows sample data for every widget (even ones that are normally hidden until something happens, like the alert popup or the poll).
- *Latar* lets you preview on a dark/light background or on **your own game screenshot**.

## Widgets

Click a widget on the canvas (or in the list) to select it.

| Action | How |
|---|---|
| Move | Drag it. Edges and centers **snap** to the canvas and to other widgets (hold **Alt** to snap off). |
| Resize | Drag the blue dot. Or use the *Ukuran* slider. |
| Nudge | Arrow keys = 1 px, **Shift + arrows** = 10 px |
| Hide / show | 👁 in the list, or the *Delete* key |
| Lock | 🔒 in the list (locked widgets cannot be dragged by accident) |
| Layer order | *Lapisan* number: higher = on top |
| Undo / redo | **Ctrl+Z / Ctrl+Y** (or the buttons) |

*Titik acuan X* decides where the widget "sticks": a widget anchored **Right** keeps its right edge in place when its content grows (names get longer, numbers get bigger). Changing the anchor does not move the widget on screen.

Each widget also has its own options (title text, number of rows in the leaderboards, which PC-spec cards (CPU/GPU/RAM) to rotate, how long alerts stay, …).

## Custom elements, images and fonts

Click **+ Tambah** to add text, images/GIFs, shapes (with glass blur), clocks and countdowns, scrolling tickers, social-handle badges and progress bars — as many as you want. Text understands live variables such as `{viewers}` and `{goal}`. You can upload your own **images and fonts**. Details: [ELEMENTS.md](ELEMENTS.md).

## Gift and chat feeds

*Feed gift* (latest gifts, with coin amounts) is visible by default; *Feed chat* (viewer messages) is hidden by default because its content comes from viewers: turn it on with 👁 in the list. Both have a number of rows and an optional fade-out time. Chat messages that start with `!` (commands) and poll votes are not shown; *Sembunyikan chat berisi tautan* hides messages that contain links. Chat comes straight from viewers, so keep an eye on it or leave the widget off during sensitive moments.

## Coin jar label

The number under the coin jar is the **number of marbles in the jar** (what you see). Turn off *Jumlah = banyak kelereng di toples* to show the total coin value instead. Up to 30 marbles (5 for big gifts) fall per gift; the jar holds up to 120 by default (*Maks. koin terlihat*, up to 200).

## Theme

Click **Pengaturan tema** (or click an empty spot on the canvas). Pick a ready-made theme (Dark, Light, Neon, Sunset, Mono) and fine-tune colours, corner radius, card opacity, global scale, font and the dark gradient at the top. *Aksen → "ikut profil game"* uses the accent colour of your game profile.

## Presets

- **Simpan**: stores theme + widget positions of the current canvas under a name (in `data/presets/`).
- **Muat / ✕**: load or delete a preset.
- **Ekspor / Impor**: share a preset as a `.livedeck.json` file. Imported files are validated; anything unknown or out of range is dropped or clamped.
- **Reset layout kanvas ini**: restores the default positions of the current canvas (theme untouched).

## One widget = one Browser Source

Select a widget and copy its URL, e.g. `http://localhost:8080/overlay?w=goal`. In OBS add it as a separate Browser Source (use the suggested size shown in the editor) and place/crop it in OBS however you like. The widget keeps its theme, size and options; its X/Y from the editor are ignored. Alerts (`?w=alert`) play confetti and sound from that source.

## Tips

- Add `?mute` to the overlay URL to silence alert sounds in that source.
- Leave the *Penanda koneksi* ("TikTok terputus") visible only while testing; hide it for streams if you prefer.
- Layouts are plain JSON in `data/layout.json` (git-ignored). Back it up or share it via presets.
