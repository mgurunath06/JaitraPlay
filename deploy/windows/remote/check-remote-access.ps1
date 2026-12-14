<#
.SYNOPSIS
  Green/red check of everything JaitraPlay Remote needs. Writes the result to <repo>\tmp\remote-check.txt.
  Run as admin for the full picture (setup runs it automatically).
#>
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$Repo = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$Data = Join-Path $env:ProgramData 'JaitraGuardian'
$TS = 'C:\Program Files\Tailscale\tailscale.exe'
$lines = New-Object System.Collections.Generic.List[string]

function Check([string]$Name, [scriptblock]$Test) {
    try { $detail = & $Test; $ok = [bool]$detail } catch { $ok = $false; $detail = $_.Exception.Message }
    $mark = if ($ok) { 'OK  ' } else { 'FAIL' }
    $text = "[$mark] $Name" + $(if ($detail -and $detail -isnot [bool]) { " - $detail" } else { '' })
    $lines.Add($text)
    Write-Host $text -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}

Write-Host "`nJaitraPlay Remote check  $(Get-Date -Format 'yyyy-MM-dd HH:mm')" -ForegroundColor Cyan

Check 'Tailscale installed' { Test-Path $TS }
Check 'Tailscale service running' { (Get-Service Tailscale -ErrorAction Stop).Status -eq 'Running' }
Check 'Tailscale signed in' {
    $s = & $TS status --json | ConvertFrom-Json
    if ($s.BackendState -ne 'Running') { throw "state $($s.BackendState)" }
    "$($s.Self.DNSName.TrimEnd('.')) $($s.Self.TailscaleIPs[0]) key expiry $($s.Self.KeyExpiry)"
}
Check 'Dashboard published on tailnet (serve)' {
    $out = (& $TS serve status 2>&1) -join ' '
    if ($out -notmatch '8788') { throw $out }
    'https -> 127.0.0.1:8788'
}
Check 'Remote agent task' { (Get-ScheduledTask -TaskName 'JaitraPlay Remote Agent' -ErrorAction Stop).State -eq 'Running' }
Check 'Remote agent answering' {
    $r = Invoke-WebRequest http://127.0.0.1:8788/api/whoami -UseBasicParsing -TimeoutSec 5
    $r.StatusCode -eq 200
}
Check 'Desktop helper task' { (Get-ScheduledTask -TaskName 'JaitraPlay Remote Helper' -ErrorAction Stop).State -eq 'Running' }
Check 'Desktop helper registered' {
    $t = Get-Content "$Data\helper\token" -Raw | ConvertFrom-Json
    "user $($t.user), port $($t.port)"
}
Check 'Remote settings: login + PIN' {
    $c = Get-Content "$Data\private\config.json" -Raw | ConvertFrom-Json
    if (-not $c.pin_hash) { throw 'no PIN' }
    "logins: $($c.allowed_logins -join ', ')"
}
Check 'OpenSSH Server running' { (Get-Service sshd -ErrorAction Stop).Status -eq 'Running' }
Check 'SSH: passwords off' { (Get-Content "$env:ProgramData\ssh\sshd_config" -Raw) -match '(?m)^PasswordAuthentication no' }
Check 'SSH firewall: Tailscale only' { (Get-NetFirewallRule -Name 'JaitraRemote-SSH' -ErrorAction Stop).Enabled -eq 'True' }
Check 'SSH keys added' {
    $k = Get-Content "$env:ProgramData\ssh\administrators_authorized_keys" -ErrorAction Stop | Where-Object { $_ -match '^ssh-|^ecdsa-' }
    if (-not $k) { throw 'none yet (add from dashboard: More > SSH keys)' }
    "$(@($k).Count) key(s)"
}
Check 'Sleep off on AC' {
    $q = powercfg /q SCHEME_CURRENT SUB_SLEEP STANDBYIDLE | Select-String 'Current AC Power Setting Index'
    if ($q -notmatch '0x00000000') { throw "$q" }
    $true
}
Check 'Windows Update: no restart while signed in' {
    (Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' -ErrorAction Stop).NoAutoRebootWithLoggedOnUsers -eq 1
}
Check 'Automatic sign-in' {
    (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon').AutoAdminLogon -eq '1'
}
Check 'Windows client zip' {
    $z = Get-Item "$Data\client\JaitraPlay-Remote-win64.zip" -ErrorAction Stop
    "$([math]::Round($z.Length / 1MB)) MB"
}
Check 'JaitraPlay core' {
    $h = Invoke-RestMethod http://127.0.0.1:8765/api/v1/health -TimeoutSec 3
    "ready=$($h.ready)"
}
Check 'Ollama' { (Invoke-RestMethod http://127.0.0.1:11434/api/tags -TimeoutSec 3).models.Count -ge 0 }

$out = Join-Path $Repo 'tmp'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$lines | Set-Content (Join-Path $out 'remote-check.txt') -Encoding utf8
Write-Host "`nSaved to $out\remote-check.txt"
