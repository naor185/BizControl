"""Plans by kind and plan versions (the commercial plan, T01 — the owner, 2026-12-25): a change of price or billing
terms never changes what an existing subscription pays; the new plans ("listing only", the advertising plans) are
hidden and never among the management plans; a renewal keeps its version, a move to another plan takes the new one.
Local test database."""
from sqlalchemy import select

from app.core.billing import apply_subscription_event
from app.models.module import Plan, PlanModule
from app.models.plan_version import PlanVersion
from app.models.studio import Studio
from app.models.subscription import Subscription
from app.models.user import User
from app.services import plan_versions
from tests.conftest import register_and_login


def _superadmin(client, db, slug="pv-platform"):
    h = register_and_login(client, slug=slug, email=f"sa@{slug}.com")
    db.scalar(select(User).where(User.email == f"sa@{slug}.com")).role = "superadmin"
    db.commit()
    return h


def test_every_plan_has_version_1_and_the_new_plans_are_hidden(db_session):
    for p in db_session.scalars(select(Plan)).all():
        v = db_session.scalar(select(PlanVersion).where(PlanVersion.plan_id == p.id, PlanVersion.version == 1))
        assert v is not None and v.price_cents == p.price_cents, p.id
    kinds = {p.id: (p.kind, p.is_visible, p.is_purchasable) for p in db_session.scalars(select(Plan)).all()}
    assert kinds["listing_free"] == ("management", False, False)
    assert kinds["ad_premium"] == ("advertising", False, False) and kinds["ad_pro"] == ("advertising", False, False)
    assert {kinds[k][0] for k in ("trial", "starter", "pro", "enterprise")} == {"management"}
    listing = {m.module_id for m in db_session.scalars(select(PlanModule).where(PlanModule.plan == "listing_free")).all()}
    assert listing == {"marketplace", "services"}          # the public page and its services — no calendar, till, clients


def test_a_price_change_is_a_new_version_and_existing_subscriptions_keep_theirs(client, db_session):
    register_and_login(client, slug="pv-shop", email="owner@pv-shop.com")
    shop = db_session.scalar(select(Studio).where(Studio.slug == "pv-shop"))
    apply_subscription_event(db_session, shop.id, "activated", "admin", plan_id="pro")
    sub = db_session.scalar(select(Subscription).where(Subscription.studio_id == shop.id))
    v_before = db_session.get(PlanVersion, sub.plan_version_id)
    pro = db_session.get(Plan, "pro")
    old_price = pro.price_cents
    assert v_before.plan_id == "pro" and v_before.price_cents == old_price

    sa = _superadmin(client, db_session)
    r = client.put("/api/admin/plans/pro", json={"price_cents": old_price + 5000}, headers=sa)
    assert r.status_code == 200, r.text
    assert r.json()["version"] == v_before.version + 1 and r.json()["subscriptions_on_older_versions"] >= 1

    db_session.expire_all()
    sub = db_session.scalar(select(Subscription).where(Subscription.studio_id == shop.id))
    assert sub.plan_version_id == v_before.id                                  # still the price it joined on
    src = plan_versions.price_source(db_session.get(Plan, "pro"), sub, plan_versions.versions_by_id(db_session))
    assert src.price_cents == old_price

    # a renewal on the same plan keeps the version; a move to another plan and back takes the newest
    apply_subscription_event(db_session, shop.id, "renewed", "admin", plan_id="pro")
    assert db_session.scalar(select(Subscription).where(Subscription.studio_id == shop.id)).plan_version_id == v_before.id
    apply_subscription_event(db_session, shop.id, "upgraded", "admin", plan_id="enterprise")
    apply_subscription_event(db_session, shop.id, "downgraded", "admin", plan_id="pro")
    newest = db_session.get(PlanVersion, db_session.scalar(select(Subscription).where(Subscription.studio_id == shop.id)).plan_version_id)
    assert newest.plan_id == "pro" and newest.price_cents == old_price + 5000


def test_a_name_change_is_not_a_new_version(client, db_session):
    sa = _superadmin(client, db_session, "pv-name")
    before = client.get("/api/admin/plans", headers=sa).json()
    v = next(p for p in before if p["id"] == "starter")["version"]
    r = client.put("/api/admin/plans/starter", json={"display_name": "עסק קטן חדש"}, headers=sa)
    assert r.status_code == 200 and r.json()["version"] == v


def test_the_crm_shows_what_the_business_pays_not_the_new_price(client, db_session):
    register_and_login(client, slug="pv-crm", email="owner@pv-crm.com")
    shop = db_session.scalar(select(Studio).where(Studio.slug == "pv-crm"))
    shop.subscription_plan = "pro"
    db_session.commit()
    apply_subscription_event(db_session, shop.id, "activated", "admin", plan_id="pro")
    old_price = db_session.get(Plan, "pro").price_cents
    sa = _superadmin(client, db_session, "pv-crm-sa")
    client.put("/api/admin/plans/pro", json={"price_cents": old_price + 10000}, headers=sa)

    from app.services.platform_crm import customers
    row = next(c for c in customers(db_session) if c["id"] == str(shop.id))
    assert row["monthly_ils"] == old_price // 100


def test_advertising_and_listing_plans_are_never_among_the_management_plans(client, db_session):
    owner = register_and_login(client, slug="pv-lists", email="owner@pv-lists.com")
    for pid in ("ad_premium", "ad_pro", "listing_free"):                      # even once shown and for sale
        p = db_session.get(Plan, pid)
        p.is_visible, p.is_purchasable = True, True
    db_session.commit()
    billing = {p["key"] for p in client.get("/api/billing/plans", headers=owner).json()}
    public = {p["key"] for p in client.get("/api/marketplace/plans").json()}
    assert not ({"ad_premium", "ad_pro"} & (billing | public))


def test_a_new_plan_has_a_kind_and_version_1(client, db_session):
    sa = _superadmin(client, db_session, "pv-new")
    assert client.post("/api/admin/plans", json={"id": "ad_city", "display_name": "קידום עירוני", "kind": "nope"},
                       headers=sa).status_code == 400
    r = client.post("/api/admin/plans", json={"id": "ad_city", "display_name": "קידום עירוני", "kind": "advertising",
                                              "is_visible": False, "is_purchasable": False}, headers=sa)
    assert r.status_code == 200, r.text
    assert r.json()["kind"] == "advertising" and r.json()["version"] == 1
