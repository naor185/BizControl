"""Isolated tests for the free BizFind account; all email/WhatsApp sends are captured by conftest."""
from sqlalchemy import select, text
from app.models.studio import Studio
from app.models.subscription import Subscription
from app.models.user import User
from app.models.studio_settings import StudioSettings
from tests.conftest import SENT


def register_listing(client, email, name="Listing test"):
    response = client.post("/api/marketplace/auth/register", json={
        "business_name": name, "category": "barber", "city": "חיפה", "owner_name": "Test owner",
        "email": email, "password": "test-password123", "phone": "0500000000",
        "description": "Test description", "address": "Test address", "plan_key": "listing_free",
    })
    assert response.status_code == 201, response.text
    SENT.clear()
    return response.json(), {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_free_listing_is_not_management_and_upgrade_preserves_identity(client, db_session):
    assert client.get("/api/marketplace/listing/availability").json()["available"] is True
    result, h = register_listing(client, "listing-test@example.com")
    assert result["plan_key"] == "listing_free" and result["plan_expires_at"] is None
    studio = db_session.scalar(select(Studio).where(Studio.slug == result["studio_slug"]))
    original_id, slug = studio.id, studio.slug
    subscription = db_session.scalar(select(Subscription).where(Subscription.studio_id == original_id))
    assert subscription.status == "active" and subscription.current_period_end is None
    assert studio.plan_expires_at is None
    for path in ("/api/clients", "/api/appointments", "/api/services", "/api/pos/history", "/api/calendar/view", "/api/invoices/settings"):
        assert client.get(path, headers=h).status_code == 403, path
    assert db_session.scalar(text("SELECT business_type FROM invoice_settings WHERE studio_id=:sid"), {"sid":original_id}) is None
    assert client.get("/api/marketplace/listing/profile", headers=h).status_code == 200
    profile = client.get("/api/marketplace/listing/profile", headers=h).json()
    profile.update({"name":"Edited test listing", "hours":"יום א׳ 09:00-17:00", "marketplace_visible":True})
    assert client.patch("/api/marketplace/listing/profile", headers=h, json=profile).status_code == 403
    user = db_session.scalar(select(User).where(User.email == "listing-test@example.com"))
    user.email_verified = True
    db_session.commit()
    updated = client.patch("/api/marketplace/listing/profile", headers=h, json=profile)
    assert updated.status_code == 200, updated.text
    public = client.get(f"/api/marketplace/{slug}")
    assert public.status_code == 200, public.text
    assert public.json()["name"] == "Edited test listing"
    assert public.json()["hours"] == "יום א׳ 09:00-17:00"
    assert public.json()["self_booking_enabled"] is False
    assert public.json()["listing_only"] is True
    assert public.json()["artists"] == []
    booking = {"client_name":"Test visitor","client_phone":"0501234567"}
    assert client.post(f"/api/book/{slug}/request",json=booking).status_code == 403
    assert client.post(f"/api/book/{slug}/wait-list",json=booking).status_code == 403

    assert client.get("/api/marketplace/my/analytics", headers=h).status_code == 200
    service = client.post("/api/marketplace/listing/services",headers=h,
                          json={"name":"Test service","price_cents":12000,"duration_minutes":None})
    assert service.status_code == 201, service.text
    svc_id = service.json()["id"]
    shown = client.get(f"/api/marketplace/{slug}").json()["services"]
    assert len(shown) == 1 and shown[0]["price_ils"] == 120 and shown[0]["is_bookable_online"] is False

    assert client.post("/api/marketplace/listing/upgrade", headers=h).status_code == 400
    upgraded = client.post("/api/marketplace/listing/upgrade", headers=h, json={"tax_business_type":"osek_patur"})
    assert upgraded.status_code == 200, upgraded.text
    db_session.expire_all()
    studio = db_session.get(Studio, original_id)
    assert studio.slug == slug and studio.subscription_plan == "trial"
    assert db_session.scalar(text("SELECT business_type FROM invoice_settings WHERE studio_id=:sid"), {"sid":original_id}) == "osek_patur"
    assert db_session.get(StudioSettings, original_id).vat_percent == 0
    assert studio.name == "Edited test listing"
    assert db_session.get(StudioSettings, original_id).marketplace_hours == "יום א׳ 09:00-17:00"
    assert client.get(f"/api/marketplace/{slug}").json()["name"] == "Edited test listing"
    assert any(s["id"]==svc_id for s in client.get("/api/services",headers=h).json())

    assert client.post("/api/marketplace/listing/upgrade", headers=h).status_code in (403, 409)


def test_listing_owner_cannot_edit_another_tenant(client, db_session):
    a, ha = register_listing(client, "listing-a@example.com", "Listing A")
    b, hb = register_listing(client, "listing-b@example.com", "Listing B")
    assert a["studio_slug"] != b["studio_slug"]
    p = client.get("/api/marketplace/listing/profile", headers=ha).json()
    p.update({"name":"Listing A updated", "slug":b["studio_slug"], "marketplace_visible":False})
    assert client.patch("/api/marketplace/listing/profile", json=p, headers=ha).status_code == 200
    assert client.get("/api/marketplace/listing/profile", headers=hb).json()["name"] == "Listing B"
    assert client.get("/api/clients", headers=hb).status_code == 403


def test_gallery_and_review_moderation_use_same_tenant_data(client, db_session, monkeypatch, tmp_path):
    from pathlib import Path
    from app.api import upload_routes
    from app.models.studio_review import StudioReview
    monkeypatch.setattr(upload_routes, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(upload_routes, "_cloudinary_upload", lambda *args, **kwargs: None)
    a, ha = register_listing(client, "listing-gallery@example.com", "Listing gallery")
    b, hb = register_listing(client, "listing-review@example.com", "Listing other")
    studio = db_session.scalar(select(Studio).where(Studio.slug == a["studio_slug"]))
    actual_asset = Path("customers/public/logo.png").read_bytes()
    photo = client.post("/api/studio/upload/gallery", headers=ha, files={"file":("test-logo.png",actual_asset,"image/png")})
    assert photo.status_code == 200, photo.text
    assert len(client.get("/api/studio/upload/gallery",headers=ha).json()) == 1
    assert client.get("/api/studio/upload/gallery",headers=hb).json() == []
    assert client.delete("/api/studio/upload/gallery/"+photo.json()["id"],headers=hb).status_code == 404
    review = StudioReview(studio_id=studio.id,client_name="Synthetic review for test only",rating=4,comment="Test",is_approved=False)
    db_session.add(review);db_session.commit()
    review_id=str(review.id)
    assert len(client.get("/api/marketplace/my/reviews/pending",headers=ha).json()) == 1
    assert client.get("/api/marketplace/my/reviews/pending",headers=hb).json() == []
    assert client.post(f"/api/marketplace/my/reviews/{review_id}/approve",headers=hb).status_code == 404
    assert client.post(f"/api/marketplace/my/reviews/{review_id}/approve",headers=ha).status_code == 200
    assert client.get("/api/marketplace/listing/profile",headers=ha).json()["review_count"] == 1
    assert client.get("/api/marketplace/listing/profile",headers=hb).json()["review_count"] == 0

def test_expired_free_origin_trial_returns_to_listing_only(client, db_session):
    from datetime import datetime, timedelta, timezone
    from app.services.plan_alert_service import sweep_expired_listing_trials, sweep_subscription_transitions
    from app.models.subscription import SubscriptionEvent
    result, h = register_listing(client, "listing-expiry@example.com")
    studio = db_session.scalar(select(Studio).where(Studio.slug == result["studio_slug"]))
    sid, slug = studio.id, studio.slug
    user = db_session.scalar(select(User).where(User.studio_id == sid))
    user.email_verified = True
    db_session.commit()
    profile = client.get("/api/marketplace/listing/profile", headers=h).json()
    profile.update({"name": "Same listing after trial", "marketplace_visible": True})
    assert client.patch("/api/marketplace/listing/profile", headers=h, json=profile).status_code == 200
    assert client.post("/api/marketplace/listing/upgrade", headers=h, json={"tax_business_type": "osek_patur"}).status_code == 200
    db_session.expire_all()
    studio = db_session.get(Studio, sid)
    sub = db_session.scalar(select(Subscription).where(Subscription.studio_id == sid))
    expiry = datetime.now(timezone.utc) - timedelta(minutes=1)
    studio.plan_expires_at = expiry
    sub.trial_ends_at = expiry
    sub.current_period_end = expiry
    db_session.commit()
    sweep_expired_listing_trials(db_session)
    sweep_expired_listing_trials(db_session)
    sweep_subscription_transitions(db_session)
    db_session.expire_all()
    studio = db_session.get(Studio, sid)
    sub = db_session.scalar(select(Subscription).where(Subscription.studio_id == sid))
    assert (studio.subscription_plan, studio.plan_expires_at, studio.slug) == ("listing_free", None, slug)
    assert (sub.plan_id, sub.status, sub.trial_ends_at, sub.current_period_end) == ("listing_free", "active", None, None)
    assert client.get("/api/marketplace/listing/profile", headers=h).status_code == 200
    assert client.get(f"/api/marketplace/{slug}").json()["name"] == "Same listing after trial"
    assert client.get("/api/clients", headers=h).status_code == 403
    # A previous trial's self-booking configuration may still be stored; the free plan cannot use it.
    db_session.get(StudioSettings, sid).self_booking_enabled = True
    db_session.commit()
    assert client.get(f"/api/book/{slug}/info").status_code == 403
    assert client.get(f"/api/public/book/{slug}").status_code == 403
    assert client.get(f"/api/public/landing/{slug}").status_code == 403
    assert client.post("/api/marketplace/listing/upgrade", headers=h, json={"tax_business_type": "osek_patur"}).status_code == 409
    assert len(db_session.scalars(select(SubscriptionEvent).where(SubscriptionEvent.studio_id == sid, SubscriptionEvent.event_type == "listing_trial_ended")).all()) == 1
    assert client.get("/api/marketplace/listing/profile", headers=h).json()["trial_used"] is True
    # Existing Super Admin manual payment reopens the very same account without another trial.
    from app.services.platform_billing import record_payment
    paid_start = datetime.now(timezone.utc) - timedelta(days=65)
    record_payment(db_session, str(sid), plan_id="starter", cycle="monthly", amount_cents=11900,
                   method="cash", paid_at=paid_start, note="synthetic test", recorded_by=None, period_start=paid_start)
    db_session.expire_all()
    sweep_expired_listing_trials(db_session)
    db_session.expire_all()
    assert db_session.get(Studio, sid).subscription_plan == "listing_free"
    assert client.get("/api/clients", headers=h).status_code == 403
    record_payment(db_session, str(sid), plan_id="starter", cycle="monthly", amount_cents=11900,
                   method="cash", paid_at=datetime.now(timezone.utc), note="synthetic renewal", recorded_by=None)
    db_session.expire_all()
    assert db_session.get(Studio, sid).subscription_plan == "starter"
    assert db_session.get(Studio, sid).slug == slug
    assert client.get("/api/clients", headers=h).status_code == 200
    assert client.get(f"/api/marketplace/{slug}").json()["name"] == "Same listing after trial"



def test_no_fallback_for_suspended_or_legacy_trial(client, db_session):
    from datetime import datetime, timedelta, timezone
    from app.services.plan_alert_service import sweep_expired_listing_trials
    result, h = register_listing(client, "listing-no-revive@example.com")
    studio = db_session.scalar(select(Studio).where(Studio.slug == result["studio_slug"]))
    sid = studio.id
    user = db_session.scalar(select(User).where(User.studio_id == sid))
    user.email_verified = True
    db_session.commit()
    assert client.post("/api/marketplace/listing/upgrade", headers=h, json={"tax_business_type": "osek_patur"}).status_code == 200
    db_session.expire_all()
    studio = db_session.get(Studio, sid)
    sub = db_session.scalar(select(Subscription).where(Subscription.studio_id == sid))
    expiry = datetime.now(timezone.utc) - timedelta(minutes=1)
    sub.trial_ends_at = expiry
    studio.plan_expires_at = expiry
    studio.is_active = False
    db_session.commit()
    sweep_expired_listing_trials(db_session)
    db_session.expire_all()
    assert db_session.get(Studio, sid).subscription_plan == "trial"
    assert db_session.get(Studio, sid).is_active is False
