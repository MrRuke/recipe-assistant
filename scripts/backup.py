"""Copies the database to data/backups/ and keeps the last 14 copies.

python scripts/backup.py           one copy now
python scripts/backup.py --daily   one now, then every night at three
"""

import os
import sqlite3
import sys
import time
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import DATA_DIR, SQLITE_DB_PATH  # noqa: E402

KEEP = 14


def back_up(database: Path, folder: Path, day: date) -> Path:
    if not Path(database).exists():
        raise FileNotFoundError(database)
    folder.mkdir(exist_ok=True)
    target = folder / f"pp_recipes-{day.isoformat()}.db"
    unfinished = target.with_suffix(".part")
    # SQLite's own copy is complete even while the app is writing.
    with (
        closing(sqlite3.connect(database)) as live,
        closing(sqlite3.connect(unfinished)) as copy,
    ):
        live.backup(copy)
    unfinished.replace(target)
    for old in sorted(folder.glob("pp_recipes-*.db"))[:-KEEP]:
        old.unlink()
    return target


def seconds_until_three(now: datetime) -> float:
    night = now.replace(hour=3, minute=0, second=0, microsecond=0)
    if night <= now:
        night += timedelta(days=1)
    return (night - now).total_seconds()


def main() -> None:
    while True:
        try:
            copy = back_up(
                Path(SQLITE_DB_PATH), Path(DATA_DIR, "backups"), date.today()
            )
            print(f"Saved {copy}", flush=True)
        except (OSError, sqlite3.Error) as problem:
            print(f"BACKUP FAILED: {problem}", file=sys.stderr, flush=True)
            if "--daily" not in sys.argv:
                sys.exit(1)
        if "--daily" not in sys.argv:
            return
        time.sleep(seconds_until_three(datetime.now()))


if __name__ == "__main__":
    main()
