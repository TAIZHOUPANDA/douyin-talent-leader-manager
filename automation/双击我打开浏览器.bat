@echo off
set PROFILE=C:\pw-debug-profile
set FLAGS=--remote-debugging-port=9222 --user-data-dir=%PROFILE%

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" %FLAGS%
  goto done
)
if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files\Microsoft\Edge\Application\msedge.exe" %FLAGS%
  goto done
)
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" %FLAGS%
  goto done
)
if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" %FLAGS%
  goto done
)
echo Browser not found. Please install Edge or Chrome.
pause
exit

:done
echo.
echo Browser opened. Please log in to your shop account in that window.
echo After login, come back and tell me "logged in".
echo.
pause
