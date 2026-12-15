@echo off
chcp 65001 >nul
title LiveDeck (demo)
cd /d "%~dp0"
if not exist node_modules call npm install
echo Mode demo: event TikTok palsu dibuat otomatis.
node scripts\start.js --demo
pause
