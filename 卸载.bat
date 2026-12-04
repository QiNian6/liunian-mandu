@echo off
setlocal
chcp 65001 >nul
title 流年漫渡 Uninstall
color 0C
cd /d "%~dp0"
set "DIR=%~dp0"
set "DIR=%DIR:~0,-1%"

net session >nul 2>&1
if %errorLevel% neq 0 (echo 请右键 - 以管理员身份运行 & pause & exit /b 1)

echo.
echo ==========================================
echo            流年漫渡 Uninstall
echo ==========================================
echo.

echo [1/4] 停止托盘程序...
taskkill /f /im SignTray.exe >nul 2>&1
echo       OK

echo [2/4] 停止并删除服务...
"!DIR!\tools\nssm.exe" stop SignWeb >nul 2>&1
"!DIR!\tools\nssm.exe" remove SignWeb confirm >nul 2>&1
"!DIR!\tools\nssm.exe" stop Cloudflared >nul 2>&1
"!DIR!\tools\nssm.exe" remove Cloudflared confirm >nul 2>&1
sc stop SignWeb >nul 2>&1
sc delete SignWeb >nul 2>&1
sc stop Cloudflared >nul 2>&1
sc delete Cloudflared >nul 2>&1
echo       OK

echo [3/4] 结束残留进程...
taskkill /f /im cloudflared.exe >nul 2>&1
taskkill /f /im pythonw.exe >nul 2>&1
echo       OK

echo [4/4] 取消开机自启...
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v SignTray /f >nul 2>&1
echo       OK

echo.
echo ==========================================
echo   已卸载完成
echo ==========================================
echo.
echo   数据保留在 data 文件夹，不会删除
echo   隧道证书保留在 %USERPROFILE%\.cloudflared\
echo.
echo   现在可以直接删除整个文件夹了
echo.
pause
