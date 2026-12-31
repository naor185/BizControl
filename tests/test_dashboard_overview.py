"""לוח בקרה's overview (the owner's mockup, 2026-12-18) — every figure from the business's own data: the month's money so
far against the same days of last month (refunds taken off, paying with club points left out, till sales in), the last
30 days by day, today's appointments against yesterday's, the leads of the last 7 days against the 7 before, the
greeting's first name and the BizFind cover. Another business's data never mixes in; a worker can't read it."""
from datetime import datetime, timedelta

import pytz
from sqlalchemy import select

from app.models.appointment import Appointment
from app.models.client import Client
from app.models.lead import Lead
from app.models.payment import Payment
from app.models.pos_transaction import PosTransaction
from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from app.models.user import User
from tests.conftest import register_and_login

TZ = pytz.timezone("Asia/Jerusalem")


def _studio(client, db, slug):
    h = register_and_login(client, slug=slug, email=f"owner@{slug}.com")
    s = db.scalar(select(Studio).where(Studio.slug == slug))
    owner = db.scalar(select(User).where(User.studio_id == s.id, User.role == "owner"))
    c = Client(studio_id=s.id, full_name="דנה לוי", phone="0501110000")
    db.add(c)
    db.commit()
    return h, s, owner, c


def test_the_overview_is_the_business_own_numbers(client, db_session):
    h, s, owner, c = _studio(client, db_session, "ov1")
    _, other, other_owner, other_client = _studio(client, db_session, "ov2")
    owner.display_name = "נאור כהן"
    db_session.get(StudioSettings, s.id).marketplace_cover_url = "/uploads/cover.jpg"

    now = datetime.now(TZ)
    midnight = TZ.localize(datetime(now.year, now.month, now.day))
    month_start = TZ.localize(datetime(now.year, now.month, 1))
    prev_start = TZ.localize(datetime((month_start - timedelta(days=1)).year, (month_start - timedelta(days=1)).month, 1))
    in_last_month = prev_start + (now - month_start) / 2          # inside the same stretch of last month

    appt = dict(studio_id=s.id, client_id=c.id, artist_id=owner.id, title="קעקוע")
    t1, t2 = midnight + timedelta(minutes=1), midnight + timedelta(minutes=2)
    first = Appointment(**appt, starts_at=t1, ends_at=t1 + timedelta(hours=1), status="scheduled", deposit_amount_cents=20_000)
    elsewhere = Appointment(studio_id=other.id, client_id=other_client.id, artist_id=other_owner.id, title="x",
                            starts_at=t1, ends_at=t1 + timedelta(hours=1), status="canceled")
    db_session.add_all([first, elsewhere])
    db_session.flush()
    db_session.add_all([
        Appointment(**appt, starts_at=t2, ends_at=t2 + timedelta(hours=1), status="done"),
        Appointment(**appt, starts_at=t2, ends_at=t2 + timedelta(hours=1), status="canceled"),       # not counted
        Appointment(**appt, starts_at=midnight - timedelta(hours=2), ends_at=midnight - timedelta(hours=1), status="done"),
    ])
    pay = dict(studio_id=s.id, client_id=c.id, appointment_id=first.id, type="payment", status="paid", method="cash")
    db_session.add_all([
        Payment(**pay, amount_cents=30_000),                                              # today ₪300
        Payment(**{**pay, "type": "refund"}, amount_cents=5_000),                         # a credit note's refund −₪50
        Payment(**pay, amount_cents=7_000, notes="[מערכת] הלקוח מימש 70 ש״ח באמצעות נקודות מועדון"),  # not money
        PosTransaction(studio_id=s.id, client_id=c.id, total_cents=10_000, method="cash", status="paid"),   # till ₪100
        Payment(**pay, amount_cents=10_000, created_at=in_last_month),                    # last month ₪100
        Payment(studio_id=other.id, client_id=other_client.id, appointment_id=elsewhere.id, type="payment", status="paid", method="cash",
                amount_cents=99_900),                                                      # another business
    ])
    db_session.add_all([Lead(studio_id=s.id, name=f"ליד {i}", source="whatsapp") for i in range(3)]
                       + [Lead(studio_id=s.id, name="ישן", source="bizfind", created_at=now - timedelta(days=10)),
                          Lead(studio_id=other.id, name="של אחר", source="manual")])
    db_session.commit()

    r = client.get("/api/dashboard/overview", headers=h)
    assert r.status_code == 200, r.text
    o = r.json()
    assert o["first_name"] == "נאור" and o["cover_url"] == "/uploads/cover.jpg"

    assert o["revenue"]["month_cents"] == 35_000                      # 300 − 50 + 100 (no points, no other business)
    assert o["revenue"]["month_change_pct"] == 250                    # against ₪100 the same days last month
    # what was paid with points is beside the money, never in it (the owner, 2026-12-31)
    assert o["club_month"] == {"points_cents": 7_000, "with_points_cents": 42_000}
    days = o["revenue"]["days"]
    assert len(days) == 30 and days[-1]["date"] == now.date().isoformat() and days[-1]["cents"] == 35_000
    assert o["revenue"]["last_30_cents"] == sum(d["cents"] for d in days)

    today = o["appointments"]
    assert today["today_count"] == 2 and [a["status"] for a in today["today"]] == ["scheduled", "done"]
    assert today["today"][0]["deposit_pending"] is True and today["today"][0]["client_name"] == "דנה לוי"
    assert today["today_change_pct"] == 100                           # 2 against 1 yesterday

    leads = o["leads"]
    assert leads["last_7"] == 3 and leads["last_7_change_pct"] == 200
    assert len(leads["recent"]) == 4 and all(l["name"] != "של אחר" for l in leads["recent"])


