# Read-only checks. No login credentials are sent.
function Show-GuardianCheck([string]$Label, [bool]$Passed) {
    if ($Passed) { Write-Host "PASS  $Label" -ForegroundColor Green }
    else {
        Write-Host "FAIL  $Label" -ForegroundColor Red
        $script:failed = $true
    }
}
$failed = $false
$root = 'C:\ProgramData\JaitraGuardian'
Show-GuardianCheck 'Guardian configuration present' (Test-Path "$root\config.json" -PathType Leaf)
Show-GuardianCheck 'Session log present' (Test-Path "$root\sessions.log" -PathType Leaf)
Show-GuardianCheck 'Tailscale service running' ((Get-Service Tailscale -ErrorAction SilentlyContinue).Status -eq 'Running')
$request = [Net.WebRequest]::Create('http://127.0.0.1:8788/api/health')
$request.Proxy = $null
$request.Timeout = 3000
$request.AllowAutoRedirect = $false
$response = $null
try { $response = $request.GetResponse() }
catch [Net.WebException] { $response = $_.Exception.Response }
Show-GuardianCheck 'Loopback listener rejects missing identity' ($response -and [int]$response.StatusCode -eq 403)
if ($response) { $response.Close() }
if ($failed) { exit 1 }
