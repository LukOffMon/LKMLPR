; SurfBar installer (per-user, no admin). Built by scripts/make-installer.js with makensis.
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define APP "SurfBar"
!define EXE "SurfBar.exe"
!define PUBLISHER "LKM'r Company"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SurfBar"

Name "${APP}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${APP} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1034 "ProductName" "${APP}"
VIAddVersionKey /LANG=1034 "FileDescription" "Instalador de ${APP}"
VIAddVersionKey /LANG=1034 "CompanyName" "${PUBLISHER}"
VIAddVersionKey /LANG=1034 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1034 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1034 "LegalCopyright" "© 2026 ${PUBLISHER}"

!define MUI_ICON "${BUILD}\icon.ico"
!define MUI_UNICON "${BUILD}\icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${BUILD}\installer\sidebar.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${BUILD}\installer\sidebar.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${BUILD}\installer\header.bmp"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Bienvenido a SurfBar"
!define MUI_WELCOMEPAGE_TEXT "SurfBar es tu nueva barra de tareas: búsqueda que entiende lo que le dices, apps con magnificación, interruptores rápidos, calendario y 18 widgets.$\r$\n$\r$\nSe instala solo para tu usuario y no necesita permisos de administrador.$\r$\n$\r$\nPulsa Siguiente para continuar."
!define MUI_FINISHPAGE_TITLE "SurfBar está listo"
!define MUI_FINISHPAGE_TEXT "Pulsa Alt + Espacio desde cualquier app para buscar. Haz clic derecho en el dock para elegir widgets y ajustes."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Iniciar SurfBar ahora"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

!macro StopSurfBar
  ; give the Windows taskbar back, then close any running copy
  IfFileExists "$INSTDIR\${EXE}" 0 +2
    ExecWait '"$INSTDIR\${EXE}" --restore-taskbar'
  nsExec::Exec 'taskkill /F /IM ${EXE}'
  Pop $0
  Sleep 600
!macroend

Section "SurfBar" SecMain
  SectionIn RO
  !insertmacro StopSurfBar
  SetOutPath "$INSTDIR"
  ; clean previous version's app files (keeps user data in AppData\Roaming\SurfBar)
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "${APPDIR}\*.*"
  WriteUninstaller "$INSTDIR\Desinstalar SurfBar.exe"
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Desinstalar SurfBar.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Desinstalar SurfBar.exe" /S'
  WriteRegStr HKCU "${UNINST_KEY}" "URLInfoAbout" "https://lukoffmon.github.io/LKMLPR/surfbar/"
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
  ; silent install = in-app update: start the new version right away
  IfSilent 0 +2
    Exec '"$INSTDIR\${EXE}" --updated'
SectionEnd

Section "Uninstall"
  !insertmacro StopSurfBar
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete "$DESKTOP\${APP}.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.lkmr.surfbar"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SurfBar"
  DeleteRegKey HKCU "${UNINST_KEY}"
  RMDir /r "$INSTDIR"
SectionEnd
