#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$serverRoot = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $serverRoot 'runtime'
$wrapper = Join-Path $runtime 'NovelFeverAPI.exe'
$voiceRoot = 'D:\cde\cit-voice-studio'
$voiceWrapper = Join-Path $voiceRoot 'work\windows-service\CITVoiceStudio.exe'
$supervisor = Join-Path $PSScriptRoot 'supervise.ps1'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
foreach ($path in @($voiceWrapper, $supervisor, "$PSScriptRoot\voice-priority.ps1", "$serverRoot\src\voiceWarmup.js",
                    "$PSScriptRoot\local-config.json", "$runtime\tunnel.yml", "$serverRoot\.env")) {
    if (-not (Test-Path -LiteralPath $path)) { throw "Missing $path" }
}
$service = Get-CimInstance Win32_Service -Filter "Name='NovelFeverAPI'"
if ($service -and $service.PathName.Trim('"') -ne $wrapper) { throw 'Unexpected NovelFeverAPI service path.' }
$task = Get-ScheduledTask -TaskName 'NovelFever-API' -TaskPath '\' -ErrorAction SilentlyContinue
if ($task -and ($task.Actions.Count -ne 1 -or $task.Actions[0].Arguments -notlike "*$supervisor*")) {
    throw 'Unexpected scheduled task action.'
}

Set-Service mysql -StartupType Automatic
Start-Service mysql
if (-not (Get-Service CITVoiceStudio -ErrorAction SilentlyContinue)) {
    & "$voiceRoot\scripts\windows-service.ps1" -Action install
    if ($LASTEXITCODE -ne 0) { throw 'CIT installation failed.' }
}
Set-Service CITVoiceStudio -StartupType Automatic
Start-Service CITVoiceStudio

if (-not $service) {
    Copy-Item -LiteralPath $voiceWrapper -Destination $wrapper -Force
    Copy-Item -LiteralPath "$PSScriptRoot\NovelFeverAPI.xml" -Destination $runtime -Force
    & $wrapper install
    if ($LASTEXITCODE -ne 0) { throw 'NovelFeverAPI installation failed.' }
}
Set-Service NovelFeverAPI -StartupType Automatic
try {
    if ($task) {
        $children = @()
        if ($task.State -eq 'Running') {
            $state = Get-Content "$runtime\status.json" -Raw | ConvertFrom-Json
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($state.supervisorPid)"
            if (-not $parent -or $parent.CommandLine -notlike "*$supervisor*") { throw 'Unexpected supervisor process.' }
            $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($parent.ProcessId)" | Where-Object {
                ($_.ProcessId -eq $state.apiPid -and $_.Name -eq 'node.exe') -or
                ($_.ProcessId -eq $state.tunnelPid -and $_.Name -eq 'cloudflared.exe')
            }
        }
        Disable-ScheduledTask -InputObject $task | Out-Null
        Stop-ScheduledTask -InputObject $task
        foreach ($child in $children) {
            $live = Get-CimInstance Win32_Process -Filter "ProcessId=$($child.ProcessId)"
            if ($live -and $live.CreationDate -eq $child.CreationDate) {
                Stop-Process -Id $child.ProcessId -Force -Confirm:$false
            }
        }
    }
    Start-Service NovelFeverAPI
    $deadline = (Get-Date).AddMinutes(4)
    do {
        try {
            $state = Get-Content "$runtime\status.json" -Raw | ConvertFrom-Json
            $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($state.supervisorPid)"
            $service = Get-CimInstance Win32_Service -Filter "Name='NovelFeverAPI'"
            if ($owner -and $owner.ParentProcessId -eq $service.ProcessId -and
                (Invoke-RestMethod http://127.0.0.1:8787/api/health -TimeoutSec 5).success -and
                (Get-Process -Id $state.tunnelPid).Name -eq 'cloudflared') {
                if ($task) { Unregister-ScheduledTask -InputObject $task -Confirm:$false }
                return
            }
        } catch { $lastFailure = $_.Exception.Message }
        Start-Sleep -Seconds 3
    } while ((Get-Date) -lt $deadline)
    throw "API service startup timed out. $lastFailure"
} catch {
    if ($task) {
        Stop-Service NovelFeverAPI -ErrorAction SilentlyContinue
        Set-Service NovelFeverAPI -StartupType Manual
        Enable-ScheduledTask -InputObject $task | Out-Null
        Start-ScheduledTask -InputObject $task
    }
    throw
}
