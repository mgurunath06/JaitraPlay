<#
.SYNOPSIS
  Extra safety for JaitraPlay Remote (run as admin, after setup-remote-access). Safe to run again.

  1. Watchdog task every 5 min that repairs Tailscale, the dashboard publish, agent, helper, SSH, RDP.
  2. Backup way in #1: OpenSSH also accepts your Windows password (still only from your Tailscale devices).
  3. Backup way in #2: Windows Remote Desktop (Pro/Enterprise only), only from your Tailscale devices.
  Writes a report to <repo>\tmp\remote-harden.txt.
#>
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Repo = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$Data = Join-Path $env:ProgramData 'JaitraGuardian'
$report = New-Object System.Collections.Generic.List[string]
function Done($t) { $report.Add("OK    $t"); Write-Host "OK    $t" -ForegroundColor Green }
function Fail($t) { $report.Add("FAIL  $t"); Write-Host "FAIL  $t" -ForegroundColor Red }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw 'Run as administrator (use harden-remote-access.cmd).' }

# 1. watchdog
try {
    Copy-Item (Join-Path $PSScriptRoot 'remote-watchdog.ps1') "$Data\watchdog.ps1" -Force
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Data\watchdog.ps1`""
    $t1 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
    $t2 = New-ScheduledTaskTrigger -AtStartup
    $t2.Delay = 'PT2M'
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 4) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName 'JaitraPlay Remote Watchdog' -Action $action -Trigger @($t1, $t2) `
        -Principal $principal -Settings $settings -Force | Out-Null
    Start-ScheduledTask -TaskName 'JaitraPlay Remote Watchdog'
    Done 'Watchdog every 5 minutes (and 2 minutes after every boot)'
} catch { Fail "Watchdog: $($_.Exception.Message)" }

# 2. SSH password as backup (firewall already limits SSH to 100.64.0.0/10)
try {
    $conf = "$env:ProgramData\ssh\sshd_config"
    $text = Get-Content $conf -Raw
    $text = $text -replace '(?m)^\s*#?\s*PasswordAuthentication\s+\S+', 'PasswordAuthentication yes'
    Set-Content -Path $conf -Value $text -Encoding ascii
    Restart-Service sshd
    if (-not (Get-NetFirewallRule -Name 'JaitraRemote-SSH' -ErrorAction SilentlyContinue)) { throw 'SSH firewall rule missing - run setup again' }
    Done "SSH: key or Windows password, Tailscale devices only (user: $env:USERNAME)"
} catch { Fail "SSH: $($_.Exception.Message)" }

# 3. Remote Desktop (Pro/Enterprise/Education)
try {
    $os = (Get-CimInstance Win32_OperatingSystem).Caption
    if ($os -match 'Home') {
        $report.Add("SKIP  Remote Desktop: $os has no Remote Desktop host")
        Write-Host "SKIP  Remote Desktop not available on $os" -ForegroundColor Yellow
    } else {
        Set-ItemProperty 'HKLM:\System\CurrentControlSet\Control\Terminal Server' -Name fDenyTSConnections -Value 0
        Set-ItemProperty 'HKLM:\System\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp' -Name UserAuthentication -Value 1
        Get-NetFirewallRule -DisplayGroup 'Remote Desktop' -ErrorAction SilentlyContinue | Disable-NetFirewallRule
        Remove-NetFirewallRule -Name 'JaitraRemote-RDP' -ErrorAction SilentlyContinue
        New-NetFirewallRule -Name 'JaitraRemote-RDP' -DisplayName 'JaitraPlay Remote Desktop (Tailscale only)' -Direction Inbound `
            -Protocol TCP -LocalPort 3389 -RemoteAddress 100.64.0.0/10 -Action Allow -Profile Any | Out-Null
        Set-Service TermService -StartupType Automatic
        Start-Service TermService
        Done "Remote Desktop on, Tailscale devices only ($os)"
    }
} catch { Fail "Remote Desktop: $($_.Exception.Message)" }

# 4. report: key expiry, edition, addresses
try {
    $s = & 'C:\Program Files\Tailscale\tailscale.exe' status --json | ConvertFrom-Json
    $report.Add("INFO  Tailscale name: $($s.Self.DNSName.TrimEnd('.'))  IP: $($s.Self.TailscaleIPs[0])")
    $report.Add("INFO  Tailscale key expiry: $($s.Self.KeyExpiry)  (should be empty/0001 after 'Disable key expiry')")
} catch { Fail "Tailscale status: $($_.Exception.Message)" }
$report.Add("INFO  Windows: $((Get-CimInstance Win32_OperatingSystem).Caption)  user: $env:USERDOMAIN\$env:USERNAME")
$report.Add("INFO  Autologon: $((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon').AutoAdminLogon)")

New-Item -ItemType Directory -Force -Path "$Repo\tmp" | Out-Null
$report | Set-Content "$Repo\tmp\remote-harden.txt" -Encoding utf8
Write-Host "`nSaved to $Repo\tmp\remote-harden.txt"
