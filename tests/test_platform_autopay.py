"""The businesses' automatic charge for their plan (the commercial plan, X1 — the owner, 2026-12-25): one charge per
period, the price of the business's own plan version, the new period on from the old end; a decline keeps the
business working through the grace days and is tried again, an unknown outcome is never charged again blind, a
payment by hand drops the charge, and nothing at all happens without a clearing company or with the switch stopped.
A fake clearing company — no real charge. Local test database."""
from datetime import datetime, timedelta, timezone

import pytest
from dateutil.relativedelta import relativedelta
from sqlalchemy import select, text

from app.core.billing import apply_subscription_event
from app.models.module import Plan
from app.models.studio import Studio
from app.models.subscription import Subscription
from app.services import kill_switches, platform_autopay as ap, platform_billing
from tests.conftest import register_and_login

DECLINED = ap.ChargeResult("declined", code="20004", message="declined")


class FakeCharger:
    name = "fake"

    def __init__(self):
        self.calls, self.answers, self.verified = [], [], {}

    def charge(self, *, token, amount_cents, currency, key, description):
        self.calls.append({"key": key, "amount": amount_cents, "token": token, "currency": currency})
        answer = self.answers.pop(0) if self.answers else ap.ChargeResult("paid", ref=f"ref-{key}")
        if isinstance(answer, Exception):
            raise answer
        return answer

    def verify(self, *, key, ref):
        return self.verified.get(key, ap.ChargeResult("unknown"))


@pytest.fixture
def fake(db_session):
    charger = FakeCharger()
    ap.register(charger)
    db_session.execute(text("""
        INSERT INTO platform_config (key, value, updated_at) VALUES ('autopay:provider', 'fake', NOW())
        ON CONFLICT (key) DO UPDATE SET value = 'fake'
    """))
    db_session.commit()
    kill_switches.clear_cache()
    yield charger
    ap.PROVIDERS.pop("fake", None)
    kill_switches.clear_cache()


def _business(client, db, slug, *, ends_in=timedelta(hours=10), card=True):
    register_and_login(client, slug=slug, email=f"owner@{slug}.com")
    shop_id = db.scalar(select(Studio.id).where(Studio.slug == slug))
    apply_subscription_event(db, shop_id, "activated", "admin", plan_id="pro")
    end = datetime.now(timezone.utc) + ends_in
    db.get(Studio, shop_id).plan_expires_at = end
    db.commit()
    if card:
        ap.save_card(db, shop_id, token=f"tok-{slug}", provider_name="fake", last4="4242", expiry="12/29")
    return shop_id, end


def _charge(db, shop_id):
    return db.execute(text("SELECT * FROM platform_charges WHERE studio_id = :s"), {"s": shop_id}).mappings().all()


def _state(db, shop_id):
    db.expire_all()
    return (db.get(Studio, shop_id).plan_expires_at,
            db.scalar(select(Subscription.status).where(Subscription.studio_id == shop_id)))


def test_nothing_happens_without_a_clearing_company(client, db_session):
    shop, _ = _business(client, db_session, "ap-none")
    assert ap.run_due(db_session) == {"provider": None}
    assert _charge(db_session, shop) == []


def test_a_renewal_is_charged_once_at_its_own_price_and_runs_on_from_the_old_end(client, db_session, fake):
    shop, end = _business(client, db_session, "ap-paid")
    pro = db_session.get(Plan, "pro")
    joined_price = platform_billing.price_cents(pro, "monthly")
    assert joined_price > 0
    pro.price_monthly_cents = (pro.price_monthly_cents or 0) + 5000        # the price went up after it joined
    pro.price_cents = (pro.price_cents or 0) + 5000
    db_session.commit()

    assert ap.run_due(db_session)["paid"] == 1
    assert [(c["amount"], c["token"], c["currency"]) for c in fake.calls] == [(joined_price, "tok-ap-paid", "ILS")]
    expires, status = _state(db_session, shop)
    assert expires == end + relativedelta(months=1) and status == "active"
    pay = db_session.execute(text("SELECT method, amount_cents, period_start, period_end FROM platform_payments "
                                  "WHERE studio_id = :s"), {"s": shop}).mappings().one()
    assert (pay["method"], pay["amount_cents"], pay["period_start"]) == ("card_auto", joined_price, end)
    (row,) = _charge(db_session, shop)
    assert row["status"] == "paid" and row["platform_payment_id"] is not None

    ap.run_due(db_session)                                                     # again, and again: still one charge
    ap.run_due(db_session, datetime.now(timezone.utc) + timedelta(hours=12))
    assert len(fake.calls) == 1
    assert platform_billing.payments(db_session, str(shop))[0]["method"] == "חיוב אוטומטי בכרטיס"


