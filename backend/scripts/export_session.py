import argparse
import csv
import json
from pathlib import Path
from sqlalchemy import select
from backend.app.database import make_engine, make_sessions
from backend.app.main import session_dict, trial_dict
from backend.app.models import StudySession, Trial, RawEvent, FingerprintSession
from backend.app.fingerprint import trial_summary


def write_csv(path: Path, rows: list[dict]):
    if not rows:
        path.write_text("", encoding="utf-8-sig")
        return
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def export(session_id: str, output: Path):
    with make_sessions(make_engine())() as db:
        session = db.get(StudySession, session_id)
        if not session:
            raise SystemExit("Session not found")
        trials = [trial_dict(t) for t in db.scalars(select(Trial).where(Trial.session_id == session_id).order_by(Trial.ordinal))]
        prompts = {p["prompt_id"]: p for p in session.prompt_snapshot}
        trials = [{**t, "target_sentence": prompts[t["prompt_id"]]["sentence"]} for t in trials]
        trial_map = {t["trial_id"]: t for t in trials}
        events = [{**e.payload, "server_received_at": e.server_received_at,
                   "participant_id": session.participant_id, "session_id": session_id,
                   "prompt_id": trial_map[e.trial_id]["prompt_id"]}
                  for e in db.scalars(select(RawEvent).join(Trial).where(Trial.session_id == session_id).order_by(Trial.ordinal, RawEvent.event_index))]
        result = {"schema_version": 1, "session": session_dict(session), "trials": trials, "events": events}
        enrollment = db.get(FingerprintSession, session_id)
        if enrollment:
            result.update(schema_version=2, survey=enrollment.details["survey"], sensors=[])
            result["session"].update({k: v for k, v in enrollment.details.items() if k != "survey"})
            result["session"].update(protocol_version="fingerprint-v1", consent_version="fingerprint-v1")
            grouped = {}
            for event in events:
                grouped.setdefault(event["trial_id"], []).append(event)
            for trial in trials:
                model = db.get(Trial, trial["trial_id"])
                trial.update(trial_summary(model, session.prompt_snapshot[trial["ordinal"]], grouped.get(trial["trial_id"], [])))
    # Do not interpret an externally supplied session ID as a filesystem path.
    safe_id = "".join(c for c in session_id if c.isalnum() or c in "-_")
    output.mkdir(parents=True, exist_ok=True)
    (output / f"{safe_id}.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    write_csv(output / f"{safe_id}_events.csv", events)
    write_csv(output / f"{safe_id}_trials.csv", trials)
    (output / f"{safe_id}_session.json").write_text(json.dumps(result["session"], ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Exported {len(trials)} trials / {len(events)} events to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Researcher-side raw export, including incomplete trials")
    parser.add_argument("--session", required=True)
    parser.add_argument("--output", type=Path, default=Path("data/exports"))
    args = parser.parse_args()
    export(args.session, args.output)
