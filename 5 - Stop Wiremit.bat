@echo off
title Wiremit - Stop
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1" 
echo.
pause
