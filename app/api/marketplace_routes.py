"""
Public Marketplace API — Phase 4.
All endpoints are public (no auth required).
"""
from typing import Literal, Optional
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from sqlalchemy import text
from app.core.database import get_db
from app.core.deps import require_studio_ctx, AuthContext
from app.core.limiter import limiter, rate_limit
from app.core.studio_access import raise_if_archived, studio_is_archived, studio_site_live
from app.db.deps import get_db as _get_db
from app.utils.logger import get_logger
from app.services.business_types import describe, resolve_with_note, type_lookup

log = get_logger(__name__)

from app.core.sites import logo_address
from app.api.marketplace_customer_routes import _get_customer_id, _verify_token
from app.services import review_moderation

router = APIRouter(prefix="/marketplace", tags=["Marketplace"])

# ── Plan definitions ──────────────────────────────────────────────────────────
# Used to be a hardcoded BIZFIND_PLANS dict here — a second, disconnected
# source of plan price/label/trial-length that never agreed with what an
# admin actually configured in the Plan Management Center (the `plans`
# table, app/models/module.py's Plan). Every former reader now queries that
# table directly (see bizfind_register, get_plans, get_plan_features below).

# BizFind-only plans (no BizControl access) are no longer sold — every
# business owner is managed through BizControl. Existing studios already on
# either plan keep working (see PLAN_MODULES safety net in start.py); this
# just blocks new signups from choosing them.
_RETIRED_PLAN_KEYS = {"bizfind_basic", "bizfind_pro"}


# ── Studio owner login (no slug required) ─────────────────────────────────────

class MarketplaceLoginIn(BaseModel):
    email: EmailStr
    password: str


@router.post("/auth/login", dependencies=[rate_limit("10/minute")])
def marketplace_login(request: Request, payload: MarketplaceLoginIn, db: Session = Depends(get_db)):
    """
    Login for business owners/staff via the BizFind portal — email+password
    only, same shared logic as BizControl's own /api/auth/login-by-email
    (app/services/auth_service.py), so the two never drift apart again (this
    endpoint used to have no 2FA support at all and a narrower role filter,
    purely from being a separate copy of the same logic).
    """
    from app.services.auth_service import (
        find_login_candidates, login_failed_error, raise_if_locked, reset_login_failures,
        create_pending_token, create_studio_selection_token, issue_full_tokens, studio_label,
    )

    candidates = find_login_candidates(db, payload.email, payload.password)

    if not candidates:
        # customers/src/app/studio/login/page.tsx turns the answer into words
        raise login_failed_error(db, str(payload.email), "סיסמה שגויה")

    if len(candidates) > 1:
        return {
            "requires_studio_selection": True,
            "selection_token": create_studio_selection_token([str(u.id) for u in candidates]),
            "studios": [studio_label(u) for u in candidates],
        }

    user = candidates[0]
    raise_if_locked(db, user)

    if user.totp_secret:
        return {
            "requires_2fa": True,
            "pending_token": create_pending_token(str(user.id), str(user.studio_id)),
        }
    reset_login_failures(db, user)
    return issue_full_tokens(user, db, user_agent=request.headers.get("user-agent"))


# ── Self-registration for business owners via BizFind ────────────────────────

class BizFindRegisterIn(BaseModel):
    business_name: str = Field(min_length=2, max_length=120)
    category: str = Field(min_length=1, max_length=60)
    # Distinct from studio category; optional for older clients.
    tax_business_type: Optional[Literal["osek_patur", "osek_murshe", "chevra_baam"]] = None
    category_other: Optional[str] = Field(None, max_length=60)   # the owner's words when the type is "other"
    city: str = Field(min_length=1, max_length=60)
    owner_name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=6)
    phone: Optional[str] = None
    # the rest of the business's details, in the same sign-up (owner, 2026-12-01: "no need to fill it twice") —
    # BizControl's first-steps page then skips its own details step (GET /studio/onboarding)
    address: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = Field(None, max_length=600)
    plan_key: str = "trial"   # kept for older sign-up pages — every new business starts with the free month


def _slugify(name: str) -> str:
    import re
    slug = name.lower().strip()
    # ASCII-only, not \w — \w in unicode mode (the previous flags=re.UNICODE)
    # matches Hebrew letters too, so an all-Hebrew business name (routine on
    # a Hebrew-first product) passed straight through as a literal Hebrew
    # slug. That round-trips inconsistently through URL encoding across
    # different code paths (a client-side Next.js navigation can hand back a
    # still-percent-encoded value for a non-ASCII route segment where an API
    # response carries the same slug as plain text), so an exact-match
    # lookup against it can silently never match. A name with no Latin
    # letters at all (the common case here) falls through to the "business"
    # fallback below, same as an empty name always did — the caller's
    # existing uniqueness loop (base_slug, then base_slug-1, -2, ...) handles
    # the rest.
    slug = re.sub(r"[^a-z0-9\s-]", "", slug)
    slug = re.sub(r"[\s_]+", "-", slug)
    slug = re.sub(r"-+", "-", slug).strip("-")
    return slug[:48] or "business"


