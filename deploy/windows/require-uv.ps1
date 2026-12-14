if (Test-Path "$PSScriptRoot\uv.exe") { $env:Path = "$PSScriptRoot;$env:Path" }
elseif (Test-Path "$PSScriptRoot\..\..\.tools\bin\uv.exe") {
    $tools = (Resolve-Path "$PSScriptRoot\..\..\.tools").Path
    $env:Path = "$tools\bin;$env:Path"
    $env:UV_CACHE_DIR = "$tools\uv-cache"
    if (Test-Path "$tools\python\python.exe") { $env:UV_PYTHON = "$tools\python\python.exe" }
}
if (!(Get-Command uv.exe -ErrorAction SilentlyContinue)) {
    throw 'JAITRA Play needs uv. Run this command in PowerShell, then reopen the launcher: powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"'
}
