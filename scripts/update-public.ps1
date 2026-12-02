# Apply a verified dist-next build and restart only our managed API server.
# The existing Cloudflare process and public hostname are retained.
. (Join-Path $PSScriptRoot 'public-common.ps1')
Set-Location -LiteralPath $projectRoot
$state = Get-PublicState
if (-not $state) { throw 'No managed public server. Use start-public.cmd first.' }
$owned = Get-OwnedProcess $state.server
if (-not $owned) { throw 'The saved server process is not owned/running. Refusing to stop an unrelated process.' }
$nextDirectory = Join-Path $projectRoot 'frontend\dist-next'
if (-not (Test-Path -LiteralPath (Join-Path $nextDirectory 'index.html'))) { throw 'Build and verify frontend/dist-next first.' }
$pythonExe = Join-Path $projectRoot '.venv\Scripts\python.exe'
$env:PYTHONUTF8 = '1'
& $pythonExe -m backend.scripts.backup_database
if ($LASTEXITCODE -ne 0) { throw 'Backup failed. Server was not changed.' }
& taskkill.exe /PID $owned.Id /T /F
if ($LASTEXITCODE -ne 0) { throw 'Could not stop the managed server.' }
$state.server = $null
Save-PublicState $state
$server = Start-Process -FilePath $pythonExe -ArgumentList @('-m', 'uvicorn', 'backend.app.main:app', '--host', '127.0.0.1', '--port', "$($state.port)") -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $publicDirectory 'server.stdout.log') -RedirectStandardError (Join-Path $publicDirectory 'server.stderr.log') -PassThru
$state.server = New-ProcessRecord $server
Save-PublicState $state
$deadline = [DateTime]::UtcNow.AddSeconds(20)
while (-not (Test-StudyServer $state.port)) {
    if ($server.HasExited -or [DateTime]::UtcNow -gt $deadline) { throw 'Updated server failed to start. Inspect .tools/public/server.stderr.log.' }
    Start-Sleep -Milliseconds 300
}
$distDirectory = Join-Path $projectRoot 'frontend\dist'
# Preserve old hashed assets for already-open v1 clients. Publish the new entry last.
Get-ChildItem -LiteralPath $nextDirectory | Where-Object { $_.Name -ne 'index.html' } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $distDirectory -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $nextDirectory 'index.html') -Destination (Join-Path $distDirectory 'index.html') -Force
Write-Output ('Updated public app: ' + $state.url)
& (Join-Path $PSScriptRoot 'public-status.ps1')
