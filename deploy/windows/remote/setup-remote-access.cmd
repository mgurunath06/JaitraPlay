@echo off
rem JaitraPlay Remote - one-time setup. Double-click; approve the one admin prompt.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -NoExit -File ""%~dp0setup-remote-access.ps1""'"
