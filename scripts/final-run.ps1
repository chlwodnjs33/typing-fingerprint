# One-time final run (Dec 8). Run from anywhere:
#   powershell -ExecutionPolicy Bypass -File scripts\final-run.ps1
# Options:
#   -Yes            skip the "type FINAL" confirmation
#   -NoRender       skip exporting slide images with PowerPoint
#   -PptxPython X   python that has python-pptx/lxml, to run the pptx skill's validate.py
#   -MinDay3 6      decision rule from analysis/ANALYSIS_PLAN.md
#   -DryRun         stop after the snapshot and the head count (nothing is evaluated)
#
# Steps: guard (final already run?) -> analysis tests -> freeze a DB snapshot and count people ->
# stop if Day 3 < MinDay3 -> study.py --final --page (once) -> deck/page stats -> build deck -> validate -> render.
# Every analysis step reads the same snapshot, never the live database.
param([switch]$Yes, [switch]$NoRender, [switch]$DryRun, [string]$PptxPython = '', [int]$MinDay3 = 6)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONIOENCODING = 'utf-8'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$py = Join-Path $root '.venv\Scripts\python.exe'
$nodeDir = Join-Path $root '.tools\node-v22.22.0-win-x64'
if (Test-Path -LiteralPath $nodeDir) { $env:PATH = $nodeDir + ';' + $env:PATH }
$env:NODE_PATH = Join-Path $root 'slides\node_modules'
$outDir = Join-Path $root 'data\analysis'
$finalJson = Join-Path $outDir 'final.json'
$resultsJs = Join-Path $root 'site\data\results.js'
$deck = Join-Path $root 'slides\typing_fingerprint_final.pptx'

function Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE). Nothing after this step was run." } }

# ---------------------------------------------------------------- 0. guard: the final run happens once
Step 'Guard: has the final run already happened?'
if (Test-Path -LiteralPath $finalJson) { throw "$finalJson exists: the final run was already done. Do not run it again (ANALYSIS_PLAN.md)." }
$current = Get-Content -LiteralPath $resultsJs -Raw -Encoding UTF8
if ($current -notmatch 'window\.RESULTS\s*=\s*null') { throw 'site/data/results.js already holds results: the final run was already done.' }
Write-Host 'OK: no final results yet.'

# ---------------------------------------------------------------- 1. tests
Step 'Analysis tests'
& $py -m pytest tests/analysis -q
Check 'pytest'

# ---------------------------------------------------------------- 2. freeze data, count people
Step 'Freeze a database snapshot and count participants'
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$snap = Join-Path $root "data\backup\typing-final-$stamp.db"
$line = & $py analysis/final_prep.py --db data/typing.db --snapshot $snap
Check 'final_prep.py'
$info = $line | Select-Object -Last 1 | ConvertFrom-Json
Write-Host "Snapshot: $($info.snapshot)"
Write-Host "Valid people per day: $($info.day_counts | ConvertTo-Json -Compress)"
Write-Host "Day 1+2 -> Day 3 (cross_day): $($info.cross_day) people  [$($info.cross_day_users -join ', ')]"
Write-Host "Day 1 -> Day 2 (dev): $($info.dev) people;  same-day pilot: $($info.same_day) people"

if ($DryRun) { Write-Host ''; Write-Host 'Dry run: stopping before any evaluation.' -ForegroundColor Yellow; exit 0 }

if ([int]$info.cross_day -lt $MinDay3) {
    Write-Host ''
    Write-Host "STOP: Day 3 has $($info.cross_day) people (< $MinDay3)." -ForegroundColor Yellow
    Write-Host 'ANALYSIS_PLAN.md says the main result then becomes Day 1 -> Day 2 with settings chosen inside Day 1.'
    Write-Host 'That fallback is not automated. Nothing was evaluated; the snapshot is kept.'
    exit 2
}

