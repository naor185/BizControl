"""The owner's December message (2026-12-01): a coupon that works only from a lowest price ("20% on tattoos over
1,000 ₪"), a coupon code in a broadcast offered at the till to the clients it went to, the broadcast's club-points
field and the business's saved broadcast texts. Local test database; nothing is sent (the broadcast only queues)."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.models.broadcast import Broadcast
from app.models.coupon import CouponOffer
from app.models.message_job import MessageJob
from app.services.broadcast_send import send_due
from tests.test_coupons import _appointment, _business, _client, _coupon, _pay


def test_a_coupon_with_a_lowest_price_works_only_from_it(client, db_session):
    h, s = _business(client, db_session, slug="cpn-floor")
    made = _coupon(client, h, code="DEC26", discount_percent=20, min_amount_cents=100000)
    c = _client(db_session, s)
    a = _appointment(db_session, s, c)

    v = client.get("/api/coupons/validate?code=DEC26", headers=h).json()
    assert v["min_amount_cents"] == 100000 and "1,000" in v["message"]

    low = _pay(client, h, a, c, amount=90000, coupon_code="DEC26")
    assert low.status_code >= 400 and "1,000" in low.json()["detail"]
    ok = _pay(client, h, a, c, amount=150000, coupon_code="DEC26")
    assert ok.status_code < 300, ok.text
    assert ok.json()["amount_cents"] == 120000

    sale = client.post("/api/pos/checkout", headers=h, json={
        "items": [{"description": "פירסינג", "quantity": 1, "unit_price_cents": 20000}], "method": "cash",
        "discount_cents": 4000, "coupon_code": "DEC26", "send_receipt": False})
    assert sale.status_code == 400 and "1,000" in sale.json()["detail"]

    client.patch(f"/api/coupons/{made['id']}", headers=h, json={"min_amount_cents": 0})     # 0 — any price
    assert client.get("/api/coupons", headers=h).json()["coupons"][0]["min_amount_cents"] is None


def test_a_coupon_in_a_broadcast_is_offered_to_its_clients_and_the_points_are_filled(client, db_session):
    h, s = _business(client, db_session, slug="cpn-offer")
    _coupon(client, h, code="DEC26", discount_percent=20, min_amount_cents=100000, once_per_client=True)
    member = _client(db_session, s, 1)
    other = _client(db_session, s, 2)
    member.is_club_member, member.marketing_consent, member.loyalty_points = True, True, 1234
    other.marketing_consent = True
    db_session.add(Broadcast(studio_id=s.id, title="דצמבר", audience="club", status="scheduled",
                             body="היי {client_name}! יתרת הנקודות: {points_balance}. הקוד שלכם: dec26.",
                             scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=1)))
    db_session.commit()

    assert send_due(db_session) == 1
    job = db_session.scalar(select(MessageJob).where(MessageJob.client_id == member.id))
    assert "היי לקוחה 1!" in job.body and "1,234" in job.body and "להסרה מרשימת התפוצה" in job.body
    assert db_session.scalar(select(MessageJob).where(MessageJob.client_id == other.id)) is None       # not in the club
    assert [o.client_id for o in db_session.scalars(select(CouponOffer)).all()] == [member.id]

    offered = client.get(f"/api/coupons/for-client/{member.id}", headers=h).json()["coupons"]
    assert [(o["code"], o["discount_percent"], o["min_amount_cents"]) for o in offered] == [("DEC26", 20, 100000)]
    assert client.get(f"/api/coupons/for-client/{other.id}", headers=h).json()["coupons"] == []

    a = _appointment(db_session, s, member)
    assert _pay(client, h, a, member, amount=150000, coupon_code="DEC26").status_code < 300
    assert client.get(f"/api/coupons/for-client/{member.id}", headers=h).json()["coupons"] == []        # once per client — used


def test_the_business_keeps_its_broadcast_texts(client, db_session):
    h, _ = _business(client, db_session, slug="cpn-texts")
    assert client.get("/api/broadcasts/templates", headers=h).json() == {"templates": []}
    saved = client.post("/api/broadcasts/templates", headers=h, json={"name": "דצמבר", "body": "היי {client_name}"}).json()["saved"]
    client.post("/api/broadcasts/templates", headers=h, json={"id": saved["id"], "name": "דצמבר 2026", "body": "היי {client_name}!"})
    texts = client.get("/api/broadcasts/templates", headers=h).json()["templates"]
    assert [(t["name"], t["body"]) for t in texts] == [("דצמבר 2026", "היי {client_name}!")]
    assert client.delete(f"/api/broadcasts/templates/{saved['id']}", headers=h).json() == {"templates": []}


def test_a_broadcast_goes_out_slowly_never_in_a_burst(client, db_session):
    """WhatsApp restricted a number after 150 messages in two minutes (2026-12-02) — each next one 12 to 25 s later."""
    h, s = _business(client, db_session, slug="cpn-pace")
    for n in range(1, 6):
        c = _client(db_session, s, n)
        c.marketing_consent = True
    db_session.add(Broadcast(studio_id=s.id, title="קצב", audience="all", status="scheduled", body="היי {client_name}",
                             scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=1)))
    db_session.commit()
    send_due(db_session)
    times = sorted(j.scheduled_at for j in db_session.scalars(select(MessageJob)).all())
    gaps = [(b - a).total_seconds() for a, b in zip(times, times[1:])]
    assert len(times) == 5 and all(12 <= g <= 25 for g in gaps), gaps
