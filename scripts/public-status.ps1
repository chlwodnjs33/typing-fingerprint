. (Join-Path $PSScriptRoot 'public-common.ps1')
$state = Get-PublicState
if (-not $state) { Write-Output 'No public connection has been started. Run start-public.cmd.'; exit 0 }
Write-Output ('Local server healthy: ' + (Test-StudyServer $state.port))
Write-Output ('Tunnel process alive: ' + [bool](Get-OwnedProcess $state.tunnel))
if (-not $state.url -and $state.tunnel_log -and (Test-Path -LiteralPath $state.tunnel_log)) {
    $logText = Get-Content -LiteralPath $state.tunnel_log -Raw
    $match = if (-not [string]::IsNullOrEmpty($logText)) { [regex]::Match($logText, 'https://[a-z0-9-]+\.trycloudflare\.com') } else { $null }
    if ($match -and $match.Success) {
        $state.url = $match.Value
        Save-PublicState $state
        $state.url | Set-Content -LiteralPath (Join-Path $publicDirectory 'url.txt') -Encoding UTF8
    }
}
if ($state.url) {
    Write-Output ('Share URL: ' + $state.url)
    try {
        $health = Invoke-RestMethod -Uri ($state.url + '/api/health') -TimeoutSec 10
        Write-Output ('HTTPS endpoint healthy: ' + ($health.status -eq 'ok'))
    } catch { Write-Output 'HTTPS endpoint is not reachable yet. The tunnel may still be connecting.' }
}
Write-Output 'Keep this PC awake and online. A restarted tunnel can get a new URL.'
