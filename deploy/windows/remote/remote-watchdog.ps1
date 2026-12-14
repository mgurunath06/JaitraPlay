<#
  JaitraPlay Remote watchdog. Runs as SYSTEM every 5 minutes (task "JaitraPlay Remote Watchdog").
  Repairs whatever remote access needs: Tailscale service + connection, the dashboard publish
  (tailscale serve), the agent, the desktop helper, OpenSSH and Remote Desktop services.
  Log: C:\ProgramData\JaitraGuardian\logs\watchdog.log (last 500 lines kept).
#>
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$Data = Join-Path $env:ProgramData 'JaitraGuardian'
$Log = Join-Path $Data 'logs\watchdog.log'
$TS = 'C:\Program Files\Tailscale\tailscale.exe'
$fixed = New-Object System.Collections.Generic.List[string]

function Note($text) { $fixed.Add($text) }

# 1. Tailscale service and connection
$svc = Get-Service Tailscale -ErrorAction SilentlyContinue
if ($svc -and $svc.Status -ne 'Running') { Start-Service Tailscale; Start-Sleep 10; Note 'started Tailscale service' }
if (Test-Path $TS) {
    $state = $null
    try { $state = (& $TS status --json 2>$null | ConvertFrom-Json).BackendState } catch { }
    if ($state -and $state -ne 'Running' -and $state -ne 'NeedsLogin') {
        & $TS up --unattended --timeout 60s 2>&1 | Out-Null
        Note "tailscale was '$state'; ran tailscale up"
    } elseif ($state -eq 'NeedsLogin') {
        Note 'TAILSCALE NEEDS LOGIN (key expired?) - cannot fix remotely'
    }
    # 2. dashboard published on the tailnet
    $serve = (& $TS serve status 2>&1) -join ' '
    if ($serve -notmatch '8788') {
        & $TS serve --bg --https=443 http://127.0.0.1:8788 2>&1 | Out-Null
        Note 're-applied tailscale serve'
    }
}

# 3. agent
$agentOk = $false
try { $agentOk = (Invoke-WebRequest http://127.0.0.1:8788/api/whoami -UseBasicParsing -TimeoutSec 8).StatusCode -eq 200 } catch { }
if (-not $agentOk) {
    Stop-ScheduledTask -TaskName 'JaitraPlay Remote Agent' -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -like '*JaitraGuardian*run.py* agent*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-ScheduledTask -TaskName 'JaitraPlay Remote Agent'
    Note 'agent was not answering; restarted'
}

# 4. desktop helper (only when someone is signed in)
$signedIn = Get-CimInstance Win32_Process -Filter "Name='explorer.exe'" -ErrorAction SilentlyContinue
if ($signedIn) {
    $helperOk = $false
    try {
        $t = Get-Content "$Data\helper\token" -Raw | ConvertFrom-Json
        $helperOk = [bool](Get-NetTCPConnection -LocalPort $t.port -State Listen -ErrorAction SilentlyContinue)
    } catch { }
    if (-not $helperOk) {
        Start-ScheduledTask -TaskName 'JaitraPlay Remote Helper' -ErrorAction SilentlyContinue
        Note 'desktop helper was not running; started'
    }
}

# 5. OpenSSH and Remote Desktop services
foreach ($name in 'sshd', 'TermService') {
    $s = Get-Service $name -ErrorAction SilentlyContinue
    if ($s -and $s.StartType -ne 'Disabled' -and $s.Status -ne 'Running') { Start-Service $name; Note "started $name" }
}

# log (only changes, plus an hourly heartbeat)
$now = Get-Date -Format 'yyyy-MM-dd HH:mm'
$lines = @()
if (Test-Path $Log) { $lines = @(Get-Content $Log -Tail 499) }
if ($fixed.Count) { $lines += "$now  " + ($fixed -join '; ') }
elseif ((Get-Date).Minute -lt 5) { $lines += "$now  all ok" }
New-Item -ItemType Directory -Force -Path (Split-Path $Log) | Out-Null
$lines | Set-Content $Log -Encoding utf8
