@echo off
chcp 65001 >nul
title Tạo Shortcut Desktop cho Z-Station Studio
echo ======================================================================
echo   DANG TAO SHORTCUT Z-STATION STUDIO NGOAI MAN HINH DESKTOP
echo ======================================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Tao_Shortcut_Desktop.ps1"

if %ERRORLEVEL% equ 0 (
    echo.
    echo ======================================================================
    echo   HOAN TAT!
    echo   - Shortcut 'Z-Station Studio' da xuat hien ngoai Desktop.
    echo   - Ban co the bam dup chuot de mo app bat ky luc nao nhu Soundly!
    echo   - Ban co the keo tha Shortcut nay xuong thanh Taskbar de ghim.
    echo ======================================================================
) else (
    echo [!] Co loi khi tao Shortcut.
)

echo.
pause
