from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from app.models.module import PlanModule
from app.models.subscription import Subscription
from app.models.studio import Studio
from app.middleware.plan_enforcement import invalidate_studio_cache
from app.services import payme
from tests.conftest import register_and_login

def test_pos_open_all_management_plans_without_payme(client, db_session, monkeypatch):
    def never(*a, **kw):
        raise AssertionError("No clearing provider must be called")
    monkeypatch.setattr(payme, "_post", never)
    h = register_and_login(client, "pos-separate", "pos-separate@example.com")
    studio = db_session.scalar(select(Studio).where(Studio.slug == "pos-separate"))
    sub = db_session.scalar(select(Subscription).where(Subscription.studio_id == studio.id))
    for key in ("trial", "starter", "pro", "enterprise"):
        studio.subscription_plan = key
        studio.plan_expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        sub.plan_id = key
        sub.status = "trial" if key == "trial" else "active"
        sub.current_period_end = studio.plan_expires_at
        sub.trial_ends_at = studio.plan_expires_at if key == "trial" else None
        db_session.commit()
        invalidate_studio_cache(str(studio.id))
        assert db_session.get(PlanModule, (key, "pos")) is not None
        assert client.get("/api/payment-requests/card", headers=h).json()["card"] is False
        cart = [{"description":"Service", "quantity":1, "unit_price_cents":15000}]
        # Cash and credit already paid via external terminal are ordinary POS records.
        for method in ("cash", "credit"):
            r = client.post("/api/pos/checkout", headers=h, json={"items":cart,"method":method,"send_receipt":False})
            assert r.status_code == 200, r.text
        assert client.post("/api/payment-requests",headers=h,json={"channel":"till","items":cart}).status_code == 400

def test_public_features_follow_actual_admin_matrix(client, db_session):
    def lookup(key, module):
        plans = client.get("/api/marketplace/plans").json()
        return next(f for p in plans if p["key"] == key for f in p["features"] if f["key"] == module)
    for key in ("trial","starter","pro","enterprise"):
        assert lookup(key,"pos")["enabled"]
    row = db_session.get(PlanModule, ("starter","pos"))
    db_session.delete(row)
    db_session.commit()
    assert not lookup("starter","pos")["enabled"]
    assert lookup("pro","pos")["enabled"]
