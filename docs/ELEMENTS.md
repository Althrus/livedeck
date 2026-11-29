# Custom elements

Besides the built-in widgets you can add **as many custom elements as you like** (up to 40 per canvas) from the editor: click **+ Tambah** under *Elemen kustom*. Each element has its own position, size, transparency, layer, animation and options, can be duplicated (**Ctrl+D**), locked, hidden, and used as its own OBS Browser Source (`/overlay?w=<id>`).

| Element | What it is for |
|---|---|
| **Teks** (text) | Titles, slogans, rules. Multi-line, font, weight, colour, outline, shadow, optional card/colour background, **rotating lines** (shows one line at a time). |
| **Gambar / GIF** (image) | Logos, banners, stickers, animated GIF/WebP. Fit, rounded/circle crop, border, shadow. |
| **Bentuk / panel** (shape) | Rectangles/ellipses with solid colour or **gradient**, border, and a **glass blur** (backdrop blur) — handy as a background for other elements. |
| **Jam / hitung mundur** (clock) | Current time/date, **how long you have been live**, or a **countdown** to a date/time ("Giveaway in …"). |
| **Teks berjalan** (ticker) | A scrolling strip for promos and rules; speed, direction, width, colours. |
| **Akun sosmed** (social) | A tidy handle badge for TikTok, Instagram, YouTube, Discord, X, Twitch, WhatsApp, Facebook, GitHub (no brand logos are shipped — just a coloured initial). |
| **Bar progres** (bar) | A progress bar linked to followers, likes, coins, viewers, the gift goal, the boss HP — or a manual value. |

All elements can be animated: pulse, float, glow, shake, blink, spin.

## Live variables

Text and ticker elements understand variables in curly braces that update automatically, e.g. `Target {goal} · {viewers} penonton`:

`{viewers}` `{total}` `{likes}` `{coins}` `{followers}` · `{goal}` (3/10) `{goalnow}` `{goalmax}` `{goalleft}` · `{boss}` `{bosshp}` `{bosslevel}` · `{team1}` `{team2}` `{score1}` `{score2}` · `{time}` `{date}` `{uptime}` · `{top1}` `{top2}` `{top3}` `{top1coins}` … · `{liker1}` `{liker2}` `{liker3}` `{liker1likes}` …

Unknown variables are left as typed. In the editor, click a chip under the text box to insert it.

## Images and fonts (assets)

- **Unggah…** in an image element, or **Aset: gambar & font…** on the left.
- Images: PNG, JPG, GIF, WebP (max 8 MB). Fonts: WOFF2, WOFF, TTF, OTF (max 3 MB) — they appear in every element's *Font* list. An image can also be an `https://` link.
- Files live in `data/uploads/` on your PC (git-ignored). **Presets and exported layouts only reference them** — to share a layout, share the image files too, or use `https://` links.
- **SVG is not accepted** (it can contain scripts).

## Tips

- Put a **Bentuk** with *blur* behind a **Teks** for a "glass" caption; use layers (*Lapisan*) to order them.
- **Rata terhadap kanvas** buttons align an element to the edges/centre of the canvas.
- Sizes of custom elements are real pixels at the canvas size (a 48 px font is 48 px on a 1080×1920 canvas); *Ukuran* scales the whole element.
