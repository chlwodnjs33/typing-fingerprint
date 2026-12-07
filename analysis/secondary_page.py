"""Write site/data/secondary.js: planned secondary results that results.js does not carry.

Reads the saved final report (data/analysis/final.json, written once by study.py --final);
nothing is re-evaluated. Currently: the milestone's original split, Day 1 training -> Day 3
test (`cross_day_d1`), for the feature sets' models chosen on Day 2. ANALYSIS_PLAN.md lists
it as a secondary result to report whatever it shows.

    python analysis/secondary_page.py [--final data/analysis/final.json]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def entry(report: dict, set_name: str) -> dict:
    family = report["selected_family"][set_name]
    row = report["table"][set_name][family]
    return {"family": family, "top1": round(row["top1"], 4), "ci": [round(v, 4) for v in row["top1_ci"]]}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--final", default=str(ROOT / "data" / "analysis" / "final.json"))
    ap.add_argument("--out", default=str(ROOT / "site" / "data" / "secondary.js"))
    args = ap.parse_args(argv)
    data = json.loads(Path(args.final).read_text(encoding="utf-8"))
    rep = next(r for r in data["reports"] if r["split"] == "cross_day_d1")
    out = {"day1_only": {
        "split": "cross_day_d1", "label": "Day 1 only, tested on Day 3",
        "n_users": rep["n_users"], "chance": round(rep["chance"], 4), "n_test": rep["n_test_bundles"],
        "sets": {s: entry(rep, s) for s in ("A", "C")},
    }}
    Path(args.out).write_text("window.SECONDARY = " + json.dumps(out) + ";\n", encoding="utf-8")
    print("wrote", args.out, json.dumps(out))


if __name__ == "__main__":
    main()
