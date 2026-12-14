<#
.SYNOPSIS
  One-time setup of JaitraPlay Remote on JaitraPC (run elevated; setup-remote-access.cmd does that).

  Installs/configures: Tailscale (unattended, tailnet-only HTTPS for the dashboard), OpenSSH Server
  (key-only, Tailscale addresses only), the Remote agent (SYSTEM, at boot) and desktop helper
  (signed-in user, at logon), no-sleep power settings, Windows Update restart hours, optional
  automatic sign-in (Sysinternals Autologon), and the Windows client zip for the owner's laptop.
  Safe to run again: every step checks before changing anything.

.PARAMETER Login     Tailscale login (email) allowed to use the dashboard.
.PARAMETER WhatIf    Show what would be done without changing anything.
#>
param(
    [string]$Login = '',
    [switch]$WhatIf,
    [switch]$SkipAutologon,
    [switch]$SkipClient
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Repo = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$Data = Join-Path $env:ProgramData 'JaitraGuardian'
$Owner = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$Report = Join-Path $Repo 'tmp'
New-Item -ItemType Directory -Force -Path $Report | Out-Null
$Transcript = Join-Path $Report ('remote-setup-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
try { Start-Transcript -Path $Transcript -Force | Out-Null } catch { Write-Host "(log not saved: $($_.Exception.Message))" -ForegroundColor DarkGray }
$Problems = New-Object System.Collections.Generic.List[string]

function Say($text, $color = 'Cyan') { Write-Host "`n== $text" -ForegroundColor $color }
function Step([string]$Name, [scriptblock]$Action) {
    Say $Name
    if ($WhatIf) { Write-Host "   (WhatIf) would run: $Name" -ForegroundColor DarkGray; return }
    try { & $Action } catch {
        Write-Host "   PROBLEM: $($_.Exception.Message)" -ForegroundColor Red
        $Problems.Add("${Name}: $($_.Exception.Message)")
    }
}
function Test-Admin {
    ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin)) { throw 'Run setup-remote-access.cmd (it asks for admin rights).' }

Write-Host @"

   JaitraPlay Remote setup
   PC user : $Owner
   Repo    : $Repo
   Data    : $Data
"@ -ForegroundColor Green

if (-not $Login -and -not $WhatIf) {
    $Login = (Read-Host 'Your Tailscale login email (the account you will sign in with on phone/laptop)').Trim()
}

# ------------------------------------------------------------------ 1. folders and permissions
Step 'Folders and permissions' {
    foreach ($d in @($Data, "$Data\helper", "$Data\logs", "$Data\client", "$Data\tmp", "$Data\private")) {
        New-Item -ItemType Directory -Force -Path $d | Out-Null
    }
    # Root: SYSTEM + Administrators full, PC user read (helper code runs as the user).
    icacls $Data /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "${Owner}:(OI)(CI)RX" | Out-Null
    # Private: settings (PIN hash, secrets), logs (session log) and tmp: SYSTEM + Administrators only.
    foreach ($d in @("$Data\private", "$Data\logs", "$Data\tmp")) {
        icacls $d /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
    }
    # Helper exchange folder: the user's helper writes its token here.
    icacls "$Data\helper" /grant "${Owner}:(OI)(CI)M" | Out-Null
    Write-Host '   ok'
}

# ------------------------------------------------------------------ 2. Python runtime + app
Step 'Python runtime (private copy, independent of the JaitraPlay .venv)' {
    $src = Join-Path $Repo '.tools\python'
    if (-not (Test-Path "$src\python.exe")) { throw "Portable Python not found at $src" }
    robocopy $src "$Data\python" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if (-not (Test-Path "$Data\venv\Scripts\python.exe")) {
        & "$Data\python\python.exe" -m venv "$Data\venv"
    }
    $uv = Join-Path $Repo '.tools\bin\uv.exe'
    $req = Join-Path $Repo 'apps\remote\requirements.txt'
    if (Test-Path $uv) {
        & $uv pip install --python "$Data\venv\Scripts\python.exe" -r $req
    } else {
        & "$Data\venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r $req
    }
    if ($LASTEXITCODE -ne 0) { throw 'installing Python packages failed' }
    Write-Host '   ok'
}

Step 'Copy Remote app' {
    robocopy (Join-Path $Repo 'apps\remote') "$Data\app" /MIR /XD __pycache__ tests .pytest_cache /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed ($LASTEXITCODE)" }
    $global:LASTEXITCODE = 0
    Write-Host '   ok'
}

Step 'Remote settings (login + PIN)' {
    $env:JAITRA_REMOTE_DIR = $Data
    Push-Location "$Data\app"
    try {
        & "$Data\venv\Scripts\python.exe" -m jaitra_remote.cli init --login $Login --owner-user $Owner --repo $Repo
        if ($LASTEXITCODE -ne 0) { throw 'saving settings failed' }
    } finally { Pop-Location; Remove-Item Env:JAITRA_REMOTE_DIR }
}

# ------------------------------------------------------------------ 3. scheduled tasks
Step 'Scheduled task: Remote agent (SYSTEM, at boot)' {
    $action = New-ScheduledTaskAction -Execute "$Data\venv\Scripts\pythonw.exe" -Argument "`"$Data\app\run.py`" agent" -WorkingDirectory $Data
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -RestartInterval (New-TimeSpan -Minutes 1) -RestartCount 999 -MultipleInstances IgnoreNew `
        -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Priority 5
    Register-ScheduledTask -TaskName 'JaitraPlay Remote Agent' -Action $action -Trigger $trigger `
        -Principal $principal -Settings $settings -Force | Out-Null
    Stop-ScheduledTask -TaskName 'JaitraPlay Remote Agent' -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -like '*JaitraGuardian*run.py* agent*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-ScheduledTask -TaskName 'JaitraPlay Remote Agent'
    Write-Host '   ok'
}

Step 'Scheduled task: desktop helper (you, at sign-in)' {
    $action = New-ScheduledTaskAction -Execute "$Data\venv\Scripts\pythonw.exe" -Argument "`"$Data\app\run.py`" helper" -WorkingDirectory $Data
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $Owner
    $principal = New-ScheduledTaskPrincipal -UserId $Owner -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -RestartInterval (New-TimeSpan -Minutes 1) -RestartCount 999 -MultipleInstances IgnoreNew `
        -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName 'JaitraPlay Remote Helper' -Action $action -Trigger $trigger `
        -Principal $principal -Settings $settings -Force | Out-Null
    Stop-ScheduledTask -TaskName 'JaitraPlay Remote Helper' -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -like '*JaitraGuardian*run.py* helper*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-ScheduledTask -TaskName 'JaitraPlay Remote Helper'
    Write-Host '   ok'
}

# ------------------------------------------------------------------ 4. Tailscale
$TS = 'C:\Program Files\Tailscale\tailscale.exe'
Step 'Install Tailscale' {
    if (Test-Path $TS) { Write-Host '   already installed'; return }
    $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
    if ($winget) {
        & $winget.Source install --id Tailscale.Tailscale -e --silent --accept-source-agreements --accept-package-agreements --disable-interactivity
    }
    if (-not (Test-Path $TS)) {
        $msi = Join-Path $env:TEMP 'tailscale-setup-latest-amd64.msi'
        Invoke-WebRequest 'https://pkgs.tailscale.com/stable/tailscale-setup-latest-amd64.msi' -OutFile $msi -UseBasicParsing
        $p = Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /quiet /norestart TS_UNATTENDEDMODE=always TS_INSTALLUPDATES=always" -Wait -PassThru
        if ($p.ExitCode -ne 0) { throw "Tailscale MSI failed ($($p.ExitCode))" }
    }
    if (-not (Test-Path $TS)) { throw 'Tailscale did not install' }
    Write-Host '   ok'
}

Step 'Tailscale: run unattended, auto-update' {
    New-Item -Path 'HKLM:\SOFTWARE\Policies\Tailscale' -Force | Out-Null
    Set-ItemProperty 'HKLM:\SOFTWARE\Policies\Tailscale' -Name UnattendedMode -Value 'always'
    Set-ItemProperty 'HKLM:\SOFTWARE\Policies\Tailscale' -Name InstallUpdates -Value 'always'
    Set-Service Tailscale -StartupType Automatic
    Start-Service Tailscale
    Write-Host '   ok'
}

Step 'Tailscale sign-in' {
    $state = (& $TS status --json 2>$null | ConvertFrom-Json).BackendState
    if ($state -eq 'Running') { Write-Host '   already signed in'; return }
    Write-Host '   A sign-in link will appear below (and may open in your browser).' -ForegroundColor Yellow
    Write-Host '   Sign in with the SAME account you will use on your phone and laptop.' -ForegroundColor Yellow
    & $TS up --unattended --hostname jaitrapc --timeout 15m
    if ($LASTEXITCODE -ne 0) { throw 'tailscale up did not finish' }
}

Step 'Tailscale: publish dashboard on the tailnet (HTTPS, tailnet only)' {
    Write-Host '   If this asks you to enable HTTPS certificates, open the link, click Enable, then come back.' -ForegroundColor Yellow
    & $TS serve --bg --https=443 http://127.0.0.1:8788
    if ($LASTEXITCODE -ne 0) { throw 'tailscale serve failed (enable MagicDNS + HTTPS in the Tailscale admin console, then run setup again)' }
    & $TS serve status
}

# ------------------------------------------------------------------ 5. OpenSSH Server
Step 'OpenSSH Server (key-only, Tailscale addresses only)' {
    $cap = Get-WindowsCapability -Online | Where-Object Name -like 'OpenSSH.Server*'
    if ($cap.State -ne 'Installed') {
        Write-Host '   installing (can take a few minutes)...'
        Add-WindowsCapability -Online -Name $cap.Name | Out-Null
    }
    Set-Service sshd -StartupType Automatic
    Start-Service sshd
    $conf = "$env:ProgramData\ssh\sshd_config"
    $text = Get-Content $conf -Raw
    foreach ($pair in @(@('PasswordAuthentication', 'no'), @('PubkeyAuthentication', 'yes'))) {
        $k, $v = $pair
        if ($text -match "(?m)^\s*#?\s*$k\s+\S+") { $text = $text -replace "(?m)^\s*#?\s*$k\s+\S+", "$k $v" }
        else { $text = "$k $v`r`n" + $text }
    }
    Set-Content -Path $conf -Value $text -Encoding ascii
    $keys = "$env:ProgramData\ssh\administrators_authorized_keys"
    if (-not (Test-Path $keys)) { New-Item -ItemType File -Path $keys | Out-Null }
    icacls $keys /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F' | Out-Null
    New-Item -Path 'HKLM:\SOFTWARE\OpenSSH' -Force | Out-Null
    Set-ItemProperty 'HKLM:\SOFTWARE\OpenSSH' -Name DefaultShell -Value "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue | Disable-NetFirewallRule
    Remove-NetFirewallRule -Name 'JaitraRemote-SSH' -ErrorAction SilentlyContinue
    New-NetFirewallRule -Name 'JaitraRemote-SSH' -DisplayName 'JaitraPlay Remote SSH (Tailscale only)' -Direction Inbound `
        -Protocol TCP -LocalPort 22 -RemoteAddress 100.64.0.0/10 -Action Allow -Profile Any | Out-Null
    Restart-Service sshd
    Write-Host '   ok (add your laptop key later from the dashboard: More > SSH keys)'
}

# ------------------------------------------------------------------ 6. power + Windows Update
Step 'Power: never sleep on AC, keep USB camera awake' {
    powercfg /change standby-timeout-ac 0
    powercfg /change hibernate-timeout-ac 0
    powercfg /change disk-timeout-ac 0
    powercfg /setacvalueindex SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0
    powercfg /setactive SCHEME_CURRENT
    Write-Host '   ok'
}

Step 'Windows Update: no restarts 07:00-23:00, none while someone is signed in' {
    $ux = 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings'
    New-Item -Path $ux -Force | Out-Null
    Set-ItemProperty $ux -Name SmartActiveHoursState -Value 0 -Type DWord
    Set-ItemProperty $ux -Name ActiveHoursStart -Value 7 -Type DWord
    Set-ItemProperty $ux -Name ActiveHoursEnd -Value 23 -Type DWord
    $au = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU'
    New-Item -Path $au -Force | Out-Null
    Set-ItemProperty $au -Name NoAutoRebootWithLoggedOnUsers -Value 1 -Type DWord
    Write-Host '   ok'
}

# ------------------------------------------------------------------ 7. automatic sign-in
if (-not $SkipAutologon) {
    Step 'Automatic sign-in after restart (Microsoft Sysinternals Autologon)' {
        $already = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' -ErrorAction SilentlyContinue).AutoAdminLogon
        if ($already -eq '1') { Write-Host '   already on'; return }
        $answer = Read-Host '   Turn on automatic sign-in so the PC returns to the desktop after power cuts/updates? (Y/n)'
        if ($answer -match '^[Nn]') { Write-Host '   skipped'; return }
        $zip = Join-Path $env:TEMP 'AutoLogon.zip'
        $dir = Join-Path $env:TEMP 'AutoLogon'
        Invoke-WebRequest 'https://download.sysinternals.com/files/AutoLogon.zip' -OutFile $zip -UseBasicParsing
        Expand-Archive $zip -DestinationPath $dir -Force
        Write-Host '   In the Autologon window: check user/domain, type your Windows password, click Enable.' -ForegroundColor Yellow
        Start-Process (Join-Path $dir 'Autologon64.exe') -ArgumentList '/accepteula' -Wait
    }
}

# ------------------------------------------------------------------ 8. Windows client zip
if (-not $SkipClient) {
    Step 'Build Windows client for your laptop' {
        $electron = Join-Path $Repo 'node_modules\electron\dist'
        if (-not (Test-Path "$electron\electron.exe")) { throw 'Electron runtime not found (npm install in the repo first)' }
        $stage = Join-Path $env:TEMP 'JaitraPlay-Remote'
        if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
        robocopy $electron $stage /E /NFL /NDL /NJH /NJS /NP | Out-Null
        Rename-Item "$stage\electron.exe" 'JaitraPlay Remote.exe'
        Remove-Item "$stage\resources\default_app.asar" -ErrorAction SilentlyContinue
        robocopy (Join-Path $Repo 'apps\remote-client') "$stage\resources\app" /E /NFL /NDL /NJH /NJS /NP | Out-Null
        Copy-Item (Join-Path $Repo 'deploy\windows\jaitra.ico') "$stage\resources\app\icon.ico"
        $zip = "$Data\client\JaitraPlay-Remote-win64.zip"
        if (Test-Path $zip) { Remove-Item $zip -Force }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, 'Optimal', $true)
        Remove-Item $stage -Recurse -Force
        $global:LASTEXITCODE = 0
        Write-Host "   ok: $zip ($([math]::Round((Get-Item $zip).Length / 1MB)) MB)"
    }
}

# ------------------------------------------------------------------ 9. JaitraPlay housekeeping
Step 'JaitraPlay desktop shortcut' {
    $lnk = Join-Path $Repo '.tools\JAITRA Play.lnk'
    if (-not (Test-Path $lnk)) { throw "shortcut not found at $lnk" }
    Copy-Item $lnk ([Environment]::GetFolderPath('Desktop')) -Force
    Write-Host '   ok'
}

Step 'Restart JaitraPlay core on the rebuilt Python (T-026)' {
    schtasks /End /TN 'JaitraPlay Core' 2>$null | Out-Null
    Get-Process jaitra-core -ErrorAction SilentlyContinue | Stop-Process -Force
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
        Where-Object { $_.CommandLine -like '*jaitra*core*' -or $_.ExecutablePath -like '*\_codex\*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2
    schtasks /Run /TN 'JaitraPlay Core' | Out-Null
    $ready = $false
    foreach ($i in 1..60) {
        Start-Sleep -Seconds 2
        try { if ((Invoke-RestMethod http://127.0.0.1:8765/api/v1/health -TimeoutSec 2).ready) { $ready = $true; break } } catch { }
    }
    if (-not $ready) { throw 'core did not report ready within 2 minutes (check %LOCALAPPDATA%\JaitraPlay\logs\core.err.log)' }
    $pid8765 = (Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
    $exe = if ($pid8765) { (Get-Process -Id $pid8765).Path } else { '?' }
    Write-Host "   ok: core ready, running $exe"
    if ($exe -like '*\_codex\*') { throw "core still runs from _codex: $exe" }
}

# ------------------------------------------------------------------ 10. check + summary
Start-Sleep -Seconds 5
& (Join-Path $PSScriptRoot 'check-remote-access.ps1')

$dns = ''
try { $dns = ((& $TS status --json | ConvertFrom-Json).Self.DNSName).TrimEnd('.') } catch { }
Say 'Done' 'Green'
if ($Problems.Count) {
    Write-Host 'Problems to fix (run setup again afterwards):' -ForegroundColor Red
    $Problems | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }
}
Write-Host @"

Dashboard (from phone/laptop with Tailscale on):  https://$dns/
On this PC:                                       http://127.0.0.1:8788/

Still to do by hand:
 1. Tailscale admin console (login.tailscale.com/admin/machines): on 'jaitrapc' choose
    '...' > 'Disable key expiry'  (otherwise access stops after ~6 months).
 2. On your phone: install Tailscale, sign in with the same account, open the dashboard link.
 3. BIOS (needs a restart, press Del/F2 at boot): set 'Restore on AC Power Loss' = 'Power On'.
"@ -ForegroundColor Green

try { Stop-Transcript | Out-Null } catch { }
