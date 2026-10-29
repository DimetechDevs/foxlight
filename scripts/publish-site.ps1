# Mirrors the download page (site\) to the XAMPP folder. The APK itself lives on GitHub
# Releases (see publish-release.ps1); upload the same site\ files to foxlight.22web.org.
#
#   .\scripts\publish-site.ps1                      # -> C:\xampp\htdocs\foxlight
#   .\scripts\publish-site.ps1 -Target D:\www\fox   # somewhere else

param(
  [string]$Target = 'C:\xampp\htdocs\foxlight'
)

$ErrorActionPreference = 'Stop'
$site = Join-Path (Split-Path $PSScriptRoot -Parent) 'site'

New-Item -ItemType Directory -Force $Target | Out-Null
Copy-Item (Join-Path $site '*') $Target -Recurse -Force
# Leftovers from when the APK was served from here
Remove-Item (Join-Path $Target 'Foxlight.apk'), (Join-Path $Target 'version.json') -ErrorAction SilentlyContinue
Write-Host "Copied site\ to $Target"
