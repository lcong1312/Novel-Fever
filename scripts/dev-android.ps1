param(
    [switch]$Build,
    [string]$Device = '127.0.0.1:16384'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$sdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
if (-not $sdkRoot) { $sdkRoot = $env:ANDROID_HOME }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { throw 'ANDROID_HOME must point to the installed Android SDK.' }
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$javaRoot = $env:JAVA_HOME
if (-not $javaRoot) { $javaRoot = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User') }
if ($javaRoot) {
    $env:JAVA_HOME = $javaRoot
    $env:Path = "$javaRoot\bin;$env:Path"
}
$apk = Join-Path $projectRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
if ($Build -or -not (Test-Path -LiteralPath $apk)) {
    Push-Location (Join-Path $projectRoot 'android')
    try {
        & .\gradlew.bat :app:assembleDebug '-PreactNativeArchitectures=x86_64,arm64-v8a' '-Dorg.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=512m' --console=plain --max-workers=2
        if ($LASTEXITCODE -ne 0) { throw 'Android debug build failed.' }
    } finally { Pop-Location }
}
& $adb -s $Device install --no-streaming -r $apk
if ($LASTEXITCODE -ne 0) { throw 'Debug APK installation failed.' }
function Test-Metro {
    try {
        $statusContent = (Invoke-WebRequest 'http://127.0.0.1:8081/status' -UseBasicParsing -TimeoutSec 2).Content
        if ($statusContent -is [byte[]]) { $statusContent = [Text.Encoding]::UTF8.GetString($statusContent) }
        return $statusContent -eq 'packager-status:running'
    }
    catch { return $false }
}
if (-not (Test-Metro)) {
    $logRoot = Join-Path $projectRoot 'android\build'
    New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
    $cli = Join-Path $projectRoot 'node_modules\react-native\cli.js'
    Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @(('"' + $cli + '"'), 'start', '--host', '127.0.0.1', '--port', '8081') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logRoot 'metro.out.log') -RedirectStandardError (Join-Path $logRoot 'metro.err.log') | Out-Null
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if (Test-Metro) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not (Test-Metro)) { throw 'Metro did not start. Check android/build/metro.err.log.' }
}
& $adb -s $Device reverse tcp:8081 tcp:8081
if ($LASTEXITCODE -ne 0) { throw 'ADB reverse failed.' }
& $adb -s $Device shell am force-stop com.macthucac.LVC
& $adb -s $Device shell am start -n com.macthucac.LVC/.MainActivity
if ($LASTEXITCODE -ne 0) { throw 'Could not launch debug app.' }
Write-Output 'Debug app connected to Metro. Save JS/TS files to trigger Fast Refresh.'
