# LiveDeck

**Overlay live yang interaktif dan bisa dikustomisasi untuk TikTok LIVE** — alert gift/like/follow lengkap dengan foto profil penonton, target gift, papan peringkat, giveaway, polling, dan **pindah scene OBS otomatis untuk berbagai game**. Dibuat untuk live portrait (1080x1920) dan berjalan sepenuhnya di PC kamu sendiri.

🇬🇧 [English version](README.md)

<p align="center"><img src="docs/img/demo.gif" alt="Demo LiveDeck: boss battle, tarik tambang, toples koin, dan alert" width="340"> &nbsp; <img src="docs/img/editor-elements.png" alt="Editor overlay visual dengan elemen kustom" width="520"></p>

> ⚠️ **Tidak resmi.** LiveDeck membaca event TikTok LIVE lewat pustaka komunitas [tiktok-live-connector](https://github.com/zerodytrash/TikTok-Live-Connector) yang memakai antarmuka TikTok yang tidak dipublikasikan. Bisa berhenti bekerja kapan saja dan penggunaannya bisa terkait ketentuan layanan TikTok. Tidak berafiliasi dengan TikTok, OBS, maupun developer game mana pun. Gunakan dengan risiko sendiri.

## Fitur

- **Mini-game interaktif:** **boss battle** (gift dan like jadi damage), **tarik tambang antar tim** yang dipilih penonton lewat chat, dan **toples koin** dengan fisika tumpukan sungguhan. Semuanya widget opsional ([docs/GAMES.md](docs/GAMES.md)).
- **Alert dengan nama + foto profil:** gift (gift besar punya efek khusus), pengikut baru, penonton baru, like (per penonton dan milestone global), pemenang giveaway.
- **Target gift naik level otomatis** (10 → 20 → 30 …), papan top gifter dan top liker, polling lewat chat (`1`–`4`), giveaway dari peserta `!join` atau dari gifter.
- **Perintah chat:** `!spek`, `!join`/`!tim`, `!top`, `!liker`, `!target`.
- **Elemen kustom:** tambahkan teks (dengan variabel live seperti `{viewers}`), gambar/GIF, bentuk dengan efek kaca, jam dan hitung mundur, teks berjalan, badge sosmed, dan bar progres, plus **gambar dan font unggahanmu sendiri** ([docs/ELEMENTS.md](docs/ELEMENTS.md)).
- **Editor overlay visual** (`/editor`): seret dan ubah ukuran widget dengan snap, tiga ukuran kanvas (9:16, 16:9, 1:1), tema, opsi tiap widget, undo/redo, preset yang bisa dibagikan, dan setiap widget bisa dipakai sebagai Browser Source OBS sendiri. Perubahan langsung terlihat di OBS.
- **Kartu spek PC** terdeteksi otomatis (CPU/GPU/RAM) beserta beban live, tanpa konfigurasi.
- **Profil game:** satu file JSON kecil per game; deteksi HUD memindah scene OBS antara *match* dan *lobby* secara otomatis, dengan **kalibrasi satu klik** (tanpa mengetik koordinat).
- **Satu aplikasi untuk semuanya** (`/`): kontrol live, editor overlay visual, Studio HUD, dan kartu rekap dalam satu jendela dengan bar status (koneksi, penonton, koin, target gift). Bisa dipakai dari HP lewat LAN.
- **Studio HUD** (tab *Studio HUD*): membuat scene collection OBS dengan crop gameplay 9:16 di tengah dan HUD yang dipotong lalu diletakkan di atas area chat.
- Suara alert (disintesis, tanpa file audio), penanda koneksi, panel kontrol yang bisa dibuka dari HP (opsional).
- **Mode demo** — coba semuanya tanpa live.
- Privat secara bawaan: server hanya lokal, tanpa cloud, tanpa telemetri.

## Mulai cepat (Windows)

1. Pasang [Node.js](https://nodejs.org) (LTS) dan [OBS](https://obsproject.com).
2. Unduh/clone repo ini, klik dua kali **`start-demo.bat`** untuk melihat tampilannya dengan event palsu.
3. Untuk live sungguhan: klik dua kali **`start.bat`**. Saat pertama kali, kamu akan ditanya username TikTok, profil game, dan password OBS (disimpan di `.env`). Mulai TikTok LIVE-mu, server tersambung otomatis.

Linux/macOS: `npm install && npm run demo` / `npm start`.

Lanjut ikuti [docs/OBS-SETUP.md](docs/OBS-SETUP.md): tambahkan `http://localhost:8080/overlay` sebagai **Browser Source** (1080x1920) dan buka LiveDeck di `http://localhost:8080/`.

## Pengaturan

- `.env` (dibuat oleh `npm run setup`): username TikTok, password OBS, profil, port.
- Selebihnya (target, ambang alert, teks, suara, nama hardware, dll.) diubah di **panel → Pengaturan** dan tersimpan di `data/settings.json`.
- Opsi: `--demo`, `--no-tiktok`, `--debug` (cetak event mentah TikTok), `--lan`.

## Pindah scene otomatis

Mendeteksi kamu sedang di dalam match atau di lobby lalu memindah scene OBS otomatis. Panduan lengkap: [docs/AUTO-SCENE.id.md](docs/AUTO-SCENE.id.md).

## Mengubah tampilan

Buka `/editor`, panduannya di [docs/EDITOR.md](docs/EDITOR.md). Menambah widget baru: [docs/WIDGETS.md](docs/WIDGETS.md).

## Menambah game

Salin satu file di `profiles/`, ubah nama sumber/scene OBS dan dua area HUD, lalu buka pull request. Panduan: [docs/PROFILES.md](docs/PROFILES.md).

## Keamanan

Hanya mendengarkan `127.0.0.1`; ada pemeriksaan Host/Origin; mode LAN opsional dengan token. Rinciannya di [SECURITY.md](SECURITY.md). **Jangan pernah meng-commit `.env` atau `data/`.**

LiveDeck sengaja **tidak punya fitur yang menekan tombol di game** (anti-cheat bisa membuat akun dibanned).

## Pengembangan

```bash
npm test        # tes otomatis, tanpa jaringan/OBS
npm run demo
```
Gambaran arsitektur: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Kontribusi: [CONTRIBUTING.md](CONTRIBUTING.md).

## Lisensi

MIT — lihat [LICENSE](LICENSE) dan [NOTICE.md](NOTICE.md).
