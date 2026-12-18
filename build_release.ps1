param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [string]$Repo = "dincenzo2-wq/Z-Station-Studio",

    [string]$ReleaseNotes = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Version = $Version.Trim().TrimStart("v")
$baseDir = $PSScriptRoot
$proj = Join-Path $baseDir "NativeApp\Z-Station_Studio.csproj"
$distDir = Join-Path $baseDir "dist"
$publishDir = Join-Path $distDir "publish"
$stageDir = Join-Path $distDir "stage"

if (Test-Path $distDir) {
    Remove-Item $distDir -Recurse -Force
}
New-Item -ItemType Directory -Path $publishDir -Force | Out-Null
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

$frontendDir = Join-Path $baseDir "frontend"
if (Test-Path (Join-Path $frontendDir "package.json")) {
    Write-Host "=== Building React/HeroUI Frontend (frontend/dist) ==="
    Push-Location $frontendDir
    try {
        if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
            npm ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) {
                throw "npm ci failed with exit code $LASTEXITCODE"
            }
        }
        npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "npm run build failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
}

Write-Host "=== Publishing Z-Station Studio v$Version (win-x64 self-contained single-file) ==="
dotnet publish $proj `
    -c Release `
    -r win-x64 `
    --self-contained true `
    -p:PublishSingleFile=true `
    -p:IncludeNativeLibrariesForSelfExtract=true `
    -p:DebugType=None `
    -p:DebugSymbols=false `
    -p:Version=$Version `
    -p:AssemblyVersion="$Version.0" `
    -p:FileVersion="$Version.0" `
    -o $publishDir

if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE"
}

$builtExe = Join-Path $publishDir "Z-Station_Studio.exe"
if (-not (Test-Path $builtExe)) {
    throw "Built executable not found: $builtExe"
}

$sha256 = (Get-FileHash -Path $builtExe -Algorithm SHA256).Hash
$ticks = (Get-Item $builtExe).LastWriteTimeUtc.Ticks
Write-Host "EXE SHA256: $sha256"

function Get-GitReleaseNotes {
    param([string]$ReleaseVersion)
    try {
        $gitCmd = Get-Command git -ErrorAction SilentlyContinue
        if (-not $gitCmd) { return "" }

        $currentTag = "v$($ReleaseVersion.Trim().TrimStart('v'))"
        $safeDirArg = "safe.directory=$baseDir"
        $headTags = @(& git -c $safeDirArg tag --points-at HEAD 2>$null)
        $prevTag = $null
        if ($headTags -contains $currentTag) {
            $prevTag = (& git -c $safeDirArg describe --tags --abbrev=0 HEAD^ 2>$null | Select-Object -First 1)
        } else {
            $prevTag = (& git -c $safeDirArg describe --tags --abbrev=0 HEAD 2>$null | Select-Object -First 1)
        }
        $prevTag = if ($null -ne $prevTag) { "$prevTag".Trim() } else { "" }
        if ($prevTag -eq $currentTag) { $prevTag = "" }

        $range = if ([string]::IsNullOrWhiteSpace($prevTag)) { "HEAD" } else { "$prevTag..HEAD" }
        $subjects = @(& git -c $safeDirArg -c i18n.logOutputEncoding=utf-8 log $range --no-merges --pretty=format:"%s" --reverse 2>$null)
        $lines = @()
        foreach ($s in $subjects) {
            if ([string]::IsNullOrWhiteSpace($s)) { continue }
            $clean = "$s".Trim()
            if ($clean -match '^Merge\b') { continue }
            if ($clean -match '^chore(\([^)]+\))?:\s*(bump|release|version|update version)') { continue }
            $lines += "• $clean"
        }
        return ($lines -join "`n")
    }
    catch {
        return ""
    }
}

