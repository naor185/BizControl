"""One worker's pay summary PDF (owner, 2026-10-10): the same sums as the team's report and every shift; the
owner and the managers only. Local test database; nothing is sent."""
import os
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select

from app.models.studio import Studio
from app.models.work_session import WorkSession
from tests.conftest import register_and_login

OCTOBER = "start_date=2026-10-01T00:00:00&end_date=2026-10-31T23:59:59"


def test_a_workers_pay_summary(client, db_session):
    h = register_and_login(client, slug="pay-shop", email="owner@pay-shop.com")
    s = db_session.scalar(select(Studio).where(Studio.slug == "pay-shop"))
    w = client.post("/api/users/artists", headers=h, json={"email": "noa@pay-shop.com", "password": "secret123",
                                                           "display_name": "נועה", "role": "artist", "pay_type": "hourly",
                                                           "hourly_rate": 50}).json()
    for day, hours in ((5, 6), (7, 4)):
        start = datetime(2026, 10, day, 7, 0, tzinfo=timezone.utc)
        db_session.add(WorkSession(studio_id=s.id, user_id=w["id"], start_time=start,
                                   end_time=start.replace(hour=7 + hours), session_pay=Decimal(50 * hours)))
    db_session.commit()

    r = client.get(f"/api/staff/payroll/{w['id']}/pdf?{OCTOBER}", headers=h)
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and r.content.startswith(b"%PDF")
    if os.getenv("KEEP_PDF"):                                     # to look at it: KEEP_PDF=<path> pytest …
        open(os.environ["KEEP_PDF"], "wb").write(r.content)
    team = client.get(f"/api/staff/payroll?{OCTOBER}", headers=h).json()
    assert float(next(i for i in team["items"] if i["user_id"] == w["id"])["total_pay"]) == 500   # the same sum

    assert client.get(f"/api/staff/payroll/00000000-0000-0000-0000-000000000000/pdf?{OCTOBER}", headers=h).status_code == 404
    worker = client.post("/api/auth/login", json={"studio_slug": "pay-shop", "email": "noa@pay-shop.com",
                                                  "password": "secret123"}).json()["access_token"]
    assert client.get(f"/api/staff/payroll/{w['id']}/pdf?{OCTOBER}",
                      headers={"Authorization": f"Bearer {worker}"}).status_code == 403   # pay is the management's


def test_pay_by_percent_counts_the_till_too(client, db_session):
    """A percent worker is paid on everything they brought in — appointments and till sales, less what was given back —
    and it's the same money their goal shows, so the two can't drift apart again (the owner, 2026-12-31)."""
    from datetime import timedelta
    from app.services.worker_progress import sales_cents
    h = register_and_login(client, slug="till-pay", email="owner@till-pay.com")
    s = db_session.scalar(select(Studio).where(Studio.slug == "till-pay"))
    noa, dan = [client.post("/api/users/artists", headers=h, json={
        "email": f"{n}@till-pay.com", "password": "secret123", "display_name": n, "role": "artist",
        "pay_type": "commission", "commission_rate": 30}).json()["id"] for n in ("noa", "dan")]
    c = client.post("/api/clients", headers=h, json={"full_name": "שי", "phone": "0521113399"}).json()
    now = datetime.now(timezone.utc)
    a = client.post("/api/appointments", headers=h, json={
        "client_id": c["id"], "artist_id": noa, "title": "קעקוע", "starts_at": now.isoformat(),
        "ends_at": (now + timedelta(hours=1)).isoformat()}).json()
    paid = client.post("/api/payments", headers=h, json={"appointment_id": a["id"], "client_id": c["id"], "amount_cents": 60000,
                                                         "method": "cash", "type": "payment", "send_receipt": False})
    assert paid.status_code in (200, 201), paid.text

    def sell(who, cents):
        r = client.post("/api/pos/checkout", headers=h, json={
            "items": [{"description": "טראגוס", "quantity": 1, "unit_price_cents": cents}],
            "method": "cash", "performer_id": who, "send_receipt": False})
        assert r.status_code in (200, 201), r.text
        return r.json()

    def pay(who):
        span = {"start_date": (now - timedelta(days=1)).isoformat(), "end_date": (now + timedelta(days=1)).isoformat()}
        items = client.get("/api/staff/payroll", params=span, headers=h).json()["items"]
        got = float(next(i for i in items if i["user_id"] == who)["total_pay"])
        day = now.date()
        db_session.expire_all()
        assert got == round(sales_cents(db_session, s.id, who, day - timedelta(days=1), day + timedelta(days=2)) * 0.30 / 100, 2)
        return got

    assert pay(noa) == 180
    sell(noa, 20000)
    wrong = sell(noa, 20000)
    sell(dan, 10000)
    sell(None, 50000)                                   # nobody chosen: nobody's pay
    assert pay(noa) == 300 and pay(dan) == 30
    from app.models.pos_transaction import PosTransaction
    db_session.get(PosTransaction, wrong["id"]).status = "void"
    db_session.commit()
    assert pay(noa) == 240                              # a cancelled sale isn't paid for


