param([int]$RestartPid, [switch]$WaitForPrevious)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location $root
if ($RestartPid) {
    $restart = [Threading.EventWaitHandle]::OpenExisting("Local\JaitraPlayCoreRestart-$RestartPid")
    try {
        $running = Get-Process -Id $RestartPid
        $null = $running.Handle
        $null = $restart.Set()
        if (!$running.WaitForExit(30000)) { throw "Core PID $RestartPid did not shut down." }
    } finally {
        $restart.Dispose()
    }
    exit 0
}
$mutex = [Threading.Mutex]::new($false, 'Local\JaitraPlayCore')
try {
    $wait = if ($WaitForPrevious) { 10000 } else { 0 }
    try { $owned = $mutex.WaitOne($wait) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { exit 0 }
    [Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal'
    $env:JAITRA_CONFIG = "$root\config.yaml"
    if (!(Test-Path config.yaml)) { Copy-Item deploy/config/config.example.yaml config.yaml }
    $python = "$root\.venv\Scripts\python.exe"
    if (!(Test-Path -LiteralPath $python -PathType Leaf)) {
        throw "Core environment missing at $python. Complete Core setup before starting JAITRA Play."
    }
    $log = "$env:LOCALAPPDATA\JaitraPlay\logs"
    New-Item -ItemType Directory -Force -Path $log | Out-Null
    $core = Start-Process -FilePath $python -ArgumentList '-m jaitra_core.main' -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput "$log\core.log" -RedirectStandardError "$log\core.err.log"
    $null = $core.Handle  # Keep the native handle available for ExitCode.
    $core.WaitForExit()
    exit $core.ExitCode
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