# Resolve release notes:
# 1) explicit -ReleaseNotes parameter
# 2) curated notes in app_version.json when its Version matches this release
# 3) git commit subjects since the previous release tag
# 4) generic fallback
if ([string]::IsNullOrWhiteSpace($ReleaseNotes)) {
    $appVerPath = Join-Path $baseDir "app_version.json"
    if (Test-Path $appVerPath) {
        try {
            $existing = Get-Content $appVerPath -Raw -Encoding UTF8 | ConvertFrom-Json
            $existingVer = "$($existing.Version)".Trim().TrimStart("v")
            if ($existingVer -eq $Version -and -not [string]::IsNullOrWhiteSpace($existing.ReleaseNotes)) {
                $ReleaseNotes = "$($existing.ReleaseNotes)"
            }
        } catch { }
    }
}
if ([string]::IsNullOrWhiteSpace($ReleaseNotes)) {
    $ReleaseNotes = Get-GitReleaseNotes -ReleaseVersion $Version
}
if ([string]::IsNullOrWhiteSpace($ReleaseNotes)) {
    $ReleaseNotes = "Z-Station Studio v$Version — cập nhật tự động qua GitHub Releases."
}
if (-not [string]::IsNullOrWhiteSpace($ReleaseNotes)) {
    $ReleaseNotes = $ReleaseNotes.Trim()
}

$manifestUrl = "https://github.com/$Repo/releases/latest/download/version.json"
$packageUrl = "https://github.com/$Repo/releases/download/v$Version/Z-Station_Studio_Update.zip"
$latestPackageUrl = "https://github.com/$Repo/releases/latest/download/Z-Station_Studio_Update.zip"

$updateSourceObj = [ordered]@{
    ManifestUrl         = $manifestUrl
    PackageUrl          = $latestPackageUrl
    GitRepoUrl          = "https://github.com/$Repo.git"
    SharedUpdatesFolder = ""
}
$updateSourceJson = $updateSourceObj | ConvertTo-Json -Depth 4

$manifestObj = [ordered]@{
    Version                    = $Version
    PublishedAt                = (Get-Date -Format "yyyy-MM-dd HH:mm")
    ReleaseNotes               = $ReleaseNotes
    PackageUrl                 = $packageUrl
    ManifestUrl                = $manifestUrl
    PackageSizeBytes           = 0
    SourceExeLastWriteUtcTicks = $ticks
    SourceExeSha256            = $sha256
}

# Stage payload for both OTA zip and NSIS setup installer
Copy-Item $builtExe (Join-Path $stageDir "Z-Station_Studio.exe") -Force
if (Test-Path (Join-Path $baseDir "app.ico")) {
    Copy-Item (Join-Path $baseDir "app.ico") (Join-Path $stageDir "app.ico") -Force
}
[System.IO.File]::WriteAllText((Join-Path $stageDir "update_source.json"), $updateSourceJson, [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllText((Join-Path $stageDir "standalone-install.flag"), "standalone", [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllText((Join-Path $stageDir "app_version.json"), ($manifestObj | ConvertTo-Json -Depth 5), [System.Text.Encoding]::UTF8)

# 1. Build OTA Update ZIP (for 1-click in-app auto-update)
$updateZip = Join-Path $distDir "Z-Station_Studio_Update.zip"
Write-Host "=== Packaging OTA Update ZIP: $updateZip ==="
[System.IO.Compression.ZipFile]::CreateFromDirectory($stageDir, $updateZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
$zipSize = (Get-Item $updateZip).Length
Write-Host "Update ZIP size: $zipSize bytes"

$manifestObj.PackageSizeBytes = $zipSize
$finalManifestJson = $manifestObj | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $distDir "version.json"), $finalManifestJson, [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllText((Join-Path $stageDir "app_version.json"), $finalManifestJson, [System.Text.Encoding]::UTF8)

# 2. Build Windows x64 NSIS Setup Installer
$setupExe = Join-Path $distDir "Z-Station-Studio-$Version-windows-x64-setup.exe"
$nsiScript = Join-Path $baseDir "Installer\z-station-studio.nsi"
$iconFile = Join-Path $baseDir "app.ico"

$makensis = Get-Command makensis.exe -ErrorAction SilentlyContinue
if (-not $makensis) {
    $makensis = Get-Command makensis -ErrorAction SilentlyContinue
}
if (-not $makensis) {
    throw "makensis.exe not found on PATH. Install NSIS 3.x to build the Windows Setup installer."
}

Write-Host "=== Building NSIS Setup Installer: $setupExe ==="
& $makensis.Source `
    "/DAPP_VERSION=$Version" `
    "/DSTAGE_DIR=$stageDir" `
    "/DOUT_FILE=$setupExe" `
    "/DICON_FILE=$iconFile" `
    $nsiScript

if ($LASTEXITCODE -ne 0) {
    throw "makensis failed with exit code $LASTEXITCODE"
}

Write-Host "=== Release artifacts ready in $distDir ==="
Get-ChildItem $distDir -File | Select-Object Name, Length
