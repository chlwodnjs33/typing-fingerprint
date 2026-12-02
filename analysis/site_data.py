"""Export the keystroke replay shown on the public project page (site/).

Participants consented to research storage, not to public release of their raw data.
Only people on PUBLIC_OK, who explicitly agreed to have one sentence replayed
publicly (team members), are exported. Everything else on the page is aggregate.

  python analysis/site_data.py --db data/typing.db
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from keystroke import load_db  # noqa: E402

PUBLIC_OK = {"P003": "Typist A"}       # participant -> public label; add only with explicit agreement
SENTENCE = "Our friends are waiting across the street."
OUT = Path(__file__).resolve().parents[1] / "site" / "data" / "replay.js"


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
    args = parser.parse_args(argv)
    rows = []
    for record in load_db(args.db):
        if record.participant in PUBLIC_OK and record.prompt == SENTENCE and record.device_role == "own":
            rows.append({"typist": PUBLIC_OK[record.participant], **replay(record)})
    rows.sort(key=lambda r: (r["typist"], r["day"]))
    payload = {"sentence": SENTENCE, "rows": rows}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("window.REPLAY = " + json.dumps(payload, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"{len(rows)} replays -> {args.out}")


if __name__ == "__main__":
    main()