def test_nothing_to_compare_with_is_said_so_not_made_up(client, db_session):
    h, *_ = _studio(client, db_session, "ov3")
    o = client.get("/api/dashboard/overview", headers=h).json()
    assert o["revenue"]["month_change_pct"] is None and o["revenue"]["last_30_change_pct"] is None
    assert o["appointments"]["today_change_pct"] is None and o["leads"]["last_7_change_pct"] is None
    assert o["club_month"] is None                                    # no club in the plan, no points used
    assert o["revenue"]["month_cents"] == 0 and o["appointments"]["today"] == [] and o["leads"]["recent"] == []


def test_a_worker_cant_read_it(client, db_session):
    h, *_ = _studio(client, db_session, "ov4")
    r = client.post("/api/users/artists", headers=h, json={"email": "w@ov4.com", "password": "secret123",
                                                            "display_name": "w", "role": "artist"})
    assert r.status_code == 201, r.text
    t = client.post("/api/auth/login-by-email", json={"email": "w@ov4.com", "password": "secret123"}).json()["access_token"]
    assert client.get("/api/dashboard/overview", headers={"Authorization": f"Bearer {t}"}).status_code == 403


def test_the_month_starts_on_its_first_day_last_month_never_counted(client, db_session):
    """The owner (2026-12-18): "on the 18th — 1 to 18 December, nothing of November". A payment a minute before the
    month began (in the business's time) is out of the month and of its days; one a minute after is in; the chart's
    month runs from the 1st to today, and its days add up to the month's figure."""
    h, s, owner, c = _studio(client, db_session, "ov5")
    now = datetime.now(TZ)
    month_start = TZ.localize(datetime(now.year, now.month, 1))
    a = Appointment(studio_id=s.id, client_id=c.id, artist_id=owner.id, title="x", status="done",
                    starts_at=month_start - timedelta(days=2), ends_at=month_start - timedelta(days=2) + timedelta(hours=1))
    db_session.add(a)
    db_session.flush()
    pay = dict(studio_id=s.id, client_id=c.id, appointment_id=a.id, type="payment", status="paid", method="cash")
    db_session.add_all([Payment(**pay, amount_cents=40_000, created_at=month_start - timedelta(minutes=1)),   # last month
                        Payment(**pay, amount_cents=12_000, created_at=month_start + timedelta(minutes=1))])  # this month
    db_session.commit()
    o = client.get("/api/dashboard/overview", headers=h).json()["revenue"]
    assert o["month_cents"] == 12_000
    md = o["month_days"]
    assert len(md) == now.day and md[0]["date"] == month_start.date().isoformat() and md[-1]["date"] == now.date().isoformat()
    assert sum(d["cents"] for d in md) == o["month_cents"]
    # the last 30 days are their own stretch — last month's payment is in them when it falls inside
    in_30 = (now.date() - (month_start - timedelta(minutes=1)).date()).days < 30
    # (on the 31st the 30 days start on the 2nd, so this month's payment on the 1st is out of them)
    assert o["last_30_cents"] == (40_000 if in_30 else 0) + (12_000 if now.day <= 30 else 0)


def test_points_used_at_the_till_and_what_was_cancelled(client, db_session):
    """Points paid at the till count too; a cancelled sale's or payment's points, last month's and another's don't."""
    from app.models.client_points_ledger import ClientPointsLedger
    h, s, owner, c = _studio(client, db_session, "ov6")
    now = datetime.now(TZ)
    before = TZ.localize(datetime(now.year, now.month, 1)) - timedelta(minutes=5)

    def sale(points, status="paid", at=None):
        t = PosTransaction(studio_id=s.id, client_id=c.id, total_cents=10_000, discount_cents=points * 100, method="cash",
                           status=status, **({"created_at": at} if at else {}))
        db_session.add(t)
        db_session.flush()
        db_session.add(ClientPointsLedger(studio_id=s.id, client_id=c.id, pos_transaction_id=t.id, delta_points=-points, reason="מימוש נקודות בקופה"))
        db_session.add(ClientPointsLedger(studio_id=s.id, client_id=c.id, pos_transaction_id=t.id, delta_points=5, reason="רכישה בקופה"))
    sale(50)
    sale(30, status="void")
    sale(20, at=before)
    a = Appointment(studio_id=s.id, client_id=c.id, artist_id=owner.id, title="x", status="done", starts_at=now, ends_at=now)
    db_session.add(a)
    db_session.flush()
    points = dict(studio_id=s.id, client_id=c.id, appointment_id=a.id, type="payment", method="other", amount_cents=4_000)
    db_session.add_all([Payment(**points, status="paid", notes="[מערכת] הלקוח מימש 40 ש״ח באמצעות נקודות מועדון"),
                        Payment(**points, status="void", notes="[מערכת] הלקוח מימש 40 ש״ח באמצעות נקודות מועדון"),
                        Payment(**points, status="paid", notes="[מערכת] קופון X — 10% הנחה")])          # a coupon isn't points
    db_session.commit()
    o = client.get("/api/dashboard/overview", headers=h).json()
    assert o["revenue"]["month_cents"] == 10_000
    assert o["club_month"] == {"points_cents": 9_000, "with_points_cents": 19_000}
