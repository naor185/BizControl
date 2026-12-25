"""The businesses' monthly charge to BizControl, by the card they left (the commercial plan, X1 — the owner, 2026-12-25:
"prepare the infrastructure for paying the subscription"). This is the part that does not depend on the clearing
company: the card on file, the charge record, the schedule, the retries and the grace days. The clearing company plugs
in as a CardCharger (register()) once its answers are in. Until a provider is chosen in platform_config
("autopay:provider"), run_due() does nothing at all.

How a renewal goes:
- On the morning the period ends (or within the day before), a business with a card on file, renewing (auto_renew and
  not cancelling at the period's end), on a paid management plan, is charged the price of its own plan version
  (services/plan_versions) for its last cycle — monthly or annual (platform_billing.last_cycle).
- One charge record per business per period end (UNIQUE): two runs, or two servers during a deploy, can't charge the same
  period twice. Each attempt sends its own key to the provider (<charge id>-<attempt>), so a retry is a new charge and a
  repeated request is the same one.
- Paid: the payment is recorded like any other platform payment (platform_billing.record_payment, method "card_auto"),
  and the new period runs on from the old end — no days lost or given.
- Declined: the subscription is past_due and the business keeps working for GRACE_DAYS after its end (plan_expires_at
  moves to the grace end, so the existing 7/3/1 notices warn it); the charge is tried again RETRY_AFTER_DAYS after the
  end. A card the provider says not to retry (stolen, blocked) is not tried again, but the grace days stay. After the
  last decline nothing more is charged: when the grace ends, access ends as it does today.
- The outcome unknown (a timeout, a crash mid-charge): never charged again blind. The next run asks the provider about
  that same attempt (verify), and only its answer moves the charge on.
- A payment recorded by hand meanwhile (the CRM) moves the end date, and the charge for the old period is dropped
  ("superseded"). A manual payment stays the fallback.
- The superadmin's "billing" emergency stop (services/kill_switches) halts everything at once.
"""
from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Protocol

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.services import credential_service, kill_switches
from app.utils.logger import get_logger

log = get_logger(__name__)

PROVIDER_KEY = "autopay:provider"           # platform_config — which CardCharger charges; none = autopay is off
CARD_PLATFORM, CARD_KEY = "platform_billing", "card_token"     # the business's card on file (encrypted, never shown)
AUTO_METHOD = "card_auto"                   # platform_payments.method of an automatic charge
CHARGE_AHEAD = timedelta(days=1)            # charge from a day before the period ends
CATCH_UP = timedelta(days=1)                # ...and a day after it, if a run was missed
GRACE_DAYS = 7                              # working days kept after a declined renewal
RETRY_AFTER_DAYS = (3, 6)                   # tries after the end — the last one before the grace ends
STALE_CHARGING = timedelta(minutes=30)      # "charging" that long = the process died mid-charge → ask the provider
OPEN = ("charging", "retrying", "unknown")


# ── The clearing company ────────────────────────────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class ChargeResult:
    outcome: str                    # "paid" | "declined" | "unknown"
    ref: str | None = None          # the provider's id of the charge
    code: str | None = None
    message: str | None = None
    retry: bool = True              # a decline worth trying again (not a stolen or blocked card)


class CardCharger(Protocol):
    name: str

    def charge(self, *, token: str, amount_cents: int, currency: str, key: str, description: str) -> ChargeResult:
        """Charge the saved card. key is unique per attempt — the provider must treat a repeat as the same charge."""
        ...

    def verify(self, *, key: str, ref: str | None) -> ChargeResult:
        """What became of the attempt with this key: paid, declined (not paid), or still unknown."""
        ...


PROVIDERS: dict[str, CardCharger] = {}


def register(charger: CardCharger) -> None:
    PROVIDERS[charger.name] = charger


def provider(db: Session) -> CardCharger | None:
    name = db.scalar(text("SELECT value FROM platform_config WHERE key = :k"), {"k": PROVIDER_KEY})
    return PROVIDERS.get((name or "").strip())


# ── The card on file ────────────────────────────────────────────────────────────────────────────────────────────────

def save_card(db: Session, studio_id, *, token: str, provider_name: str, last4: str, expiry: str,
              by: uuid.UUID | None = None) -> None:
    """Keep the business's card token (encrypted). Only the last 4 digits and the expiry are ever shown."""
    notes = json.dumps({"provider": provider_name, "last4": str(last4)[-4:], "expiry": expiry})
    credential_service.set_credential(db, uuid.UUID(str(studio_id)), CARD_PLATFORM, CARD_KEY, token,
                                      injected_by=by, notes=notes)


def card(db: Session, studio_id) -> dict | None:
    """{provider, last4, expiry} of the card on file — never the token."""
    from app.models.studio_credential import StudioCredential
    row = db.scalar(select(StudioCredential).where(StudioCredential.studio_id == uuid.UUID(str(studio_id)),
                                                   StudioCredential.platform == CARD_PLATFORM,
                                                   StudioCredential.key_name == CARD_KEY))
    if row is None:
        return None
    try:
        info = json.loads(row.notes or "{}")
    except ValueError:
        info = {}
    return {"provider": info.get("provider"), "last4": info.get("last4"), "expiry": info.get("expiry")}


