"""Consistent SQLite backup, safe while the collector is running."""
from datetime import datetime, timezone
import hashlib
import json
import sqlite3

from backend.app.database import ROOT


def main():
    source = ROOT / "data" / "typing.db"
    if not source.exists():
        raise SystemExit("Research database not found; no file created")
    directory = ROOT / ".tools" / "backups"
    directory.mkdir(parents=True, exist_ok=True)
    destination = directory / ("typing-before-v2-" + datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f") + ".db")
    with sqlite3.connect(source.as_uri() + "?mode=ro", uri=True) as existing, sqlite3.connect(destination) as backup:
        existing.backup(backup)
        manifest = {}
        for table in ("participants", "sessions", "trials", "events", "prompts"):
            rows = backup.execute(f'SELECT * FROM "{table}" ORDER BY 1').fetchall()
            manifest[table] = {"count": len(rows), "sha256": hashlib.sha256(json.dumps(rows, ensure_ascii=True).encode()).hexdigest()}
        destination.with_suffix(".manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Consistent backup: {destination}")
    print(json.dumps({table: item["count"] for table, item in manifest.items()}))


if __name__ == "__main__":
    main()
