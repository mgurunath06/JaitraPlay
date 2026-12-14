$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\..\.."
try {
    . "$PSScriptRoot\require-uv.ps1"
    $compiler = if (Test-Path .tools\nsis\makensis.exe) {
        (Resolve-Path .tools\nsis\makensis.exe).Path
    } else { (Get-Command makensis.exe).Source }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'UI build failed' }
    $version = & git rev-parse HEAD
    if ($LASTEXITCODE -or $version -cnotmatch '^[0-9a-f]{40}$') { throw 'Could not read the installer Git version.' }
    Set-Content dist-electron\core-version.txt $version -Encoding Ascii
    New-Item -ItemType Directory -Force dist-installer | Out-Null
    & $compiler "/DUV=$((Get-Command uv.exe).Source)" "$PSScriptRoot\installer.nsi"
    if ($LASTEXITCODE) { throw 'NSIS build failed' }
    Get-FileHash dist-installer\JaitraPlay-Setup.exe
} finally {
    Pop-Location
}
