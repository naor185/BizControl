"""Plan versions — a change of price or billing terms never changes what an existing subscription committed to (the
commercial plan, T01 — the owner, 2026-12-25). See app/models/plan_version.py.

- Every plan has a current version (the newest); version 1 is made the first time it's asked for.
- The superadmin changes a price or a billing term → the next version (bump_if_changed). Anything else on the plan —
  its name, whether it's shown or sold, its order — changes the plan only.
- A subscription takes the plan's current version when it starts or moves to another plan (core/billing
  apply_subscription_event); a renewal on the same plan keeps its version.
- What a subscription pays: its version's price (price_source); a subscription with no version, or one whose version
  belongs to another plan, pays the plan's price, as before."""
from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.plan_version import PlanVersion

VERSIONED = ("price_cents", "price_monthly_cents", "price_annual_cents", "sale_price_cents", "sale_expires_at",
             "billing_period_days", "trial_days", "currency")


def _snapshot(plan) -> dict:
    return {f: getattr(plan, f) for f in VERSIONED}


def current(db: Session, plan_id: str) -> PlanVersion | None:
    """The plan's newest version — made (as version 1, from the plan as it is) if it has none yet."""
    v = db.scalar(select(PlanVersion).where(PlanVersion.plan_id == plan_id).order_by(PlanVersion.version.desc()).limit(1))
    if v is not None:
        return v
    from app.models.module import Plan
    plan = db.get(Plan, plan_id)
    if plan is None:
        return None
    v = PlanVersion(id=uuid.uuid4(), plan_id=plan_id, version=1, **_snapshot(plan))
    db.add(v)
    db.flush()
    return v


def bump_if_changed(db: Session, plan, before: dict, by: str | None) -> PlanVersion | None:
    """After the superadmin saved the plan: a new version when a price or billing term differs from `before`."""
    if all(before.get(f) == getattr(plan, f) for f in VERSIONED):
        return None
    last = db.scalar(select(func.max(PlanVersion.version)).where(PlanVersion.plan_id == plan.id)) or 0
    if last == 0:                                   # the values before the change are version 1 — what was sold until now
        db.add(PlanVersion(id=uuid.uuid4(), plan_id=plan.id, version=1, **before))
        last = 1
    v = PlanVersion(id=uuid.uuid4(), plan_id=plan.id, version=last + 1, created_by=by, **_snapshot(plan))
    db.add(v)
    db.flush()
    return v


def snapshot(plan) -> dict:
    """The versioned values of a plan, to compare before and after a change."""
    return _snapshot(plan)


def versions_by_id(db: Session) -> dict:
    return {v.id: v for v in db.scalars(select(PlanVersion)).all()}


def price_source(plan, subscription, versions: dict):
    """What a subscription's price is read from: its version, when it is one of this plan's — else the plan."""
    if subscription is not None and getattr(subscription, "plan_version_id", None):
        v = versions.get(subscription.plan_version_id)
        if v is not None and plan is not None and v.plan_id == plan.id:
            return v
    return plan
