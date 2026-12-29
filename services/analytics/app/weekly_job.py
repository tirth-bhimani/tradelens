"""Run directly inside the analytics environment from a trusted scheduler."""
from app.reports.dispatch import run_weekly_batch

if __name__ == "__main__":
    counts = run_weekly_batch()
    print(counts)
    raise SystemExit(1 if counts["failed"] else 0)
