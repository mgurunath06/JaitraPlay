param([switch]$Remove)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\..\.."
$task = Get-ScheduledTask -TaskName 'JaitraPlay Core' -TaskPath '\' -ErrorAction SilentlyContinue
$owned = $task -and $task.Actions.Arguments -like "*$PSScriptRoot\run-core.ps1*"
if ($Remove) {
    if ($owned) {
        Stop-ScheduledTask -InputObject $task
        & "$PSScriptRoot\uninstall-core.ps1"
    }
    exit 0
}
if ($task -and !$owned) {
    throw 'Another JaitraPlay Core task exists. Unregister the old task before installing.'
}
$env:UV_PYTHON_INSTALL_DIR = "$PWD\python"
$env:UV_PROJECT_ENVIRONMENT = "$PWD\.venv"
& "$PSScriptRoot\uv.exe" sync --frozen --python 3.12 --managed-python --extra voice --no-dev
if ($LASTEXITCODE) { throw 'Core installation failed' }
foreach ($script in 'setup-voice.py','setup_faces.py') {
    & .\.venv\Scripts\python.exe "deploy\scripts\$script"
    if ($LASTEXITCODE) { throw "Model setup failed in $script" }
}
& "$PSScriptRoot\install-core.ps1"
