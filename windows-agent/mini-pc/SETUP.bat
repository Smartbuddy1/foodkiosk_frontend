@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
set "FK_SETUP=Food-Kiosk-Pilot-Setup-@VERSION@-x64.exe"
set "FK_SHA256=@INSTALLER_HASH@"
set "FK_APP=%LOCALAPPDATA%\Programs\Food Kiosk Pilot"
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if /i "%~1"=="verify" goto checkonly
if /i "%~1"=="uninstall" goto uninstall

:menu
echo.
echo    FOOD KIOSK    /    MINI PC    /    @VERSION@
echo    ------------------------------------------
echo    1   Install Food Kiosk for this Windows user
echo    2   Verify setup files and check this PC
echo    3   Uninstall via Windows Settings
echo    4   Exit
echo.
"%SystemRoot%\System32\choice.exe" /c 1234 /n /m "Choose 1, 2, 3 or 4  "
if errorlevel 5 goto failed
if errorlevel 4 goto success
if errorlevel 3 goto uninstall
if errorlevel 2 goto check
if errorlevel 1 goto install
goto failed

:check
call :verify
goto menu

:checkonly
call :verify
set "result=%errorlevel%"
popd
exit /b %result%

:verify
echo.
if /i "%PROCESSOR_ARCHITECTURE%"=="AMD64" goto architectureOK
if /i "%PROCESSOR_ARCHITEW6432%"=="AMD64" goto architectureOK
echo This pilot needs a Windows 10 or 11 x64 computer.
exit /b 2
:architectureOK
if not exist "setup\%FK_SETUP%" (
  echo Missing installer. Extract the entire ZIP and open SETUP.bat from the extracted folder.
  exit /b 3
)
echo Checking the installer file...
"%PS%" -NoLogo -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $hash=(Get-FileHash -Algorithm SHA256 -LiteralPath ('setup\'+$env:FK_SETUP)).Hash; if ($hash -ne $env:FK_SHA256) {exit 1}"
if errorlevel 1 (
  echo Could not verify the installer. Stop and obtain an intact kit from the developer.
  exit /b 4
)
echo File matches the original pilot. This version is unsigned.
"%PS%" -NoLogo -NoProfile -NonInteractive -Command "if (Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue) { $state=(Get-MpComputerStatus -ErrorAction SilentlyContinue).SmartAppControlState; if ($state) { Write-Host ('Smart App Control is '+$state+'.') }; if ($state -eq 'On') { Write-Host 'Windows may block this unsigned pilot. If already blocked here, use a signed release.' } }; exit 0"
call :policy
if errorlevel 1 exit /b 5
echo Only Windows can decide whether this app may run.
exit /b 0

:policy
rem Diagnostics only. Keep Windows enforcement unchanged.
"%PS%" -NoLogo -NoProfile -NonInteractive -Command "$hit=Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-CodeIntegrity/Operational'; Id=3077; StartTime=(Get-Date).AddDays(-1)} -ErrorAction SilentlyContinue | Where-Object { $xml=$_.ToXml(); $xml.Contains($env:FK_SHA256) -or $xml.Contains('@APP_HASH@') } | Select-Object -First 1; if ($hit) {exit 5}; exit 0"
if errorlevel 1 (
  echo Windows reported a recent block of this pilot or the check could not run.
  echo Keep Smart App Control on. Ask for a trusted signed Food Kiosk release.
  exit /b 5
)
exit /b 0

:install
call :verify
if errorlevel 1 goto failed
"%PS%" -NoLogo -NoProfile -NonInteractive -Command "if (Get-Process -Name 'Food Kiosk Pilot','Food Kiosk Agent' -ErrorAction SilentlyContinue) {exit 1}; exit 0"
if errorlevel 1 (
  echo Finish payments and printing, then close the kiosk before installing.
  goto failed
)
echo Installing for the current Windows account. Wait for the Connect kiosk screen.
start "" /wait "setup\%FK_SETUP%"
if not "%errorlevel%"=="0" goto launchfailed
if not exist "%FK_APP%\Food Kiosk Pilot.exe" goto launchfailed
if not exist "%FK_APP%\resources\app.asar" goto launchfailed
call :policy
if errorlevel 1 goto failed
echo Setup files installed. Confirm the app opens on this PC.
echo If Windows blocks the app, stop here and request a trusted signed build.
echo If asked to pair again, reissue the same ID and code in Super Admin, Kiosks, Service.
echo Staff exit uses Ctrl + Shift + X and the same 10-digit setup passcode.
goto done

:launchfailed
echo Installation did not complete. Check the Windows message.
echo If Smart App Control blocked the pilot, keep it on and request a signed build.
goto failed

:uninstall
echo Finish all payments and printing, then close Food Kiosk.
echo In Installed apps, choose Food Kiosk Pilot and confirm Uninstall.
echo Uninstall keeps the paired profile under this Windows account.
start "" "ms-settings:appsfeatures"
if errorlevel 1 goto failed
:done
pause
:success
popd
exit /b 0

:failed
pause
popd
exit /b 1
