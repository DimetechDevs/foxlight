# Copies the current build (.\foxlight_v<version>.apk) into site\ as Foxlight.apk, writes site\version.json,
# and mirrors site\ to the XAMPP folder so family phones on the home Wi-Fi can download it.
#
#   .\scripts\publish-site.ps1                      # -> C:\xampp\htdocs\foxlight
#   .\scripts\publish-site.ps1 -Target D:\www\fox   # somewhere else
#   .\scripts\publish-site.ps1 -NoCopy              # only refresh site\

param(
  [string]$Target = 'C:\xampp\htdocs\foxlight',
  [switch]$NoCopy
)

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$site = Join-Path $project 'site'

$version = (Get-Content (Join-Path $project 'app.json') -Raw | ConvertFrom-Json).expo.version
$apk = Join-Path $project "foxlight_v$version.apk"
if (-not (Test-Path $apk)) { throw "foxlight_v$version.apk not found. Run .\build-apk.ps1 first." }
Copy-Item $apk (Join-Path $site 'Foxlight.apk') -Force
$bytes = (Get-Item $apk).Length
$json = '{ "version": "' + $version + '", "bytes": ' + $bytes + ', "file": "Foxlight.apk", "published": "' + (Get-Date -Format 'yyyy-MM-dd') + '" }'
Set-Content -Path (Join-Path $site 'version.json') -Value $json -Encoding ascii
Write-Host "site\ updated: Foxlight v$version ($([math]::Round($bytes / 1MB)) MB)"

if (-not $NoCopy) {
  New-Item -ItemType Directory -Force $Target | Out-Null
  Copy-Item (Join-Path $site '*') $Target -Recurse -Force
  Write-Host "Copied to $Target"
}
