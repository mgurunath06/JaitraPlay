$launcher = Get-Content "$PSScriptRoot/start-jaitraplay.ps1" -Raw
if ($launcher -match 'Test-UiBuildRequired|npm|vite|LastWriteTime|publish-ui') {
    throw 'Live launcher must not build or publish source'
}
if ($launcher -notmatch 'Start-Process \$electron') { throw 'Missing Electron launch' }
