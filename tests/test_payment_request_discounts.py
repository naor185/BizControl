"""Club points and a coupon on a link to pay (the owner, 2026-12-21: "why can't I send the link?" — the window had
points and a coupon on). The link asks for what is left after them; nothing comes off until it's paid; then the points
come off and the coupon's use is recorded, as the link promised — even if the coupon was stopped since. A credit note
gives them back as with any payment. Local test database; the senders are fakes — nothing is sent."""
from sqlalchemy import select

from app.models.client import Client
from app.models.client_points_ledger import ClientPointsLedger
from app.models.coupon import CouponUse
from app.models.message_job import MessageJob
from app.models.payment import Payment
from app.models.pos_transaction import PosTransaction
from tests.test_coupons import _appointment, _business, _coupon


def _member(db, s, points=100, phone="0500000088"):
    c = Client(studio_id=s.id, full_name="יעל לוי", phone=phone, is_club_member=True, loyalty_points=points)
    db.add(c)
    db.commit()
    return c


def _points(db, c) -> int:
    db.expire_all()
    return db.get(Client, c.id).loyalty_points


def test_an_appointment_link_takes_the_points_and_the_coupon_only_when_paid(client, db_session):
    h, s = _business(client, db_session, "link-codes")
    _coupon(client, h)                                                  # SUMMER10 — 10%
    c = _member(db_session, s)
    a = _appointment(db_session, s, c)

    # ₪1,000 less 10% (₪100) less 50 points (₪50) = ₪850
    r = client.post("/api/payment-requests", headers=h, json={
        "client_id": str(c.id), "appointment_id": str(a.id), "amount_cents": 100000,
        "points_redeemed": 50, "coupon_code": "summer10"})
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    assert r.json()["amount_cents"] == 85000
    job = db_session.scalar(select(MessageJob).where(MessageJob.reminder_type == "payment_request"))
    assert "₪850" in job.body and "אחרי הנחה של ₪150" in job.body

    # nothing came off yet
    assert _points(db_session, c) == 100
    assert db_session.scalar(select(CouponUse)) is None

    page = client.get(f"/api/public/payment-request/{rid}").json()
    assert page["amount_cents"] == 85000 and page["base_cents"] == 100000 and page["points_cents"] == 5000
    assert page["coupon"] == {"code": "SUMMER10", "percent": 10, "discount_cents": 10000}
    [row] = client.get("/api/payment-requests", headers=h).json()
    assert (row["coupon_code"], row["points_redeemed"]) == ("SUMMER10", 50)

    ok = client.post(f"/api/payment-requests/{rid}/approve", headers=h, json={"method": "bit", "send_receipt": False})
    assert ok.status_code == 200, ok.text
    db_session.expire_all()
    pays = db_session.scalars(select(Payment).where(Payment.appointment_id == a.id)).all()
    [money] = [p for p in pays if p.method == "bit"]
    assert money.amount_cents == 85000                                  # what the client paid
    system = sorted(p.amount_cents for p in pays if (p.notes or "").startswith("[מערכת]"))
    assert system == [5000, 10000]                                      # the points and the coupon close the bill
    use = db_session.scalar(select(CouponUse))
    assert (use.code, use.before_cents, use.discount_cents, use.payment_id) == ("SUMMER10", 100000, 10000, money.id)
    taken = db_session.scalar(select(ClientPointsLedger).where(ClientPointsLedger.client_id == c.id,
                                                               ClientPointsLedger.delta_points < 0))
    assert (taken.delta_points, taken.payment_id) == (-50, money.id)

    # a credit note on it gives the points and the coupon back, as with any payment
    credit = client.post(f"/api/payments/{money.id}/credit", headers=h)
    assert credit.status_code == 200, credit.text
    assert credit.json()["undone"]["points_given"] == 50 and credit.json()["undone"]["coupon"] is True


