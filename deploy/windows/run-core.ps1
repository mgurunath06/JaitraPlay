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
$log = "$env:LOCALAPPDATA\JaitraPlay\logs"
New-Item -ItemType Directory -Force -Path $log | Out-Null
function Write-LauncherLog([string]$message) {
    $line = '{0:o} [PID {1}] {2}' -f [DateTime]::UtcNow, $PID, $message
    [Console]::Error.WriteLine($line)
    Add-Content -LiteralPath "$log\core-launcher.log" -Value $line -ErrorAction Continue
}

$mutexName = 'Local\JaitraPlayCore'
$mutex = [Threading.Mutex]::new($false, $mutexName)
$owned = $false
try {
    $attempts = if ($WaitForPrevious) { 5 } else { 3 }
    for ($attempt = 1; $attempt -le $attempts; $attempt++) {
        try { $owned = $mutex.WaitOne(10000) } catch [Threading.AbandonedMutexException] { $owned = $true }
        if ($owned) { break }
        if ($attempt -lt $attempts) {
            Write-LauncherLog "Mutex $mutexName still held by another launcher after 10 s (attempt $attempt/$attempts); retrying."
        }
    }
    if (!$owned) { throw "Mutex $mutexName still held by another launcher after $($attempts * 10) s." }
    [Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal'
    $env:JAITRA_CONFIG = "$root\config.yaml"
    if (!(Test-Path config.yaml)) { Copy-Item deploy/config/config.example.yaml config.yaml }
    $python = "$root\.venv\Scripts\python.exe"
    if (!(Test-Path -LiteralPath $python -PathType Leaf)) {
        throw "Core environment missing at $python. Complete Core setup before starting JAITRA Play."
    }
    # Keep the previous run's output: Start-Process truncates the redirect targets.
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    foreach ($name in 'core.log', 'core.err.log') {
        $current = Join-Path $log $name
        if ((Test-Path -LiteralPath $current) -and (Get-Item -LiteralPath $current).Length -gt 0) {
            $base = [IO.Path]::GetFileNameWithoutExtension($name)
            try { Move-Item -LiteralPath $current -Destination (Join-Path $log "$base.$stamp.log") -ErrorAction Stop }
            catch { Write-LauncherLog "Could not keep previous ${name}: $($_.Exception.Message)" }
            Get-ChildItem -LiteralPath $log -Filter "$base.*.log" |
                Where-Object { $_.Name -match "^$([regex]::Escape($base))\.\d{8}-\d{6}\.log$" } |
                Sort-Object Name -Descending | Select-Object -Skip 10 |
                Remove-Item -Force -ErrorAction SilentlyContinue
        }
    }
    $core = Start-Process -FilePath $python -ArgumentList '-m jaitra_core.main' -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput "$log\core.log" -RedirectStandardError "$log\core.err.log"
    $null = $core.Handle  # Keep the native handle available for ExitCode.
    $core.WaitForExit()
    exit $core.ExitCode
} catch {
    Write-LauncherLog $_.Exception.Message
    exit 1
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
