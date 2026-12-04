@echo off
setlocal
title Stop RepoMind
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Stop-RepoMind.ps1" %*
exit /b %ERRORLEVEL%
