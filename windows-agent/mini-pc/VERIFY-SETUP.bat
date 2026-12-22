@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
call SETUP.bat verify
set "result=%errorlevel%"
popd
pause
exit /b %result%
