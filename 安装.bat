@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title 流年漫渡 Setup
color 0A
cd /d "%~dp0"

net session >nul 2>&1
if %errorLevel% neq 0 (
    echo.
    echo   需要管理员权限
    echo   请右键本文件 - 以管理员身份运行
    echo.
    pause & exit /b 1
)

set "DIR=%~dp0"
set "DIR=%DIR:~0,-1%"

echo.
echo ==========================================
echo            流年漫渡 Setup
echo ==========================================
echo   目录: %DIR%
echo.

echo [1/6] 检查 Python...
set "PY="
for /f "delims=" %%i in ('where python 2^>nul') do (
    if not defined PY set "PY=%%i"
)
if not defined PY (
    echo   错误: 找不到 Python
    echo   请安装 Python 3.11+ 并勾选 Add Python to PATH
    pause & exit /b 1
)
echo       !PY!

echo [2/6] 检查文件...
if not exist "%DIR%\tools\cloudflared.exe" (echo   错误: 缺 tools\cloudflared.exe & pause & exit /b 1)
if not exist "%DIR%\app\main.py" (echo   错误: 缺 app\main.py & pause & exit /b 1)
if not exist "%DIR%\.env" (
    echo 生成默认配置 .env
    > "%DIR%\.env" echo SHARED_PASSPHRASE="changeme"
    >> "%DIR%\.env" echo SECRET_KEY=please-change-this-key
    >> "%DIR%\.env" echo DB_PATH=data/app.db
    >> "%DIR%\.env" echo TOKEN_TTL_SECONDS=2592000
)
if not exist "%DIR%\data" mkdir "%DIR%\data"
if not exist "%DIR%\logs" mkdir "%DIR%\logs"
echo       OK

echo [3/6] 安装 Python 依赖...
"!PY!" -m pip install -q --upgrade pip 2>nul
"!PY!" -m pip install -q fastapi "uvicorn[standard]" httpx cryptography python-multipart pycryptodome
if !errorLevel! neq 0 (
    echo   错误: 依赖安装失败
    echo   换国内源重试:
    echo   "!PY!" -m pip install -i https://pypi.tuna.tsinghua.edu.cn/simple fastapi "uvicorn[standard]" httpx cryptography python-multipart pycryptodome
    pause & exit /b 1
)
echo       OK

echo [4/6] 配置隧道...
if not exist "%USERPROFILE%\.cloudflared" mkdir "%USERPROFILE%\.cloudflared"

REM 检查 config.yml 是否还是模板（含占位符）
findstr /C:"你的隧道ID" "%DIR%\tools\config.yml" >nul 2>&1
if !errorLevel! equ 0 (
    echo.
    echo   [错误] tools\config.yml 还没有配置
    echo   请先编辑这个文件，把占位符改成你自己的:
    echo     你的隧道ID  ^-^>  你的真实隧道ID
    echo     你的用户名  ^-^>  你的Windows用户名
    echo     你的域名    ^-^>  你买的域名
    echo.
    echo   获取隧道ID:
    echo     cd /d "%DIR%\tools"
    echo     cloudflared.exe tunnel login
    echo     cloudflared.exe tunnel create sign
    echo.
    pause ^& exit /b 1
)

copy /Y "%DIR%\tools\config.yml" "%USERPROFILE%\.cloudflared\config.yml" >nul
if not exist "%USERPROFILE%\.cloudflared\cert.pem" (
    echo.
    echo   [错误] 隧道证书不存在
    echo   请先执行授权:
    echo     cd /d "%DIR%\tools"
    echo     cloudflared.exe tunnel login
    echo.
    pause ^& exit /b 1
)
echo       OK

echo [5/6] 安装服务...
"%DIR%\tools\nssm.exe" stop SignWeb >nul 2>&1
"%DIR%\tools\nssm.exe" remove SignWeb confirm >nul 2>&1
"%DIR%\tools\nssm.exe" stop Cloudflared >nul 2>&1
"%DIR%\tools\nssm.exe" remove Cloudflared confirm >nul 2>&1
sc stop SignWeb >nul 2>&1
sc delete SignWeb >nul 2>&1
sc stop Cloudflared >nul 2>&1
sc delete Cloudflared >nul 2>&1

"%DIR%\tools\nssm.exe" install SignWeb "!PY!" "%DIR%\run.py"
"%DIR%\tools\nssm.exe" set SignWeb AppDirectory "%DIR%"
"%DIR%\tools\nssm.exe" set SignWeb DisplayName "流年漫渡"
"%DIR%\tools\nssm.exe" set SignWeb Start SERVICE_AUTO_START
"%DIR%\tools\nssm.exe" set SignWeb AppStdout "%DIR%\logs\web.log"
"%DIR%\tools\nssm.exe" set SignWeb AppStderr "%DIR%\logs\web.log"
"%DIR%\tools\nssm.exe" set SignWeb AppRotateFiles 1
"%DIR%\tools\nssm.exe" set SignWeb AppRotateBytes 2097152
"%DIR%\tools\nssm.exe" set SignWeb AppExit Default Restart
"%DIR%\tools\nssm.exe" set SignWeb AppRestartDelay 3000
echo       网站服务 OK

set "CFG=%USERPROFILE%\.cloudflared\config.yml"
"%DIR%\tools\nssm.exe" install Cloudflared "%DIR%\tools\cloudflared.exe"
"%DIR%\tools\nssm.exe" set Cloudflared AppParameters "tunnel --config \"!CFG!\" run sign"
"%DIR%\tools\nssm.exe" set Cloudflared AppDirectory "%DIR%\tools"
"%DIR%\tools\nssm.exe" set Cloudflared DisplayName "Cloudflare隧道"
"%DIR%\tools\nssm.exe" set Cloudflared Start SERVICE_AUTO_START
"%DIR%\tools\nssm.exe" set Cloudflared AppStdout "%DIR%\logs\tunnel.log"
"%DIR%\tools\nssm.exe" set Cloudflared AppStderr "%DIR%\logs\tunnel.log"
"%DIR%\tools\nssm.exe" set Cloudflared AppRotateFiles 1
"%DIR%\tools\nssm.exe" set Cloudflared AppRotateBytes 2097152
"%DIR%\tools\nssm.exe" set Cloudflared AppExit Default Restart
"%DIR%\tools\nssm.exe" set Cloudflared AppRestartDelay 5000
echo       隧道服务 OK

echo [6/6] 启动...
"%DIR%\tools\nssm.exe" start SignWeb >nul 2>&1
timeout /t 6 >nul
"%DIR%\tools\nssm.exe" start Cloudflared >nul 2>&1
timeout /t 8 >nul

reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v SignTray /t REG_SZ /d "\"%DIR%\tools\SignTray.exe\"" /f >nul
taskkill /f /im SignTray.exe >nul 2>&1
start "" "%DIR%\tools\SignTray.exe"

echo.
echo ==========================================
echo                检查结果
echo ==========================================
sc query SignWeb | findstr "STATE"
sc query Cloudflared | findstr "STATE"
echo.
echo 若显示的不是 RUNNING，查看:
echo   网站: %DIR%\logs\web.log
echo   隧道: %DIR%\logs\tunnel.log
echo.
echo 网站: https://你的域名
echo 口令: 你在 .env 里配置的 SHARED_PASSPHRASE
echo.
pause
