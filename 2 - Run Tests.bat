@echo off
title Wiremit - Tests
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run-tests.ps1" 
echo.
pause
