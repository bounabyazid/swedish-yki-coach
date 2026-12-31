@echo off
setlocal
cd /d "%~dp0"
echo Starting Sofia - local Swedish AI tutor
where py >nul 2>nul
if not errorlevel 1 (
    set "SOFIA_PY=py -3"
) else (
    where python >nul 2>nul
    if errorlevel 1 (
        echo Python 3.10 or later is required: https://www.python.org/downloads/windows/
        pause
        exit /b 1
    )
    set "SOFIA_PY=python"
)
%SOFIA_PY% backend\server.py --start-ollama --auto-model --open-browser %*
echo.
echo Sofia has stopped. If there was an error, read the message above.
pause
