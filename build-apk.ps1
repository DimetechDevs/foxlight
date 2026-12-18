# Builds a standalone release APK (arm64) and copies it to .\foxlight_v<version>.apk (e.g. foxlight_v1.0.26.apk)
#
# Native modules (Reanimated, Gesture Handler, ...) generate build paths longer than
# Windows' classic 260-char limit. That needs two things:
#   1. Windows long paths enabled (one-time, admin):
#        New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' `
#          -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force
#      then sign out and back in.
#   2. A long-path-aware Ninja (>= 1.12), which ships with the SDK's CMake 3.31.6:
#        android sdk install cmake/3.31.6

param(
  # Wipe native (CMake) build caches, needed after changing CMake or moving the project
  [switch]$Clean
)

$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$cmakeDir = "$sdk\cmake\3.31.6"

$longPaths = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem').LongPathsEnabled
if ($longPaths -ne 1) { throw 'Windows long paths are disabled. See step 1 at the top of build-apk.ps1.' }
if (-not (Test-Path "$cmakeDir\bin\ninja.exe")) { throw "CMake 3.31.6 not found at $cmakeDir. See step 2 at the top of build-apk.ps1." }

$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'

# Point every native module at the newer CMake/Ninja (android/ is generated, so set it on each build)
$localProps = "$project\android\local.properties"
$lines = @()
if (Test-Path $localProps) { $lines = @(Get-Content $localProps | Where-Object { $_ -notmatch '^(cmake\.dir|sdk\.dir)=' }) }
$lines += 'sdk.dir=' + ($sdk -replace '\\', '\\')
$lines += 'cmake.dir=' + ($cmakeDir -replace '\\', '\\')
Set-Content -Path $localProps -Value $lines -Encoding ascii

# Native build caches remember the CMake they were made with (\\?\ handles over-long paths inside)
if ($Clean) {
  $caches = @(Get-ChildItem "$project\node_modules" -Directory -Recurse -Depth 3 -Filter '.cxx' -ErrorAction SilentlyContinue |
    ForEach-Object FullName) + "$project\android\app\.cxx"
  foreach ($dir in $caches) {
    if (Test-Path -LiteralPath $dir) { cmd /c rd /s /q "\\?\$dir" }
  }
}

# Every build gets the next version (1.0.1, 1.0.2, ...); a failed build gives its number back
$appJson = Get-Content "$project\app.json" -Raw | ConvertFrom-Json
$packagingArgs = @()
foreach ($plugin in $appJson.expo.plugins) {
  if ($plugin -is [array] -and $plugin[0] -eq 'expo-build-properties') {
    $pickFirst = $plugin[1].android.packagingOptions.pickFirst
    if ($pickFirst) { $packagingArgs += "-Pandroid.packagingOptions.pickFirsts=$($pickFirst -join ',')" }
  }
}
$previousVersion = $appJson.expo.version
$previousCode = if ($appJson.expo.android.versionCode) { $appJson.expo.android.versionCode } else { 1 }
$next = (node "$project\scripts\bump-version.js").Trim() -split ' '
Write-Host "Building version $($next[0]) (code $($next[1]))"

# Gradle prints warnings on stderr; under 'Stop' Windows PowerShell would treat them as fatal
$ErrorActionPreference = 'Continue'
& "$project\android\gradlew.bat" -p "$project\android" assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain @packagingArgs
$gradleExit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($gradleExit -ne 0) {
  node "$project\scripts\bump-version.js" --revert $previousVersion $previousCode | Out-Null
  throw "Gradle failed with exit code $gradleExit (version left at $previousVersion)"
}

$apkOut = "$project\foxlight_v$($next[0]).apk"
Copy-Item "$project\android\app\build\outputs\apk\release\app-release.apk" $apkOut -Force
Write-Host "APK ready: $apkOut"
