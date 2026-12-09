$ErrorActionPreference = 'Continue'
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "   MIGRATING ALL HNH SFX FOLDERS TO Z-STATION" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# 1. Native AppData Roaming
$appData = [Environment]::GetFolderPath('ApplicationData')
$oldNative = Join-Path $appData "HNH_SFX_Finder_Native"
$newNative = Join-Path $appData "Z-station"

Write-Host "`n[1] Migrating Native AppData..." -ForegroundColor Yellow
if (Test-Path $oldNative) {
    if (-not (Test-Path $newNative)) {
        New-Item -ItemType Directory -Path $newNative -Force | Out-Null
    }
    Copy-Item -Path (Join-Path $oldNative "*") -Destination $newNative -Recurse -Force -ErrorAction SilentlyContinue
    # Remove old directory and create junction so nothing breaks
    Remove-Item -Path $oldNative -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Junction -Path $oldNative -Target $newNative -ErrorAction SilentlyContinue | Out-Null
    Write-Host "    [OK] Migrated to: $newNative" -ForegroundColor Green
} else {
    if (-not (Test-Path $newNative)) {
        New-Item -ItemType Directory -Path $newNative -Force | Out-Null
    }
    Write-Host "    [OK] Created: $newNative" -ForegroundColor Green
}

# 2. Electron AppData Roaming
$oldElectron = Join-Path $appData "Electron\HNH-SFX-Finder"
$newElectron = Join-Path $appData "Electron\Z-station"

Write-Host "`n[2] Migrating Electron AppData..." -ForegroundColor Yellow
if (Test-Path $oldElectron) {
    if (-not (Test-Path $newElectron)) {
        New-Item -ItemType Directory -Path $newElectron -Force | Out-Null
    }
    Copy-Item -Path (Join-Path $oldElectron "*") -Destination $newElectron -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $oldElectron -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Junction -Path $oldElectron -Target $newElectron -ErrorAction SilentlyContinue | Out-Null
    Write-Host "    [OK] Migrated to: $newElectron" -ForegroundColor Green
}

# 3. DaVinci Resolve Workflow Integration Plugins
$programData = [Environment]::GetFolderPath('CommonApplicationData')
$pluginsDir = Join-Path $programData "Blackmagic Design\DaVinci Resolve\Support\Workflow Integration Plugins"
$oldPluginJunction = Join-Path $pluginsDir "HNH_SFX_Finder"
$newPluginJunction = Join-Path $pluginsDir "Z-station"
$projectRoot = (Get-Item -LiteralPath ".").FullName
$dropboxStudioDir = (Get-Item -LiteralPath "..").FullName
$zStationDropbox = Join-Path $dropboxStudioDir "Z-station"
Write-Host "`n[3] Setting up DaVinci Resolve Workflow Integration Plugins..." -ForegroundColor Yellow
if (Test-Path $pluginsDir) {
    if (Test-Path $oldPluginJunction) {
        cmd /c "rmdir `"$oldPluginJunction`"" 2>$null
    }
    if (Test-Path $newPluginJunction) {
        cmd /c "rmdir `"$newPluginJunction`"" 2>$null
    }
    New-Item -ItemType Junction -Path $newPluginJunction -Target $projectRoot -Force | Out-Null
    Write-Host "    [OK] Plugin Junction set to: $newPluginJunction -> $projectRoot" -ForegroundColor Green
}

Write-Host "`n[4] Creating Z-station folder in Dropbox directory..." -ForegroundColor Yellow
if (-not (Test-Path $zStationDropbox)) {
    New-Item -ItemType Junction -Path $zStationDropbox -Target $projectRoot -Force | Out-Null
    Write-Host "    [OK] Created Junction: $zStationDropbox -> $projectRoot" -ForegroundColor Green
} else {
    Write-Host "    [OK] Folder/Junction already exists: $zStationDropbox" -ForegroundColor Green
}

# 5. Desktop Shortcut
Write-Host "`n[5] Updating Desktop Shortcut..." -ForegroundColor Yellow
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$oldLnk1 = Join-Path $desktop "HNH SFX Finder.lnk"
$oldLnk2 = Join-Path $desktop "Z Station Studio.lnk"
$newLnk = Join-Path $desktop "z-station.lnk"

if (Test-Path $oldLnk1) { Remove-Item -Path $oldLnk1 -Force -ErrorAction SilentlyContinue }
if (Test-Path $oldLnk2) { Remove-Item -Path $oldLnk2 -Force -ErrorAction SilentlyContinue }

$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut($newLnk)
$targetExe = Join-Path $projectRoot "z-station.exe"
if (-not (Test-Path $targetExe)) {
    $targetExe = Join-Path $projectRoot "Z_Station_Studio.exe"
}
if (-not (Test-Path $targetExe)) {
    $targetExe = Join-Path $projectRoot "HNH_SFX_Finder.exe"
}

$sc.TargetPath = $targetExe
$sc.WorkingDirectory = $projectRoot
$sc.Description = "z-station"
$sc.IconLocation = "$targetExe,0"
$sc.Save()
Write-Host "    [OK] Created Desktop shortcut: $newLnk" -ForegroundColor Green

Write-Host "`n==========================================" -ForegroundColor Cyan
Write-Host "   MIGRATION COMPLETED SUCCESSFULLY!" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
