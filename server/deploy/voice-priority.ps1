function Set-VoiceWorkerPriority {
    param([uint32]$ServiceProcessId, [uint16]$Port = 8001)

    # WinSW starts the venv launcher, which can spawn a second python.exe.
    # Only prioritize the actual listener if it belongs to this service.
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in @('127.0.0.1', '0.0.0.0') } |
        Select-Object -First 1
    if (-not $listener -or -not $ServiceProcessId) { return }
    $worker = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    if ($worker.Name -ne 'python.exe') { return }
    if ($worker.ParentProcessId -ne $ServiceProcessId) {
        $launcher = Get-CimInstance Win32_Process -Filter "ProcessId=$($worker.ParentProcessId)"
        if ($launcher.Name -ne 'python.exe' -or $launcher.ParentProcessId -ne $ServiceProcessId) { return }
    }
    $process = Get-Process -Id $worker.ProcessId -ErrorAction Stop
    if ($process.PriorityClass -eq 'Normal') {
        $process.PriorityClass = 'AboveNormal'
    }
    return $process
}
