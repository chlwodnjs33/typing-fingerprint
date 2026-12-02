param([int]$Port = 8000)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$pythonExe = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExe)) { throw 'Run scripts\setup.ps1 first.' }
if (-not (Test-Path -LiteralPath 'frontend\dist\index.html')) { throw 'Run scripts\build.ps1 first.' }
$env:PYTHONUTF8 = '1'
Write-Output "PC: http://localhost:$Port"
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object { Write-Output ('Phone (same Wi-Fi): http://' + $_.IPAddress + ':' + $Port) }
Write-Output 'Keep this terminal open. Press Ctrl+C to stop.'
& $pythonExe -m uvicorn backend.app.main:app --host 0.0.0.0 --port $Port
