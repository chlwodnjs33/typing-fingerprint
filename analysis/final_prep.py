"""Freeze the data for the final run and count who can be in each split.

  .venv\\Scripts\\python.exe analysis/final_prep.py --db data/typing.db --snapshot data/backup/typing-final.db

1. Copies the live database to --snapshot with SQLite's backup API (the live file is opened read-only),
   so every later step of the final run reads the same frozen data cut.
2. Counts participants per split from the snapshot (screening only, no model is fitted, no result is seen)
   and prints one JSON line: {"snapshot": ..., "day_counts": {...}, "cross_day": N, "dev": N, "same_day": N}.

The decision rule in ANALYSIS_PLAN.md uses "cross_day": Day 3 >= 6 people -> Day 1+2 -> Day 3 is the main result.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from keystroke import load_db  # noqa: E402
from study import make_splits, screen_sessions, sessions_of  # noqa: E402


def snapshot(db: Path, out: Path) -> Path:
    if out.exists():
        raise SystemExit(f"{out} already exists; pick a new snapshot name instead of overwriting it.")
    out.parent.mkdir(parents=True, exist_ok=True)
    src = sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True)
    dst = sqlite3.connect(out)
    try:
        src.backup(dst)
        dst.execute("PRAGMA journal_mode=DELETE")  # one self-contained file, no -wal/-shm beside it
    finally:
        dst.close()
        src.close()
    return out


def counts(db: Path) -> dict:
    records = load_db(db)
    sessions, _ = screen_sessions(sessions_of(records))
    by_day: dict[int, set[str]] = {}
    for s in sessions:
        if s[0].device_role == "own":
            by_day.setdefault(s[0].day, set()).add(s[0].participant)
    splits, _ = make_splits(records, final=True)  # membership only; nothing is evaluated here
    users = {sp.name: sorted({s[0].participant for s in sp.test}) for sp in splits}
    return {"day_counts": {str(d): len(u) for d, u in sorted(by_day.items())},
            **{name: len(u) for name, u in users.items()},
            "cross_day_users": users.get("cross_day", [])}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--snapshot", type=Path, required=True)
    args = parser.parse_args(argv)
    snap = snapshot(args.db, args.snapshot)
    print(json.dumps({"snapshot": str(snap), **counts(snap)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
