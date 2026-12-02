"""Replay and validate JSON exports without editing the raw source."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.app.replay import replay


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--history", action="store_true")
    args = parser.parse_args()
    source = json.loads(args.export.read_text(encoding="utf-8-sig"))
    grouped = defaultdict(list)
    for event in source["events"]:
        grouped[event["trial_id"]].append(event)
    failures = 0
    for trial in source["trials"]:
        events = sorted(grouped[trial["trial_id"]], key=lambda e: e["event_index"])
        try:
            result = replay(events, trial.get("submitted_text") if trial["is_completed"] else None)
            if trial["is_completed"] and (not events or events[-1]["event_type"] != "submit" or len(events) != trial["event_count"]):
                raise ValueError("Completed trial lacks final submit/count")
            print(json.dumps({"trial_id": trial["trial_id"], "completed": trial["is_completed"], **{k: v for k, v in result.items() if args.history or k != "history"}}, ensure_ascii=False))
        except ValueError as exc:
            failures += 1
            print(f"FAIL {trial['trial_id']}: {exc}", file=sys.stderr)
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
