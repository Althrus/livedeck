; Installer LiveDeck (NSIS). Dibuat mandiri agar bisa dikompilasi di Linux/CI tanpa Wine: uninstaller ditulis saat instalasi (WriteUninstaller).
; Kompilasi lewat `npm run installer` (build/make-installer.js). Parameter: /DVERSION /DSRC (folder win-unpacked) /DICON /DOUT
Unicode true
!ifndef VERSION
  !error "isi /DVERSION=x.y.z"
!endif
!define APP "LiveDeck"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\id.caswan.livedeck"

Name "${APP}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\${APP}" "InstallDir"
RequestExecutionLevel user          ; per pengguna: tidak perlu hak administrator
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${APP} ${VERSION}"
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1057 "ProductName" "${APP}"
VIAddVersionKey /LANG=1057 "FileDescription" "Pemasang ${APP}"
VIAddVersionKey /LANG=1057 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1057 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1057 "LegalCopyright" "MIT License"

!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!insertmacro GetSize
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Jalankan ${APP} sekarang"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Indonesian"

; LiveDeck.exe juga dipakai proses server di belakang layar; semuanya harus tertutup sebelum file diganti/dihapus.
!macro WaitClosed
  _retry:
  nsExec::ExecToStack 'cmd /c tasklist /FI "IMAGENAME eq ${APP}.exe" /NH | find /I "${APP}.exe"'
  Pop $0
  ${If} $0 == 0
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${APP} sedang berjalan.$\r$\n$\r$\nTutup dulu: klik kanan ikon ${APP} di dekat jam, pilih Keluar. Lalu klik Coba lagi." IDRETRY _retry
    Abort
  ${EndIf}
!macroend

Function .onInit
  ; memastikan folder tujuan berakhiran "LiveDeck": uninstaller menghapus seluruh folder itu, jangan sampai folder lain milik pengguna ikut terhapus
  Call FixDir
FunctionEnd
Function .onVerifyInstDir
  Call FixDir
FunctionEnd
Function FixDir
  StrCpy $0 $INSTDIR 8 -8
  ${If} $0 != "${APP}"
    StrCpy $INSTDIR "$INSTDIR\${APP}"
  ${EndIf}
FunctionEnd

Section "Install"
  SetShellVarContext current
  !insertmacro WaitClosed
  RMDir /r "$INSTDIR\resources"        ; buang kode versi lama (data pengguna ada di %APPDATA%\LiveDeck, tidak tersentuh)
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall ${APP}.exe"
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\${APP}.exe" "" "$INSTDIR\${APP}.exe" 0
  CreateDirectory "$SMPROGRAMS"
  CreateShortCut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${APP}.exe" "" "$INSTDIR\${APP}.exe" 0
  WriteRegStr HKCU "Software\${APP}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall ${APP}.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall ${APP}.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" $0
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  !insertmacro WaitClosed
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  DeleteRegKey HKCU "Software\${APP}"
  IfSilent +3
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Hapus juga pengaturan dan data ${APP} (username, layout overlay, gambar unggahan)?$\r$\n$\r$\nPilih Tidak jika berencana memasang ${APP} lagi." IDNO +2
  RMDir /r "$APPDATA\${APP}"
  RMDir /r "$INSTDIR"
SectionEnd
