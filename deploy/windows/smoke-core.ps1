$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\start-jaitraplay.ps1"
# The launcher mutex lets an existing core keep serving the session.
$arguments = '-NoProfile -File "{0}\run-core.ps1"' -f $PSScriptRoot
$core = Start-Process powershell.exe $arguments -WindowStyle Hidden -PassThru
Wait-CoreReady $core
Invoke-RestMethod http://127.0.0.1:8765/api/v1/snapshot -TimeoutSec 5
