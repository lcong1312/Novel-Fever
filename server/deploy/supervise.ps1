$ErrorActionPreference = 'Stop'
$serverRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $serverRoot 'runtime'
New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
$deployment = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'local-config.json') -Raw | ConvertFrom-Json
$mutex = New-Object Threading.Mutex($false, 'Global\NovelFeverApiSupervisor')
if (-not $mutex.WaitOne(0)) { exit 0 }

function Start-ManagedProcess($Name, $Executable, $Arguments) {
    foreach ($suffix in @('out', 'err')) {
        $logPath = Join-Path $runtimeRoot "$Name.$suffix.log"
        if ((Test-Path -LiteralPath $logPath) -and (Get-Item -LiteralPath $logPath).Length -gt 10MB) {
            Move-Item -LiteralPath $logPath -Destination "$logPath.previous" -Force
        }
    }
    Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $serverRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtimeRoot "$Name.out.log") -RedirectStandardError (Join-Path $runtimeRoot "$Name.err.log")
}

$api = $null
$tunnel = $null
$voice = $null
$voiceRoot = 'D:\cde\cit-voice-studio'
try {
    while ($true) {
        try {
            # Reuse the desktop engine when present. Only launch a headless loopback
            # engine when the port is free; never expose CIT management through the tunnel.
            $voiceListener = Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue
            $voiceService = Get-Service -Name 'CITVoiceStudio' -ErrorAction SilentlyContinue
            if (-not $voiceService -and -not $voiceListener -and ($null -eq $voice -or $voice.HasExited)) {
                $voice = Start-Process -FilePath (Join-Path $voiceRoot '.venv\Scripts\python.exe') `
                    -ArgumentList @('-m', 'uvicorn', 'apps.web_stream:app', '--host', '127.0.0.1', '--port', '8001', '--ws', 'none') `
                    -WorkingDirectory $voiceRoot -WindowStyle Hidden -PassThru `
                    -RedirectStandardOutput (Join-Path $runtimeRoot 'voice.out.log') -RedirectStandardError (Join-Path $runtimeRoot 'voice.err.log')
            }
            if ($null -eq $api -or $api.HasExited) {
                $api = Start-ManagedProcess 'api' $deployment.node @('--env-file=.env', 'src/index.js')
            }
            if ($null -eq $tunnel -or $tunnel.HasExited) {
                $tunnelConfig = Join-Path $runtimeRoot 'tunnel.yml'
                $tunnel = Start-ManagedProcess 'tunnel' $deployment.cloudflared @('tunnel', '--config', "`"$tunnelConfig`"", '--no-autoupdate', 'run', $deployment.tunnelId)
            }
            @{ apiPid = $api.Id; tunnelPid = $tunnel.Id; supervisorPid = $PID; checkedAt = [DateTime]::UtcNow.ToString('o') } |
                ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runtimeRoot 'status.json') -Encoding UTF8
        } catch {
            "$(Get-Date -Format o) $($_.Exception.Message)" | Add-Content -LiteralPath (Join-Path $runtimeRoot 'supervisor.err.log')
        }
        Start-Sleep -Seconds 5
    }
} finally {
    foreach ($child in @($api, $tunnel, $voice)) {
        if ($null -ne $child -and -not $child.HasExited) { Stop-Process -Id $child.Id -ErrorAction SilentlyContinue }
    }
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
