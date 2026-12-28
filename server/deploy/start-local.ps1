$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $process = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $PSCommandPath)
    )
    if ($process.ExitCode -ne 0) {
        Write-Error 'Startup failed. Check server/runtime/start-local.log.'
    }
    Write-Host 'Novel Fever is running on this PC.'
    exit 0
}

$serverRoot = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $serverRoot 'runtime'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
Start-Transcript -Path (Join-Path $runtime 'start-local.log') -Append | Out-Null
try {
    & (Join-Path $PSScriptRoot 'install-startup.ps1')
    $deadline = (Get-Date).AddMinutes(5)
    do {
        try {
            $voice = Invoke-RestMethod http://127.0.0.1:8001/health -TimeoutSec 5
            if ($voice.status -eq 'ok' -and $voice.device -eq 'cuda') {
                Write-Host 'API, Cloudflare connector and CUDA voice are running.'
                return
            }
        } catch { $lastFailure = $_.Exception.Message }
        Start-Sleep -Seconds 5
    } while ((Get-Date) -lt $deadline)
    throw "CUDA voice startup timed out. $lastFailure"
} finally {
    Stop-Transcript | Out-Null
}