def test_a_declined_card_keeps_the_business_working_and_is_tried_again(client, db_session, fake):
    shop, end = _business(client, db_session, "ap-retry")
    fake.answers = [DECLINED, DECLINED]                                        # the third try goes through

    assert ap.run_due(db_session)["declined"] == 1
    expires, status = _state(db_session, shop)
    assert expires == end + timedelta(days=ap.GRACE_DAYS) and status == "past_due"
    (row,) = _charge(db_session, shop)
    assert row["status"] == "retrying" and row["next_attempt_at"] == end + timedelta(days=3)

    ap.run_due(db_session, end + timedelta(days=2))                            # not yet
    assert len(fake.calls) == 1
    ap.run_due(db_session, end + timedelta(days=3, minutes=1))
    assert len(fake.calls) == 2 and _charge(db_session, shop)[0]["next_attempt_at"] == end + timedelta(days=6)
    assert ap.run_due(db_session, end + timedelta(days=6, minutes=1))["paid"] == 1

    expires, status = _state(db_session, shop)
    assert expires == end + relativedelta(months=1) and status == "active"     # the grace days were lent, not given
    assert len({c["key"] for c in fake.calls}) == 3                            # each try its own key


def test_after_the_last_decline_nothing_more_is_charged(client, db_session, fake):
    shop, end = _business(client, db_session, "ap-fail")
    fake.answers = [DECLINED, DECLINED, DECLINED]
    for at in (None, end + timedelta(days=3, minutes=1), end + timedelta(days=6, minutes=1)):
        ap.run_due(db_session, at)
    assert len(fake.calls) == 3
    (row,) = _charge(db_session, shop)
    assert row["status"] == "failed" and row["next_attempt_at"] is None
    assert _state(db_session, shop)[0] == end + timedelta(days=ap.GRACE_DAYS)  # access ends when the grace does

    for at in (end + timedelta(days=6, hours=12), end + timedelta(days=8)):     # the grace end is no new period
        ap.run_due(db_session, at)
    assert len(fake.calls) == 3 and len(_charge(db_session, shop)) == 1


def test_a_card_not_to_try_again_is_not_tried_again_but_keeps_the_grace_days(client, db_session, fake):
    shop, end = _business(client, db_session, "ap-blocked")
    fake.answers = [ap.ChargeResult("declined", code="21001", message="blocked", retry=False)]
    ap.run_due(db_session)
    ap.run_due(db_session, end + timedelta(days=3, minutes=1))
    assert len(fake.calls) == 1
    assert _charge(db_session, shop)[0]["status"] == "failed"
    assert _state(db_session, shop) == (end + timedelta(days=ap.GRACE_DAYS), "past_due")


def test_an_unknown_outcome_is_never_charged_again_blind(client, db_session, fake):
    shop, end = _business(client, db_session, "ap-unknown")
    fake.answers = [TimeoutError()]
    assert ap.run_due(db_session)["unknown"] == 1
    ap.run_due(db_session)                                                     # the provider still doesn't know
    assert len(fake.calls) == 1 and _charge(db_session, shop)[0]["status"] == "unknown"

    cid = _charge(db_session, shop)[0]["id"]
    fake.verified[f"{cid}-1"] = ap.ChargeResult("paid", ref="ref-late")
    assert ap.run_due(db_session)["paid"] == 1
    assert len(fake.calls) == 1                                                # asked, never charged again
    assert _state(db_session, shop) == (end + relativedelta(months=1), "active")


def test_a_payment_by_hand_meanwhile_drops_the_charge(client, db_session, fake):
    shop, end = _business(client, db_session, "ap-manual")
    fake.answers = [DECLINED]
    ap.run_due(db_session)
    platform_billing.record_payment(db_session, str(shop), plan_id="pro", cycle="monthly", amount_cents=100,
                                    method="bank", paid_at=datetime.now(timezone.utc), note="", recorded_by=None)
    assert ap.run_due(db_session, end + timedelta(days=3, minutes=1))["superseded"] == 1
    assert len(fake.calls) == 1 and _charge(db_session, shop)[0]["status"] == "superseded"


def test_not_charged_when_cancelling_without_a_card_not_due_or_stopped(client, db_session, fake):
    cancelling, _ = _business(client, db_session, "ap-cancel")
    apply_subscription_event(db_session, cancelling, "canceled", "admin", cancel_at_period_end=True)
    _business(client, db_session, "ap-nocard", card=False)
    no_renew, _ = _business(client, db_session, "ap-norenew")
    db_session.scalar(select(Subscription).where(Subscription.studio_id == no_renew)).auto_renew = False
    db_session.commit()
    _business(client, db_session, "ap-later", ends_in=timedelta(days=3))
    ap.run_due(db_session)
    assert fake.calls == []

    due, _ = _business(client, db_session, "ap-stopped")
    kill_switches.set_stopped(db_session, "billing", True)
    db_session.commit()
    assert ap.run_due(db_session) == {"stopped": True} and fake.calls == []
    kill_switches.set_stopped(db_session, "billing", False)
    db_session.commit()
    assert ap.run_due(db_session)["paid"] == 1
    assert [c["token"] for c in fake.calls] == ["tok-ap-stopped"]


def test_the_automatic_method_is_never_a_manual_choice(client, db_session):
    shop, _ = _business(client, db_session, "ap-window")
    assert "card_auto" not in platform_billing.options(db_session)["methods"]
    with pytest.raises(ValueError):
        platform_billing.record_payment(db_session, str(shop), plan_id="pro", cycle="monthly", amount_cents=100,
                                        method="card_auto", paid_at=datetime.now(timezone.utc), note="",
                                        recorded_by=None)
    assert ap.card(db_session, shop) == {"provider": "fake", "last4": "4242", "expiry": "12/29"}   # never the token
