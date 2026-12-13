if (Test-Path "$PSScriptRoot\uv.exe") { $env:Path = "$PSScriptRoot;$env:Path" }
if (!(Get-Command uv.exe -ErrorAction SilentlyContinue)) {
    throw 'JAITRA Play needs uv. Run this command in PowerShell, then reopen the launcher: powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"'
}