@router.post("/auth/register", status_code=201, dependencies=[rate_limit("3/minute;10/hour")])
def bizfind_register(payload: BizFindRegisterIn, db: Session = Depends(get_db)):
    """Self-registration for business owners coming from BizFind."""
    from datetime import datetime, timezone, timedelta
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.user import User
    from app.models.refresh_token import RefreshToken
    from app.core.security import create_access_token, create_refresh_token
    from argon2 import PasswordHasher

    if payload.plan_key in _RETIRED_PLAN_KEYS:
        # Retired: BizFind-only plans (no BizControl access) are no longer sold —
        # every business owner is managed through BizControl. Existing studios
        # already on these plans keep working (see PLAN_MODULES in start.py).
        raise HTTPException(status_code=400, detail="תכנית זו הופסקה. כל בעלי העסקים מנוהלים כעת דרך BizControl.")

    # Reads the real plans table (Super Admin's Plan Management Center) —
    # not the old hardcoded BIZFIND_PLANS dict. That dict was a second,
    # disconnected source of trial length/pricing that never agreed with
    # what an admin configured — e.g. trial length was a literal `14` here
    # forever, no matter what Plan.trial_days on the 'trial' row said.
    # Every new business starts with the free month, everything open (owner, 2026-10-10) — a plan is chosen, and
    # paid for, when the month ends. A plan picked on an older sign-up page doesn't skip the month unpaid.
    listing_only = payload.plan_key == "listing_free"
    plan_key = "listing_free" if listing_only else "trial"
    from app.models.module import Plan
    plan = db.get(Plan, plan_key)
    if listing_only and (not plan or not plan.is_visible or not plan.is_purchasable or plan.price_cents != 0):
        raise HTTPException(status_code=400, detail="מסלול הכרטיס העסקי עדיין אינו זמין")
    if not plan or not plan.is_active:
        raise HTTPException(status_code=400, detail=f"תכנית לא חוקית: {plan_key}")

    ph = PasswordHasher()
    email = payload.email.lower().strip()

    # Prevent duplicate email
    from app.models.user import User as _User
    if db.scalar(select(_User).where(_User.email == email)):
        raise HTTPException(status_code=409, detail="כתובת המייל כבר רשומה במערכת")

    # Generate unique slug
    base_slug = _slugify(payload.business_name)
    slug = base_slug
    counter = 1
    while db.scalar(select(Studio).where(Studio.slug == slug)):
        slug = f"{base_slug}-{counter}"
        counter += 1

    # the free month's length comes from Plan.trial_days (the superadmin sets it)
    days = plan.trial_days
    expires = None if listing_only else datetime.now(timezone.utc) + timedelta(days=days)
    # a type from the one list (an older form's name maps to its type); "other" keeps the owner's words
    business_type, business_type_note = resolve_with_note(db, payload.category, payload.category_other)

    studio = Studio(
        id=uuid.uuid4(),
        name=payload.business_name.strip(),
        slug=slug,
        subscription_plan=plan.id,
        business_type=business_type,
        business_type_note=business_type_note,
        is_active=True,
        plan_expires_at=expires,
        is_platform=False,
    )
    db.add(studio)
    db.flush()

    # Save the owner's explicit VAT registration for the NEW business only.
    # Keep accounting setup incomplete; the existing wizard handles remaining details.
    if payload.tax_business_type is not None:
        from app.services import vat
        db.execute(text("""
            INSERT INTO invoice_settings (studio_id, business_type, business_name, vat_rate)
            VALUES (:sid, :bt, :name, :rate)
        """), {"sid": studio.id, "bt": payload.tax_business_type, "name": studio.name, "rate": vat.DEFAULT_RATE})

    # Studio settings — tag with category and city; enable marketplace visibility immediately.
    # studios + studio_settings are the single source of truth for profile data
    # (get_studio_profile / get_my_studio_profile already read only from here) —
    # no separate marketplace_profiles row is created anymore.
    settings = StudioSettings(
        studio_id=studio.id,
        studio_address=(payload.address or "").strip() or payload.city.strip(),
        marketplace_city=payload.city.strip(),
        marketplace_phone=payload.phone.strip() if payload.phone else None,
        marketplace_description=(payload.description or "").strip() or None,
        marketplace_visible=not listing_only,
        self_booking_enabled=False,
    )
    # Dashboard/payment estimates use this separate per-studio VAT percentage.
    if payload.tax_business_type is not None:
        settings.vat_percent = 0 if payload.tax_business_type == "osek_patur" else vat.DEFAULT_RATE
    db.add(settings)

    from app.services import email_verify
    owner = User(
        id=uuid.uuid4(),
        studio_id=studio.id,
        email=email,
        password_hash=ph.hash(payload.password),
        role="owner",
        display_name=payload.owner_name.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        is_active=True,
        # Self-signup owners start unverified — a verification email (a link and a code) is sent below, and the
        # app is closed to them until it's verified (services/email_verify)
        email_verified=False,
        email_verify_required=True,
    )
    verify_token, verify_code = email_verify.issue(owner)
    db.add(owner)
    db.flush()

    # Create the studio's subscription row — Subscription.status (not
    # Studio.is_active) is what plan_enforcement.py actually gates access
    # on, see app/core/billing.py. Called last (after studio/settings/owner
    # are all flushed) since it commits — everything above lands atomically
    # with it, nothing partial if this raises.
    from app.core.billing import apply_subscription_event
    apply_subscription_event(
        db, studio.id,
        "activated" if listing_only else "trial_started",
        source="customer",
        plan_id=plan.id,
        current_period_start=datetime.now(timezone.utc),
        current_period_end=expires,
        trial_ends_at=expires,
    )

    access = create_access_token({"user_id": str(owner.id), "studio_id": str(studio.id), "role": "owner"})
    refresh = create_refresh_token({"user_id": str(owner.id), "studio_id": str(studio.id)})
    db.add(RefreshToken(id=uuid.uuid4(), studio_id=studio.id, user_id=owner.id, token=refresh, is_revoked=False))
    db.commit()

    # Post-registration emails (best-effort — never fail the registration if email
    # sending has a hiccup; the studio + owner are already committed above).
    from app.services.email_center import send_email
    from app.utils.email_templates import verify_email_html, new_business_admin_email_html

    verify_link = email_verify.link(verify_token)
    try:
        # send_email() never raises on a normal send failure (missing API key,
        # provider rejection, etc.) — it swallows that internally and returns
        # False, so the old bare try/except here never actually caught the
        # realistic failure case, only a genuine bug (e.g. in the template
        # itself). Checking the return value is what makes a broken signup
        # email pipeline visible at all instead of silently losing every new
        # owner's verification email with zero record anyone could act on.
        email_sent = send_email(
            db,
            to_email=email,
            subject="אימות כתובת המייל — BizControl",
            html_content=verify_email_html(payload.owner_name.strip(), verify_link, verify_code),
            from_name="BizControl",
            studio_id=str(studio.id),
            template_key="verify_email",
            email_type="system",
        )
        if not email_sent:
            log.error("[bizfind_register] verification email did not send for studio %s (%s)", studio.id, email)
            from app.services.integration_alerts import alert_integration_failure
            alert_integration_failure(
                db, "Signup verification email",
                f"studio_id={studio.id} email={email} — send_email() returned False",
                force=True,
            )
    except Exception as e:
        log.warning("[bizfind_register] verification email failed: %s", e)

    try:
        send_email(
            db,
            to_email="bizcontrol.system@gmail.com",
            subject=f"עסק חדש נרשם: {studio.name}",
            html_content=new_business_admin_email_html(
                business_name=studio.name,
                owner_name=payload.owner_name.strip(),
                email=email,
                phone=payload.phone.strip() if payload.phone else "—",
                plan_label=plan.display_name,
                city=payload.city.strip(),
            ),
            from_name="BizControl",
            template_key="new_business_admin",
            email_type="system",
        )
    except Exception as e:
        log.warning("[bizfind_register] admin notification email failed: %s", e)

    return {
        "access_token": access,
        "refresh_token": refresh,
        "token_type": "bearer",
        "studio_slug": slug,
        "plan_key": plan_key,
        "plan_label": plan.display_name,
        "scope_bizcontrol": plan.scope_bizcontrol,
        "trial_days": days,
        "plan_expires_at": expires.isoformat() if expires else None,
    }


class VerifyEmailIn(BaseModel):
    token: str


@router.post("/auth/verify-email", dependencies=[rate_limit("10/minute")])
def verify_email(payload: VerifyEmailIn, db: Session = Depends(get_db)):
    """Public — confirm a business owner's email from the link in the
    verification email. Token lives in users.email_verify_token; valid 7 days."""
    from app.models.user import User

    token = (payload.token or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="חסר טוקן אימות")

    user = db.scalar(select(User).where(User.email_verify_token == token))
    if not user:
        # Either invalid, or already verified (token cleared) — treat as done so a
        # second click on the link still shows success rather than an error.
        raise HTTPException(status_code=400, detail="קישור האימות אינו תקף או שכבר נעשה בו שימוש")

    from app.services import email_verify
    if email_verify.expired(user):
        raise HTTPException(status_code=400, detail="קישור האימות פג תוקף — יש לבקש שליחה חוזרת")

    email_verify.mark_verified(user)
    db.commit()
    return {"ok": True, "email": user.email}


