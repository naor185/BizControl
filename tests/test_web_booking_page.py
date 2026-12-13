"""The business's own booking page (biz-control.com/book/<slug>, POST /api/book/<slug>/book): it failed on every
booking — the appointment was built with fields it doesn't have (found 2026-12-13). Now it books; without a chosen
artist, or with another business's, the appointment goes to the owner's calendar. Local test database; the
confirmation only queues."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.models.appointment import Appointment
from app.models.service import Service
from app.models.studio_settings import StudioSettings
from tests.test_coupons import _business


def _ready(client, db, slug):
    h, s = _business(client, db, slug=slug)
    settings = db.get(StudioSettings, s.id) or StudioSettings(studio_id=s.id)
    settings.self_booking_enabled = True
    db.add(settings)
    svc = Service(studio_id=s.id, name="קעקוע קטן", duration_minutes=60, price_cents=40000, is_bookable_online=True)
    db.add(svc)
    db.commit()
    return h, s, svc


def _book(client, slug, svc, start, **extra):
    return client.post(f"/api/book/{slug}/book", json={
        "service_id": str(svc.id), "starts_at": start.isoformat(), "ends_at": (start + timedelta(hours=1)).isoformat(),
        "client_name": "רותם לוי", "client_phone": "0501234567", **extra})


def test_the_booking_page_books_into_the_owners_calendar(client, db_session):
    h, s, svc = _ready(client, db_session, "web-book")
    me = client.get("/api/auth/me", headers=h).json()
    start = (datetime.now(timezone.utc) + timedelta(days=5)).replace(minute=0, second=0, microsecond=0)

    r = _book(client, "web-book", svc, start)
    assert r.status_code == 200, r.text
    appt = db_session.get(Appointment, r.json()["appointment_id"])
    assert (str(appt.artist_id), appt.created_via, appt.title) == (me["id"], "online", "קעקוע קטן")

    other, other_s, _ = _ready(client, db_session, "web-book-other")
    stranger_id = client.get("/api/auth/me", headers=other).json()["id"]
    r2 = _book(client, "web-book", svc, start + timedelta(days=1), artist_id=stranger_id)
    assert r2.status_code == 200, r2.text
    assert str(db_session.get(Appointment, r2.json()["appointment_id"]).artist_id) == me["id"]   # never another business's
    assert db_session.scalar(select(Appointment).where(Appointment.studio_id == other_s.id)) is None
