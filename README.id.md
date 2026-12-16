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
- **Kartu spek PC** (CPU/GPU/RAM): kamu mengisinya sendiri di *Kontrol live → Spesifikasi PC*; tampil bergantian di overlay dan dipakai untuk balasan `!spek`. Sengaja **tidak ada deteksi otomatis dan tidak ada beban/suhu langsung**: library yang melakukannya menjalankan `nvidia-smi.exe` secara sinkron tanpa batas waktu dan membekukan seluruh program saat game membebani GPU.
- **Profil game:** satu file JSON kecil per game; deteksi HUD memindah scene OBS antara *match* dan *lobby* secara otomatis, dengan **kalibrasi satu klik** (tanpa mengetik koordinat).
- **Satu aplikasi untuk semuanya** (`/`): kontrol live, editor overlay visual, Studio HUD, dan kartu rekap dalam satu jendela dengan bar status (koneksi, penonton, koin, target gift). Bisa dipakai dari HP lewat LAN.
- **Studio HUD** (tab *Studio HUD*): membuat scene collection OBS dengan crop gameplay 9:16 di tengah dan HUD yang dipotong lalu diletakkan di atas area chat.
- Suara alert (disintesis, tanpa file audio), penanda koneksi, panel kontrol yang bisa dibuka dari HP (opsional).
- **Mode demo** — coba semuanya tanpa live.
- Privat secara bawaan: server hanya lokal, tanpa cloud, tanpa telemetri.

## Mulai cepat (Windows): aplikasi desktop

1. Unduh **`LiveDeck-Setup-x.y.z.exe`** (di halaman Releases) dan klik dua kali. Tidak perlu Node.js, CMD, atau browser, dan tidak perlu hak administrator. Pilih folder (atau biarkan bawaan), lalu *Jalankan LiveDeck*. Alternatif tanpa instalasi: `LiveDeck-Portable-x.y.z.exe`.
2. Di jendela LiveDeck, buka **Kontrol live → Koneksi**, isi **username TikTok** (dan password OBS jika ada), tekan *Simpan koneksi*. Mulai TikTok LIVE-mu; LiveDeck tersambung dan menyambung ulang sendiri.
3. Di OBS atau TikTok LIVE Studio tambahkan Browser Source ke `http://localhost:8080/overlay` (1080x1920). Alamatnya juga ada di tab **Overlay** (tombol salin) dan di ikon LiveDeck dekat jam (klik kanan → *Salin alamat overlay*).

Menutup jendela **menyembunyikan** LiveDeck ke ikon dekat jam supaya overlay tidak mati saat live; untuk menutup sepenuhnya klik kanan ikon → *Keluar*. Pengaturan dan data ada di `%APPDATA%\LiveDeck` (ikon dekat jam → *Buka folder data*) dan tidak terhapus saat memperbarui. Windows SmartScreen bisa menampilkan "Publisher tidak dikenal" karena installer belum ditandatangani: klik *More info → Run anyway*.

### Jalankan dari kode sumber (opsional)

