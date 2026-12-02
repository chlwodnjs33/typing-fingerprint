. (Join-Path $PSScriptRoot 'public-common.ps1')
$state = Get-PublicState
if (-not $state) { Write-Output 'No managed public connection.'; exit 0 }
foreach ($record in @($state.tunnel, $state.server)) {
    $owned = Get-OwnedProcess $record
    if ($owned) {
        # PID, creation time and executable path must all match our saved record.
        # /T also stops the child interpreter created by the Windows venv launcher.
        & taskkill.exe /PID $owned.Id /T /F
        if ($LASTEXITCODE -ne 0) { throw 'Could not stop an owned process. State was retained.' }
    }
}
$state.tunnel = $null
$state.server = $null
$state.url = $null
Save-PublicState $state
'Not running. Use start-public.cmd.' | Set-Content -LiteralPath (Join-Path $publicDirectory 'url.txt') -Encoding UTF8
Write-Output 'Public sharing stopped. Research data was preserved.'
