$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location $root
$mutex = [Threading.Mutex]::new($false, 'Local\JaitraPlayCore')
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { exit 0 }
    [Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal'
    $env:JAITRA_CONFIG = "$root\config.yaml"
    if (!(Test-Path config.yaml)) { Copy-Item deploy/config/config.example.yaml config.yaml }
    $tools = "$root\..\_codex"
    if (!(Get-Command uv.exe -ErrorAction SilentlyContinue)) {
        $env:Path = "$tools\logs\bin;$env:Path"
        $env:UV_PYTHON_INSTALL_DIR = "$tools\logs\python"
    }
    $env:UV_CACHE_DIR = "$tools\tools\uv-cache"
    $log = "$env:LOCALAPPDATA\JaitraPlay\logs"
    New-Item -ItemType Directory -Force -Path $log | Out-Null
    $core = Start-Process uv.exe 'run --extra voice jaitra-core' -PassThru -Wait -WindowStyle Hidden `
        -RedirectStandardOutput "$log\core.log" -RedirectStandardError "$log\core.err.log"
    exit $core.ExitCode
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
