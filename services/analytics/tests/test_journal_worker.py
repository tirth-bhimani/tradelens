"""Use only a disposable migrated database with the Supabase auth fixture."""
import os
from datetime import UTC, datetime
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


def test_journal_offline_without_worker(client, caplog):
    identity = {"user_id": str(uuid4()), "import_id": str(uuid4())}
    csv = {"file_name": "private.csv", "content": "date,symbol,type,qty,price\n2024-03-01,TCS,BUY,1,10"}
    for path, payload in (("ready", {}), ("commit", {**identity, **csv}), ("remove", identity)):
        result = client.post("/api/v1/trades/" + path, json=payload)
        assert result.status_code == 503
        assert result.json() == {"detail": "Journal unavailable"}
    assert "WORKER_DATABASE_URL" in caplog.text
    assert "private.csv" not in caplog.text
    assert identity["user_id"] not in caplog.text


def test_journal_requires_verified_tls_in_production(client, monkeypatch, caplog):
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "worker_database_url", "postgresql://worker:private@localhost/db?sslmode=require")
    response = client.post("/api/v1/trades/ready")
    assert response.status_code == 503
    assert "verify-full" in caplog.text
    assert "private" not in caplog.text + response.text


def test_import_and_delete_through_api(journal, client):
    url, uid, batches = journal
    identity = {"user_id": str(uid), "import_id": str(batches[0])}
    assert client.post("/api/v1/trades/ready").json() == {"ready": True}
    result = client.post("/api/v1/trades/commit", json={
        **identity, "file_name": "pair.csv",
        "content": ("Date,Time,Symbol,Buy/Sell,Qty,Price\n"
                    "2026-10-14,09:30,TCS,BUY,1,100\n"
                    "2026-10-14,10:30,TCS,SELL,1,105\n"),
    })
    assert result.status_code == 200
    assert result.json()["imported_rows"] == 2
    with psycopg.connect(url) as db:
        assert db.execute("SELECT gross_pnl FROM trades WHERE user_id=%s", (uid,)).fetchall() == [(5,)]
        removed = client.post("/api/v1/trades/remove", json=identity)
        assert removed.json() == {"closed": 0}
        assert db.execute("SELECT id FROM trades WHERE user_id=%s", (uid,)).fetchall() == []
        assert db.execute("SELECT id FROM raw_fills WHERE user_id=%s", (uid,)).fetchall() == []
        remaining = db.execute("SELECT id FROM imports WHERE user_id=%s", (uid,)).fetchall()
        assert {row[0] for row in remaining} == set(batches[1:])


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
    now = datetime(2024, 3, 3, 12, tzinfo=UTC)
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
