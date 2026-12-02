$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$projectRoot = Split-Path -Parent $PSScriptRoot
$publicDirectory = Join-Path $projectRoot '.tools\public'
$publicStatePath = Join-Path $publicDirectory 'state.json'

function Get-PublicState {
    if (Test-Path -LiteralPath $publicStatePath) {
        return Get-Content -LiteralPath $publicStatePath -Raw -Encoding UTF8 | ConvertFrom-Json
    }
    return $null
}

function Save-PublicState($State) {
    $State | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $publicStatePath -Encoding UTF8
}

function Get-OwnedProcess($Record) {
    if (-not $Record) { return $null }
    $candidate = Get-Process -Id $Record.id -ErrorAction SilentlyContinue
    if (-not $candidate) { return $null }
    if ($candidate.StartTime.ToUniversalTime().Ticks.ToString() -ne $Record.started_ticks) { return $null }
    if ($candidate.Path -ne $Record.path) { return $null }
    return $candidate
}

function New-ProcessRecord($Process) {
    return [pscustomobject]@{
        id = $Process.Id
        started_ticks = $Process.StartTime.ToUniversalTime().Ticks.ToString()
        path = $Process.Path
    }
}

function Test-StudyServer([int]$Port) {
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3
        return $health.status -eq 'ok' -and $health.schema_version -in @(1, 2)
    } catch { return $false }
}
