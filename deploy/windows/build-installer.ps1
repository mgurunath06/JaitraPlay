$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\..\.."
try {
    . "$PSScriptRoot\require-uv.ps1"
    $compiler = if (Test-Path .tools\nsis\makensis.exe) {
        (Resolve-Path .tools\nsis\makensis.exe).Path
    } else { (Get-Command makensis.exe).Source }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'UI build failed' }
    New-Item -ItemType Directory -Force dist-installer | Out-Null
    & $compiler "/DUV=$((Get-Command uv.exe).Source)" "$PSScriptRoot\installer.nsi"
    if ($LASTEXITCODE) { throw 'NSIS build failed' }
    Get-FileHash dist-installer\JaitraPlay-Setup.exe
} finally {
    Pop-Location
}
