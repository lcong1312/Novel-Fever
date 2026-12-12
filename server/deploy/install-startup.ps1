#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$serverRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $serverRoot 'runtime'
$resultPath = Join-Path $runtimeRoot 'startup-install.json'
try {
    $supervisor = Join-Path $PSScriptRoot 'supervise.ps1'
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'local-config.json'))) { throw 'Missing local-config.json' }
    if (-not (Test-Path -LiteralPath (Join-Path $runtimeRoot 'tunnel.yml'))) { throw 'Missing tunnel.yml' }
    $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
        -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$supervisor`"" -WorkingDirectory $serverRoot
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName 'NovelFever-API' -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
        -Description 'Local macthu novel API and dedicated Cloudflare connector. Runs at boot without signing in; restarts failed processes.' -Force | Out-Null
    Set-Service -Name mysql -StartupType Automatic
    Start-Service -Name mysql
    Start-ScheduledTask -TaskName 'NovelFever-API'
    @{ success = $true; task = 'NovelFever-API'; installedAt = [DateTime]::UtcNow.ToString('o') } |
        ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8
} catch {
    @{ success = $false; message = $_.Exception.Message } | ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8
    exit 1
}
