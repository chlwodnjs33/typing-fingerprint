$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$nodeDir = Join-Path $projectRoot '.tools\node-v22.22.0-win-x64'
if (Test-Path -LiteralPath $nodeDir) { $env:PATH = $nodeDir + ';' + $env:PATH }
Push-Location -LiteralPath (Join-Path $projectRoot 'frontend')
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
} finally { Pop-Location }
