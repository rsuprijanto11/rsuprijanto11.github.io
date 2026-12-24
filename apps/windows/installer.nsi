; Makes Dsynth-Setup.exe from the packed app. `npm run build` packs the app and then runs this with makensis.
; It installs for one person, so Windows doesn't ask for an administrator's password.
Unicode true
!include "MUI2.nsh"

Name "Dsynth"
OutFile "out/Dsynth-Setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Dsynth"
SetCompressor /SOLID lzma
BrandingText "Dsynth"
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "Dsynth"
VIAddVersionKey "FileDescription" "Dsynth setup"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "LegalCopyright" "Ryan Suprijanto"

!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Dsynth"
!define MUI_ICON "out/.icon-ico/icon.ico"
!define MUI_UNICON "out/.icon-ico/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Dsynth.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Dsynth"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section
  ; Close Dsynth first if it's open, so its files can be replaced
  nsExec::Exec 'taskkill /IM Dsynth.exe'
  Pop $0
  Sleep 800
  SetOutPath "$INSTDIR"
  File /r "out/win-unpacked/*"
  WriteUninstaller "$INSTDIR\Uninstall Dsynth.exe"
  CreateShortcut "$DESKTOP\Dsynth.lnk" "$INSTDIR\Dsynth.exe"
  CreateShortcut "$SMPROGRAMS\Dsynth.lnk" "$INSTDIR\Dsynth.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Dsynth"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Ryan Suprijanto"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Dsynth.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall Dsynth.exe"'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
SectionEnd

; Projects are kept in AppData, separate from the app, so uninstalling doesn't delete anyone's songs
Section "Uninstall"
  nsExec::Exec 'taskkill /IM Dsynth.exe'
  Pop $0
  Sleep 800
  IfFileExists "$INSTDIR\Dsynth.exe" 0 +2
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\Dsynth.lnk"
  Delete "$SMPROGRAMS\Dsynth.lnk"
  DeleteRegKey HKCU "${UNINSTALL}"
SectionEnd