def test_club_points_are_paid_for_only_when_the_business_chose_so(client, db_session):
    """Points and coupons aren't money that came in; the switch adds the points — in the calendar and at the till."""
    from datetime import timedelta
    from app.models.client import Client
    from app.models.payment import Payment
    from app.models.studio_settings import StudioSettings
    h = register_and_login(client, slug="points-pay", email="owner@points-pay.com")
    s = db_session.scalar(select(Studio).where(Studio.slug == "points-pay"))
    s.subscription_plan = "pro"                                             # the club is in the plan
    db_session.commit()
    noa = client.post("/api/users/artists", headers=h, json={
        "email": "noa@points-pay.com", "password": "secret123", "display_name": "נועה", "role": "artist",
        "pay_type": "commission", "commission_rate": 50}).json()["id"]
    c = client.post("/api/clients", headers=h, json={"full_name": "שי", "phone": "0521113388"}).json()
    row = db_session.get(Client, c["id"])
    row.is_club_member, row.loyalty_points = True, 500
    db_session.commit()
    now = datetime.now(timezone.utc)
    a = client.post("/api/appointments", headers=h, json={
        "client_id": c["id"], "artist_id": noa, "title": "קעקוע", "starts_at": now.isoformat(),
        "ends_at": (now + timedelta(hours=1)).isoformat()}).json()
    r = client.post("/api/payments", headers=h, json={"appointment_id": a["id"], "client_id": c["id"], "amount_cents": 60000,
                                                      "method": "cash", "type": "payment", "points_redeemed": 100})
    assert r.status_code in (200, 201), r.text                              # 500 in cash, 100 in points
    db_session.add(Payment(studio_id=s.id, appointment_id=a["id"], client_id=c["id"], amount_cents=4000, currency="ILS",
                           type="payment", status="paid", method="other", notes="[מערכת] קופון X — 10% הנחה"))
    db_session.commit()
    r = client.post("/api/pos/checkout", headers=h, json={
        "items": [{"description": "טראגוס", "quantity": 1, "unit_price_cents": 20000}], "client_id": c["id"], "no_points": True,
        "discount_cents": 5000, "points_redeemed": 50, "method": "cash", "performer_id": noa, "send_receipt": False})
    assert r.status_code in (200, 201), r.text                              # 150 in cash, 50 in points
    span = {"start_date": (now - timedelta(days=1)).isoformat(), "end_date": (now + timedelta(days=1)).isoformat()}

    def pay():
        d = client.get("/api/staff/payroll", params=span, headers=h).json()
        return d["commission_on_points"], float(next(i for i in d["items"] if i["user_id"] == noa)["total_pay"])
    assert pay() == (False, 325)                                            # half of 500 + 150
    assert client.post("/api/staff/payroll/points", headers=h, json={"on": True}).status_code == 200
    db_session.expire_all()
    assert db_session.get(StudioSettings, s.id).commission_on_points is True
    assert pay() == (True, 400)                                             # half of 600 + 200; the coupon never
    worker = client.post("/api/auth/login", json={"studio_slug": "points-pay", "email": "noa@points-pay.com",
                                                  "password": "secret123"}).json()["access_token"]
    assert client.post("/api/staff/payroll/points", headers={"Authorization": f"Bearer {worker}"}, json={"on": False}).status_code == 403
