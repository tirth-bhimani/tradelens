"""Server-only journal transactions. User IDs come from the authenticated web server."""
from contextlib import contextmanager
from typing import Any
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.core.config import settings
from app.engine.charges import StatutoryChargesEngine
from app.engine.pairing import FifoPairingEngine
from app.models.fills import ParseResult, RawFillCreate


class JournalConfigurationError(RuntimeError):
    """Static operator guidance, safe to log without connection details."""


@contextmanager
def worker():
    if not settings.worker_database_url:
        raise JournalConfigurationError("Set WORKER_DATABASE_URL on analytics")
    if settings.environment == "production":
        options = psycopg.conninfo.conninfo_to_dict(settings.worker_database_url)
        if options.get("sslmode") != "verify-full" or not options.get("host"):
            raise JournalConfigurationError("WORKER_DATABASE_URL requires a hostname and sslmode=verify-full")
    with psycopg.connect(settings.worker_database_url, row_factory=dict_row,
                         connect_timeout=5, prepare_threshold=None) as db:
        db.execute("SET LOCAL ROLE tradelens_worker")
        db.execute("SET LOCAL TIME ZONE 'Asia/Kolkata'")
        db.execute("SET LOCAL statement_timeout='30s'")
        yield db


def check_journal_ready() -> None:
    """Check the real worker login, migration and write grants without reading trader data."""
    with worker() as db:
        db.execute("SELECT entry_execution, exit_execution FROM public.trades LIMIT 0")
        grants = db.execute("""
            SELECT bool_and(has_table_privilege(table_name, privilege)) AS ready
            FROM (VALUES
                ('public.imports', 'SELECT,UPDATE,DELETE'),
                ('public.raw_fills', 'SELECT,INSERT,DELETE'),
                ('public.trades', 'SELECT,INSERT,DELETE'),
                ('public.stats_snapshots', 'DELETE')
            ) AS required(table_name, privileges)
            CROSS JOIN unnest(string_to_array(privileges, ',')) AS privilege
        """).fetchone()
        if not grants["ready"]:
            raise JournalConfigurationError("Check tradelens_worker grants against the journal migration")


def lock_journal(db, uid: UUID) -> None:
    db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (str(uid),))


def rebuild(db, uid: UUID) -> int:
    rows = db.execute("""
        SELECT user_id,import_id,symbol,trade_date,fill_time,trade_type,quantity,price,order_id,trade_id
        FROM public.raw_fills WHERE user_id=%s LIMIT 100001
    """, (uid,)).fetchall()
    if len(rows) > 100000:
        raise ValueError("Journal exceeds synchronous processing limit")
    pairs = FifoPairingEngine.pair_fills([RawFillCreate(**row) for row in rows])
    trades = StatutoryChargesEngine.enrich_trades_with_charges(pairs.trades)
    previous = db.execute("""
        SELECT id,entry_execution,exit_execution,tags,notes FROM public.trades
        WHERE user_id=%s AND import_id IS NOT NULL
    """, (uid,)).fetchall()
    if any(row["entry_execution"] is None for row in previous):
        raise ValueError("Legacy paired trades need reconciliation")
    saved = {(row["entry_execution"], row["exit_execution"]): row for row in previous}
    db.execute("DELETE FROM public.trades WHERE user_id=%s AND import_id IS NOT NULL", (uid,))
    records = []
    for trade in trades:
        entry, exit_id = trade.entry_fill_ids[0], trade.exit_fill_ids[0]
        old = saved.get((entry, exit_id), {})
        records.append((old.get("id", trade.id), uid, trade.import_id, trade.symbol, trade.segment,
                        trade.instrument_type, trade.entry_time, trade.exit_time, trade.trade_duration_seconds,
                        trade.is_intraday, trade.is_short, trade.quantity, trade.entry_price, trade.exit_price,
                        trade.gross_pnl, trade.charges, trade.net_pnl, entry, exit_id,
                        old.get("tags", []), old.get("notes")))
    if records:
        with db.cursor() as cur:
            cur.executemany("""
              INSERT INTO public.trades(id,user_id,import_id,symbol,segment,instrument_type,entry_time,
                exit_time,trade_duration_seconds,is_intraday,is_short,quantity,entry_price,exit_price,
                gross_pnl,charges,net_pnl,entry_execution,exit_execution,tags,notes)
              VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """, records)
    db.execute("DELETE FROM public.stats_snapshots WHERE user_id=%s", (uid,))
    return len(records)


def commit_import(uid: UUID, batch: UUID, parsed: ParseResult | None) -> dict[str, Any]:
    with worker() as db:
        lock_journal(db, uid)
        record = db.execute("SELECT * FROM public.imports WHERE id=%s AND user_id=%s FOR UPDATE",
                            (batch, uid)).fetchone()
        if not record:
            raise ValueError("Import unavailable")
        if parsed is None:
            # A closing fill may belong to a different import than its opening lot.
            db.execute("DELETE FROM public.trades WHERE user_id=%s AND import_id=%s", (uid, batch))
            db.execute("DELETE FROM public.imports WHERE id=%s AND user_id=%s", (batch, uid))
            return {"closed": rebuild(db, uid)}
        if record["status"] == "completed":
            return record
        if len(parsed.fills) > 100000:
            raise ValueError("Import too large")
        issues = [{"row_index": e.get("row_index"), "issue_type": "CORRUPT_DATA",
                   "message": "Invalid trade row"} for e in parsed.error_report[:100]]
        values = [(batch, uid, f.trade_date, f.fill_time, f.symbol, f.trade_type, f.quantity,
                   f.price, f.order_id, f.trade_id, Jsonb(f.raw_data)) for f in parsed.fills]
        inserted = 0
        if values:
            with db.cursor() as cur:
                cur.executemany("""
                  INSERT INTO public.raw_fills(import_id,user_id,trade_date,fill_time,symbol,
                    trade_type,quantity,price,order_id,trade_id,raw_data)
                  VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                  ON CONFLICT (user_id,trade_id) DO NOTHING
                """, values)
                inserted = cur.rowcount
            if inserted < len(values):
                issues.append({"issue_type": "DUPLICATE_FILL", "message": f"{len(values)-inserted} duplicate fills skipped"})
            rebuild(db, uid)
        total = len(values) + len(parsed.error_report)
        return db.execute("""
          UPDATE public.imports SET broker=%s,status=%s,total_rows=%s,imported_rows=%s,
            skipped_rows=%s,error_report=%s WHERE id=%s AND user_id=%s RETURNING *
        """, (parsed.broker, "completed" if values else "failed", total, inserted,
              total-inserted, Jsonb(issues), batch, uid)).fetchone()
