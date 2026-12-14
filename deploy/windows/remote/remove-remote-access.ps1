<#
.SYNOPSIS
  Turn JaitraPlay Remote off (run as admin). Leaves Tailscale and OpenSSH installed; stops publishing
  the dashboard and removes the agent/helper tasks. Settings in ProgramData\JaitraGuardian are kept
  unless -Purge is given.
#>
param([switch]$Purge)
$ErrorActionPreference = 'Continue'
& 'C:\Program Files\Tailscale\tailscale.exe' serve --https=443 off
foreach ($t in 'JaitraPlay Remote Agent', 'JaitraPlay Remote Helper') {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue
}
Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -like '*JaitraGuardian*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
if ($Purge) { Remove-Item (Join-Path $env:ProgramData 'JaitraGuardian') -Recurse -Force }
Write-Host 'JaitraPlay Remote removed.'
