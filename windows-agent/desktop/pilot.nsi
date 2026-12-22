Unicode True
RequestExecutionLevel user
SetCompressor /SOLID lzma
Name "Food Kiosk Pilot"
OutFile "..\release\pilot\Food-Kiosk-Pilot-Setup-${VERSION}-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Food Kiosk Pilot"
BrandingText "Food Kiosk  /  Internal pilot  /  ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Food Kiosk Pilot"
VIAddVersionKey "FileDescription" "Food Kiosk Pilot installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Aarya Innovtech"
!include MUI2.nsh
!include x64.nsh
!define PRODUCTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FoodKioskPilot"
AutoCloseWindow True
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Use 64-bit Windows for this kiosk."
    Abort
  ${EndIf}
FunctionEnd

Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "..\release\pilot\win-unpacked\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Food Kiosk Pilot"
  CreateShortCut "$SMPROGRAMS\Food Kiosk Pilot\Food Kiosk Pilot.lnk" "$INSTDIR\Food Kiosk Pilot.exe"
  CreateShortCut "$SMPROGRAMS\Food Kiosk Pilot\Configure kiosk.lnk" "$INSTDIR\Food Kiosk Pilot.exe" "--configure"
  CreateShortCut "$DESKTOP\Food Kiosk Pilot.lnk" "$INSTDIR\Food Kiosk Pilot.exe"
  WriteRegStr HKCU "${PRODUCTKEY}" "DisplayName" "Food Kiosk Pilot"
  WriteRegStr HKCU "${PRODUCTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${PRODUCTKEY}" "DisplayIcon" "$INSTDIR\Food Kiosk Pilot.exe"
  WriteRegStr HKCU "${PRODUCTKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Function .onInstSuccess
  IfSilent done
  Exec '"$INSTDIR\Food Kiosk Pilot.exe"'
  done:
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Food Kiosk Pilot"
  DeleteRegKey HKCU "${PRODUCTKEY}"
  Delete "$DESKTOP\Food Kiosk Pilot.lnk"
  Delete "$SMPROGRAMS\Food Kiosk Pilot\Food Kiosk Pilot.lnk"
  Delete "$SMPROGRAMS\Food Kiosk Pilot\Configure kiosk.lnk"
  RMDir "$SMPROGRAMS\Food Kiosk Pilot"
  !include "pilot-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
