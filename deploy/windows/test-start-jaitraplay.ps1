$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\start-jaitraplay.ps1"

function Test-BuildDecision {
    function Test-Path($Path) { return $Path -ne $missing }
    function Get-Item { return @{ LastWriteTimeUtc = [datetime]'2026-02-01' } }
    function Get-ChildItem { return [pscustomobject]@{ LastWriteTimeUtc = $source } }

    $source = [datetime]'2026-01-01'
    foreach ($missing in 'dist/ui/index.html', 'dist-electron/main.js', 'dist-electron/preload.cjs') {
        if (!(Test-UiBuildRequired)) { throw "Skipped missing $missing" }
    }
    $missing = ''
    if (Test-UiBuildRequired) { throw 'Rebuilt current UI' }
    $source = [datetime]'2026-03-01'
    if (!(Test-UiBuildRequired)) { throw 'Skipped newer source' }
}

function Test-Readiness {
    $responses = [Collections.Queue]::new()
    $responses.Enqueue($false)
    $responses.Enqueue($true)
    function Invoke-RestMethod { return @{ ready = $responses.Dequeue() } }
    Wait-CoreReady @{ HasExited = $false }
    if ($responses.Count) { throw 'Accepted unready core' }
    $responses.Enqueue($true)
    Wait-CoreReady $null
    try {
        Wait-CoreReady @{ HasExited = $true; ExitCode = 1 }
        throw 'Accepted exited core'
    } catch {
        if ($_.Exception.Message -notlike 'Core exited*') { throw }
    }
}

Test-BuildDecision
Test-Readiness
'Launcher tests passed'
