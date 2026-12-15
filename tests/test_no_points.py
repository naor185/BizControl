""""בלי נקודות מועדון על התשלום הזה" (the owner, 2026-12-15: a club member pays for a course — no points on it). The
payment window, the till and a payment link (or a card charge at the till) — kept on the request, used when it's paid.
Without it, points as always."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.models.appointment import Appointment
from app.models.client import Client
from app.models.studio import Studio
from app.models.user import User
from tests.conftest import register_and_login


def _setup(client, db, slug):
    h = register_and_login(client, slug=slug, email=f"owner@{slug}.com")
    s = db.scalar(select(Studio).where(Studio.slug == slug))
    s.subscription_plan = "pro"             # the club — 5% back by default
    member = Client(studio_id=s.id, full_name="לימור", phone="0507770001", is_club_member=True)
    db.add(member)
    db.commit()
    return h, s, member


def _appointment(db, s, member):
    owner = db.scalar(select(User).where(User.studio_id == s.id, User.role == "owner"))
    start = datetime.now(timezone.utc) + timedelta(days=1)
    appt = Appointment(studio_id=s.id, client_id=member.id, artist_id=owner.id, title="קורס", starts_at=start,
                       ends_at=start + timedelta(hours=2), total_price_cents=200000)
    db.add(appt)
    db.commit()
    return appt


def _points(db, member):
    db.expire_all()
    return db.get(Client, member.id).loyalty_points


def _pay(client, h, appt, member, **extra):
    r = client.post("/api/payments", headers=h, json={"appointment_id": str(appt.id), "client_id": str(member.id),
                                                       "amount_cents": 100000, "type": "payment", "method": "cash",
                                                       "send_receipt": False, **extra})
    assert r.status_code in (200, 201), r.text


def test_the_payment_window(client, db_session):
    h, s, member = _setup(client, db_session, "np1")
    appt = _appointment(db_session, s, member)
    _pay(client, h, appt, member, no_points=True)
    assert _points(db_session, member) == 0
    _pay(client, h, appt, member)                                        # not ticked — 5% of ₪1,000
    assert _points(db_session, member) == 50


def test_the_till(client, db_session):
    h, s, member = _setup(client, db_session, "np2")
    sale = {"items": [{"description": "קורס", "quantity": 1, "unit_price_cents": 100000}], "method": "cash",
            "client_id": str(member.id), "send_receipt": False}
    r = client.post("/api/pos/checkout", headers=h, json={**sale, "no_points": True})
    assert r.status_code == 200, r.text
    assert r.json()["points_earned"] == 0 and _points(db_session, member) == 0
    r = client.post("/api/pos/checkout", headers=h, json=sale)
    assert r.status_code == 200 and _points(db_session, member) == 50


def test_a_payment_link_keeps_it_until_paid(client, db_session):
    h, s, member = _setup(client, db_session, "np3")
    appt = _appointment(db_session, s, member)
    r = client.post("/api/payment-requests", headers=h, json={"client_id": str(member.id), "appointment_id": str(appt.id),
                                                              "amount_cents": 100000, "no_points": True})
    assert r.status_code == 201, r.text
    r = client.post(f"/api/payment-requests/{r.json()['id']}/approve", headers=h, json={"method": "bit", "send_receipt": False})
    assert r.status_code == 200, r.text
    assert _points(db_session, member) == 0