@router.get("/plans")
def get_plans(db: Session = Depends(get_db)):
    """Public endpoint — returns available BizFind plans with their feature flags.
    Reads the real plans table (Super Admin's Plan Management Center) instead
    of the old hardcoded BIZFIND_PLANS dict — an admin editing a plan's price
    or the trial's length here now actually shows up at signup, which it
    never did before (two disconnected sources of the same facts). Same
    response shape as before (key/label/price_ils/days/scope_bizcontrol/
    is_trial/features) — zero frontend change needed (for-business/pricing,
    web/onboarding both already read this endpoint).

    is_purchasable OR id='trial' reproduces exactly the old dict's
    membership (starter/pro/studio + trial) — free/enterprise/platform stay
    excluded (never in the old dict either; admin/manually-assigned only),
    and bizfind_basic/bizfind_pro stay excluded too since they're seeded
    not-purchasable (they were previously excluded via a separate retired-
    keys check — same outcome here, just via the same is_purchasable flag
    already used to hide them from admin/packages).
    Feature flags still come from bizfind_plan_features, keyed by the same
    plan id string as before — unifying that separate features system is
    out of scope for this pass (see project_bizfind_bizcontrol_unification
    memory: 'unifying the two parallel plan/feature systems' is still a
    later, larger step)."""
    from app.models.module import Plan

    rows = db.query(Plan).filter(
        Plan.is_active == True,  # noqa: E712
        Plan.is_visible == True,  # noqa: E712
        Plan.scope_bizcontrol == True,  # noqa: E712
        (Plan.is_purchasable == True) | (Plan.id == "trial"),  # noqa: E712
        Plan.kind == "management",                 # an advertising plan is sold apart (the commercial plan, T01)
    ).order_by(Plan.sort_order).all()

    plans = []
    for p in rows:
        features = db.execute(
            text("""
                SELECT feature_key, feature_label, is_enabled, limit_value
                FROM bizfind_plan_features
                WHERE plan_code = :plan
                ORDER BY feature_key
            """),
            {"plan": p.id},
        ).fetchall()
        is_trial = p.id == "trial"
        plans.append({
            "key": p.id,
            "label": p.display_name,
            "price_ils": p.price_cents // 100,
            "days": p.trial_days if is_trial else p.billing_period_days,
            "scope_bizcontrol": p.scope_bizcontrol,
            "is_trial": is_trial,
            "features": [
                {
                    "key": r[0],
                    "label": r[1],
                    "enabled": r[2],
                    "limit": r[3],
                }
                for r in features
            ],
        })
    return plans


@router.get("/plans/{plan_code}/features")
def get_plan_features(plan_code: str, db: Session = Depends(get_db)):
    """Returns feature flags for a specific plan.

    DEPRECATED (2026-08-03): no known frontend caller found in the
    BizFind/BizControl unification audit — only the base GET /plans is
    called (web/onboarding). Pre-existing, unrelated to that refactor.
    Logging real usage before considering removal.
    """
    log.warning("[deprecated-endpoint] GET /marketplace/plans/%s/features called", plan_code)
    from app.models.module import Plan
    if not db.get(Plan, plan_code):
        raise HTTPException(status_code=404, detail=f"תכנית לא קיימת: {plan_code}")
    rows = db.execute(
        text("""
            SELECT feature_key, feature_label, is_enabled, limit_value
            FROM bizfind_plan_features
            WHERE plan_code = :plan
            ORDER BY feature_key
        """),
        {"plan": plan_code},
    ).fetchall()
    return {
        "plan_code": plan_code,
        "features": [{"key": r[0], "label": r[1], "enabled": r[2], "limit": r[3]} for r in rows],
    }


# ── Onboarding profile update (used by BizControl /onboarding wizard) ────────

class OnboardingProfileIn(BaseModel):
    business_name: Optional[str] = None
    description: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    whatsapp: Optional[str] = None
    category: Optional[str] = None
    category_other: Optional[str] = None
    completed_onboarding: Optional[bool] = None


@router.patch("/studio/me")
def patch_my_studio_profile(
    payload: OnboardingProfileIn,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """Update studio profile — used by BizControl onboarding wizard."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings

    studio = db.get(Studio, ctx.studio_id)
    settings = db.get(StudioSettings, ctx.studio_id)
    if not studio or not settings:
        raise HTTPException(404, "Studio not found")

    if payload.business_name is not None:
        studio.name = payload.business_name.strip()
    if payload.description is not None:
        settings.marketplace_description = payload.description.strip() or None
    if payload.city is not None:
        settings.marketplace_city = payload.city.strip() or None
    if payload.address is not None:
        settings.studio_address = payload.address.strip() or None
    if payload.phone is not None:
        settings.marketplace_phone = payload.phone.strip() or None
    if payload.whatsapp is not None:
        settings.marketplace_whatsapp = payload.whatsapp.strip() or None
    if payload.category is not None:
        studio.business_type, studio.business_type_note = resolve_with_note(db, payload.category, payload.category_other)

    db.commit()
    return {"ok": True}


@router.get("/studio/onboarding")
def my_onboarding_details(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """What BizControl's first-steps page (web /onboarding) already knows about the business — a business that
    signed up on BizFind gave its type, city, phone, address and description there, so the page goes straight to
    the plans instead of asking again (owner, 2026-12-01). The address is left empty when it is only the city (an
    older sign-up wrote the city there)."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    studio = db.get(Studio, ctx.studio_id)
    settings = db.get(StudioSettings, ctx.studio_id)
    if not studio:
        raise HTTPException(404, "Studio not found")
    city = (settings.marketplace_city if settings else None) or None
    address = (settings.studio_address if settings else None) or None
    return {
        "business_name": studio.name,
        "category": studio.business_type,
        "category_other": studio.business_type_note,
        "city": city,
        "address": None if address and city and address.strip() == city.strip() else address,
        "phone": (settings.marketplace_phone if settings else None) or None,
        "description": (settings.marketplace_description if settings else None) or None,
    }


# ── Free business listing ───────────────────────────────────────────────────
def _listing_owner(ctx: AuthContext, db: Session):
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.user import User
    if ctx.role != "owner":
        raise HTTPException(403, "רק בעל העסק רשאי לנהל את הכרטיס")
    studio = db.get(Studio, ctx.studio_id)
    settings = db.get(StudioSettings, ctx.studio_id)
    user = db.get(User, ctx.user_id)
    if not studio or not settings or not user:
        raise HTTPException(404, "העסק לא נמצא")
    if studio.subscription_plan != "listing_free":
        raise HTTPException(403, "חשבון זה מנוהל דרך BizControl")
    return studio, settings, user


class ListingProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=600)
    city: str = Field(default="", max_length=64)
    address: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=32)
    whatsapp: str = Field(default="", max_length=32)
    hours: str = Field(default="", max_length=1000)
    website: str = Field(default="", max_length=255)
    instagram: str = Field(default="", max_length=255)
    marketplace_visible: bool = False


@router.get("/listing/availability")
def listing_availability(db: Session = Depends(get_db)):
    from app.models.module import Plan
    plan = db.get(Plan, "listing_free")
    return {"available": bool(plan and plan.is_active and plan.is_visible and plan.is_purchasable and plan.price_cents == 0)}


