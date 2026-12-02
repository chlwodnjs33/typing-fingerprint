import csv
from pathlib import Path
from sqlalchemy import select
from sqlalchemy.orm import Session
from .models import Prompt


def import_csv(db: Session, path: Path) -> int:
    count = 0
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            item = {"prompt_id": row["prompt_id"], "set_id": row["set_id"], "sentence": row["sentence"], "order_index": int(row["order_index"])}
            existing = db.get(Prompt, item["prompt_id"])
            if existing:
                if any(getattr(existing, field) != value for field, value in item.items()):
                    raise ValueError(f"Prompt {item['prompt_id']} already exists; use a new ID/set for revised prompts")
            else:
                if not item["sentence"].strip() or item["order_index"] < 1:
                    raise ValueError("Prompt text and positive order are required")
                db.add(Prompt(**item))
                count += 1
    db.flush()
    return count


def get_prompts(db: Session, set_id: str) -> list[dict]:
    return [{"prompt_id": p.prompt_id, "set_id": p.set_id, "sentence": p.sentence, "order_index": p.order_index}
            for p in db.scalars(select(Prompt).where(Prompt.set_id == set_id).order_by(Prompt.order_index))]
