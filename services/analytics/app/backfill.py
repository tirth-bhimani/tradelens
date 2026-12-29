"""Replay historical tradebooks during maintenance. Roll back by default."""
import argparse

from app.journal import lock_journal, rebuild, worker


def backfill(apply: bool = False) -> tuple[int, int]:
    with worker() as db:
        accounts = db.execute("SELECT DISTINCT user_id FROM public.raw_fills ORDER BY user_id").fetchall()
    closed = 0
    for account in accounts:
        with worker() as db:
            uid = account["user_id"]
            lock_journal(db, uid)
            closed += rebuild(db, uid)
            if not apply:
                db.rollback()
    return len(accounts), closed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Commit per account")
    args = parser.parse_args()
    accounts, closed = backfill(args.apply)
    print("Applied" if args.apply else "Rolled back", accounts, "accounts,", closed, "paired trades")
