@echo off
setlocal
call "%~dp0Start-RepoMind.bat" %*
exit /b %ERRORLEVEL%
