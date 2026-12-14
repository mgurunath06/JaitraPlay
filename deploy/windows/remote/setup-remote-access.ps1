[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
$root = 'C:\ProgramData\JaitraGuardian'
$repo = Resolve-Path "$PSScriptRoot\..\..\.."
$shortcut = Join-Path $repo '.tools\JAITRA Play.lnk'
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if ((Test-Path -LiteralPath $shortcut) -and $PSCmdlet.ShouldProcess($desktop, 'Copy JAITRA Play shortcut')) {
    Copy-Item -LiteralPath $shortcut -Destination $desktop
}
Write-Host 'Read-only Guardian configuration. No network or service changes.'
if (!(Test-Path "$repo\.venv\Scripts\python.exe")) { throw 'Missing repository venv' }
if (!$PSCmdlet.ShouldProcess($root, 'Create protected read-only dashboard configuration')) { return }
$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run from an Administrator PowerShell window.'
}
if (Test-Path $root) {
    throw 'Guardian directory already exists. Preserving existing settings and permissions.'
}
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
foreach ($sid in 'S-1-5-18','S-1-5-32-544') {
    $account = New-Object System.Security.Principal.SecurityIdentifier($sid)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
        $account, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
}
[System.IO.Directory]::CreateDirectory($root, $acl) | Out-Null
& "$repo\.venv\Scripts\python.exe" "$repo\apps\guardian\guardian_access.py"
if ($LASTEXITCODE) { throw 'Configuration failed' }
Write-Host 'Restore on AC power loss = Power On'
