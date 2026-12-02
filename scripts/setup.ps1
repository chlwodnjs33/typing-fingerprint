$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$env:PYTHONUTF8 = '1'
if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
    & python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Could not create Python virtual environment.' }
}
& '.\.venv\Scripts\python.exe' -m pip install -r backend/requirements-lock.txt
if ($LASTEXITCODE -ne 0) { throw 'Python dependencies failed to install.' }
$nodeDir = Join-Path $projectRoot '.tools\node-v22.22.0-win-x64'
if (Test-Path -LiteralPath $nodeDir) { $env:PATH = $nodeDir + ';' + $env:PATH }
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    if (Test-Path -LiteralPath (Join-Path $projectRoot 'frontend\dist\index.html')) {
        Write-Output 'Node.js not found: keeping the existing frontend\dist build. Install Node.js 22.12+ only to rebuild the frontend.'
        exit 0
    }
    throw 'Install Node.js 22.12 or newer, then run this script again.'
}
Push-Location -LiteralPath (Join-Path $projectRoot 'frontend')
try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Frontend dependencies failed to install.' }
} finally { Pop-Location }
& (Join-Path $PSScriptRoot 'build.ps1')
