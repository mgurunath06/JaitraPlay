$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\start-jaitraplay.ps1"

function Test-BuildDecision {
    function Test-Path($Path) { return $Path -ne $missing -and $Path -ne 'deploy/windows/uv.exe' }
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

function Test-LauncherTools {
    $old = $env:Path
    try {
        Update-ProcessPath
        $user = [Environment]::GetEnvironmentVariable('Path', 'User')
        $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
        if ($env:Path -ne "$user;$machine;$old") { throw 'PATH refresh failed' }
    } finally { $env:Path = $old }

    Add-Type -AssemblyName System.Windows.Forms
    $state = @{ installed = $false; starts = 0 }
    function Test-Path($Path) { return $state.installed }
    function Get-Command { return @{ Source = 'node.exe' } }
    function Start-Process {
        if ($args[0] -ne 'node.exe' -or $args[1] -ne '"C:\Test App\node_modules\electron\install.js"') {
            throw 'Wrong Electron installer'
        }
        $state.starts++
        $process = [pscustomobject]@{ cached = $false }
        Add-Member -InputObject $process ScriptProperty Handle { $this.cached = $true; 1 }
        Add-Member -InputObject $process ScriptMethod WaitForExit {
            if (!$this.cached) { throw 'Waited without caching Handle for ExitCode' }
            $state.installed = $true
            return $true
        }
        return $process
    }
    foreach ($attempt in 1,2) {
        $exe = Install-ElectronBinary 'C:\Test App' 'logs' @{ Text = '' }
        if ($exe -ne 'C:\Test App\node_modules\electron\dist\electron.exe' -or $state.starts -ne 1) {
            throw 'Expected one self-install and reuse'
        }
    }
    $launcher = (Get-Item Function:Start-JaitraPlay).Definition
    foreach ($child in 'core','build','ui') {
        $cache = $launcher.IndexOf('$' + $child + '.Handle')
        $wait = if ($child -eq 'core') { 'Wait-CoreReady $core' } else { '$' + $child + '.WaitForExit' }
        if ($cache -lt 0 -or $cache -gt $launcher.IndexOf($wait)) { throw "Missing early handle for $child" }
    }
}

Test-LauncherTools
Test-BuildDecision
Test-Readiness
'Launcher tests passed'
