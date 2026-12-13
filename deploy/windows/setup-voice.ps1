$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
. "$PSScriptRoot\require-uv.ps1"
uv.exe run --directory $root --extra voice python deploy/scripts/setup-voice.py
exit $LASTEXITCODE
