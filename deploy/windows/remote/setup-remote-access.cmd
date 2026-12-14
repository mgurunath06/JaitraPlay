@echo off
powershell.exe -NoProfile -File "%~dp0setup-remote-access.ps1" %*
exit /b %errorlevel%
