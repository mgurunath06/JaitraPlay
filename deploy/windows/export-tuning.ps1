# Run with Jaitra Core running so the active profile and retention policy are used.
param([string]$Outbox = "$PSScriptRoot\..\..\.local\exports")
$ErrorActionPreference = "Stop"
$core = if ($env:JAITRA_CORE_URL) { [uri]$env:JAITRA_CORE_URL } else { [uri]"http://127.0.0.1:8765" }
if (!$core.IsLoopback) { throw "Expected a local Core URL" }
$summary = Invoke-RestMethod -Uri ([uri]::new($core, "/api/v1/tuning")) -MaximumRedirection 0
New-Item -ItemType Directory -Force -Path $outbox | Out-Null
[IO.File]::WriteAllText((Join-Path $outbox "tuning-summary.json"), (ConvertTo-Json -InputObject $summary -Depth 8 -Compress))
