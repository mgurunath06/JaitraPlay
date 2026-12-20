[CmdletBinding(DefaultParameterSetName='Build')]
param(
    [Parameter(ParameterSetName='Seed',Mandatory)][switch]$Seed,
    [Parameter(ParameterSetName='Rollback',Mandatory)][switch]$Rollback,
    [Parameter(ParameterSetName='Rollback')][string]$FailedVersion
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$dir = "$root\releases"
$pointer = "$dir\current.json"
function Confirm-Release([string]$version) {
    if ($version -notmatch '^\d{17}$') { throw 'Invalid release id' }
    $folder = "$dir\ui\$version"
    $html = Get-Content -LiteralPath "$folder\index.html" -Raw
    $assets = [regex]::Matches($html, '(?:src|href)="\./(assets/[\w.-]+)"')
    if (!($assets | Where-Object { $_.Value -match '\.js"' })) { throw 'Missing entry script' }
    foreach ($asset in $assets) {
        if (!(Get-Item -LiteralPath "$folder\$($asset.Groups[1].Value)").Length) { throw 'Empty asset' }
    }
}
Push-Location $root
try {
    New-Item -ItemType Directory -Force "$dir\ui" | Out-Null
    if (!$Seed -and !$Rollback -and !(Test-Path $pointer) -and (Test-Path 'dist/ui/index.html')) {
        & $PSCommandPath -Seed | Out-Null
    }
    if (!$Rollback) {
        $id = [DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff')
        $target = "$dir\ui\$id"
        New-Item -ItemType Directory $target | Out-Null
        if ($Seed) {
            if (Test-Path $pointer) { throw 'Already seeded' }
            Copy-Item 'dist\ui\*' $target -Recurse
        } else {
            & npm.cmd run prebuild
            if ($LASTEXITCODE) { throw 'Asset preparation failed' }
            & .\node_modules\.bin\tsc.cmd -p apps/ui/tsconfig.json
            if ($LASTEXITCODE) { throw 'Type check failed' }
            & .\node_modules\.bin\vite.cmd build --config apps/ui/vite.config.ts --outDir $target
            if ($LASTEXITCODE) { throw 'Build failed' }
        }
        Confirm-Release $id
        New-Item -ItemType File "$target\.verified" | Out-Null
    }
    $lock = [IO.File]::Open("$dir\publish.lock",'OpenOrCreate','ReadWrite','None')
    try {
        $old = if (Test-Path $pointer) { Get-Content $pointer -Raw | ConvertFrom-Json }
        if ($Seed -and $old) { throw 'Already seeded' }
        if ($Rollback) {
            if ($FailedVersion -and $old.ui -ne $FailedVersion) { return }
            $id = $old.previous
            Confirm-Release $id
        }
        $data = @{ui=$id; previous=[string]$old.ui; publishedAt=[DateTime]::UtcNow.ToString('o')}
        $temp = "$pointer.$PID.tmp"
        [IO.File]::WriteAllText($temp, ($data | ConvertTo-Json))
        if ($old) { [IO.File]::Replace($temp,$pointer,"$dir\last-pointer.json") }
        else { [IO.File]::Move($temp,$pointer) }
        $data
        $keep = @($id,$old.ui)
        if (Test-Path "$dir\status.json") {
            $status = Get-Content "$dir\status.json" -Raw | ConvertFrom-Json
            $keep += @($status.runningUi,$status.pending)
        }
        Get-ChildItem "$dir\ui" -Directory | Where-Object {
            $_.Name -match '^\d{17}$' -and !$_.LinkType -and (Test-Path "$($_.FullName)\.verified")
        } | Sort-Object Name -Descending | Select-Object -Skip 5 | Where-Object {
            $_.Name -notin $keep
        } | Remove-Item -Recurse -Force
    } finally { $lock.Dispose() }
} finally { Pop-Location }
