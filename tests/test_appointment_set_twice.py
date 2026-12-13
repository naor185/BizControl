"""The same appointment set twice (the owner, 2026-12-13: one client got two appointments 4 minutes apart, and two
messages): the same client at the very same hour again is refused; every new appointment keeps who set it, shown on
it and in the business's activity log. Local test database; the confirmation messages only queue, nothing is sent."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from app.models.message_job import MessageJob
from tests.test_coupons import _business, _client


def _body(c, owner_id, start):
    return {"title": "קעקוע", "client_id": str(c.id), "artist_id": owner_id, "status": "scheduled",
            "starts_at": start.isoformat(), "ends_at": (start + timedelta(hours=2)).isoformat()}


def test_the_same_client_at_the_same_hour_is_set_once_and_who_set_it_is_kept(client, db_session):
    h, s = _business(client, db_session, slug="set-twice")
    me = client.get("/api/auth/me", headers=h).json()
    c = _client(db_session, s)
    start = (datetime.now(timezone.utc) + timedelta(days=10)).replace(minute=0, second=0, microsecond=0)

    first = client.post("/api/appointments", headers=h, json=_body(c, me["id"], start))
    assert first.status_code == 201, first.text
    assert first.json()["created_via"] == "calendar" and first.json()["created_by_name"]

    again = client.post("/api/appointments", headers=h, json=_body(c, me["id"], start))
    assert again.status_code == 409 and "פעמיים" in again.json()["detail"]
    assert db_session.scalar(select(func.count()).select_from(MessageJob).where(MessageJob.client_id == c.id)) == 1

    other_day = client.post("/api/appointments", headers=h, json=_body(c, me["id"], start + timedelta(days=31)))
    assert other_day.status_code == 201                       # another appointment of the same client is allowed

    shown = client.get(f"/api/appointments/{first.json()['id']}", headers=h).json()
    assert shown["created_by_name"] == first.json()["created_by_name"]
    log = client.get("/api/activity", headers=h).json()["items"]
    assert sum("קביעת תור" in (i.get("text") or "") for i in log) == 2
