param([switch]$Force)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\require-uv.ps1"
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$guard = @()
if (!$Force) { $guard += '--require-recent-activity' }
# Keep manual reports separate from the background checker's atomic writes.
$report = "$env:LOCALAPPDATA\JaitraPlay\state\provider-health-manual.json"
$mutex = [Threading.Mutex]::new($false, 'Local\JaitraPlayManualHealth')
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { throw 'Another manual provider check is running.' }
    uv.exe run --directory $root python apps/core/jaitra_core/providers/healthcheck.py --output $report @guard
    exit $LASTEXITCODE
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