@router.get("/listing/profile")
def get_listing_profile(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.models.studio_review import StudioReview
    studio, settings, user = _listing_owner(ctx, db)
    rating, review_count = db.execute(select(func.avg(StudioReview.rating), func.count(StudioReview.id)).where(
        StudioReview.studio_id == studio.id, StudioReview.is_approved == True)).one()  # noqa: E712
    tax_business_type = db.scalar(text("SELECT business_type FROM invoice_settings WHERE studio_id=:sid"), {"sid": studio.id})
    from app.models.subscription import SubscriptionEvent
    trial_used = db.scalar(select(SubscriptionEvent.id).where(
        SubscriptionEvent.studio_id == studio.id, SubscriptionEvent.event_type == "trial_started").limit(1)) is not None
    return {
        "trial_used": trial_used,
        "name": studio.name, "slug": studio.slug, "description": settings.marketplace_description or "",
        "city": settings.marketplace_city or "", "address": settings.studio_address or "",
        "phone": settings.marketplace_phone or "", "whatsapp": settings.marketplace_whatsapp or "",
        "hours": settings.marketplace_hours or "", "website": settings.marketplace_website or "",
        "instagram": settings.marketplace_instagram or "", "marketplace_visible": bool(settings.marketplace_visible),
        "logo_url": logo_address(studio.logo_url, settings.logo_filename), "cover_url": settings.marketplace_cover_url,
        "email_verified": bool(user.email_verified), "rating": float(rating) if rating else None,
        "review_count": int(review_count or 0), "tax_business_type": tax_business_type,
    }


@router.patch("/listing/profile")
def save_listing_profile(payload: ListingProfileIn, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    studio, settings, user = _listing_owner(ctx, db)
    if payload.marketplace_visible and not user.email_verified:
        raise HTTPException(403, "יש לאמת את כתובת המייל לפני פרסום הכרטיס")
    if payload.marketplace_visible and (not payload.city.strip() or not payload.phone.strip()):
        raise HTTPException(400, "נדרשים עיר וטלפון לפרסום הכרטיס")
    if not payload.name.strip() or len(payload.name.strip()) < 2:
        raise HTTPException(400, "שם העסק חייב להכיל לפחות שתי אותיות")
    studio.name = payload.name.strip()
    settings.marketplace_description = payload.description.strip() or None
    settings.marketplace_city = payload.city.strip() or None
    settings.studio_address = payload.address.strip() or None
    settings.marketplace_phone = payload.phone.strip() or None
    settings.marketplace_whatsapp = payload.whatsapp.strip() or None
    settings.marketplace_hours = payload.hours.strip() or None
    for key in ("website", "instagram"):
        val = getattr(payload, key).strip()
        if val and not val.startswith(("https://", "http://")):
            raise HTTPException(400, "יש להזין קישור תקין שמתחיל ב-https://")
        setattr(settings, "marketplace_" + key, val or None)
    settings.marketplace_visible = payload.marketplace_visible
    # A listing never accepts online appointments until the owner upgrades.
    settings.self_booking_enabled = False
    db.commit()
    return {"ok": True}


class ListingServiceIn(BaseModel):
    name: str = Field(min_length=2, max_length=128)
    description: str = Field(default="", max_length=600)
    price_cents: int = Field(default=0, ge=0, le=100000000)
    duration_minutes: int | None = Field(default=None, ge=5, le=480)


def _listing_service_payload(service):
    return {"id": str(service.id), "name": service.name, "description": service.description or "",
            "price_cents": service.price_cents, "duration_minutes": None if service.duration_varies else service.duration_minutes}


@router.get("/listing/services")
def listing_services(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.models.service import Service
    _listing_owner(ctx, db)
    rows = db.scalars(select(Service).where(Service.studio_id == ctx.studio_id,
                       Service.is_active == True).order_by(Service.sort_order, Service.name)).all()  # noqa: E712
    return [_listing_service_payload(row) for row in rows]


@router.post("/listing/services", status_code=201)
def create_listing_service(payload: ListingServiceIn, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.models.service import Service
    _listing_owner(ctx, db)
    if len(payload.name.strip()) < 2:
        raise HTTPException(400, "נדרש שם שירות")
    svc = Service(studio_id=ctx.studio_id, name=payload.name.strip(), description=payload.description.strip() or None,
                  price_cents=payload.price_cents, duration_minutes=payload.duration_minutes or 60,
                  duration_varies=payload.duration_minutes is None, is_bookable_online=False, is_active=True,
                  requires_deposit=False, send_aftercare=False)
    db.add(svc)
    db.commit()
    db.refresh(svc)
    return _listing_service_payload(svc)


@router.put("/listing/services/{service_id}")
def update_listing_service(service_id: uuid.UUID, payload: ListingServiceIn, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.models.service import Service
    _listing_owner(ctx, db)
    svc = db.scalar(select(Service).where(Service.id == service_id, Service.studio_id == ctx.studio_id, Service.is_active == True))  # noqa: E712
    if not svc:
        raise HTTPException(404, "השירות לא נמצא")
    if len(payload.name.strip()) < 2:
        raise HTTPException(400, "נדרש שם שירות")
    svc.name, svc.description, svc.price_cents = payload.name.strip(), payload.description.strip() or None, payload.price_cents
    svc.duration_minutes, svc.duration_varies = payload.duration_minutes or 60, payload.duration_minutes is None
    svc.is_bookable_online = False
    db.commit()
    return _listing_service_payload(svc)


@router.delete("/listing/services/{service_id}", status_code=204)
def remove_listing_service(service_id: uuid.UUID, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.models.service import Service
    _listing_owner(ctx, db)
    svc = db.scalar(select(Service).where(Service.id == service_id, Service.studio_id == ctx.studio_id))
    if not svc:
        raise HTTPException(404, "השירות לא נמצא")
    # Archive, don't delete scheduling history.
    svc.is_active = False
    svc.is_bookable_online = False
    db.commit()


class ListingUpgradeIn(BaseModel):
    tax_business_type: Optional[Literal["osek_patur", "osek_murshe", "chevra_baam"]] = None


@router.post("/listing/upgrade")
def upgrade_listing(payload: Optional[ListingUpgradeIn] = None, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from datetime import datetime, timezone, timedelta
    from app.models.studio import Studio
    from app.models.subscription import SubscriptionEvent
    from app.models.module import Plan
    from app.core.billing import apply_subscription_event
    studio, settings, user = _listing_owner(ctx, db)
    if not user.email_verified:
        raise HTTPException(403, "יש לאמת את כתובת המייל לפני פתיחת היומן")
    studio = db.scalar(select(Studio).where(Studio.id == ctx.studio_id).with_for_update())
    if studio.subscription_plan != "listing_free":
        raise HTTPException(409, "המערכת כבר הופעלה")
    if db.scalar(select(SubscriptionEvent.id).where(
        SubscriptionEvent.studio_id == studio.id, SubscriptionEvent.event_type == "trial_started").limit(1)):
        raise HTTPException(409, "חודש הניסיון כבר נוצל — פנו לתמיכה")
    plan = db.get(Plan, "trial")
    if not plan or not plan.is_active or plan.trial_days <= 0:
        raise HTTPException(400, "חודש ניסיון אינו זמין כרגע")
    # Collect tax details only when management is first enabled. Never overwrite existing accounting settings.
    tax_business_type = db.scalar(text("SELECT business_type FROM invoice_settings WHERE studio_id=:sid"), {"sid": studio.id})
    if tax_business_type is None:
        if payload is None or payload.tax_business_type is None:
            raise HTTPException(400, "יש לבחור את סיווג העסק לצורך מע״מ לפני פתיחת היומן")
        from app.services import vat
        db.execute(text("""INSERT INTO invoice_settings (studio_id, business_type, business_name, vat_rate)
                            VALUES (:sid, :bt, :name, :rate)"""),
                   {"sid": studio.id, "bt": payload.tax_business_type, "name": studio.name, "rate": vat.DEFAULT_RATE})
        settings.vat_percent = 0 if payload.tax_business_type == "osek_patur" else vat.DEFAULT_RATE
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=plan.trial_days)
    studio.subscription_plan = plan.id
    studio.plan_expires_at = expires
    # One studio, one user, one slug; keep the same settings, gallery and reviews.
    apply_subscription_event(db, studio.id, "trial_started", source="customer", plan_id=plan.id,
                             current_period_start=now, current_period_end=expires, trial_ends_at=expires)
    return {"ok": True, "next": "/onboarding", "trial_days": plan.trial_days}


# ── Smart studio profile for dashboard (authenticated) ────────────────────────

@router.get("/studio/me")
def get_my_studio_profile(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Returns full studio profile for BizFind dashboard — merges marketplace + BizControl data.

    DEPRECATED (2026-08-03): no known frontend caller as of the BizFind/
    BizControl unification audit — the old studio/dashboard was its only
    caller and is now a redirect stub; the PATCH variant of this same path
    is still used (web/onboarding) and is unaffected. Logging real usage
    before considering removal.
    """
    log.warning("[deprecated-endpoint] GET /marketplace/studio/me called by studio %s", ctx.studio_id)
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.service import Service
    from sqlalchemy import text as _text

    studio = db.get(Studio, ctx.studio_id)
    settings = db.get(StudioSettings, ctx.studio_id)
    if not studio or not settings:
        raise HTTPException(404, "Studio not found")

    gallery_count = db.scalar(
        _text("SELECT COUNT(*) FROM studio_gallery WHERE studio_id=:sid"),
        {"sid": str(ctx.studio_id)}
    ) or 0

    services = db.scalars(
        select(Service).where(Service.studio_id == ctx.studio_id, Service.is_active == True)  # noqa
        .order_by(Service.sort_order)
    ).all()

    # Smart defaults: fall back to BizControl fields when marketplace fields are empty
    description = (
        settings.marketplace_description
        or settings.landing_page_description
        or None
    )
    phone = settings.marketplace_phone or None
    instagram = settings.marketplace_instagram or settings.review_link_instagram or None
    facebook = settings.marketplace_facebook or settings.review_link_facebook or None

    return {
        "studio_id": str(studio.id),
        "slug": studio.slug,
        "name": studio.name,
        "business_type": studio.business_type or "other",
        "logo_url": logo_address(studio.logo_url, settings.logo_filename),
        "primary_color": studio.primary_color or "#7c3aed",
        "subscription_plan": getattr(studio, "subscription_plan", "free"),
        "cover_url": settings.marketplace_cover_url,
        "gallery_count": gallery_count,
        # Marketplace fields with smart defaults
        "marketplace_visible": settings.marketplace_visible,
        "description": description,
        "city": settings.marketplace_city,
        "phone": phone,
        "address": settings.studio_address,
        "map_link": settings.studio_map_link,
        "instagram": instagram,
        "whatsapp": settings.marketplace_whatsapp,
        "facebook": facebook,
        "tiktok": settings.marketplace_tiktok,
        "website": settings.marketplace_website,
        "youtube": settings.marketplace_youtube,
        "hours": settings.marketplace_hours,
        "services": [
            {
                "id": str(s.id), "name": s.name, "duration_minutes": s.duration_minutes,
                "duration_varies": bool(s.duration_varies),
                "price_ils": s.price_cents / 100, "color": s.color,
                "description": s.description, "is_bookable_online": s.is_bookable_online,
            }
            for s in services
        ],
    }


def _get_gallery(db: Session, studio_id) -> list[str]:
    rows = db.execute(
        text("SELECT url FROM studio_gallery WHERE studio_id=:sid ORDER BY sort_order, created_at LIMIT 20"),
        {"sid": str(studio_id)}
    ).fetchall()
    return [r[0] for r in rows]

def _type_fields(lookup: dict, key: str | None) -> dict:
    """How a stored business type is shown on BizFind — from the one list (app/services/business_types.py)."""
    t = describe(lookup, key)
    return {"business_type": t["key"], "business_type_label": t["label"],
            "business_type_icon": t["icon"], "business_type_color": t["color"]}


# ── Search / List ─────────────────────────────────────────────────────────────

@router.get("")
def search_marketplace(
    q: Optional[str] = Query(None, description="Search by name"),
    business_type: Optional[str] = Query(None),
    city: Optional[str] = Query(None),
    limit: int = Query(20, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Search and list marketplace-visible studios."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.studio_review import StudioReview

    stmt = (
        select(Studio, StudioSettings)
        .join(StudioSettings, StudioSettings.studio_id == Studio.id)
        .where(
            Studio.is_active == True,  # noqa
            Studio.is_platform == False,  # noqa
            StudioSettings.marketplace_visible == True,  # noqa
            studio_site_live(),  # an archived studio (subscription ended) drops out of BizFind
        )
    )

    if q:
        stmt = stmt.where(Studio.name.ilike(f"%{q}%"))
    if business_type:
        stmt = stmt.where(Studio.business_type == business_type)
    if city:
        stmt = stmt.where(StudioSettings.marketplace_city.ilike(f"%{city}%"))

    stmt = stmt.order_by(Studio.name).offset(offset).limit(limit)
    rows = db.execute(stmt).all()

    result = []
    types = type_lookup(db)
    for studio, settings in rows:
        # Avg rating
        avg_rating = db.scalar(
            select(func.avg(StudioReview.rating)).where(
                StudioReview.studio_id == studio.id,
                StudioReview.is_approved == True,  # noqa
            )
        )
        review_count = db.scalar(
            select(func.count(StudioReview.id)).where(
                StudioReview.studio_id == studio.id,
                StudioReview.is_approved == True,  # noqa
            )
        ) or 0

        result.append({
            "id": str(studio.id),
            "slug": studio.slug,
            "name": studio.name,
            **_type_fields(types, studio.business_type),
            "logo_url": logo_address(studio.logo_url, settings.logo_filename),
            "cover_url": settings.marketplace_cover_url,
            "city": settings.marketplace_city,
            "description": settings.marketplace_description,
            "primary_color": studio.primary_color or "#7c3aed",
            "self_booking_enabled": settings.self_booking_enabled,
            "avg_rating": round(float(avg_rating), 1) if avg_rating else None,
            "review_count": review_count,
            "is_claimed": True,
        })

    # Unclaimed BizFind imports, merged into the same list. No live Google
    # lookup here (would be N+1 API calls per search) — but if a business
    # was already matched (either eagerly at import time, or lazily from an
    # earlier profile-page view), that match is just a cached row, so
    # showing its cover photo costs nothing extra: constructing the proxy
    # URL doesn't call Google, only actually loading the image does, later,
    # in the browser.
    remaining = max(limit - len(result), 0)
    if remaining:
        conditions = ["b.claim_status = 'unclaimed'"]
        params: dict = {"limit": remaining}
        if q:
            conditions.append("b.name ILIKE :q")
            params["q"] = f"%{q}%"
        if business_type:
            conditions.append("b.category = :business_type")
            params["business_type"] = business_type
        if city:
            conditions.append("b.city ILIKE :city")
            params["city"] = f"%{city}%"
        where = " AND ".join(conditions)
        biz_rows = db.execute(
            text(f"""
                SELECT b.id, b.slug, b.name, b.category, b.city, b.description,
                       (SELECT 1 FROM business_sources bs WHERE bs.business_id = b.id AND bs.source = 'google') AS has_google
                FROM businesses b WHERE {where} ORDER BY b.name LIMIT :limit
            """),
            params,
        ).fetchall()
        for b in biz_rows:
            result.append({
                "id": str(b.id),
                "slug": b.slug,
                "name": b.name,
                **_type_fields(types, b.category),
                "logo_url": None,
                "cover_url": f"/api/businesses/{b.id}/photo/0" if b.has_google else None,
                "city": b.city,
                "description": b.description,
                "primary_color": "#7c3aed",
                "self_booking_enabled": False,
                "avg_rating": None,
                "review_count": 0,
                "is_claimed": False,
            })

    return {"studios": result, "total": len(result), "offset": offset}


@router.get("/sitemap")
def sitemap_entries(db: Session = Depends(get_db)):
    """Every business BizFind shows — for its sitemap.xml, so Google finds each business's page (owner, 2026-10-13:
    "every business with its own page, found on Google through us"). The same rule as the search: active, shown on
    BizFind, its site not archived; businesses that joined (not the directory's imports)."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    rows = db.execute(
        select(Studio.slug, Studio.business_type, StudioSettings.marketplace_city)
        .join(StudioSettings, StudioSettings.studio_id == Studio.id)
        .where(Studio.is_active == True, Studio.is_platform == False,  # noqa: E712
               StudioSettings.marketplace_visible == True, studio_site_live())  # noqa: E712
        .order_by(Studio.slug)
    ).all()
    return [{"slug": slug, "business_type": bt or "other", "city": (city or "").strip() or None} for slug, bt, city in rows if slug]


@router.get("/areas")
def area_list(db: Session = Depends(get_db)):
    """Every "field + city" BizFind has businesses in — its pages (services/bizfind_areas.py)."""
    from app.services.bizfind_areas import areas
    return areas(db)


@router.get("/areas/{business_type}/{city}")
def area_detail(business_type: str, city: str, db: Session = Depends(get_db)):
    """A "field + city" page — "ספרים בראשון לציון" (services/bizfind_areas.py)."""
    from app.services.bizfind_areas import area_page
    page = area_page(db, business_type, city)
    if page is None:
        raise HTTPException(404, "אין עסקים כאלה בעיר הזאת ב-BizFind")
    return page


@router.get("/hero-slides")
def get_hero_slides(db: Session = Depends(get_db)):
    """Return active hero carousel slides ordered by sort_order."""
    rows = db.execute(
        text("SELECT id, url, label, sort_order FROM hero_slides WHERE is_active=true ORDER BY sort_order, created_at")
    ).fetchall()
    return [{"id": str(r[0]), "url": r[1], "label": r[2], "sort_order": r[3]} for r in rows]


@router.get("/categories")
def get_categories(db: Session = Depends(get_db)):
    """Return business type categories with counts — real studios plus
    unclaimed BizFind imports, merged, so the filter bar reflects everything
    actually shown in search (see search_marketplace)."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings

    counts: dict[str, int] = {}

    studio_counts = db.execute(
        select(Studio.business_type, func.count(Studio.id))
        .join(StudioSettings, StudioSettings.studio_id == Studio.id)
        .where(Studio.is_active == True, StudioSettings.marketplace_visible == True, studio_site_live())  # noqa
        .group_by(Studio.business_type)
    ).all()
    for bt, count in studio_counts:
        counts[bt or "other"] = counts.get(bt or "other", 0) + count

    business_counts = db.execute(
        text("SELECT category, COUNT(*) FROM businesses WHERE claim_status='unclaimed' GROUP BY category")
    ).all()
    for category, count in business_counts:
        counts[category or "other"] = counts.get(category or "other", 0) + count

    types = type_lookup(db)
    merged: dict[str, int] = {}
    for bt, count in counts.items():   # an unknown stored value counts as "other", like it is shown
        key = describe(types, bt)["key"]
        merged[key] = merged.get(key, 0) + count
    return [
        {"id": key, "label": describe(types, key)["label"], "icon": describe(types, key)["icon"],
         "color": describe(types, key)["color"], "count": count}
        for key, count in merged.items()
    ]


@router.get("/cities")
def search_cities(q: str = Query(..., min_length=1, max_length=40), limit: int = Query(8, le=20)):
    """City name autocomplete for the marketplace search box — matches
    against a curated list of real Israeli localities (see
    app/data/israel_cities.py for scope/source). Prefix matches rank first,
    substring matches fill any remaining slots."""
    from app.data.israel_cities import ISRAEL_CITIES

    needle = q.strip()
    if not needle:
        return []

    prefix = [c for c in ISRAEL_CITIES if c.startswith(needle)]
    if len(prefix) >= limit:
        return sorted(prefix, key=len)[:limit]

    substring = [c for c in ISRAEL_CITIES if needle in c and c not in prefix]
    return sorted(prefix, key=len) + sorted(substring, key=len)[:limit - len(prefix)]


# ── Studio profile ────────────────────────────────────────────────────────────

def _classes_open(db: Session, studio) -> bool:
    from app.services.class_self_booking import open_to_clients
    try:
        return open_to_clients(db, studio)
    except Exception:                        # never let the profile page fail over this — but say so
        import logging
        logging.getLogger(__name__).exception("has_classes failed for studio %s", getattr(studio, "id", None))
        return False


def _viewer_id(authorization: Optional[str]) -> Optional[str]:
    """The signed-in BizFind customer looking at a public page, if any — a public page never fails on the token."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    try:
        return _verify_token(authorization[7:])
    except HTTPException:
        return None


@router.get("/{slug}")
def get_studio_profile(slug: str, db: Session = Depends(get_db), authorization: Optional[str] = Header(None)):
    """Full public profile: info, services, reviews. For a signed-in customer, without the reviews they reported or
    whose writer they blocked, and with what the review form needs to know about them (`viewer`)."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.service import Service
    from app.models.studio_review import StudioReview
    from app.models.user import User

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        # Falls back to an unclaimed BizFind import (businesses table) — a
        # real Studio always wins on a slug collision, checked first above.
        unclaimed = _get_unclaimed_business_profile(db, slug)
        if unclaimed:
            return unclaimed
        raise HTTPException(404, "Studio not found")
    raise_if_archived(db, studio)

    settings = db.get(StudioSettings, studio.id)
    if not settings or not settings.marketplace_visible:
        raise HTTPException(403, "Profile not public")

    services = db.scalars(
        select(Service).where(
            Service.studio_id == studio.id, Service.is_active == True  # noqa
        ).order_by(Service.sort_order)
    ).all()

    reviews = db.scalars(
        select(StudioReview).where(
            StudioReview.studio_id == studio.id,
            StudioReview.is_approved == True,  # noqa
        ).order_by(StudioReview.created_at.desc()).limit(20)
    ).all()

    artists = db.scalars(
        select(User).where(
            User.studio_id == studio.id,
            User.is_active == True,  # noqa
            User.role.in_(["artist", "owner", "admin"]),
        )
    ).all()

    avg_rating = db.scalar(
        select(func.avg(StudioReview.rating)).where(
            StudioReview.studio_id == studio.id, StudioReview.is_approved == True  # noqa
        )
    )
    me = _viewer_id(authorization)
    hidden = review_moderation.hidden_for(db, me)

    return {
        "id": str(studio.id),
        "slug": studio.slug,
        "name": studio.name,
        **_type_fields(type_lookup(db), studio.business_type),
        "logo_url": logo_address(studio.logo_url, settings.logo_filename),
        "cover_url": settings.marketplace_cover_url,
        "primary_color": studio.primary_color or "#7c3aed",
        "locale": getattr(settings, "default_locale", None) or "he",   # the business's language
        "description": settings.marketplace_description,
        "city": settings.marketplace_city,
        "address": settings.studio_address,
        "map_link": settings.studio_map_link,
        "phone": settings.marketplace_phone,
        "whatsapp": settings.marketplace_whatsapp,
        "instagram": settings.marketplace_instagram,
        "facebook": settings.marketplace_facebook,
        "tiktok": settings.marketplace_tiktok,
        "website": settings.marketplace_website,
        "youtube": settings.marketplace_youtube,
        "hours": settings.marketplace_hours,
        "portfolio_link": settings.studio_portfolio_link,
        "review_link_google": settings.review_link_google,
        "listing_only": studio.subscription_plan == "listing_free",
        "self_booking_enabled": bool(settings.self_booking_enabled and studio.subscription_plan != "listing_free"),
        "has_classes": studio.subscription_plan != "listing_free" and _classes_open(db, studio),          # clients book group classes here (their membership)
        "services": [
            {
                "id": str(s.id), "name": s.name, "duration_minutes": s.duration_minutes,
                "duration_varies": bool(s.duration_varies),
                "price_ils": s.price_cents / 100, "color": s.color,
                "description": s.description, "is_bookable_online": s.is_bookable_online,
            }
            for s in services
        ],
        "artists": [] if studio.subscription_plan == "listing_free" else [{"id": str(a.id), "name": a.display_name or a.email} for a in artists],
        "reviews": [
            {
                "id": str(r.id), "client_name": r.client_name,
                "rating": r.rating, "comment": r.comment,
                "created_at": r.created_at.isoformat(),
                "mine": me is not None and str(r.customer_id) == me,
            }
            for r in reviews if str(r.id) not in hidden
        ],
        "avg_rating": round(float(avg_rating), 1) if avg_rating else None,
        "review_count": len(reviews),
        "gallery": _get_gallery(db, studio.id),
        "is_claimed": True,
        "viewer": review_moderation.viewer(db, me),
    }


def _get_unclaimed_business_profile(db: Session, slug: str) -> Optional[dict]:
    """Same response shape as get_studio_profile (minus fields that don't
    exist yet for an unclaimed business — services/artists/reviews stay
    empty), plus is_claimed=False and business_id for the inline Claim
    flow. See app/api/business_routes.py for the Claim endpoints themselves
    and app/services/google_places.py for how photos/rating/hours are
    fetched live rather than stored."""
    row = db.execute(
        text("""
            SELECT id, slug, name, category, city, address, phone, latitude, longitude,
                   description, opening_hours, claim_status
            FROM businesses WHERE slug = :slug
        """),
        {"slug": slug},
    ).fetchone()
    if not row or row.claim_status == "claimed":
        return None

    business_id = str(row.id)
    photo_urls: list[str] = []
    rating = rating_count = None
    address = row.address
    phone = row.phone
    google_reviews: list[dict] = []
    category_type = _type_fields(type_lookup(db), row.category)
    category_label = category_type["business_type_label"]

    src = db.execute(
        text("SELECT external_id FROM business_sources WHERE business_id=:bid AND source='google'"),
        {"bid": business_id},
    ).fetchone()
    place_id = src[0] if src else None
    if not place_id:
        from app.services.google_places import find_place_id
        # Category label helps Google's ranking pick the right *kind* of
        # place when there's no real address to disambiguate with (OSM
        # imports very often have none).
        place_id = find_place_id(row.name, row.address, row.city, category_label)
        if place_id:
            db.execute(
                text("""
                    INSERT INTO business_sources (id, business_id, source, external_id, source_url)
                    VALUES (:id, :bid, 'google', :eid, :url)
                    ON CONFLICT (source, external_id) DO NOTHING
                """),
                {"id": str(uuid.uuid4()), "bid": business_id, "eid": place_id,
                 "url": f"https://www.google.com/maps/place/?q=place_id:{place_id}"},
            )
            db.commit()

    if place_id:
        from app.services.google_places import get_place_details
        details = get_place_details(place_id)
        if details:
            photo_urls = [f"/api/businesses/{business_id}/photo/{i}" for i in range(len(details["photo_names"]))]
            rating, rating_count = details["rating"], details["rating_count"]
            address = address or details["address"]
            phone = phone or details["phone"]
            google_reviews = details["reviews"]

    return {
        "id": business_id,
        "business_id": business_id,
        "slug": row.slug,
        "name": row.name,
        **category_type,
        "logo_url": None,
        "cover_url": photo_urls[0] if photo_urls else None,
        "primary_color": "#7c3aed",
        "description": row.description,
        "city": row.city,
        "address": address,
        # google_reviews carry their own permalink via the id in the source URL,
        # but a plain search link is simpler and always works even without one.
        "map_link": f"https://www.google.com/maps/search/?api=1&query={row.name}+{row.city or ''}" if (address or row.city) else None,
        "phone": phone,
        "whatsapp": None, "instagram": None, "facebook": None, "tiktok": None,
        "website": None, "youtube": None,
        # Not exposed yet — Google's opening hours come back as freeform
        # per-day text, not the {open,close,closed} JSON this page's hours
        # parser expects; needs its own conversion, not built yet.
        "hours": row.opening_hours,
        "portfolio_link": None,
        "review_link_google": None,
        "self_booking_enabled": False,
        "services": [],
        "artists": [],
        "reviews": [],
        "google_reviews": google_reviews,
        "avg_rating": rating,
        "review_count": rating_count or 0,
        "gallery": photo_urls,
        "is_claimed": False,
    }


# ── Reviews ────────────────────────────────────────────────────────────────────

class ReviewCreate(BaseModel):
    client_name: Optional[str] = Field(None, max_length=120)      # the name shown; empty → the customer's own name
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(None, max_length=1000)
    accept_rules: bool = False                                     # the review rules — needed the first time


@router.post("/{slug}/reviews", status_code=201)
@limiter.limit("3/hour")
def submit_review(request: Request, slug: str, payload: ReviewCreate, db: Session = Depends(get_db),
                  customer_id: str = Depends(_get_customer_id)):
    """A signed-in customer writes a review; it shows after the business approves it (review_moderation)."""
    from app.models.studio import Studio

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(404, "Studio not found")
    raise_if_archived(db, studio)
    review_moderation.write(db, studio.id, customer_id, payload.rating, payload.comment, payload.client_name,
                            payload.accept_rules)
    return {"message": "תודה! הביקורת תפורסם לאחר אישור."}


class ReviewReportIn(BaseModel):
    reason: Optional[str] = None           # offensive | spam | false | other (review_moderation.REASONS)


@router.post("/reviews/{review_id}/report")
@limiter.limit("20/hour")
def report_review(request: Request, review_id: uuid.UUID, payload: Optional[ReviewReportIn] = None,
                  db: Session = Depends(get_db), customer_id: str = Depends(_get_customer_id)):
    """Report a review: it disappears for this customer now; the business and the platform handle it."""
    review_moderation.report(db, review_id, customer_id, payload.reason if payload else None)
    return {"hidden": True}


@router.post("/reviews/{review_id}/block")
@limiter.limit("20/hour")
def block_review_writer(request: Request, review_id: uuid.UUID, db: Session = Depends(get_db),
                        customer_id: str = Depends(_get_customer_id)):
    """Block a review's writer: none of their reviews show for this customer any more."""
    review_moderation.block(db, review_id, customer_id)
    return {"hidden": True}


# ── Studio manages reviews (authenticated) ────────────────────────────────────

@router.get("/my/reviews/pending")
def list_pending_reviews(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """The studio's reviews to handle: reported ones first (shown, but a customer reported them), then the ones
    waiting for approval."""
    from app.models.studio_review import StudioReview
    reviews = db.scalars(
        select(StudioReview).where(
            StudioReview.studio_id == ctx.studio_id,
            StudioReview.is_approved == False,  # noqa
        ).order_by(StudioReview.created_at.desc())
    ).all()
    reported = [
        {k: r[k] for k in ("id", "client_name", "rating", "comment", "created_at", "reports", "reasons")} | {"is_approved": True}
        for r in review_moderation.open_reports(db, ctx.studio_id)
    ]
    return reported + [
        {
            "id": str(r.id),
            "client_name": r.client_name,
            "rating": r.rating,
            "comment": r.comment,
            "created_at": r.created_at.isoformat(),
            "is_approved": False, "reports": 0, "reasons": [],
        }
        for r in reviews
    ]


@router.post("/my/reviews/{review_id}/keep")
def keep_reported_review(review_id: uuid.UUID, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """The studio looked at a reported review and keeps it — the reports are closed."""
    from app.models.studio_review import StudioReview
    review = db.get(StudioReview, review_id)
    if not review or review.studio_id != ctx.studio_id:
        raise HTTPException(404, "Review not found")
    review_moderation.keep(db, review)
    return {"kept": True}


@router.post("/my/reviews/{review_id}/approve")
def approve_review(review_id: str, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Studio owner approves a pending review."""
    from app.models.studio_review import StudioReview
    import uuid as _uuid
    review = db.get(StudioReview, _uuid.UUID(review_id))
    if not review or review.studio_id != ctx.studio_id:
        raise HTTPException(404, "Review not found")
    review.is_approved = True
    db.commit()
    return {"approved": True}


@router.delete("/my/reviews/{review_id}", status_code=204)
def delete_review(review_id: str, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Studio owner deletes/rejects a review."""
    from app.models.studio_review import StudioReview
    import uuid as _uuid
    review = db.get(StudioReview, _uuid.UUID(review_id))
    if not review or review.studio_id != ctx.studio_id:
        raise HTTPException(404, "Review not found")
    db.delete(review)
    db.commit()


# ── Page view tracking (called by BizFind on every profile visit) ─────────────

@router.post("/{slug}/view", status_code=204)
def track_page_view(slug: str, db: Session = Depends(get_db)):
    """Increment daily view counter for a studio (no auth required)."""
    from app.models.studio import Studio
    from sqlalchemy import text as _t
    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio or studio_is_archived(db, studio):
        return
    db.execute(_t("""
        INSERT INTO marketplace_page_views (id, studio_id, view_date, count)
        VALUES (gen_random_uuid(), :sid, CURRENT_DATE, 1)
        ON CONFLICT (studio_id, view_date)
        DO UPDATE SET count = marketplace_page_views.count + 1
    """), {"sid": str(studio.id)})
    db.commit()


# ── Marketplace analytics for studio owner ────────────────────────────────────

@router.get("/my/analytics")
def get_marketplace_analytics(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    from sqlalchemy import text as _t

    sid = str(ctx.studio_id)

    # Page views — 7d / 30d / total
    views_7d = db.execute(_t("""
        SELECT COALESCE(SUM(count), 0) FROM marketplace_page_views
        WHERE studio_id = :sid AND view_date >= CURRENT_DATE - INTERVAL '7 days'
    """), {"sid": sid}).scalar() or 0

    views_30d = db.execute(_t("""
        SELECT COALESCE(SUM(count), 0) FROM marketplace_page_views
        WHERE studio_id = :sid AND view_date >= CURRENT_DATE - INTERVAL '30 days'
    """), {"sid": sid}).scalar() or 0

    views_total = db.execute(_t("""
        SELECT COALESCE(SUM(count), 0) FROM marketplace_page_views
        WHERE studio_id = :sid
    """), {"sid": sid}).scalar() or 0

    # Daily breakdown — last 30 days
    daily = db.execute(_t("""
        SELECT view_date::text, count FROM marketplace_page_views
        WHERE studio_id = :sid AND view_date >= CURRENT_DATE - INTERVAL '30 days'
        ORDER BY view_date
    """), {"sid": sid}).fetchall()

    # Favorites
    favorites_count = db.execute(_t("""
        SELECT COUNT(*) FROM marketplace_favorites mf
        JOIN studios s ON s.slug = mf.studio_slug
        WHERE s.id = :sid
    """), {"sid": sid}).scalar() or 0

    # Booking requests this month
    requests_month = db.execute(_t("""
        SELECT COUNT(*) FROM booking_requests
        WHERE studio_id = :sid
          AND created_at >= date_trunc('month', CURRENT_DATE)
    """), {"sid": sid}).scalar() or 0

    # Total booking requests
    requests_total = db.execute(_t("""
        SELECT COUNT(*) FROM booking_requests WHERE studio_id = :sid
    """), {"sid": sid}).scalar() or 0

    # New clients linked from marketplace (customers whose phone matches a client)
    linked_clients = db.execute(_t("""
        SELECT COUNT(DISTINCT c.id)
        FROM clients c
        JOIN marketplace_customers mc ON mc.phone = c.phone
        WHERE c.studio_id = :sid AND c.is_active = true
    """), {"sid": sid}).scalar() or 0

    # Get studio slug for BizFind link
    slug_row = db.execute(_t("SELECT slug FROM studios WHERE id = :sid"), {"sid": sid}).fetchone()
    studio_slug = slug_row[0] if slug_row else ""

    # Marketplace visible?
    visible_row = db.execute(_t("""
        SELECT marketplace_visible FROM studio_settings WHERE studio_id = :sid
    """), {"sid": sid}).fetchone()
    marketplace_visible = bool(visible_row[0]) if visible_row else False

    return {
        "marketplace_visible": marketplace_visible,
        "studio_slug": studio_slug,
        "views": {
            "last_7_days": int(views_7d),
            "last_30_days": int(views_30d),
            "total": int(views_total),
        },
        "favorites_count": int(favorites_count),
        "booking_requests": {
            "this_month": int(requests_month),
            "total": int(requests_total),
        },
        "linked_clients": int(linked_clients),
        "daily_views": [{"date": r[0], "count": r[1]} for r in daily],
    }
