# Publishes the current build (.\foxlight_v<version>.apk) as a GitHub Release in the public
# releases repo, then updates version.json there. The download page's buttons and the app's
# update check both read that version.json, so this is the one step that ships an update.
#
#   .\build-apk.ps1
#   .\scripts\publish-release.ps1
#   .\scripts\publish-release.ps1 -Notes "Fixes the player on tablets"
#
# Needs the GitHub CLI (gh), signed in to an account that can write to the repo.

param(
  [string]$Repo = 'DimetechDevs/foxlight-releases',
  [string]$Notes = ''
)

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $project 'app.json') -Raw | ConvertFrom-Json).expo.version
$name = "foxlight_v$version.apk"
$apk = Join-Path $project $name
if (-not (Test-Path $apk)) { throw "$name not found. Run .\build-apk.ps1 first." }
$tag = "v$version"

# Windows PowerShell turns gh's stderr into errors, so expected "not found" answers are checked by exit code
$ErrorActionPreference = 'Continue'

# 1. The APK, as a release asset (re-running replaces it)
gh release view $tag --repo $Repo 2>&1 | Out-Null
if ($LASTEXITCODE -eq 0) {
  gh release upload $tag $apk --repo $Repo --clobber
} else {
  if (-not $Notes) { $Notes = "Foxlight $version for Android. Download $name below and open it on your phone." }
  gh release create $tag $apk --repo $Repo --title "Foxlight $version" --notes $Notes
}
if ($LASTEXITCODE -ne 0) { throw "Uploading $name failed" }

# 2. version.json on the repo's main branch (served with CORS by raw.githubusercontent.com)
$info = [ordered]@{
  version   = $version
  bytes     = (Get-Item $apk).Length
  file      = "https://github.com/$Repo/releases/download/$tag/$name"
  published = (Get-Date -Format 'yyyy-MM-dd')
}
$json = ($info | ConvertTo-Json) + "`n"
$body = @{
  message = "Foxlight $version"
  content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
}
$sha = gh api "repos/$Repo/contents/version.json" --jq .sha 2>&1
if ($LASTEXITCODE -eq 0 -and $sha) { $body.sha = "$sha".Trim() }
$tmp = New-TemporaryFile
try {
  $body | ConvertTo-Json | Set-Content -Path $tmp -Encoding ascii
  gh api -X PUT "repos/$Repo/contents/version.json" --input $tmp | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Updating version.json failed' }
} finally {
  Remove-Item $tmp -ErrorAction SilentlyContinue
}

Write-Host "Released Foxlight $version ($([math]::Round($info.bytes / 1MB)) MB)"
Write-Host "  APK:          $($info.file)"
Write-Host "  version.json: https://raw.githubusercontent.com/$Repo/main/version.json (may take a few minutes to refresh)"
