@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist .next\BUILD_ID call npm run build
if errorlevel 1 (pause & exit /b 1)
start "" cmd /c "timeout /t 4 >nul & start http://127.0.0.1:3200"
call npm start
pause
