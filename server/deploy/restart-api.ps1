#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$serverRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $serverRoot 'runtime'
try {
    $status = Get-Content -LiteralPath (Join-Path $runtimeRoot 'status.json') -Raw | ConvertFrom-Json
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($status.supervisorPid)"
    $expected = Join-Path $PSScriptRoot 'supervise.ps1'
    if (-not $parent -or $parent.CommandLine -notlike "*$expected*") { throw 'Supervisor identity changed; refusing to stop processes.' }
    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($status.supervisorPid)"
    $managed = $children | Where-Object {
        ($_.ProcessId -eq $status.apiPid -and $_.Name -eq 'node.exe') -or
        ($_.ProcessId -eq $status.tunnelPid -and $_.Name -eq 'cloudflared.exe')
    }
    Stop-ScheduledTask -TaskName 'NovelFever-API'
    foreach ($process in $managed) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-ScheduledTask -TaskName 'NovelFever-API'
    @{success=$true;restartedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json |
        Set-Content -LiteralPath (Join-Path $runtimeRoot 'restart-result.json') -Encoding UTF8
} catch {
    @{success=$false;message=$_.Exception.Message} | ConvertTo-Json |
        Set-Content -LiteralPath (Join-Path $runtimeRoot 'restart-result.json') -Encoding UTF8
    exit 1
}