if (-not $Yes) {
    Write-Host ''
    $answer = Read-Host "Type FINAL to run the one-time Day 3 evaluation on $($info.cross_day) people"
    if ($answer -ne 'FINAL') { Write-Host 'Cancelled. Nothing was evaluated.'; exit 1 }
}

# ---------------------------------------------------------------- 3. the final evaluation (once)
Step 'Final evaluation: study.py --final --page'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
& $py analysis/study.py --db $snap --final --page --out $finalJson | Tee-Object -FilePath (Join-Path $outDir 'final-log.txt')
Check 'study.py --final'

# ---------------------------------------------------------------- 4. counts for the deck and the page
Step 'Deck and page statistics'
& $py slides/deck_stats.py --db $snap
Check 'deck_stats.py'
& $py analysis/site_data.py --db $snap
Check 'site_data.py'
& $py analysis/exploratory.py --db $snap
Check 'exploratory.py'
& $py analysis/secondary_page.py --final $finalJson
Check 'secondary_page.py'

# ---------------------------------------------------------------- 5. deck
Step 'Build the deck'
& node slides/build_deck.js
Check 'build_deck.js'

$validator = Join-Path (Split-Path -Parent $root) '.claude\skills\pptx\scripts\office\validate.py'
if ($PptxPython -and (Test-Path -LiteralPath $validator)) {
    Step 'Validate the deck'
    & $PptxPython $validator $deck
    Check 'validate.py'
} else {
    Write-Host 'Skipping validate.py (pass -PptxPython <python with python-pptx and lxml> to run it).'
}

if (-not $NoRender) {
    Step 'Render slides to PNG'
    $renderDir = Join-Path $outDir 'render'
    New-Item -ItemType Directory -Force -Path $renderDir | Out-Null
    Get-ChildItem -LiteralPath $renderDir -Filter *.png -ErrorAction SilentlyContinue | Remove-Item -Force
    $app = New-Object -ComObject PowerPoint.Application
    try {
        $p = $app.Presentations.Open($deck, $true, $false, $false)
        foreach ($s in $p.Slides) { $s.Export((Join-Path $renderDir ('slide-{0:D2}.png' -f $s.SlideIndex)), 'PNG', 1600, 900) }
        $p.Close()
    } finally { $app.Quit() }
    Write-Host "Slide images: $renderDir"
}

# ---------------------------------------------------------------- 6. summary
Step 'Summary'
$summary = @'
import json, sys
r = json.load(open(sys.argv[1], encoding="utf-8"))
for rep in r["reports"]:
    fam = rep.get("selected_family") or {}
    def top1(s):
        f = fam.get(s)
        if f:
            return f"{rep['table'][s][f]['top1'] * 100:.1f}% ({f})"
        v = [x["top1"] * 100 for x in rep["table"][s].values()]  # same-day pilot: nothing selected
        return f"{min(v):.0f}-{max(v):.0f}% (all models)"
    print(f"{rep['split']}: {rep['n_users']} people, chance {rep['chance'] * 100:.1f}%, C {top1('C')}, A {top1('A')}")
    for c in rep["comparisons"]:
        if c.get("selected") and c["b"] in ("A", "D"):
            lo, hi = c["ci"]
            print(f"   {c['a']} - {c['b']}: {c['diff'] * 100:+.1f} points [{lo * 100:+.1f}, {hi * 100:+.1f}]")
'@
$summary | & $py - $finalJson

Write-Host ''
Write-Host 'Done. Still by hand:' -ForegroundColor Green
Write-Host '  1. Look at every slide image (data/analysis/render), especially 10-14.'
Write-Host '  2. Re-time the notes of slides 10-12 with the real numbers.'
Write-Host '  3. Fill the [N], [diff], [lo], [hi] brackets in slides/QA.md.'
Write-Host '  4. git add slides/typing_fingerprint_final.pptx slides/deck_stats.json site/data/ slides/QA.md'
