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
    . "$PSScriptRoot\require-uv.ps1"
    $log = "$env:LOCALAPPDATA\JaitraPlay\logs"
    New-Item -ItemType Directory -Force -Path $log | Out-Null
    $command = @{ FilePath = 'uv.exe'; ArgumentList = 'run --extra voice jaitra-core' }
    if (Test-Path "$PSScriptRoot\uv.exe") {
        $command = @{ FilePath = "$root\.venv\Scripts\jaitra-core.exe" }
    }
    $core = Start-Process @command -PassThru -Wait -WindowStyle Hidden `
        -RedirectStandardOutput "$log\core.log" -RedirectStandardError "$log\core.err.log"
    exit $core.ExitCode
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
