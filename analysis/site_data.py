"""Export the keystroke replay shown on the public project page (site/).

Participants consented to research storage, not to public release of their raw data.
Only people on PUBLIC_OK, who explicitly agreed to have one sentence replayed
publicly (team members), are exported. Everything else on the page is aggregate.

Also writes site/data/typing-stats.js for the "Try it yourself" demo: for each of the 12
features, the 10/25/50/75/90th percentiles over participants (each person summarized over
all their analyzed sentences), published only when at least MIN_PEOPLE people have a value,
plus the values of the PUBLIC_OK typists.

  python analysis/site_data.py --db data/typing.db
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from keystroke import ANALYSIS_BLOCKS, load_db  # noqa: E402

PUBLIC_OK = {"P003": "Typist A", "P004": "Typist B"}  # team members only; add with explicit agreement
SENTENCE = "Our friends are waiting across the street."
OUT = Path(__file__).resolve().parents[1] / "site" / "data" / "replay.js"
STATS_OUT = OUT.with_name("typing-stats.js")
MIN_PEOPLE = 5  # no percentiles from fewer people
QUANTILES = (0.1, 0.25, 0.5, 0.75, 0.9)


def _num(v, nd=4):
    return None if v is None or np.isnan(v) else round(float(v), nd)


def typing_stats(records) -> dict:
    """Per-feature percentiles over participants, for comparing a visitor's typing."""
    from milestone import MILESTONE, milestone_features
    from study import screen_sessions, sessions_of

    sessions, _ = screen_sessions(sessions_of(records))
    trials = {}
    for session in sessions:
        if session[0].device_role == "own":
            trials.setdefault(session[0].participant, []).extend(r for r in session if r.block in ANALYSIS_BLOCKS)
    vectors = {p: milestone_features(t) for p, t in trials.items()}
    features = {}
    for name in MILESTONE:
        values = np.array([v[name] for v in vectors.values()], dtype=float)
        values = values[~np.isnan(values)]
        features[name] = ({"q": [_num(x) for x in np.quantile(values, QUANTILES)], "n": int(len(values))}
                          if len(values) >= MIN_PEOPLE else None)
    typists = {PUBLIC_OK[p]: {n: _num(vectors[p][n]) for n in MILESTONE} for p in sorted(PUBLIC_OK) if p in vectors}
    return {"generated": date.today().isoformat(), "n_people": len(vectors), "quantiles": list(QUANTILES),
            "features": features, "typists": typists}


def replay(record) -> dict:
    edits = record.edits or []
    t0 = edits[0][0] if edits else 0.0
    frames = [{"t": round(t - t0), "text": after, "kind": "delete" if len(after) < len(before) else "insert"}
              for t, _segment, before, after in edits]
    return {"day": record.day, "frames": frames}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--stats-out", type=Path, default=STATS_OUT)
    args = parser.parse_args(argv)
    records = load_db(args.db)
    rows = []
    for record in records:
        if record.participant in PUBLIC_OK and record.prompt == SENTENCE and record.device_role == "own":
            rows.append({"typist": PUBLIC_OK[record.participant], **replay(record)})
    rows.sort(key=lambda r: (r["typist"], r["day"]))
    payload = {"sentence": SENTENCE, "rows": rows}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("window.REPLAY = " + json.dumps(payload, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"{len(rows)} replays -> {args.out}")
    stats = typing_stats(records)
    args.stats_out.write_text("window.TYPING_STATS = " + json.dumps(stats, ensure_ascii=False) + ";\n", encoding="utf-8",
                              newline="\n")
    print(f"typing stats over {stats['n_people']} people -> {args.stats_out}")


if __name__ == "__main__":
    main()