def remove_card(db: Session, studio_id) -> bool:
    return credential_service.delete_credential(db, uuid.UUID(str(studio_id)), CARD_PLATFORM, CARD_KEY)


def _token(db: Session, studio_id) -> str | None:
    return credential_service.get_credential(db, uuid.UUID(str(studio_id)), CARD_PLATFORM, CARD_KEY)


# ── The run ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def run_due(db: Session, now: datetime | None = None) -> dict:
    """The daily job: settle unknown outcomes, try the retries that are due, charge the periods ending now."""
    now = now or datetime.now(timezone.utc)
    if kill_switches.is_stopped(db, "billing"):
        return {"stopped": True}
    charger = provider(db)
    if charger is None:
        return {"provider": None}
    done = {"paid": 0, "declined": 0, "unknown": 0, "superseded": 0, "errors": 0}

    def each(fn, *args) -> None:               # one business's trouble never stops the others
        try:
            fn(db, charger, *args, now, done)
        except Exception:
            db.rollback()
            done["errors"] += 1
            log.exception("[autopay] %s failed for %s", fn.__name__, args[0])

    for cid in db.scalars(text("""
        SELECT id FROM platform_charges
        WHERE status = 'unknown' OR (status = 'charging' AND updated_at < :stale)
    """), {"stale": now - STALE_CHARGING}).all():
        each(_settle_unknown, cid)

    retries = db.scalars(text("""
        UPDATE platform_charges SET status = 'charging', updated_at = :now
        WHERE status = 'retrying' AND next_attempt_at <= :now RETURNING id
    """), {"now": now}).all()
    db.commit()
    for cid in retries:
        each(_attempt, cid)

    for studio_id, end in _renewals_due(db, now):
        each(_renew, studio_id, end)

    if any(done.values()):
        log.info("[autopay] %s", done)
    return done


def _renewals_due(db: Session, now: datetime) -> list[tuple]:
    """(studio, period end) of the businesses renewing now that have no charge for that end yet."""
    rows = db.execute(text("""
        SELECT s.id, s.plan_expires_at FROM studios s
        JOIN subscriptions sub ON sub.studio_id = s.id
        JOIN plans p ON p.id = sub.plan_id
        WHERE NOT s.is_platform AND s.is_active AND s.deletion_requested_at IS NULL
          AND sub.status IN ('active', 'past_due') AND sub.auto_renew AND NOT sub.cancel_at_period_end
          AND p.kind = 'management' AND sub.plan_id <> 'trial'
          AND s.plan_expires_at > :since AND s.plan_expires_at <= :until
          AND NOT EXISTS (SELECT 1 FROM platform_charges c WHERE c.studio_id = s.id
                          AND (c.period_end = s.plan_expires_at OR c.grace_until = s.plan_expires_at))
    """), {"since": now - CATCH_UP, "until": now + CHARGE_AHEAD}).all()
    return [(r[0], r[1]) for r in rows]


def _renew(db: Session, charger: CardCharger, studio_id, end: datetime, now: datetime, done: dict) -> None:
    cid = _open_charge(db, charger, studio_id, end)
    if cid:
        _attempt(db, charger, cid, now, done)


def _open_charge(db: Session, charger: CardCharger, studio_id, end: datetime) -> uuid.UUID | None:
    """The charge record for this period — None when there's nothing to charge (no card, a free plan)."""
    from app.models.module import Plan
    from app.models.subscription import Subscription
    from app.services import plan_versions
    from app.services.platform_billing import last_cycle, price_cents

    info = card(db, studio_id)
    if not info or info.get("provider") != charger.name:
        return None
    sub = db.scalar(select(Subscription).where(Subscription.studio_id == studio_id))
    plan = db.get(Plan, sub.plan_id)
    cycle = last_cycle(db, studio_id)
    amount = price_cents(plan_versions.price_source(plan, sub, plan_versions.versions_by_id(db)), cycle)
    if amount <= 0:
        return None
    cid = db.scalar(text("""
        INSERT INTO platform_charges (id, studio_id, period_end, plan_id, cycle, amount_cents, status, attempts, provider)
        VALUES (:id, :s, :end, :plan, :cycle, :amount, 'charging', 0, :provider)
        ON CONFLICT (studio_id, period_end) DO NOTHING RETURNING id
    """), {"id": uuid.uuid4(), "s": studio_id, "end": end, "plan": sub.plan_id, "cycle": cycle, "amount": amount,
           "provider": charger.name})
    db.commit()
    return cid


def _row(db: Session, cid):
    return db.execute(text("""
        SELECT c.id, c.studio_id, c.period_end, c.grace_until, c.plan_id, c.cycle, c.amount_cents, c.attempts,
               c.provider_ref, s.plan_expires_at, sub.auto_renew, sub.cancel_at_period_end, sub.status, p.display_name
        FROM platform_charges c
        JOIN studios s ON s.id = c.studio_id
        LEFT JOIN subscriptions sub ON sub.studio_id = c.studio_id
        LEFT JOIN plans p ON p.id = c.plan_id
        WHERE c.id = :id
    """), {"id": cid}).first()


