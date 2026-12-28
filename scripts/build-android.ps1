param(
    [switch]$Install,
    [string]$Device = '127.0.0.1:16384'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$sdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
if (-not $sdkRoot) { $sdkRoot = $env:ANDROID_HOME }
if (-not $sdkRoot -or -not (Test-Path -LiteralPath (Join-Path $sdkRoot 'platform-tools\adb.exe'))) {
    throw 'ANDROID_HOME must point to the installed Android SDK.'
}
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$javaRoot = $env:JAVA_HOME
if (-not $javaRoot) { $javaRoot = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User') }
if (-not $javaRoot -or -not (Test-Path -LiteralPath (Join-Path $javaRoot 'bin\java.exe'))) {
    throw 'JAVA_HOME must point to JDK 17.'
}
$env:JAVA_HOME = $javaRoot
$env:Path = "$javaRoot\bin;$sdkRoot\platform-tools;$sdkRoot\cmdline-tools\latest\bin;$env:Path"
Push-Location (Join-Path $projectRoot 'android')
try {
    & .\gradlew.bat :app:assembleStandalone '-PreactNativeArchitectures=x86_64,arm64-v8a' --console=plain --max-workers=2
    if ($LASTEXITCODE -ne 0) { throw 'Android build failed.' }
} finally {
    Pop-Location
}
$outputDir = Join-Path $projectRoot 'android\app\build\outputs\apk\standalone'
$metadata = Get-Content -LiteralPath (Join-Path $outputDir 'output-metadata.json') -Raw | ConvertFrom-Json
$artifact = $metadata.elements[0]
$sourceApk = Join-Path $outputDir $artifact.outputFile
if (-not (Test-Path -LiteralPath $sourceApk)) { throw 'APK output not found.' }
$dist = Join-Path $projectRoot 'android\app\build\distributions'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$apk = Join-Path $dist ("NovelFever-{0}.apk" -f $artifact.versionName)
Copy-Item -LiteralPath $sourceApk -Destination $apk -Force
Write-Output "APK: $apk"
if ($Install) {
    $adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
    & $adb connect $Device
    if ($LASTEXITCODE -ne 0) { throw 'Could not connect to emulator.' }
    & $adb -s $Device install --no-streaming -r $apk
    if ($LASTEXITCODE -ne 0) { throw 'APK installation failed. Existing application data has not been removed.' }
    & $adb -s $Device shell am start -n com.macthucac.LVC/.MainActivity
    if ($LASTEXITCODE -ne 0) { throw 'Could not launch the installed application.' }
}
