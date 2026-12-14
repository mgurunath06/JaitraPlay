function Test-UiBuildRequired {
    if (!(Test-Path dist/ui/index.html) -or !(Test-Path dist-electron/main.js) -or
        !(Test-Path dist-electron/preload.cjs)) { return $true }
    if (Test-Path deploy/windows/uv.exe) { return $false }
    $built = (Get-Item dist/ui/index.html).LastWriteTimeUtc
    return [bool](Get-ChildItem apps/ui/src, apps/ui/electron, apps/ui/public/camera -Recurse -File |
        Where-Object { $_.LastWriteTimeUtc -gt $built } | Select-Object -First 1)
}

function Update-ProcessPath {
    # Pick up tools installed since Explorer started (Node.js, uv)
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$user;$machine;$env:Path"
}

function Install-ElectronBinary($Root, $Log, $Label) {
    $exe = "$Root\node_modules\electron\dist\electron.exe"
    if (Test-Path $exe) { return $exe }
    $Label.Text = 'First-time setup... (about a minute)'
    [Windows.Forms.Application]::DoEvents()
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) { throw 'Node.js was not found. Install Node.js from https://nodejs.org/, then try again.' }
    $install = Start-Process $node "`"$Root\node_modules\electron\install.js`"" -WindowStyle Hidden -PassThru `
        -WorkingDirectory "$Root\node_modules\electron" `
        -RedirectStandardOutput "$Log\electron-install.log" -RedirectStandardError "$Log\electron-install.err.log"
    $null = $install.Handle  # cache the handle so ExitCode is reported (PowerShell quirk)
    while (!$install.WaitForExit(100)) { [Windows.Forms.Application]::DoEvents() }
    if (!(Test-Path $exe)) { throw 'The app window program (Electron) could not be installed. Check electron-install.err.log.' }
    $Label.Text = 'Starting JAITRA Play...'
    return $exe
}

function Start-JaitraPlay {
    Update-ProcessPath
    $root = (Resolve-Path "$PSScriptRoot\..\..").Path
    Set-Location $root
    $logs = "$env:LOCALAPPDATA\JaitraPlay\logs"
    $name = "run-$(Get-Date -Format yyyyMMdd-HHmmss-fff)"
    $log = "$logs\$name"
    New-Item -ItemType Directory -Path $log -Force | Out-Null
    Set-Content "$logs\latest-run" $name -Encoding Ascii
    $env:JAITRA_RUN_LOG_DIR = $log
    Add-Type -AssemblyName System.Windows.Forms
    $splash = [Windows.Forms.Form]::new()
    $splash.FormBorderStyle = 'None'
    $splash.StartPosition = 'CenterScreen'
    $splash.ClientSize = [Drawing.Size]::new(320, 215)
    $splash.BackColor = 'White'
    $splash.ShowInTaskbar = $false
    $logo = [Drawing.Image]::FromFile("$root\docs\jl logo.jpg")
    $picture = [Windows.Forms.PictureBox]::new()
    $picture.SetBounds(85, 10, 150, 150)
    $picture.SizeMode = 'Zoom'
    $picture.Image = $logo
    $label = [Windows.Forms.Label]::new()
    $label.SetBounds(0, 160, 320, 44)
    $label.TextAlign = 'MiddleCenter'
    $label.Font = [Drawing.Font]::new('Segoe UI', 13)
    $label.Text = 'Starting JAITRA Play...'
    $splash.Controls.AddRange(@($picture, $label))
    try {
        $splash.Show()
        $splash.Refresh()
        if (!(Test-Path deploy/windows/uv.exe) -and (Test-Path .venv/Scripts/python.exe)) {
            try {
                if (!(Get-ScheduledTask -TaskName 'JaitraPlay Core' -TaskPath '\' -ErrorAction SilentlyContinue)) {
                    & "$PSScriptRoot\install-core.ps1" | Out-Null
                }
            } catch {
                Set-Content "$log\core-task.err.log" $_.Exception.Message
            }
        }
        if (Test-UiBuildRequired) {
            $build = Start-Process npm.cmd 'run build' -WindowStyle Hidden -PassThru `
                -RedirectStandardOutput "$log\build.log" -RedirectStandardError "$log\build.err.log"
            $null = $build.Handle  # cache the handle so ExitCode is reported (PowerShell quirk)
            while (!$build.WaitForExit(100)) { [Windows.Forms.Application]::DoEvents() }
            if ($build.ExitCode -ne 0) { throw 'UI build failed. Check build.err.log.' }
        }
        $env:ELECTRON_RUN_AS_NODE = $null
        $env:JAITRA_UI_DEV_URL = $null
        $electron = Install-ElectronBinary $root $log $label
        $ui = Start-Process $electron '.' -PassThru `
            -RedirectStandardOutput "$log\ui.log" -RedirectStandardError "$log\ui.err.log"
        $null = $ui.Handle  # cache the handle so ExitCode is reported (PowerShell quirk)
        $splash.Close()
        $ui.WaitForExit()
        if ($ui.ExitCode -ne 0) { throw 'Electron exited unexpectedly. Check ui.err.log.' }
    } catch {
        $message = "$($_.Exception.Message)`nLogs: $logs"
        Set-Content "$log\startup.log" $message
        throw $message
    } finally {
        $splash.Dispose()
        $logo.Dispose()
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    $ErrorActionPreference = 'Stop'
    try {
        Start-JaitraPlay
    } catch {
        Add-Type -AssemblyName PresentationFramework
        [System.Windows.MessageBox]::Show($_.Exception.Message, 'JAITRA Play') | Out-Null
        exit 1
    }
}
