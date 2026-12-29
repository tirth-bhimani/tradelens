"""Generate one report per account and week. Keep recipient selection server-side."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from uuid import UUID

from psycopg.types.json import Jsonb

from app.core.config import settings
from app.journal import worker, lock_journal
from app.reports.weekly import WeeklyReportEngine
from app.reports.email_sender import send_weekly_report_email


def process_week(uid: UUID, now: datetime) -> str:
    with worker() as db:
        lock_journal(db, uid)
        profile = db.execute("""
            SELECT p.display_name,p.timezone,p.weekly_email_enabled,u.email,u.email_confirmed_at
            FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=%s
        """, (uid,)).fetchone()
        if not profile:
            return "skipped"
        zone = ZoneInfo(profile["timezone"])
        today = now.astimezone(zone).date()
        # Use the most recent Sunday, including today. Monday retries target the same week.
        end = today - timedelta(days=(today.weekday()+1) % 7)
        start = end - timedelta(days=6)
        if db.execute("SELECT 1 FROM public.weekly_dispatch WHERE user_id=%s AND week_start=%s",
                      (uid, start)).fetchone():
            return "skipped"

        rows = db.execute("""
            SELECT * FROM public.trades WHERE user_id=%s AND import_id IS NOT NULL
            AND exit_time >= %s AND exit_time < %s ORDER BY exit_time
        """, (uid, datetime.combine(start, datetime.min.time(), zone),
              datetime.combine(end + timedelta(days=1), datetime.min.time(), zone))).fetchall()
        for row in rows:
            for key in ("entry_time", "exit_time"):
                row[key] = row[key].astimezone(zone)
        rules = db.execute("SELECT * FROM public.rules WHERE user_id=%s AND is_active", (uid,)).fetchall()
        summary = WeeklyReportEngine.compute_weekly_summary(str(uid), start, end, rows, rules)
        if not rows:
            summary.focus_item = "Zero executions recorded this week."
        payload = summary.model_dump()
        payload["user_id"] = uid
        payload["metrics"] = Jsonb({"daily_breakdown": [
            {k: float(v) if k in ("net_pnl", "gross_pnl", "total_charges") else v for k, v in d.model_dump().items()}
            for d in summary.daily_breakdown
        ]})
        db.execute("""
            INSERT INTO public.weekly_reports(user_id,week_start_date,week_end_date,total_trades,
                winning_trades,losing_trades,win_rate,gross_pnl,total_charges,net_pnl,best_day_date,
                best_day_pnl,worst_day_date,worst_day_pnl,adherence_score,rule_violations_count,
                top_behavioral_leak,top_leak_loss,focus_item,metrics_payload)
            VALUES (%(user_id)s,%(week_start_date)s,%(week_end_date)s,%(total_trades)s,%(winning_trades)s,
                %(losing_trades)s,%(win_rate)s,%(gross_pnl)s,%(total_charges)s,%(net_pnl)s,%(best_day_date)s,
                %(best_day_pnl)s,%(worst_day_date)s,%(worst_day_pnl)s,%(adherence_score)s,%(rule_violations_count)s,
                %(top_behavioral_leak)s,%(top_leak_loss)s,%(focus_item)s,%(metrics)s)
            ON CONFLICT(user_id,week_start_date) DO UPDATE SET
                (total_trades,winning_trades,losing_trades,win_rate,gross_pnl,total_charges,net_pnl,
                 best_day_date,best_day_pnl,worst_day_date,worst_day_pnl,adherence_score,rule_violations_count,
                 top_behavioral_leak,top_leak_loss,focus_item,metrics_payload,updated_at) =
                (excluded.total_trades,excluded.winning_trades,excluded.losing_trades,excluded.win_rate,
                 excluded.gross_pnl,excluded.total_charges,excluded.net_pnl,excluded.best_day_date,
                 excluded.best_day_pnl,excluded.worst_day_date,excluded.worst_day_pnl,excluded.adherence_score,
                 excluded.rule_violations_count,excluded.top_behavioral_leak,excluded.top_leak_loss,
                 excluded.focus_item,excluded.metrics_payload,now())
        """, payload)
        outcome = "skipped"
        if profile["weekly_email_enabled"] and profile["email_confirmed_at"] and profile["email"]:
            result = send_weekly_report_email(
                to_email=profile["email"], summary=summary, user_name=profile["display_name"],
                app_url=settings.next_public_app_url, delivery_key=f"weekly-{uid}-{start}",
            )
            outcome = "sent" if result["status"] == "sent" else "failed"
            if outcome == "sent":
                db.execute("INSERT INTO public.weekly_dispatch(user_id,week_start) VALUES (%s,%s)", (uid,start))
        db.execute("""
            UPDATE public.weekly_reports SET email_delivery_status=%s,
                email_sent_at=CASE WHEN %s THEN now() ELSE NULL END WHERE user_id=%s AND week_start_date=%s
        """, (outcome, outcome == "sent", uid, start))
        return outcome


def run_weekly_batch() -> dict[str, int]:
    with worker() as db:
        accounts = db.execute("SELECT id FROM public.profiles ORDER BY id").fetchall()
    counts = {"processed": len(accounts), "sent": 0, "skipped": 0, "failed": 0}
    now = datetime.now(timezone.utc)
    for account in accounts:
        try:
            counts[process_week(account["id"], now)] += 1
        except Exception:
            counts["failed"] += 1
    return counts
