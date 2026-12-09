@echo off
chcp 65001 >nul
title Cài đặt Z-Station Studio cho DaVinci Resolve
echo ======================================================================
echo   DANG THIET LAP LIEN KET TU DONG CHO Z-STATION STUDIO VAO DAVINCI RESOLVE
echo ======================================================================
echo.

set "SOURCE=%~dp0"
if "%SOURCE:~-1%"=="\" set "SOURCE=%SOURCE:~0,-1%"

set "TARGET_DIR=%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Support\Workflow Integration Plugins"
set "TARGET=%TARGET_DIR%\Z-Station_Studio"
set "OLD_TARGET1=%TARGET_DIR%\HNH_SFX_Finder"
set "OLD_TARGET2=%TARGET_DIR%\Z-station"

echo Thu muc nguon (Dropbox):
echo   "%SOURCE%"
echo.
echo Thu muc dich (DaVinci Resolve):
echo   "%TARGET%"
echo.

if not exist "%TARGET_DIR%" (
    echo Dang tao thu muc Workflow Integration Plugins...
    mkdir "%TARGET_DIR%"
)

if exist "%OLD_TARGET1%" (
    echo Dang go bo thu muc HNH_SFX_Finder cu...
    rmdir "%OLD_TARGET1%" 2>nul
)

if exist "%OLD_TARGET2%" (
    echo Dang go bo lien ket cu...
    rmdir "%OLD_TARGET2%" 2>nul
)

if exist "%TARGET%" (
    echo Dang go bo ban cu trong ProgramData...
    rmdir "%TARGET%" 2>nul
    if exist "%TARGET%" (
        rmdir /s /q "%TARGET%" 2>nul
    )
    if exist "%TARGET%" (
        echo.
        echo [!] Khong the xoa ban cu vi DaVinci Resolve hoac Plugin dang chay.
        echo [!] Vui long dong DaVinci Resolve / cua so plugin roi chay lai file nay!
        echo.
        pause
        exit /b 1
    )
)

echo Dang tao lien ket tu dong (Directory Junction)...
mklink /J "%TARGET%" "%SOURCE%"

if %ERRORLEVEL% equ 0 (
    echo.
    echo ======================================================================
    echo   CAI DAT THANH CONG!
    echo   Tu bay gio, moi cap nhat tu Dropbox se tu dong cap nhat vao DaVinci!
    echo ======================================================================
) else (
    echo.
    echo [!] Co loi xay ra khi tao lien ket.
)

echo.
pause
