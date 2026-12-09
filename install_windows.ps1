$ErrorActionPreference = 'Stop'
try {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Right-click install_windows.bat and choose Run as administrator.' }
  if (Get-Process -Name Resolve -ErrorAction SilentlyContinue) { throw 'Fully quit DaVinci Resolve before installing.' }
  $pluginParent = Join-Path $env:PROGRAMDATA 'Blackmagic Design\DaVinci Resolve\Support\Workflow Integration Plugins'
  $pluginTarget = Join-Path $pluginParent 'Z-Station_Studio'
  $oldPlugin = Join-Path $pluginParent 'HNH_SFX_Finder'
  if (Test-Path -LiteralPath $oldPlugin) {
    cmd /c "rmdir /s /q `"$oldPlugin`"" 2>$null
    if (Test-Path -LiteralPath $oldPlugin) {
      Remove-Item -LiteralPath $oldPlugin -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  $bridgeSource = Join-Path $PSScriptRoot 'WorkflowIntegration.node'
  $items = @('main.js','library.js','trim.js','preload.js','package.json','manifest.xml','WorkflowIntegration.node','drag-icon.png','UI')
  foreach ($item in $items) { if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $item))) { throw "Missing release file: $item" } }
  if (Test-Path -LiteralPath $pluginTarget) {
    # Remove existing junction or folder
    cmd /c "rmdir /s /q `"$pluginTarget`"" 2>$null
    if (Test-Path -LiteralPath $pluginTarget) {
      Remove-Item -LiteralPath $pluginTarget -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  # Create directory junction directly to the Dropbox source
  cmd /c "mklink /J `"$pluginTarget`" `"$PSScriptRoot`"" | Out-Null
  if (-not (Test-Path -LiteralPath $pluginTarget)) {
    New-Item -ItemType Directory -Force -Path $pluginTarget | Out-Null
    foreach ($item in $items) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $item) -Destination $pluginTarget -Recurse -Force }
  }
  Write-Host 'Z-Station Studio installed (Linked to Dropbox). Every update will sync automatically!'
  Write-Host 'Open Resolve Studio > Workspace > Workflow Integrations > Z-Station Studio.'
  exit 0
} catch {
  Write-Host ('INSTALL FAILED: ' + $_.Exception.Message) -ForegroundColor Red
  exit 1
}
