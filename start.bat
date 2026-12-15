@echo off
chcp 65001 >nul
title LiveDeck
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Unduh versi LTS dari https://nodejs.org lalu jalankan lagi.
  pause & exit /b 1
)
if not exist node_modules (
  echo Memasang paket untuk pertama kali, tunggu sebentar...
  call npm install || (echo Pemasangan paket gagal. Cek koneksi internet. & pause & exit /b 1)
)
node scripts\start.js %*
echo.
echo Server berhenti. Log: data\log.txt
pause
