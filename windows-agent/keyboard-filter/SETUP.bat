@echo off
setlocal
title Food Kiosk - Windows Keyboard Filter
echo Food Kiosk Mini PC   ^|   Windows keyboard setup
echo.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0Food-Kiosk-Lock.ps1"
set "result=%ERRORLEVEL%"
if not "%result%"=="0" (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).Caption"
  echo Setup stopped. Check the message above. Keep Windows security controls enabled.
  echo Ctrl+Alt+Delete filtering requires Enterprise, IoT Enterprise or Education.
)
echo.
pause
exit /b %result%
