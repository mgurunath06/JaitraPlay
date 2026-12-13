$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$tools = "$root\..\_codex"
if (!(Get-Command uv.exe -ErrorAction SilentlyContinue)) {
    $env:Path = "$tools\logs\bin;$env:Path"
    $env:UV_PYTHON_INSTALL_DIR = "$tools\logs\python"
}
$env:UV_CACHE_DIR = "$tools\tools\uv-cache"
uv.exe run --directory $root --extra voice python deploy/scripts/setup-voice.py
exit $LASTEXITCODE
