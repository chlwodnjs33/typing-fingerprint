import argparse
from pathlib import Path
from backend.app.database import Base, make_engine, make_sessions
from backend.app.prompts import import_csv


def main():
    parser = argparse.ArgumentParser(description="Import immutable prompt sets")
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    engine = make_engine()
    Base.metadata.create_all(engine)
    with make_sessions(engine).begin() as db:
        count = import_csv(db, args.csv)
    print(f"Imported {count} new prompts")


if __name__ == "__main__":
    main()
