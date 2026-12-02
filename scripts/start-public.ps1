param([int]$Port = 8000)
. (Join-Path $PSScriptRoot 'public-common.ps1')
Set-Location -LiteralPath $projectRoot
New-Item -ItemType Directory -Force -Path $publicDirectory | Out-Null
$state = Get-PublicState
if ($state -and (Get-OwnedProcess $state.tunnel)) {
    Write-Output 'An existing tunnel is running. Reusing it.'
    & (Join-Path $PSScriptRoot 'public-status.ps1')
    exit 0
}
$cloudflared = Get-Command cloudflared.exe -ErrorAction SilentlyContinue
if (-not $cloudflared) { throw 'cloudflared.exe is required. See docs/public-access.md.' }
$pythonExe = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExe)) { throw 'Run scripts\setup.ps1 first.' }
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'frontend\dist\index.html'))) { throw 'Run scripts\build.ps1 first.' }

$previousServer = if ($state -and $state.port -eq $Port) { $state.server } else { $null }
$state = [pscustomobject]@{ port = $Port; server = $previousServer; tunnel = $null; url = $null; tunnel_log = $null }
Save-PublicState $state
if (-not (Test-StudyServer $Port)) {
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($listener) { throw "Port $Port is in use by another service. No tunnel was started." }
    $env:PYTHONUTF8 = '1'
    $server = Start-Process -FilePath $pythonExe -ArgumentList @('-m', 'uvicorn', 'backend.app.main:app', '--host', '127.0.0.1', '--port', "$Port") -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $publicDirectory 'server.stdout.log') -RedirectStandardError (Join-Path $publicDirectory 'server.stderr.log') -PassThru
    $state.server = New-ProcessRecord $server
    Save-PublicState $state
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while (-not (Test-StudyServer $Port)) {
        if ($server.HasExited -or [DateTime]::UtcNow -gt $deadline) { throw 'Server did not start. Check .tools/public/server.stderr.log.' }
        Start-Sleep -Milliseconds 500
    }
}
Write-Output 'Local study server is ready.'

$stamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')
$tunnelLog = Join-Path $publicDirectory "tunnel-$stamp.stderr.log"
$tunnel = Start-Process -FilePath $cloudflared.Source -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$Port", '--protocol', 'http2') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $publicDirectory "tunnel-$stamp.stdout.log") -RedirectStandardError $tunnelLog -PassThru
$state.tunnel = New-ProcessRecord $tunnel
$state.tunnel_log = $tunnelLog
Save-PublicState $state
$deadline = [DateTime]::UtcNow.AddSeconds(55)
while ([DateTime]::UtcNow -lt $deadline) {
    if (Test-Path -LiteralPath $tunnelLog) {
        $logText = Get-Content -LiteralPath $tunnelLog -Raw -ErrorAction SilentlyContinue
        $match = if (-not [string]::IsNullOrEmpty($logText)) { [regex]::Match($logText, 'https://[a-z0-9-]+\.trycloudflare\.com') } else { $null }
        if ($match -and $match.Success) {
            $state.url = $match.Value
            Save-PublicState $state
            $state.url | Set-Content -LiteralPath (Join-Path $publicDirectory 'url.txt') -Encoding UTF8
            Write-Output ('Share URL: ' + $state.url)
            Write-Output 'The tunnel is running in the background. Closing this window is OK.'
            Write-Output 'Keep the PC awake and online. Use stop-public.cmd to stop sharing.'
            Write-Output 'This is a temporary address; restarting the tunnel can change it.'
            exit 0
        }
    }
    if ($tunnel.HasExited) { throw 'Tunnel stopped before creating a URL. Check .tools/public/tunnel-*.stderr.log.' }
    Start-Sleep -Milliseconds 500
}
throw 'URL creation is still pending. Use public-status.cmd before starting another tunnel.'