1. Pasang [Node.js](https://nodejs.org) (LTS) dan [OBS](https://obsproject.com).
2. Unduh/clone repo ini, klik dua kali **`start-demo.bat`** untuk melihat tampilannya dengan event palsu.
3. Untuk live sungguhan: klik dua kali **`start.bat`**. LiveDeck terbuka di browser; saat pertama kali isi **username TikTok** (dan password OBS jika ada) di **Kontrol live → Koneksi**, lalu tekan *Simpan koneksi*. Tidak ada pertanyaan di CMD dan tidak perlu mengedit file. Mulai TikTok LIVE-mu, LiveDeck tersambung otomatis dan menyambung ulang sendiri bila koneksi putus.

Linux/macOS: `npm install && npm run demo` / `npm start`.

Lanjut ikuti [docs/OBS-SETUP.md](docs/OBS-SETUP.md): tambahkan `http://localhost:8080/overlay` sebagai **Browser Source** (1080x1920) dan buka LiveDeck di `http://localhost:8080/`.

## Pengaturan

- **Semua diisi di aplikasi** (*Kontrol live → Koneksi*): username TikTok, alamat/password OBS, nama sumber game, lokasi `obs64.exe`, dan Sign API key (opsional). Tersimpan di `data/connection.json` (tidak ikut git); password tidak pernah ditampilkan lagi dan perubahan langsung berlaku.
- `.env` kini hanya cadangan opsional (dan untuk `PORT`, `ALLOW_LAN`). Nilai dari aplikasi diutamakan.

### Jika seluruh aplikasi macet (overlay mati, halaman hanya "buffering")

Dua penyebab sudah ditangani, ditambah jaring pengaman:

- **Jangan klik di dalam jendela CMD saat live.** Di Windows, mengkliknya memulai mode *Select* (QuickEdit) yang **menjeda program yang menulis ke jendela itu** sampai Enter/Esc ditekan. Jika judul jendela diawali "Select", itulah yang terjadi: tekan Esc. LiveDeck kini berhenti menulis ke jendela setelah info awal (semuanya ke `data/log.txt` dan kartu *Catatan sistem* di aplikasi) dan menjalankan server sebagai proses terpisah, sehingga klik tidak lagi bisa menjedanya.
- **Beban per event dulu ikut membengkak mengikuti jumlah penonton** (setiap like mengurutkan ulang seluruh daftar penonton dan mengirim ulang seluruh state ke semua klien). Kini biayanya tetap, pembaruan digabung (maks. ±20 snapshot/detik), dan klien yang tidak sanggup membaca (mis. browser OBS yang membeku) tidak lagi menumpuk memori server.
- **Jaring pengaman:** `start.bat` menjalankan pengawas yang memeriksa `/healthz` tiap 5 detik. Jika server tidak menjawab ±20 detik, server dimatikan paksa dan dijalankan ulang otomatis; hitungan live (penonton, like, koin, target gift, daftar teratas) dilanjutkan dari `data/session.json` bila room TikTok-nya sama. Pakai `--no-supervisor` untuk menjalankan tanpa pengawas.

- **Penyebab utama ditemukan dari log nyata: `nvidia-smi` memblokir server.** Library pembaca beban sistem menjalankan `nvidia-smi.exe` secara sinkron tanpa batas waktu, sehingga seluruh program berhenti beberapa detik saat game membebani GPU. CPU/GPU/suhu kini dibaca di thread terpisah, jadi hal ini tidak bisa lagi menghentikan overlay atau aplikasi.

Bar atas dan kartu *Koneksi* menampilkan kesehatan server (memori, jeda event loop, event/detik); `data/log.txt` mendapat baris **Kesehatan** tiap menit yang menunjukkan apa yang terjadi sebelum macet.

### Jika event berhenti masuk

Library TikTok mengirim heartbeat tetapi tidak memeriksa balasannya, sehingga koneksi yang mati diam-diam bisa tampak "tersambung". LiveDeck mengawasinya: bila **tidak ada data sama sekali** selama 90 detik, koneksi lama dibuang dan dibuat baru, dengan jeda yang makin panjang agar tidak membebani TikTok. Hitungan **data terakhir** di bar atas dan baris status di *Koneksi* menunjukkan kapan data terakhir masuk; setiap kemacetan dan sambung ulang juga tercatat di `data/log.txt`. Overlay dan aplikasi juga menyambung ulang sendiri bila LiveDeck berhenti mengirim.

Bila terus berulang: tekan *Sambungkan ulang TikTok*; baca `data/log.txt` untuk alasannya (belum live, dibatasi HTTP 429, ...); untuk error 429 isi **Sign API key** di *Koneksi → Lanjutan*. Batas macet bisa diubah dengan `TIKTOK_STALE_MS` (milidetik) di `.env`.
- Selebihnya (target, ambang alert, teks, suara, dll.) diubah di **panel → Pengaturan** dan tersimpan di `data/settings.json`.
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
npm run app     # aplikasi desktop (Electron) dari kode sumber
npm run installer   # membuat dist/LiveDeck-Setup-x.y.z.exe (Linux/macOS/CI, tanpa Wine); di Windows: npm run dist
```
Gambaran arsitektur: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Kontribusi: [CONTRIBUTING.md](CONTRIBUTING.md).

## Lisensi

MIT — lihat [LICENSE](LICENSE) dan [NOTICE.md](NOTICE.md).