def test_a_till_link_takes_them_with_the_sale(client, db_session):
    h, s = _business(client, db_session, "link-codes-till")
    _coupon(client, h)
    c = _member(db_session, s, points=40, phone="0500000089")
    # 2 × ₪60 = ₪120; the till's discount holds the coupon's 10% (₪12); 20 points (₪20) → ₪88
    r = client.post("/api/payment-requests", headers=h, json={
        "client_id": str(c.id), "items": [{"description": "עגיל", "quantity": 2, "unit_price_cents": 6000}],
        "discount_cents": 1200, "points_redeemed": 20, "coupon_code": "SUMMER10"})
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    assert r.json()["amount_cents"] == 8800
    page = client.get(f"/api/public/payment-request/{rid}").json()
    assert page["discount_cents"] == 0 and page["coupon"]["discount_cents"] == 1200 and page["points_cents"] == 2000
    assert _points(db_session, c) == 40

    ok = client.post(f"/api/payment-requests/{rid}/approve", headers=h, json={"method": "cash", "send_receipt": False})
    assert ok.status_code == 200, ok.text
    txn = db_session.scalar(select(PosTransaction).where(PosTransaction.idempotency_key == f"preq-{rid}"))
    assert (txn.total_cents, txn.discount_cents) == (8800, 3200)
    use = db_session.scalar(select(CouponUse))
    assert (use.pos_transaction_id, use.discount_cents) == (txn.id, 1200)
    taken = db_session.scalar(select(ClientPointsLedger).where(ClientPointsLedger.pos_transaction_id == txn.id,
                                                               ClientPointsLedger.delta_points < 0))
    assert taken.delta_points == -20


def test_checked_when_sent_and_honoured_when_paid(client, db_session):
    h, s = _business(client, db_session, "link-codes-rules")
    made = _coupon(client, h, max_uses=1)
    _coupon(client, h, code="BIG20", discount_percent=20, min_amount_cents=200000)
    c = _member(db_session, s, points=30, phone="0500000090")
    a = _appointment(db_session, s, c)
    send = lambda **b: client.post("/api/payment-requests", headers=h, json={   # noqa: E731
        "client_id": str(c.id), "appointment_id": str(a.id), "amount_cents": 100000, **b})

    assert send(points_redeemed=31).status_code == 400                  # more than the client has
    assert send(coupon_code="NOPE99").status_code == 400                # no such coupon
    assert send(coupon_code="BIG20").status_code == 400                 # works from ₪2,000 up
    assert client.post("/api/payment-requests", headers=h, json={      # nothing left to pay
        "client_id": str(c.id), "appointment_id": str(a.id), "amount_cents": 3000, "points_redeemed": 30}).status_code == 400

    # sent with the coupon and the points — then the coupon is stopped and the client spends points elsewhere
    rid = send(coupon_code="SUMMER10", points_redeemed=30).json()["id"]
    assert client.patch(f"/api/coupons/{made['id']}", headers=h, json={"is_active": False}).status_code == 200
    db_session.get(Client, c.id).loyalty_points = 10
    db_session.commit()
    ok = client.post(f"/api/payment-requests/{rid}/approve", headers=h, json={"method": "cash", "send_receipt": False})
    assert ok.status_code == 200, ok.text                               # a paid link is never refused
    db_session.expire_all()
    assert db_session.scalar(select(CouponUse)).discount_cents == 10000  # as the link promised
    assert _points(db_session, c) >= 0
    [money] = db_session.scalars(select(Payment).where(Payment.appointment_id == a.id, Payment.method == "cash")).all()
    assert money.amount_cents == 100000 - 10000 - 3000                  # what the client paid

    # a canceled link takes nothing
    c2 = _member(db_session, s, points=50, phone="0500000091")
    a2 = _appointment(db_session, s, c2)
    rid2 = client.post("/api/payment-requests", headers=h, json={
        "client_id": str(c2.id), "appointment_id": str(a2.id), "amount_cents": 50000, "points_redeemed": 50}).json()["id"]
    assert client.post(f"/api/payment-requests/{rid2}/cancel", headers=h).status_code == 200
    assert _points(db_session, c2) == 50
