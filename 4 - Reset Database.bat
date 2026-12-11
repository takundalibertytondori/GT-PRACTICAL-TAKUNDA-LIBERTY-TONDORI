@echo off
title Wiremit - Reset
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" -Reset
echo.
pause
