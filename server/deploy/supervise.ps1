$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'voice-priority.ps1')
$serverRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $serverRoot 'runtime'
New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
$deployment = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'local-config.json') -Raw | ConvertFrom-Json
$mutex = New-Object Threading.Mutex($false, 'Global\NovelFeverApiSupervisor')
try {
    if (-not $mutex.WaitOne(0)) { exit 0 }
} catch [Threading.AbandonedMutexException] {
    # The previous supervisor exited unexpectedly and this process owns the mutex.
}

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
$checkedVoicePid = 0
$prioritizedVoicePid = 0
$nextGpuCheck = Get-Date
try {
    while ($true) {
        try {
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
        # Check once per voice service start. Retry if the GPU driver was still starting.
        if ((Get-Date) -ge $nextGpuCheck) {
            $nextGpuCheck = (Get-Date).AddSeconds(15)
            try {
                $voice = Get-CimInstance Win32_Service -Filter "Name='CITVoiceStudio'"
                if ($voice.ProcessId -and $voice.ProcessId -ne $prioritizedVoicePid) {
                    try {
                        $worker = Set-VoiceWorkerPriority -ServiceProcessId $voice.ProcessId
                        if ($worker) { $prioritizedVoicePid = $voice.ProcessId }
                    } catch {
                        "$(Get-Date -Format o) Voice priority: $($_.Exception.Message)" | Add-Content -LiteralPath (Join-Path $runtimeRoot 'supervisor.err.log')
                    }
                }
                if ($voice.ProcessId -and $voice.ProcessId -ne $checkedVoicePid) {
                    $health = Invoke-RestMethod http://127.0.0.1:8001/health -TimeoutSec 5
                    if ($health.status -eq 'ok' -and $health.device -eq 'cuda') {
                        $checkedVoicePid = $voice.ProcessId
                    } elseif ($health.status -eq 'ok') {
                        $nextGpuCheck = (Get-Date).AddMinutes(1)
                        Invoke-RestMethod http://127.0.0.1:8001/api/models/load -Method Post -TimeoutSec 90 -ContentType 'application/json' -Body '{"model_name":"VieNeu-TTS-v3-Turbo (GPU)","device":"cuda"}' | Out-Null
                    }
                }
            } catch {
                "$(Get-Date -Format o) GPU startup: $($_.Exception.Message)" | Add-Content -LiteralPath (Join-Path $runtimeRoot 'supervisor.err.log')
            }
        }
        Start-Sleep -Seconds 5
    }
} finally {
    foreach ($child in @($api, $tunnel)) {
        if ($null -ne $child -and -not $child.HasExited) { Stop-Process -Id $child.Id -ErrorAction SilentlyContinue }
    }
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
