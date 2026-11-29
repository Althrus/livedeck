# Pindah scene otomatis (match ↔ lobby)

## Untuk apa?

Saat kamu **di dalam match**, layar live-mu memakai scene dengan potongan HUD (kiri-bawah dan kanan-bawah) di atas gameplay. Saat kamu **di lobby/menu**, potongan HUD itu hanya menampilkan sebagian menu yang tidak berguna. Fitur ini memindah scene OBS **sendiri** sehingga kamu tidak perlu menekan apa pun.

```
di dalam match  → scene "Portrait HUD"  (gameplay + potongan HUD + overlay)
di lobby / menu → scene "Lobby"         (gameplay saja + overlay)
```

## Cara kerjanya

1. Setiap 1 detik LiveDeck meminta OBS **satu tangkapan layar kecil** (480×270) dari sumber game.
2. Di tangkapan itu ia menghitung berapa persen piksel yang **terang** di dua area: kiri-bawah dan kanan-bawah (area HUD, ditentukan oleh *profil game*).
3. Kalau **kedua** area punya cukup piksel terang (di atas **ambang**), berarti HUD tampil → *match*. Kalau tidak → *lobby*.
4. Kondisi baru harus bertahan **3 detik berturut-turut** sebelum scene dipindah (supaya tidak berkedip).
5. OBS dipindah ke scene yang sesuai.

Hal yang sengaja **tidak** dilakukan:
- Kalau kamu sedang di scene lain (misalnya `BRB`), LiveDeck **tidak mengganggunya**.
- Kalau kamu memindah scene sendiri di antara dua scene itu, LiveDeck **tidak melawan**. Ia baru bertindak lagi ketika kondisi HUD berubah.
- Bebannya kecil: 1 tangkapan layar mini per detik. Mau mati total? Pilih profil **Generic** (tidak punya deteksi HUD).

## Yang harus disiapkan (sekali saja)

### 1. Aktifkan WebSocket di OBS
*Tools → WebSocket Server Settings* → centang **Enable**, port **4455**, beri **password**. Password itu juga ditulis di file `.env` (`OBS_PASSWORD=`) atau lewat `npm run setup`.

Cek di Panel: chip **OBS** harus menyala.

### 2. Nama sumber game harus persis sama
Di OBS lihat kotak **Sources**: cari sumber *Game Capture* untuk game-mu dan lihat namanya. Nama itu harus sama persis (huruf besar/kecil dan spasi) dengan yang diharapkan LiveDeck:
- profil **the-finals** mengharapkan `THE FINALS`,
- kalau namamu lain, isi `OBS_GAME_SOURCE=NamaSumberKamu` di `.env` lalu jalankan ulang.

### 3. Buat dua scene dengan nama yang persis
Profil the-finals memakai:

| Scene | Dipakai saat | Isi |
|---|---|---|
| `Portrait HUD` | match | gameplay (crop tengah) + potongan HUD kiri dan kanan + overlay |
| `Lobby` | lobby/menu | gameplay saja + overlay |

**Sumber game harus ada di KEDUA scene** (LiveDeck membaca tangkapan layar dari sumber itu). Cara tercepat membuat keduanya: buka **Studio HUD** (`/studio`) → unduh scene collection → *Scene Collection → Import* di OBS. Studio sudah membuat kedua scene dengan nama yang benar.

### 4. Pilih profil game
Panel → **Pengaturan → Profil game** → pilih `THE FINALS` → Simpan. (Profil *Generic* tidak punya deteksi HUD.)

### 5. Kalibrasi (disarankan)
Ambang bawaan hanya perkiraan. Kalibrasi membuatnya cocok dengan layar dan pengaturan grafismu.

1. Panel → kartu **Kalibrasi HUD**.
2. Masuk ke **dalam match** (HUD terlihat). Tekan **"Saya sedang di dalam match"**, lalu **langsung pindah ke game** dan tunggu 5 detik. Muncul pesan hasil.
3. Keluar ke **lobby/menu**. Tekan **"Saya sedang di lobby/menu"**, pindah ke game, tunggu 5 detik.
4. Selesai. Panel menampilkan nilai tersimpan: `match x% · lobby y% · ambang z%`. Ambang dihitung di tengah-tengah keduanya.

> Dua tombol itu hanya **mengambil contoh**; mereka tidak memindah scene. Pindah scene dilakukan otomatis oleh deteksi.

## Cara memeriksa bahwa semuanya bekerja

Di kartu **Kalibrasi HUD** ada baris yang diperbarui tiap detik:

```
HUD kiri 4.1% · kanan 3.8% · ambang 2.0% → terdeteksi MATCH · scene OBS: Portrait HUD
```

- Di dalam match, **kedua** angka (kiri dan kanan) harus **di atas ambang** → "MATCH".
- Di lobby/menu keduanya (atau salah satunya) harus **di bawah ambang** → "LOBBY/MENU".
- "scene OBS" menunjukkan scene yang sedang aktif. Dalam ±3 detik setelah kondisi berubah, scene harus ikut berpindah.

Kamu bisa mengetesnya **tanpa live TikTok**: jalankan server, buka game, masuk dan keluar match sambil melihat baris itu.

## Masalah yang sering terjadi

| Gejala di Panel / layar | Penyebab dan solusi |
|---|---|
| Chip **OBS** mati | WebSocket belum aktif, port salah, atau password di `.env` salah. |
| ⚠ *Tidak bisa membaca sumber game "…" di OBS* | Nama sumber tidak cocok. Samakan dengan daftar Sources OBS atau isi `OBS_GAME_SOURCE` di `.env`. |
| ⚠ *Scene belum ada di OBS: Lobby* | Buat scene dengan nama persis itu (atau impor dari Studio HUD). |
| Angka HUD selalu 0% | Sumber game sedang hitam/tidak menangkap game. Cek Game Capture; pastikan sumbernya ada di kedua scene. |
| Salah mendeteksi (lobby dikira match) | Jalankan kalibrasi ulang. Kalau pesan hasil bilang match dan lobby "terlalu mirip", area HUD profil tidak cocok dengan layout game-mu. Lihat `docs/PROFILES.md` untuk menyesuaikan area. |
| Scene tidak pernah berpindah padahal angka benar | Scene yang sedang aktif bukan salah satu dari dua scene itu (mis. `BRB`). Pindah dulu ke salah satunya. |
| Kamu memindah scene manual lalu langsung kembali sendiri | Itu terjadi bila kondisi HUD baru saja berubah; setelah itu LiveDeck tidak melawan lagi. |

Pesan galat terperinci selalu ada di `data/log.txt`.

## Untuk game lain

Setiap game punya HUD berbeda, jadi butuh **profil**. Panduan membuatnya: [PROFILES.md](PROFILES.md). Tanpa profil khusus, pakai *Generic* — semua fitur lain tetap berfungsi, hanya pindah scene otomatis yang tidak aktif.
