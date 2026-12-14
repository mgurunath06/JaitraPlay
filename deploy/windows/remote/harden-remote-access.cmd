@echo off
rem JaitraPlay Remote - extra safety (watchdog + backup ways in). Approve the admin prompt.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -NoExit -File ""%~dp0harden-remote-access.ps1""'"
