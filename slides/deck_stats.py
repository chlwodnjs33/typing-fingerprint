"""Aggregate numbers for the final slides (no per-person data leaves this script).

Reads the collection database read-only, applies the same session screening as
analysis/study.py, and writes slides/deck_stats.json. Besides the cleaned dataset it counts
each step from the raw log to the clean sentences (slides 4 and 5). The same numbers go to
site/data/dataset.js for the project page:

  .venv\\Scripts\\python.exe slides/deck_stats.py --db data/typing.db
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from datetime import date
from math import comb
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "analysis"))
from keystroke import load_db  # noqa: E402
from milestone import error_blocks, error_episodes, final_text  # noqa: E402
from study import MIN_VALID, is_phone, screen_sessions, sessions_of, valid_sentence  # noqa: E402


def raw_counts(db: Path) -> dict:
    """People, sessions and input events of every enrolled study session, before any cleaning."""
    con = sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        ids = [r[0] for r in con.execute("SELECT session_id FROM fingerprint_sessions")]
        if not ids:
            return {"people_joined": 0, "sessions_logged": 0, "events_logged": 0}
        q = ",".join("?" * len(ids))
        people = con.execute(f"SELECT COUNT(DISTINCT participant_id) FROM sessions WHERE session_id IN ({q})", ids).fetchone()[0]
        events = con.execute(f"SELECT COUNT(*) FROM events e JOIN trials t USING(trial_id) WHERE t.session_id IN ({q})", ids).fetchone()[0]
        return {"people_joined": people, "sessions_logged": len(ids), "events_logged": events}
    finally:
        con.close()


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("deck_stats.json"))
    parser.add_argument("--site-out", type=Path, default=ROOT / "site" / "data" / "dataset.js")
    args = parser.parse_args(argv)

    typed = sessions_of(load_db(args.db))
    sessions, _ = screen_sessions(typed)
    not_phone = sum(not is_phone(s[0].user_agent) for s in typed)
    valid_n = [sum(map(valid_sentence, s)) for s in typed]
    too_few = sum(is_phone(s[0].user_agent) and v < MIN_VALID for s, v in zip(typed, valid_n))
    dropped_text = sum(len(s) - v for s, v in zip(typed, valid_n) if is_phone(s[0].user_agent) and v >= MIN_VALID)
    own = [s for s in sessions if s[0].device_role == "own"]
    days = {}
    for s in own:
        days.setdefault(s[0].participant, set()).add(s[0].day)
    iphone = {s[0].participant for s in own if "iPhone" in (s[0].user_agent or "")}
    strokes = [k for s in own for r in s for k in r.keystrokes]
    fixed = sum(len(error_episodes(r)[0]) for s in own for r in s)
    left = sum(error_blocks(final_text(r), r.prompt or "") for s in own for r in s)
    # Share of 5-sentence samples with no fixed typo, so x9-x12 are missing (imputed + flagged):
    # exact over all 5-sentence groups of each session, averaged over sessions.
    no_typo = []
    for s in own:
        clean = sum(not any(e.first_delete is not None for e in error_episodes(r)[0]) for r in s)
        no_typo.append(comb(clean, 5) / comb(len(s), 5) if len(s) >= 5 else 0.0)
    stats = {
        "generated": date.today().isoformat(),
        "people": len(days),
        "people_by_day": {d: sum(d in v for v in days.values()) for d in (1, 2, 3)},
        "people_all_days": sum(v >= {1, 2, 3} for v in days.values()),
        "sessions": len(own),
        "sentences": sum(len(s) for s in own),
        "keystrokes": len(strokes),
        "backspaces": sum(k.kind == "delete" for k in strokes),
        "iphone_share": round(len(iphone) / len(days), 3) if days else None,
        # from the raw log to clean sentences
        **raw_counts(args.db),
        "sessions_typed": len(typed),             # sessions with at least one finished analysis sentence
        "sentences_typed": sum(len(s) for s in typed),
        "dropped_not_phone": not_phone,
        "dropped_unfinished": too_few,            # fewer than MIN_VALID valid sentences
        "sentences_dropped_text": dropped_text,     # too far from the target, inside kept sessions
        "typos_fixed": fixed,
        "typos_left": left,
        "samples_without_fixed_typo": round(sum(no_typo) / len(no_typo), 4) if no_typo else None,
    }
    args.out.write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8")
    args.site_out.write_text("window.DATASET = " + json.dumps(stats) + ";\n", encoding="utf-8", newline="\n")
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