def _set(db: Session, cid, **fields) -> None:
    cols = ", ".join(f"{k} = :{k}" for k in fields)
    db.execute(text(f"UPDATE platform_charges SET {cols}, updated_at = NOW() WHERE id = :id"), {"id": cid, **fields})


def _still_wanted(r) -> bool:
    """Nothing changed under the charge: the end date is still this period's (or its grace), and it still renews."""
    return (r.plan_expires_at in (r.period_end, r.grace_until) and bool(r.auto_renew) and not r.cancel_at_period_end
            and r.status in ("active", "past_due"))


def _attempt(db: Session, charger: CardCharger, cid, now: datetime, done: dict) -> None:
    r = _row(db, cid)
    token = _token(db, r.studio_id) if r else None
    if r is None or not _still_wanted(r) or not token:
        _set(db, cid, status="superseded", next_attempt_at=None)
        db.commit()
        done["superseded"] += 1
        return
    attempt = r.attempts + 1
    _set(db, cid, attempts=attempt)
    db.commit()
    try:
        res = charger.charge(token=token, amount_cents=r.amount_cents, currency="ILS", key=f"{cid}-{attempt}",
                             description=f"BizControl — {r.display_name or r.plan_id}")
    except Exception as e:                       # the outcome is unknown — never charge again blind
        log.warning("[autopay] charge %s attempt %s raised %s", cid, attempt, type(e).__name__)
        res = ChargeResult("unknown", message=type(e).__name__)
    _apply(db, cid, res, now, done)


def _settle_unknown(db: Session, charger: CardCharger, cid, now: datetime, done: dict) -> None:
    r = _row(db, cid)
    if r is None:
        return
    if r.attempts == 0:                          # stopped before it was sent — nothing to ask about, send it now
        _attempt(db, charger, cid, now, done)
        return
    try:
        res = charger.verify(key=f"{cid}-{r.attempts}", ref=r.provider_ref)
    except Exception as e:
        log.warning("[autopay] verify %s raised %s", cid, type(e).__name__)
        res = ChargeResult("unknown", message=type(e).__name__)
    _apply(db, cid, res, now, done)


def _apply(db: Session, cid, res: ChargeResult, now: datetime, done: dict) -> None:
    if res.outcome == "paid":
        _paid(db, cid, res, now)
        done["paid"] += 1
    elif res.outcome == "declined":
        _declined(db, cid, res, now)
        done["declined"] += 1
    else:
        _set(db, cid, status="unknown", provider_ref=res.ref, error_code=res.code, error_message=res.message)
        db.commit()
        done["unknown"] += 1


def _paid(db: Session, cid, res: ChargeResult, now: datetime) -> None:
    from app.models.studio import Studio
    from app.services.platform_billing import record_payment

    r = _row(db, cid)
    studio = db.get(Studio, r.studio_id)
    if studio.plan_expires_at in (r.period_end, r.grace_until):
        studio.plan_expires_at = r.period_end                 # the grace days were lent, not given
        start = r.period_end                                  # the new period runs on from the old end
    else:
        start = None                                          # paid by hand meanwhile: this period comes after that one
    _set(db, cid, status="paid", next_attempt_at=None, provider_ref=res.ref, error_code=None, error_message=None)
    out = record_payment(db, str(r.studio_id), plan_id=r.plan_id, cycle=r.cycle, amount_cents=r.amount_cents,
                         method=AUTO_METHOD, paid_at=now, note=f"חיוב אוטומטי · {res.ref or cid}", recorded_by=None,
                         period_start=start, renewal=True)            # commits the charge with the payment
    _set(db, cid, platform_payment_id=uuid.UUID(out["id"]))
    db.commit()


def _declined(db: Session, cid, res: ChargeResult, now: datetime) -> None:
    from app.core.billing import apply_subscription_event
    from app.models.studio import Studio

    r = _row(db, cid)
    grace_until = r.period_end + timedelta(days=GRACE_DAYS)
    retries_left = res.retry and r.attempts <= len(RETRY_AFTER_DAYS)
    next_at = r.period_end + timedelta(days=RETRY_AFTER_DAYS[r.attempts - 1]) if retries_left else None
    studio = db.get(Studio, r.studio_id)
    if studio.plan_expires_at == r.period_end:
        studio.plan_expires_at = grace_until                  # keeps working through the grace days
    _set(db, cid, status="retrying" if next_at else "failed", next_attempt_at=next_at, grace_until=grace_until,
         provider_ref=res.ref, error_code=res.code, error_message=res.message)
    apply_subscription_event(db, r.studio_id, "payment_failed", source="system", metadata={   # commits
        "charge_id": str(cid), "attempt": r.attempts, "code": res.code, "final": next_at is None})
