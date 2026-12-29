"""Use only a disposable migrated database with the Supabase auth fixture."""
import os
from datetime import datetime, timezone
from uuid import uuid4

import psycopg
import pytest

from app.backfill import backfill
from app.core.config import settings
from app.journal import commit_import
from app.parsers import parse_tradebook_csv
from app.reports import dispatch


@pytest.fixture
def journal(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires disposable database")
    monkeypatch.setattr(settings, "worker_database_url", url)
    uid = uuid4()
    batches = [uuid4() for _ in range(3)]
    with psycopg.connect(url) as db:
        db.execute("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (%s,%s,now())",
                   (uid, f"{uid}@example.invalid"))
        for batch in batches:
            db.execute("INSERT INTO imports(id,user_id,broker,file_name) VALUES (%s,%s,'ZERODHA','test.csv')",
                       (batch, uid))
    try:
        yield url, uid, batches
    finally:
        with psycopg.connect(url) as db:
            db.execute("DELETE FROM public.profiles WHERE id=%s", (uid,))
            db.execute("DELETE FROM auth.users WHERE id=%s", (uid,))


def pair(uid, batches):
    for i, side in enumerate(("buy", "sell", "sell")):
        csv = ("symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time\n"
               f"RELIANCE,INE002A01018,2024-03-01,NSE,EQ,EQ,{side},false,10,{2450 if not i else 2460},TRD{side},ORD{side},2024-03-01T{10+i}:20:15")
        parsed = parse_tradebook_csv(csv_content=csv, import_id=batches[i], user_id=uid)
        assert parsed.fills
        result = commit_import(uid, batches[i], parsed)
        assert result["imported_rows"] == int(i < 2)


def test_replay(journal):
    url, uid, batches = journal
    pair(uid, batches)
    assert backfill()[1] >= 1
    with pytest.raises(ValueError):
        commit_import(uuid4(), batches[0], None)
    with psycopg.connect(url) as db:
        rows = db.execute("SELECT gross_pnl,net_pnl FROM trades WHERE user_id=%s", (uid,)).fetchall()
        assert len(rows) == 1 and rows[0][0] == 100 and rows[0][1] < 100
    assert commit_import(uid, batches[0], None)["closed"] == 0


def test_dispatch(journal, monkeypatch):
    url, uid, batches = journal
    pair(uid, batches)
    now = datetime(2024, 3, 3, 12, tzinfo=timezone.utc)
    calls = []

    def deliver(**kwargs):
        calls.append(kwargs["delivery_key"])
        assert kwargs["summary"].total_trades == 1
        return {"status": "failed" if len(calls) == 1 else "sent"}

    monkeypatch.setattr(dispatch, "send_weekly_report_email", deliver)
    assert dispatch.process_week(uid, now) == "skipped"
    with psycopg.connect(url) as db:
        db.execute("UPDATE profiles SET weekly_email_enabled=true WHERE id=%s", (uid,))
        db.execute("UPDATE auth.users SET email_confirmed_at=NULL WHERE id=%s", (uid,))
    assert dispatch.process_week(uid, now) == "skipped"
    assert not calls
    with psycopg.connect(url) as db:
        db.execute("UPDATE auth.users SET email_confirmed_at=now() WHERE id=%s", (uid,))
    assert dispatch.process_week(uid, now) == "failed"
    assert dispatch.process_week(uid, now) == "sent"
    assert dispatch.process_week(uid, now) == "skipped"
    assert len(calls) == 2 and calls[0] == calls[1]
