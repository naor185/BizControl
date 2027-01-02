"""
Super Admin API — only accessible to users with role='superadmin'.
Provides full control over all studios in the platform.
"""
from __future__ import annotations
import os
import re
import threading
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional
from app.utils.logger import get_logger

log = get_logger(__name__)

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from sqlalchemy import select, func, extract, text
from pydantic import BaseModel
from argon2 import PasswordHasher

from app.core.database import get_db
from app.core.auth_deps import get_current_user, bearer
from app.core.security import create_access_token, create_set_password_token
from app.core.features import PERIOD_TYPES, ON_EXCEED_ACTIONS
from app.utils.email_utils import send_email_sync
from app.models.user import User
from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.message_job import MessageJob
from app.models.studio_note import StudioNote
from app.models.audit_log import AuditLog
from app.services import bizfind_theme
from app.models.lead import Lead

router = APIRouter(prefix="/admin", tags=["SuperAdmin"])
ph = PasswordHasher()

ADMIN_SETUP_SECRET = os.getenv("ADMIN_SETUP_SECRET", "bizcontrol-setup-secret")
PLATFORM_SLUG = os.getenv("PLATFORM_SLUG", "bizcontrol-platform")

_env = os.getenv("ENVIRONMENT", "development").lower()
if _env == "production" and ADMIN_SETUP_SECRET == "bizcontrol-setup-secret":
    raise RuntimeError("FATAL: ADMIN_SETUP_SECRET env var must be set in production")


from app.utils.email_templates import welcome_email_html as _welcome_email_html
from app.utils.email_templates import reset_password_email_html as _reset_password_email_html
from app.utils.email_templates import invite_user_email_html as _invite_user_email_html


def _send_email_bg(**kwargs) -> None:
    """Fire-and-forget: run send_email_sync in a daemon thread so it never blocks the HTTP response."""
    def _run():
        try:
            send_email_sync(**kwargs)
        except Exception as e:
            log.error("[email_bg] failed: %s", e)
    threading.Thread(target=_run, daemon=True).start()


def _audit(db: Session, admin: User, action: str, studio: Studio | None = None, details: dict | None = None) -> None:
    db.add(AuditLog(
        admin_id=str(admin.id),
        admin_email=admin.email,
        action=action,
        studio_id=str(studio.id) if studio else None,
        studio_name=studio.name if studio else None,
        details=details,
    ))
    db.flush()


# ── Dependency ────────────────────────────────────────────────────────────────

def require_superadmin(user: User = Depends(get_current_user)) -> User:
    if user.role != "superadmin":
        raise HTTPException(status_code=403, detail="Super admin access required")
    return user


# ── Schemas ───────────────────────────────────────────────────────────────────

class StudioOut(BaseModel):
    id: str
    name: str
    slug: str
    subscription_plan: str
    is_active: bool
    plan_expires_at: Optional[datetime]
    created_at: datetime
    owner_email: Optional[str]
    owner_display_name: Optional[str] = None
    owner_phone: Optional[str] = None
    client_count: int
    appointment_count_month: int
    has_whatsapp: bool = False   # whatsapp_provider configured in studio_settings
    has_branding: bool = False   # logo or landing page title set
    has_activity: bool = False   # at least 1 client

class GlobalStats(BaseModel):
    total_studios: int
    active_studios: int
    new_studios_month: int
    pending_messages: int

class CreateStudioIn(BaseModel):
    studio_name: str
    slug: str
    owner_email: str
    owner_password: str
    owner_display_name: str
    owner_phone: str = ""
    subscription_plan: str = "starter"
    plan_days: int = 30

class UpdateStudioIn(BaseModel):
    name: Optional[str] = None
    slug: Optional[str] = None
    is_active: Optional[bool] = None
    subscription_plan: Optional[str] = None
    plan_days: Optional[int] = None  # extend by N days from now

class UpdateOwnerIn(BaseModel):
    display_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None

class AddUserIn(BaseModel):
    email: str
    display_name: str
    role: str = "staff"
    phone: str = ""
    password: str = ""

class UpdateUserIn(BaseModel):
    display_name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None

class AdminSettingsIn(BaseModel):
    self_booking_enabled: Optional[bool] = None
    ai_generations_count: Optional[int] = None
    calendar_start_hour: Optional[str] = None
    calendar_end_hour: Optional[str] = None
    whatsapp_provider: Optional[str] = None
    whatsapp_api_key: Optional[str] = None
    whatsapp_instance_id: Optional[str] = None

class AdminSettingsOut(BaseModel):
    subscription_plan: str
    is_active: bool
    plan_expires_at: Optional[datetime]
    self_booking_enabled: bool
    self_booking_slot_minutes: int
    ai_generations_count: int
    calendar_start_hour: str
    calendar_end_hour: str
    whatsapp_provider: Optional[str]
    whatsapp_api_key: Optional[str]
    whatsapp_instance_id: Optional[str]

class SetupIn(BaseModel):
    secret: str
    email: str
    password: str
    display_name: str = "Super Admin"


# ── Setup (one-time) ──────────────────────────────────────────────────────────

@router.post("/setup", tags=["SuperAdmin"])
def setup_superadmin(payload: SetupIn, db: Session = Depends(get_db)):
    """
    One-time setup: creates the platform studio + first superadmin user.
    Protected by ADMIN_SETUP_SECRET env var.
    """
    if payload.secret != ADMIN_SETUP_SECRET:
        raise HTTPException(status_code=403, detail="Invalid setup secret")

    # Check no superadmin exists yet
    existing = db.scalar(select(User).where(User.role == "superadmin"))
    if existing:
        raise HTTPException(status_code=409, detail="Superadmin already exists")

    # Create platform studio
    platform = Studio(
        id=uuid.uuid4(),
        name="BizControl Platform",
        slug=PLATFORM_SLUG,
        subscription_plan="platform",
        is_active=True,
        is_platform=True,
    )
    db.add(platform)
    db.flush()

    # Create default settings for platform studio
    db.add(StudioSettings(studio_id=platform.id))
    db.flush()

    # Create superadmin user
    admin_user = User(
        id=uuid.uuid4(),
        studio_id=platform.id,
        email=payload.email.lower().strip(),
        password_hash=ph.hash(payload.password),
        role="superadmin",
        display_name=payload.display_name,
        is_active=True,
    )
    db.add(admin_user)
    db.commit()

    return {"status": "created", "email": admin_user.email, "slug": PLATFORM_SLUG}


# ── Stats ─────────────────────────────────────────────────────────────────────

@router.get("/stats", response_model=GlobalStats)
def global_stats(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    total_studios = db.scalar(select(func.count(Studio.id)).where(Studio.is_platform == False)) or 0  # noqa: E712
    active_studios = db.scalar(select(func.count(Studio.id)).where(Studio.is_platform == False, Studio.is_active == True)) or 0  # noqa: E712
    new_month = db.scalar(select(func.count(Studio.id)).where(Studio.is_platform == False, Studio.created_at >= month_start)) or 0
    pending_msgs = db.scalar(select(func.count(MessageJob.id)).where(MessageJob.status == "pending")) or 0

    return GlobalStats(
        total_studios=total_studios,
        active_studios=active_studios,
        new_studios_month=new_month,
        pending_messages=pending_msgs,
    )


# ── Studios List ──────────────────────────────────────────────────────────────

@router.get("/studios", response_model=list[StudioOut])
def list_studios(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    studios = db.scalars(
        select(Studio).where(Studio.is_platform == False).order_by(Studio.created_at.desc())  # noqa: E712
    ).all()

    result = []
    for s in studios:
        owner = db.scalar(select(User).where(User.studio_id == s.id, User.role == "owner"))
        client_count = db.scalar(select(func.count(Client.id)).where(Client.studio_id == s.id)) or 0
        appt_count = db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.studio_id == s.id,
                Appointment.starts_at >= month_start
            )
        ) or 0
        settings = db.get(StudioSettings, s.id)
        has_whatsapp = bool(settings and settings.whatsapp_provider == "green_api" and settings.whatsapp_instance_id)
        has_branding = bool(settings and (settings.logo_filename or settings.landing_page_title))
        has_activity = client_count > 0
        result.append(StudioOut(
            id=str(s.id),
            name=s.name,
            slug=s.slug,
            subscription_plan=s.subscription_plan,
            is_active=s.is_active,
            plan_expires_at=s.plan_expires_at,
            created_at=s.created_at,
            owner_email=owner.email if owner else None,
            owner_display_name=owner.display_name if owner else None,
            owner_phone=owner.phone if owner else None,
            client_count=client_count,
            appointment_count_month=appt_count,
            has_whatsapp=has_whatsapp,
            has_branding=has_branding,
            has_activity=has_activity,
        ))
    return result


# ── Create Studio ─────────────────────────────────────────────────────────────

@router.post("/studios", response_model=StudioOut)
def create_studio(payload: CreateStudioIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    if db.scalar(select(Studio).where(Studio.slug == payload.slug)):
        raise HTTPException(status_code=409, detail="Slug already taken")

    expires = datetime.now(timezone.utc) + timedelta(days=payload.plan_days)

    studio = Studio(
        id=uuid.uuid4(),
        name=payload.studio_name,
        slug=payload.slug,
        subscription_plan=payload.subscription_plan,
        is_active=True,
        plan_expires_at=expires,
        is_platform=False,
    )
    db.add(studio)
    db.flush()

    db.add(StudioSettings(studio_id=studio.id))

    owner = User(
        id=uuid.uuid4(),
        studio_id=studio.id,
        email=payload.owner_email.lower().strip(),
        password_hash=ph.hash(payload.owner_password),
        role="owner",
        display_name=payload.owner_display_name,
        phone=payload.owner_phone.strip() or None,
        is_active=True,
    )
    db.add(owner)

    # Make the studio appear in BizFind search — studios + studio_settings are
    # the single source of truth for profile data (get_studio_profile /
    # get_my_studio_profile already read only from here).
    db.execute(
        text("UPDATE studio_settings SET marketplace_visible = true WHERE studio_id = :sid"),
        {"sid": str(studio.id)},
    )

    _audit(db, admin, "create_studio", studio, {"owner_email": owner.email, "plan": studio.subscription_plan})

    from app.core.billing import apply_subscription_event
    from app.models.module import Plan as _Plan
    if db.get(_Plan, payload.subscription_plan):
        apply_subscription_event(
            db, studio.id, "activated", source="admin",
            plan_id=payload.subscription_plan,
            current_period_start=datetime.now(timezone.utc),
            current_period_end=expires,
        )
    else:
        log.warning("[billing] create_studio: '%s' is not a known plan id, skipping subscriptions row", payload.subscription_plan)
        db.commit()

    # Send welcome email in background so it doesn't block the response
    frontend_url = os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app")
    token = create_set_password_token(str(owner.id))
    set_pw_link = f"{frontend_url}/set-password?token={token}"
    _send_email_bg(
        host=os.getenv("PLATFORM_SMTP_HOST", ""),
        port=int(os.getenv("PLATFORM_SMTP_PORT", "587")),
        user=os.getenv("PLATFORM_SMTP_USER", ""),
        password=os.getenv("PLATFORM_SMTP_PASS", ""),
        from_email=os.getenv("PLATFORM_SMTP_FROM", os.getenv("PLATFORM_SMTP_USER", "")),
        to_email=owner.email,
        subject="ברוך הבא ל-BizControl — פרטי הגישה שלך 🎉",
        html_content=_welcome_email_html(
            name=payload.owner_display_name,
            studio_name=payload.studio_name,
            slug=payload.slug,
            email=payload.owner_email,
            tmp_password=payload.owner_password,
            set_pw_link=set_pw_link,
            frontend_url=frontend_url,
        ),
    )

    return StudioOut(
        id=str(studio.id),
        name=studio.name,
        slug=studio.slug,
        subscription_plan=studio.subscription_plan,
        is_active=studio.is_active,
        plan_expires_at=studio.plan_expires_at,
        created_at=studio.created_at,
        owner_email=owner.email,
        client_count=0,
        appointment_count_month=0,
    )


# ── Update Studio ─────────────────────────────────────────────────────────────

@router.patch("/studios/{studio_id}")
def update_studio(studio_id: uuid.UUID, payload: UpdateStudioIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")

    changes: dict = {}
    if payload.name is not None and payload.name.strip():
        changes["name"] = payload.name.strip()
        studio.name = payload.name.strip()
    if payload.slug is not None and payload.slug.strip():
        new_slug = payload.slug.strip().lower()
        existing = db.scalar(select(Studio).where(Studio.slug == new_slug, Studio.id != studio_id))
        if existing:
            raise HTTPException(status_code=409, detail="Slug כבר תפוס")
        changes["slug"] = new_slug
        studio.slug = new_slug
    if payload.is_active is not None:
        changes["is_active"] = payload.is_active
        studio.is_active = payload.is_active
    if payload.subscription_plan is not None:
        changes["subscription_plan"] = payload.subscription_plan
        studio.subscription_plan = payload.subscription_plan
    if payload.plan_days is not None:
        base = max(datetime.now(timezone.utc), studio.plan_expires_at or datetime.now(timezone.utc))
        studio.plan_expires_at = base + timedelta(days=payload.plan_days)
        changes["plan_days_added"] = payload.plan_days

    _audit(db, admin, "update_studio", studio, changes)

    # Mirror the change onto Subscription.status — plan_enforcement.py gates
    # on that, not Studio.is_active, so an admin suspend/reactivate here has
    # to reach it too. 'is_active' toggles status directly; a plan/day-only
    # edit doesn't change status (event_type not in the transitions map).
    if payload.is_active is not None:
        event_type = "activated" if payload.is_active else "suspended"
    elif payload.subscription_plan is not None or payload.plan_days is not None:
        event_type = "upgraded"
    else:
        event_type = None

    if event_type:
        from app.core.billing import apply_subscription_event
        from app.models.module import Plan as _Plan
        from app.models.subscription import Subscription as _Sub
        plan_id = payload.subscription_plan if (payload.subscription_plan and db.get(_Plan, payload.subscription_plan)) else None

        # Extending days is how a studio is renewed by hand today, so it has to do what a renewal does:
        # a trial's own end date moves with it (else the daily sweep would still expire it on the old
        # date), and a studio that had lapsed gets its access - and its archived public site - back.
        trial_ends_at = None
        cancel_at_period_end = None
        new_end = studio.plan_expires_at if payload.plan_days is not None else None
        if new_end is not None:
            sub = db.scalar(select(_Sub).where(_Sub.studio_id == studio.id))
            if sub is not None and sub.status == "trial":
                trial_ends_at = new_end
            elif (
                sub is not None and event_type == "upgraded" and studio.is_active
                and sub.status in ("expired", "canceled", "suspended", "past_due", "grace_period")
                and new_end > datetime.now(timezone.utc)
            ):
                event_type = "renewed"
                cancel_at_period_end = False
        apply_subscription_event(
            db, studio.id, event_type, source="admin",
            plan_id=plan_id,
            current_period_end=new_end,
            trial_ends_at=trial_ends_at,
            cancel_at_period_end=cancel_at_period_end,
        )
    else:
        db.commit()
    return {"status": "updated"}


@router.patch("/studios/{studio_id}/owner")
def update_owner(studio_id: uuid.UUID, payload: UpdateOwnerIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    owner = db.scalar(select(User).where(User.studio_id == studio_id, User.role == "owner"))
    if not owner:
        raise HTTPException(status_code=404, detail="Owner not found")

    changes: dict = {}
    if payload.display_name is not None:
        changes["display_name"] = payload.display_name
        owner.display_name = payload.display_name
    if payload.email is not None and payload.email.strip():
        changes["email"] = payload.email.strip()
        owner.email = payload.email.strip().lower()
    if payload.phone is not None:
        changes["phone"] = payload.phone
        owner.phone = payload.phone.strip() or None

    _audit(db, admin, "update_owner", studio, changes)
    db.commit()
    return {"status": "updated"}


class NfcClockIn(BaseModel):
    on: bool


def _nfc_clock_out(db: Session, studio_id, settings) -> dict:
    """included: the business's plan has the attendance clock — without it nobody clocks, even with the barcode on."""
    from app.services import nfc_clock
    return {"on": nfc_clock.on(settings), "link": nfc_clock.link(settings), "included": nfc_clock.included(db, studio_id)}


@router.get("/studios/{studio_id}/nfc-clock")
def nfc_clock_get(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """The business's NFC attendance clock — on or off, and the link to write on its sticker."""
    if not db.get(Studio, studio_id):
        raise HTTPException(404, "Studio not found")
    return _nfc_clock_out(db, studio_id, db.get(StudioSettings, studio_id))


@router.post("/studios/{studio_id}/nfc-clock")
def nfc_clock_set(studio_id: uuid.UUID, payload: NfcClockIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """On: a code is issued (kept if it has one); off: the code is dropped — its sticker stops working."""
    from app.services import nfc_clock
    studio = db.get(Studio, studio_id)
    settings = db.get(StudioSettings, studio_id)
    if not studio or not settings:
        raise HTTPException(404, "Studio not found")
    if payload.on and not nfc_clock.on(settings):
        nfc_clock.issue(settings)
    elif not payload.on:
        settings.nfc_clock_code = None
    _audit(db, admin, "nfc_clock_on" if payload.on else "nfc_clock_off", studio)
    db.commit()
    return _nfc_clock_out(db, studio_id, settings)


@router.post("/studios/{studio_id}/nfc-clock/new-code")
def nfc_clock_new_code(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """A new code — the old sticker stops working (lost, or its link got out)."""
    from app.services import nfc_clock
    studio = db.get(Studio, studio_id)
    settings = db.get(StudioSettings, studio_id)
    if not studio or not settings or not nfc_clock.on(settings):
        raise HTTPException(400, "שעון ה-NFC לא פעיל לעסק הזה")
    nfc_clock.issue(settings)
    _audit(db, admin, "nfc_clock_new_code", studio)
    db.commit()
    return _nfc_clock_out(db, studio_id, settings)


class PaymeKeyIn(BaseModel):
    seller_payme_id: str
    env: str = "live"


@router.get("/studios/{studio_id}/payme")
def payme_get(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """The business's PayMe clearing key (services/payme) — saved or not, the account kind, its last 4 characters."""
    from app.services import payme
    if not db.get(Studio, studio_id):
        raise HTTPException(404, "Studio not found")
    return payme.status(db, studio_id)


@router.post("/studios/{studio_id}/payme")
def payme_set(studio_id: uuid.UUID, payload: PaymeKeyIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """The key from the business's PayMe dashboard — checked against PayMe first, then kept encrypted."""
    from app.services import payme
    studio = db.get(Studio, studio_id)
    if not studio:
        raise HTTPException(404, "Studio not found")
    key = "".join(payload.seller_payme_id.split())       # a copied key can carry spaces or a line break
    if payload.env not in payme.BASES:
        raise HTTPException(400, "סוג חשבון לא מוכר")
    if not key:
        raise HTTPException(400, "הדביקו את המפתח מ-PayMe")
    if len(key) > 200:
        raise HTTPException(400, "זה לא נראה כמו מפתח של PayMe — העתיקו רק את המפתח")
    problem = payme.check_key(key, payload.env)
    if problem:
        raise HTTPException(400, problem)
    _audit(db, admin, "payme_key_saved", studio, {"env": payload.env})     # never the key itself
    payme.save(db, studio_id, key, payload.env, admin.id)
    return payme.status(db, studio_id)


class PaymePublicKeyIn(BaseModel):
    public_key: str


@router.post("/studios/{studio_id}/payme/public-key")
def payme_public_key(studio_id: uuid.UUID, payload: PaymePublicKeyIn, admin: User = Depends(require_superadmin),
                     db: Session = Depends(get_db)):
    """The card fields' key (PayMe: "שדות מתארחים אישורי JSAPI" → מפתח API) — with the MPL, the payment pages take
    cards (services/card_pay)."""
    from app.services import payme
    studio = db.get(Studio, studio_id)
    if not studio:
        raise HTTPException(404, "Studio not found")
    key = "".join(payload.public_key.split())
    if not payme.valid_public_key(key):
        raise HTTPException(400, "זה לא נראה כמו מפתח ה-API של השדות המתארחים — 36 תווים עם מקפים, מהחלק \"שדות מתארחים אישורי JSAPI\"")
    if not payme.status(db, studio_id)["connected"]:
        raise HTTPException(400, "קודם שומרים את מפתח הסוחר (MPL)")
    _audit(db, admin, "payme_public_key_saved", studio)
    payme.save_public_key(db, studio_id, key, admin.id)
    return payme.status(db, studio_id)


class PaymeBitIn(BaseModel):
    on: bool


@router.post("/studios/{studio_id}/payme/bit")
def payme_bit(studio_id: uuid.UUID, payload: PaymeBitIn, admin: User = Depends(require_superadmin),
              db: Session = Depends(get_db)):
    """Bit through PayMe for the business — on once PayMe turned Bit on in the business's PayMe account."""
    from app.services import payme
    studio = db.get(Studio, studio_id)
    if not studio:
        raise HTTPException(404, "Studio not found")
    if payload.on and not payme.status(db, studio_id)["connected"]:
        raise HTTPException(400, "קודם שומרים את מפתח הסוחר (MPL)")
    payme.set_bit(db, studio_id, payload.on, admin.id)
    _audit(db, admin, "payme_bit_on" if payload.on else "payme_bit_off", studio)
    db.commit()
    return payme.status(db, studio_id)


@router.delete("/studios/{studio_id}/payme")
def payme_remove(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.services import payme
    studio = db.get(Studio, studio_id)
    if not studio:
        raise HTTPException(404, "Studio not found")
    if payme.remove(db, studio_id):
        _audit(db, admin, "payme_key_removed", studio)
        db.commit()
    return payme.status(db, studio_id)


@router.get("/studios/{studio_id}/users")
def list_studio_users(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    users = db.scalars(select(User).where(User.studio_id == studio_id).order_by(User.role)).all()
    return [{"id": str(u.id), "email": u.email, "display_name": u.display_name, "role": u.role, "phone": u.phone, "is_active": u.is_active} for u in users]


@router.post("/studios/{studio_id}/users", status_code=201)
def add_studio_user(studio_id: uuid.UUID, payload: AddUserIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    if db.scalar(select(User).where(User.studio_id == studio_id, User.email == payload.email.lower().strip())):
        raise HTTPException(status_code=409, detail="אימייל כבר קיים בסטודיו")

    import secrets
    tmp_password = payload.password or secrets.token_urlsafe(10)
    user = User(
        id=uuid.uuid4(),
        studio_id=studio_id,
        email=payload.email.lower().strip(),
        password_hash=ph.hash(tmp_password),
        role=payload.role,
        display_name=payload.display_name,
        phone=payload.phone.strip() or None,
        is_active=True,
    )
    db.add(user)
    _audit(db, admin, "add_user", studio, {"email": user.email, "role": user.role})
    db.commit()

    # Send invite email in background
    frontend_url = os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app")
    token = create_set_password_token(str(user.id))
    set_pw_link = f"{frontend_url}/set-password?token={token}"
    from app.services.business_types import studio_terms   # the invited person's title in *this* business's words
    role_he = {"admin": "מנהל", "artist": studio_terms(db, studio.id)["staff"], "staff": "צוות"}.get(payload.role, payload.role)
    _send_email_bg(
        host=os.getenv("PLATFORM_SMTP_HOST", ""),
        port=int(os.getenv("PLATFORM_SMTP_PORT", "587")),
        user=os.getenv("PLATFORM_SMTP_USER", ""),
        password=os.getenv("PLATFORM_SMTP_PASS", ""),
        from_email=os.getenv("PLATFORM_SMTP_FROM", os.getenv("PLATFORM_SMTP_USER", "")),
        to_email=user.email,
        subject=f"הוזמנת ל-{studio.name} ב-BizControl",
        html_content=_invite_user_email_html(payload.display_name, studio.name, role_he, set_pw_link),
    )

    return {"id": str(user.id), "email": user.email, "display_name": user.display_name, "role": user.role, "phone": user.phone, "is_active": user.is_active}


@router.patch("/users/{user_id}")
def update_studio_user(user_id: uuid.UUID, payload: UpdateUserIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user or user.role == "superadmin":
        raise HTTPException(status_code=404, detail="User not found")
    studio = db.get(Studio, user.studio_id)

    changes: dict = {}
    if payload.display_name is not None:
        changes["display_name"] = payload.display_name
        user.display_name = payload.display_name
    if payload.email is not None and payload.email.strip():
        changes["email"] = payload.email.strip()
        user.email = payload.email.strip().lower()
    if payload.role is not None:
        changes["role"] = payload.role
        user.role = payload.role
    if payload.phone is not None:
        changes["phone"] = payload.phone
        user.phone = payload.phone.strip() or None
    if payload.is_active is not None:
        changes["is_active"] = payload.is_active
        user.is_active = payload.is_active

    _audit(db, admin, "update_user", studio, {"user_email": user.email, **changes})
    db.commit()
    return {"status": "updated"}


@router.post("/users/{user_id}/reset-password")
def reset_user_password(user_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user or user.role == "superadmin":
        raise HTTPException(status_code=404, detail="User not found")

    frontend_url = os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app")
    token = create_set_password_token(str(user.id))
    set_pw_link = f"{frontend_url}/set-password?token={token}"

    try:
        smtp_host = os.getenv("PLATFORM_SMTP_HOST", "")
        smtp_port = int(os.getenv("PLATFORM_SMTP_PORT", "587"))
        smtp_user_env = os.getenv("PLATFORM_SMTP_USER", "")
        smtp_pass = os.getenv("PLATFORM_SMTP_PASS", "")
        smtp_from = os.getenv("PLATFORM_SMTP_FROM", smtp_user_env)
        send_email_sync(
            host=smtp_host, port=smtp_port, user=smtp_user_env,
            password=smtp_pass, from_email=smtp_from,
            to_email=user.email,
            subject="איפוס סיסמה — BizControl",
            html_content=_reset_password_email_html(user.display_name or user.email, set_pw_link),
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"שליחת מייל נכשלה: {e}")

    studio = db.get(Studio, user.studio_id)
    _audit(db, admin, "reset_password", studio, {"user_email": user.email})
    db.commit()
    return {"status": "sent", "link": set_pw_link}


# ── Delete Studio ─────────────────────────────────────────────────────────────

def _tax_documents(db: Session, studio_id) -> int:
    return db.scalar(text("SELECT count(*) FROM invoices WHERE studio_id = :sid"), {"sid": str(studio_id)}) or 0


@router.get("/studios/{studio_id}/tax-documents")
def studio_tax_documents(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """How many tax documents the business has — the delete window asks about them before deleting."""
    return {"count": _tax_documents(db, studio_id)}


@router.delete("/studios/{studio_id}")
def delete_studio(studio_id: uuid.UUID, with_documents: bool = False,
                  admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    # Tax documents are kept (invoices.studio_id is ON DELETE RESTRICT): without with_documents it's said in words,
    # not a crash the browser shows as "no connection to the server". The owner, 2026-12-13: "I want to delete them
    # for good" — trial businesses with trial receipts; with_documents (a tick in the delete window that names how
    # many) erases the documents too.
    docs = _tax_documents(db, studio_id)
    if docs and not with_documents:
        raise HTTPException(status_code=409, detail=(
            "לעסק יש מסמך מס אחד (קבלה / חשבונית), ולכן אי אפשר למחוק אותו — מסמכי מס נשמרים. אפשר להשהות אותו במקום."
            if docs == 1 else
            f"לעסק יש {docs} מסמכי מס (קבלות / חשבוניות), ולכן אי אפשר למחוק אותו — מסמכי מס נשמרים. אפשר להשהות אותו במקום."))
    _audit(db, admin, "delete_studio", studio, {"slug": studio.slug, "tax_documents_deleted": docs})
    if docs:
        db.execute(text("DELETE FROM invoices WHERE studio_id = :sid"), {"sid": str(studio_id)})   # their lines cascade
    from app.services.account_deletion import purge_studio
    purge_studio(db, studio)
    db.commit()
    return {"status": "deleted"}


@router.post("/studios/{studio_id}/cancel-deletion")
def cancel_studio_deletion(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """The owner deleted the business from the app and changed their mind — back, before it is erased (30 days)."""
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    if studio.deletion_requested_at is None:
        raise HTTPException(status_code=400, detail="העסק לא נמחק")
    from app.services.account_deletion import cancel_business_deletion
    cancel_business_deletion(db, studio)
    _audit(db, admin, "cancel_studio_deletion", studio, {"slug": studio.slug})
    db.commit()
    return {"status": "restored"}


# ── Studio Detail ─────────────────────────────────────────────────────────────

class StudioNoteOut(BaseModel):
    id: str
    body: str
    created_by_email: str
    created_at: datetime

class NoteIn(BaseModel):
    body: str

class StudioDetailOut(BaseModel):
    id: str
    name: str
    slug: str
    subscription_plan: str
    is_active: bool
    plan_expires_at: Optional[datetime]
    created_at: datetime
    owner_email: Optional[str]
    owner_display_name: Optional[str]
    owner_phone: Optional[str] = None      # to send the owner the clock's barcode (components/admin/NfcClockAdmin)
    user_count: int
    client_count: int
    appointment_count_total: int
    appointment_count_month: int
    users: list[dict]


@router.get("/studios/{studio_id}/detail", response_model=StudioDetailOut)
def studio_detail(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")

    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    users = db.scalars(select(User).where(User.studio_id == studio_id)).all()
    owner = next((u for u in users if u.role == "owner"), None)

    client_count = db.scalar(select(func.count(Client.id)).where(Client.studio_id == studio_id)) or 0
    appt_total = db.scalar(select(func.count(Appointment.id)).where(Appointment.studio_id == studio_id)) or 0
    appt_month = db.scalar(
        select(func.count(Appointment.id)).where(Appointment.studio_id == studio_id, Appointment.starts_at >= month_start)
    ) or 0

    return StudioDetailOut(
        id=str(studio.id),
        name=studio.name,
        slug=studio.slug,
        subscription_plan=studio.subscription_plan,
        is_active=studio.is_active,
        plan_expires_at=studio.plan_expires_at,
        created_at=studio.created_at,
        owner_email=owner.email if owner else None,
        owner_display_name=owner.display_name if owner else None,
        owner_phone=owner.phone if owner else None,
        user_count=len(users),
        client_count=client_count,
        appointment_count_total=appt_total,
        appointment_count_month=appt_month,
        users=[
            {"id": str(u.id), "email": u.email, "display_name": u.display_name, "role": u.role, "is_active": u.is_active}
            for u in users
        ],
    )


@router.get("/studios/{studio_id}/settings", response_model=AdminSettingsOut)
def get_studio_settings(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    settings = db.get(StudioSettings, studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    return AdminSettingsOut(
        subscription_plan=studio.subscription_plan,
        is_active=studio.is_active,
        plan_expires_at=studio.plan_expires_at,
        self_booking_enabled=settings.self_booking_enabled,
        self_booking_slot_minutes=settings.self_booking_slot_minutes or 60,
        ai_generations_count=settings.ai_generations_count or 0,
        calendar_start_hour=settings.calendar_start_hour or "08:00",
        calendar_end_hour=settings.calendar_end_hour or "23:00",
        whatsapp_provider=settings.whatsapp_provider,
        whatsapp_api_key=settings.whatsapp_api_key,
        whatsapp_instance_id=settings.whatsapp_instance_id,
    )


@router.patch("/studios/{studio_id}/settings")
def update_studio_settings(studio_id: uuid.UUID, payload: AdminSettingsIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    settings = db.get(StudioSettings, studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")

    changes: dict = {}
    if payload.self_booking_enabled is not None:
        changes["self_booking_enabled"] = payload.self_booking_enabled
        settings.self_booking_enabled = payload.self_booking_enabled
    if payload.ai_generations_count is not None:
        changes["ai_generations_count"] = payload.ai_generations_count
        settings.ai_generations_count = payload.ai_generations_count
    if payload.calendar_start_hour is not None:
        changes["calendar_start_hour"] = payload.calendar_start_hour
        settings.calendar_start_hour = payload.calendar_start_hour
    if payload.calendar_end_hour is not None:
        changes["calendar_end_hour"] = payload.calendar_end_hour
        settings.calendar_end_hour = payload.calendar_end_hour
    if payload.whatsapp_provider is not None:
        changes["whatsapp_provider"] = payload.whatsapp_provider
        settings.whatsapp_provider = payload.whatsapp_provider or None
    if payload.whatsapp_api_key is not None:
        changes["whatsapp_api_key"] = "***"  # redact from audit log
        settings.whatsapp_api_key = payload.whatsapp_api_key or None
    if payload.whatsapp_instance_id is not None:
        changes["whatsapp_instance_id"] = payload.whatsapp_instance_id
        settings.whatsapp_instance_id = payload.whatsapp_instance_id or None

    _audit(db, admin, "update_settings", studio, changes)
    db.commit()
    return {"status": "updated"}


@router.get("/studios/{studio_id}/notes", response_model=list[StudioNoteOut])
def list_notes(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    notes = db.scalars(
        select(StudioNote).where(StudioNote.studio_id == studio_id).order_by(StudioNote.created_at.desc())
    ).all()
    return [StudioNoteOut(id=str(n.id), body=n.body, created_by_email=n.created_by_email, created_at=n.created_at) for n in notes]


@router.post("/studios/{studio_id}/notes", response_model=StudioNoteOut, status_code=201)
def add_note(studio_id: uuid.UUID, payload: NoteIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")
    note = StudioNote(studio_id=studio_id, body=payload.body.strip(), created_by_email=admin.email)
    db.add(note)
    db.commit()
    db.refresh(note)
    return StudioNoteOut(id=str(note.id), body=note.body, created_by_email=note.created_by_email, created_at=note.created_at)


@router.delete("/studios/{studio_id}/notes/{note_id}", status_code=204)
def delete_note(studio_id: uuid.UUID, note_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    note = db.scalar(select(StudioNote).where(StudioNote.id == note_id, StudioNote.studio_id == studio_id))
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    db.delete(note)
    db.commit()


# ── Charts ───────────────────────────────────────────────────────────────────

@router.get("/charts")
def admin_charts(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)

    # Last 12 months labels
    months = []
    for i in range(11, -1, -1):
        d = now - timedelta(days=30 * i)
        months.append((d.year, d.month))

    # New studios per month
    studios_by_month = []
    for y, m in months:
        count = db.scalar(
            select(func.count(Studio.id)).where(
                Studio.is_platform == False,  # noqa: E712
                extract("year", Studio.created_at) == y,
                extract("month", Studio.created_at) == m,
            )
        ) or 0
        studios_by_month.append({"month": f"{y}-{m:02d}", "count": count})

    # Appointments per month
    appts_by_month = []
    for y, m in months:
        count = db.scalar(
            select(func.count(Appointment.id)).where(
                extract("year", Appointment.starts_at) == y,
                extract("month", Appointment.starts_at) == m,
            )
        ) or 0
        appts_by_month.append({"month": f"{y}-{m:02d}", "count": count})

    # Plan distribution (current)
    plan_dist: dict[str, int] = {}
    rows = db.execute(
        select(Studio.subscription_plan, func.count(Studio.id))
        .where(Studio.is_platform == False)  # noqa: E712
        .group_by(Studio.subscription_plan)
    ).all()
    for plan, cnt in rows:
        plan_dist[plan] = cnt

    # Active / trial / expired breakdown
    active = expired = trial = 0
    for s in db.scalars(select(Studio).where(Studio.is_platform == False)).all():  # noqa: E712
        if not s.is_active:
            expired += 1
        elif s.plan_expires_at and s.plan_expires_at < now:
            expired += 1
        elif s.plan_expires_at:
            days_left = (s.plan_expires_at - now).days
            if days_left <= 14:
                trial += 1
            else:
                active += 1
        else:
            active += 1

    return {
        "studios_by_month": studios_by_month,
        "appts_by_month": appts_by_month,
        "plan_distribution": plan_dist,
        "status_breakdown": {"active": active, "trial": trial, "expired": expired},
    }


# ── Impersonate ───────────────────────────────────────────────────────────────

@router.post("/impersonate/{studio_id}")
def impersonate(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")

    owner = db.scalar(select(User).where(User.studio_id == studio_id, User.role == "owner", User.is_active == True))  # noqa: E712
    if not owner:
        owner = db.scalar(select(User).where(User.studio_id == studio_id, User.role.in_(["admin", "superadmin"]), User.is_active == True))  # noqa: E712
    if not owner:
        raise HTTPException(status_code=404, detail="Studio owner not found")

    token = create_access_token({
        "user_id": str(owner.id),
        "studio_id": str(studio_id),
        "role": owner.role,
        "impersonated_by": str(admin.id),
    })
    _audit(db, admin, "impersonate", studio, {"owner_email": owner.email})
    db.commit()
    return {
        "access_token": token,
        "studio_name": studio.name,
        "studio_slug": studio.slug,
        "owner_email": owner.email,
    }


# ── Audit Log ─────────────────────────────────────────────────────────────────

class AuditLogOut(BaseModel):
    id: str
    admin_email: str
    action: str
    studio_id: Optional[str]
    studio_name: Optional[str]
    details: Optional[dict]
    created_at: datetime


ACTION_LABELS = {
    "create_studio": "יצירת סטודיו",
    "update_studio": "עדכון סטודיו",
    "delete_studio": "מחיקת סטודיו",
    "update_settings": "עדכון הגדרות",
    "impersonate": "התחברות כסטודיו",
    "create_plan": "יצירת מסלול",
    "update_plan": "עדכון מסלול",
    "delete_plan": "מחיקת מסלול",
    "duplicate_plan": "שכפול מסלול",
    "publish_plan": "פרסום מסלול",
    "unpublish_plan": "ביטול פרסום מסלול",
    "update_package": "עדכון מודולים במסלול",
    "update_package_quota": "עדכון מכסה במסלול",
    "set_studio_quota_override": "עדכון override מכסה לעסק",
}


@router.post("/test-plan-alert/{studio_id}")
def test_plan_alert(
    studio_id: str,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Manually trigger a 7-day expiry warning email for a studio (for testing)."""
    from app.services.plan_alert_service import _send_alert
    studio = db.get(Studio, studio_id)
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    owner = db.scalar(
        select(User).where(User.studio_id == studio.id, User.role == "owner", User.is_active == True)  # noqa: E712
    )
    if not owner or not owner.email:
        raise HTTPException(status_code=404, detail="Studio has no active owner with email")
    _send_alert(studio, owner.email, days=7)
    return {"ok": True, "sent_to": owner.email}


@router.get("/audit-log", response_model=list[AuditLogOut])
def get_audit_log(
    studio_id: Optional[str] = None,
    action: Optional[str] = None,   # comma-separated exact action names, e.g. "create_plan,update_plan"
    plan_id: Optional[str] = None,  # filters details.plan_id or details.plan (naming differs by action)
    limit: int = 100,
    offset: int = 0,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    q = (select(AuditLog).where(AuditLog.kind == "platform")         # a business's own log is the owner's (/api/activity)
         .order_by(AuditLog.created_at.desc()).limit(limit).offset(offset))
    if studio_id:
        q = q.where(AuditLog.studio_id == studio_id)
    if action:
        q = q.where(AuditLog.action.in_([a.strip() for a in action.split(",") if a.strip()]))
    if plan_id:
        q = q.where(
            (AuditLog.details["plan_id"].astext == plan_id) | (AuditLog.details["plan"].astext == plan_id)
        )
    rows = db.scalars(q).all()
    return [
        AuditLogOut(
            id=str(r.id),
            admin_email=r.admin_email,
            action=ACTION_LABELS.get(r.action, r.action),
            studio_id=r.studio_id,
            studio_name=r.studio_name,
            details=r.details,
            created_at=r.created_at,
        )
        for r in rows
    ]


# ── Campaign Analytics ────────────────────────────────────────────────────────

class CampaignStat(BaseModel):
    campaign_name: str
    source: str
    total: int
    booked: int
    lost: int
    conversion_rate: float


class LeadAnalyticsOut(BaseModel):
    total_leads: int
    by_source: dict
    by_status: dict
    campaigns: list[CampaignStat]


# ── Platform WhatsApp Settings ────────────────────────────────────────────────

PLATFORM_STUDIO_ID = os.getenv("PLATFORM_STUDIO_ID", "")


def _get_platform_settings(db: Session) -> StudioSettings | None:
    """
    Resolve the one StudioSettings row that backs every platform-wide setting
    (WhatsApp, and now the global design theme). Prefers the explicit env var
    (lets ops point at a specific row), falls back to the is_platform flag
    set at bootstrap (app/api/superadmin_routes.py's studio-creation code) —
    so this keeps working even in an environment (e.g. local dev) where
    PLATFORM_STUDIO_ID was never set.
    """
    if PLATFORM_STUDIO_ID:
        settings = db.get(StudioSettings, PLATFORM_STUDIO_ID)
        if settings:
            return settings
    studio = db.scalar(select(Studio).where(Studio.is_platform == True))  # noqa: E712
    return db.get(StudioSettings, studio.id) if studio else None


class PlatformSettingsOut(BaseModel):
    theme_primary_color: str
    theme_secondary_color: str
    theme_accent_color: str
    theme_background_color: str
    theme_surface_color: str
    theme_text_color: str
    theme_text_muted_color: str
    theme_heading_font: str | None
    theme_body_font: str | None
    bizfind_ios_url: str | None = None        # BizFind in the App Store / Google Play — the app link leads there
    bizfind_android_url: str | None = None
    bizfind_theme: dict = {}                  # BizFind's own look and HERO words (services/bizfind_theme.py) — empty: its default
    bizfind_hero_defaults: dict = {}          # the HERO's words when left empty


class PlatformSettingsIn(BaseModel):
    theme_primary_color: str | None = None
    theme_secondary_color: str | None = None
    theme_accent_color: str | None = None
    theme_background_color: str | None = None
    theme_surface_color: str | None = None
    theme_text_color: str | None = None
    theme_text_muted_color: str | None = None
    theme_heading_font: str | None = None
    theme_body_font: str | None = None
    bizfind_ios_url: str | None = None
    bizfind_android_url: str | None = None
    bizfind_theme: dict | None = None         # only the fields sent change; "" puts one back to BizFind's default


def _platform_settings_out(settings: StudioSettings) -> "PlatformSettingsOut":
    return PlatformSettingsOut(
        theme_primary_color=settings.theme_primary_color,
        theme_secondary_color=settings.theme_secondary_color,
        theme_accent_color=settings.theme_accent_color,
        theme_background_color=settings.theme_background_color,
        theme_surface_color=settings.theme_surface_color,
        theme_text_color=settings.theme_text_color,
        theme_text_muted_color=settings.theme_text_muted_color,
        theme_heading_font=settings.landing_page_title_font,
        theme_body_font=settings.landing_page_desc_font,
        bizfind_ios_url=settings.bizfind_ios_url,
        bizfind_android_url=settings.bizfind_android_url,
        bizfind_theme=bizfind_theme.read(settings.bizfind_theme),
        bizfind_hero_defaults=bizfind_theme.HERO_DEFAULTS,
    )


@router.get("/platform-settings", response_model=PlatformSettingsOut)
def get_platform_settings(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    settings = _get_platform_settings(db)
    if not settings:
        raise HTTPException(status_code=404, detail="Platform settings not found")
    return _platform_settings_out(settings)


@router.patch("/platform-settings", response_model=PlatformSettingsOut)
def update_platform_settings(
    payload: PlatformSettingsIn,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    settings = _get_platform_settings(db)
    if not settings:
        raise HTTPException(status_code=404, detail="Platform settings not found")
    if payload.bizfind_theme is not None:
        try:
            settings.bizfind_theme = bizfind_theme.merged(settings.bizfind_theme, payload.bizfind_theme)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
    for store in ("bizfind_ios_url", "bizfind_android_url"):       # empty: not in that store (yet)
        value = getattr(payload, store)
        if value is not None:
            value = value.strip()
            if value and not value.startswith("https://"):
                raise HTTPException(status_code=400, detail="קישור לחנות צריך להתחיל ב-https://")
            setattr(settings, store, value or None)
    if payload.theme_primary_color is not None:
        settings.theme_primary_color = payload.theme_primary_color
    if payload.theme_secondary_color is not None:
        settings.theme_secondary_color = payload.theme_secondary_color
    if payload.theme_accent_color is not None:
        settings.theme_accent_color = payload.theme_accent_color
    if payload.theme_background_color is not None:
        settings.theme_background_color = payload.theme_background_color
    if payload.theme_surface_color is not None:
        settings.theme_surface_color = payload.theme_surface_color
    if payload.theme_text_color is not None:
        settings.theme_text_color = payload.theme_text_color
    if payload.theme_text_muted_color is not None:
        settings.theme_text_muted_color = payload.theme_text_muted_color
    if payload.theme_heading_font is not None:
        settings.landing_page_title_font = payload.theme_heading_font
    if payload.theme_body_font is not None:
        settings.landing_page_desc_font = payload.theme_body_font
    db.commit()
    db.refresh(settings)
    return _platform_settings_out(settings)


# ── Emergency stops (services/kill_switches — the commercial plan, phase 0, S05) ──────────────────────────────

class KillSwitchIn(BaseModel):
    stopped: bool


@router.get("/kill-switches")
def get_kill_switches(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.services import kill_switches
    return kill_switches.states(db)


@router.put("/kill-switches/{name}")
def put_kill_switch(name: str, payload: KillSwitchIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Stop or restore one flow — logged with who and when (the superadmin's action log)."""
    from app.services import kill_switches
    if name not in kill_switches.SWITCHES:
        raise HTTPException(status_code=404, detail="מתג לא קיים")
    kill_switches.set_stopped(db, name, payload.stopped)
    _audit(db, admin, "kill_switch_stop" if payload.stopped else "kill_switch_restore", details={"switch": name})
    db.commit()
    return kill_switches.states(db)


# ── BizFind System Settings (platform_config) ─────────────────────────────────

def _cfg_get(db: Session, key: str) -> str | None:
    row = db.execute(text("SELECT value FROM platform_config WHERE key = :k"), {"k": key}).fetchone()
    return row[0] if row else None

def _cfg_set(db: Session, key: str, value: str | None):
    if value:
        db.execute(text("""
            INSERT INTO platform_config (key, value, updated_at)
            VALUES (:k, :v, NOW())
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
        """), {"k": key, "v": value})
    else:
        db.execute(text("DELETE FROM platform_config WHERE key = :k"), {"k": key})


class BizFindStudioOption(BaseModel):
    studio_id: str
    name: str
    phone_number: str | None  # from whatsapp_connections
    instance_id: str


class BizFindSettingsOut(BaseModel):
    otp_studio_id: str | None
    otp_studio_name: str | None
    otp_phone_number: str | None


class BizFindSettingsIn(BaseModel):
    otp_studio_id: str | None = None


class TestOTPIn(BaseModel):
    phone: str


@router.get("/bizfind-settings/studios", response_model=list[BizFindStudioOption])
def get_bizfind_connectable_studios(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Return all studios with a Green API WhatsApp connection (any mechanism)."""
    try:
        rows = db.execute(text("""
            SELECT
                s.id,
                s.name,
                COALESCE(wc.instance_id, ss.whatsapp_instance_id, '') AS instance_id,
                wc.phone_number
            FROM studios s
            LEFT JOIN studio_settings ss ON ss.studio_id = s.id
            LEFT JOIN whatsapp_connections wc ON wc.studio_id = s.id
            WHERE s.is_platform IS NOT TRUE
              AND s.is_active = true
              AND (
                  wc.instance_id IS NOT NULL
                  OR ss.whatsapp_instance_id IS NOT NULL
                  OR ss.whatsapp_api_key IS NOT NULL
              )
            ORDER BY s.name
        """)).fetchall()
        return [
            BizFindStudioOption(
                studio_id=str(r[0]),
                name=r[1],
                phone_number=r[3],
                instance_id=r[2] or r[1],
            )
            for r in rows
        ]
    except Exception:
        import logging
        logging.getLogger(__name__).exception("get_bizfind_connectable_studios failed")
        return []


@router.get("/bizfind-settings", response_model=BizFindSettingsOut)
def get_bizfind_settings(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio_id = _cfg_get(db, "bizfind_otp_studio_id")
    if not studio_id:
        return BizFindSettingsOut(otp_studio_id=None, otp_studio_name=None, otp_phone_number=None)
    row = db.execute(text("""
        SELECT s.name, wc.phone_number
        FROM studios s
        LEFT JOIN whatsapp_connections wc ON wc.studio_id = s.id AND wc.status = 'authorized'
        WHERE s.id = :sid
    """), {"sid": studio_id}).fetchone()
    return BizFindSettingsOut(
        otp_studio_id=studio_id,
        otp_studio_name=row[0] if row else None,
        otp_phone_number=row[1] if row else None,
    )


@router.post("/bizfind-settings", response_model=BizFindSettingsOut)
def save_bizfind_settings(payload: BizFindSettingsIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    _cfg_set(db, "bizfind_otp_studio_id", payload.otp_studio_id)
    db.commit()
    return get_bizfind_settings(admin=admin, db=db)


@router.post("/bizfind-settings/test-otp")
def test_bizfind_otp(payload: TestOTPIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio_id = _cfg_get(db, "bizfind_otp_studio_id")
    if not studio_id:
        raise HTTPException(status_code=400, detail="לא נבחר סטודיו לשליחת OTP")
    row = db.execute(text("""
        SELECT ss.whatsapp_instance_id, ss.whatsapp_api_key
        FROM studio_settings ss WHERE ss.studio_id = :sid
    """), {"sid": studio_id}).fetchone()
    if not row or not row[0] or not row[1]:
        raise HTTPException(status_code=400, detail="אין Instance ID או Token לסטודיו הנבחר")
    instance, token = row[0], row[1]
    phone = payload.phone.strip().replace("-", "").replace(" ", "")
    if phone.startswith("0"):
        phone = "972" + phone[1:]
    try:
        from app.services.message_worker import _send_via_green
        _send_via_green(instance, token, phone, "✅ BizFind — הגדרות OTP עובדות!")
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"status": "sent"}


class PlatformGreenAPIOut(BaseModel):
    instance_id: str | None
    token_set: bool


class PlatformGreenAPIIn(BaseModel):
    instance_id: str | None = None
    token: str | None = None


@router.get("/platform-green-api", response_model=PlatformGreenAPIOut)
def get_platform_green_api(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    return PlatformGreenAPIOut(
        instance_id=_cfg_get(db, "platform_wa_instance"),
        token_set=bool(_cfg_get(db, "platform_wa_token")),
    )


@router.post("/platform-green-api", response_model=PlatformGreenAPIOut)
def save_platform_green_api(payload: PlatformGreenAPIIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    if payload.instance_id is not None:
        _cfg_set(db, "platform_wa_instance", payload.instance_id.strip() or None)
    if payload.token is not None:
        _cfg_set(db, "platform_wa_token", payload.token.strip() or None)
    db.commit()
    return PlatformGreenAPIOut(
        instance_id=_cfg_get(db, "platform_wa_instance"),
        token_set=bool(_cfg_get(db, "platform_wa_token")),
    )


@router.post("/platform-green-api/test")
def test_platform_green_api(payload: TestOTPIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    instance = _cfg_get(db, "platform_wa_instance")
    token = _cfg_get(db, "platform_wa_token")
    if not instance or not token:
        raise HTTPException(status_code=400, detail="Instance ID או Token לא מוגדרים")
    phone = payload.phone.strip().replace("-", "").replace(" ", "")
    if phone.startswith("0"):
        phone = "972" + phone[1:]
    try:
        from app.services.message_worker import _send_via_green
        _send_via_green(instance, token, phone, "✅ BizControl Platform — Green API עובד!")
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"status": "sent"}


class SystemWAOut(BaseModel):
    studio_id: str | None
    studio_name: str | None
    phone_number: str | None


class SystemWAIn(BaseModel):
    studio_id: str | None = None


@router.get("/system-whatsapp", response_model=SystemWAOut)
def get_system_whatsapp(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    sid = _cfg_get(db, "system_wa_studio_id")
    if not sid:
        return SystemWAOut(studio_id=None, studio_name=None, phone_number=None)
    row = db.execute(text("""
        SELECT s.name, wc.phone_number FROM studios s
        LEFT JOIN whatsapp_connections wc ON wc.studio_id = s.id AND wc.status = 'authorized'
        WHERE s.id = :sid
    """), {"sid": sid}).fetchone()
    return SystemWAOut(studio_id=sid, studio_name=row[0] if row else None, phone_number=row[1] if row else None)


@router.post("/system-whatsapp", response_model=SystemWAOut)
def save_system_whatsapp(payload: SystemWAIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    _cfg_set(db, "system_wa_studio_id", payload.studio_id)
    db.commit()
    return get_system_whatsapp(admin=admin, db=db)


@router.get("/studios/{studio_id}/lead-analytics", response_model=LeadAnalyticsOut)
def lead_analytics(studio_id: uuid.UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, studio_id)
    if not studio or studio.is_platform:
        raise HTTPException(status_code=404, detail="Studio not found")

    all_leads = db.scalars(select(Lead).where(Lead.studio_id == studio_id)).all()

    by_source: dict[str, int] = {}
    by_status: dict[str, int] = {}
    campaigns: dict[str, dict] = {}

    for lead in all_leads:
        by_source[lead.source] = by_source.get(lead.source, 0) + 1
        by_status[lead.status] = by_status.get(lead.status, 0) + 1

        if lead.campaign_name:
            key = lead.campaign_name
            if key not in campaigns:
                campaigns[key] = {"source": lead.source, "total": 0, "booked": 0, "lost": 0}
            campaigns[key]["total"] += 1
            if lead.status == "booked":
                campaigns[key]["booked"] += 1
            elif lead.status == "lost":
                campaigns[key]["lost"] += 1

    campaign_list = [
        CampaignStat(
            campaign_name=name,
            source=v["source"],
            total=v["total"],
            booked=v["booked"],
            lost=v["lost"],
            conversion_rate=round(v["booked"] / v["total"] * 100, 1) if v["total"] else 0,
        )
        for name, v in sorted(campaigns.items(), key=lambda x: -x[1]["total"])
    ]

    return LeadAnalyticsOut(
        total_leads=len(all_leads),
        by_source=by_source,
        by_status=by_status,
        campaigns=campaign_list,
    )


# ── Global Leads Inbox ────────────────────────────────────────────────────────

class GlobalLeadOut(BaseModel):
    id: str
    studio_id: str
    studio_name: str
    studio_slug: str
    name: str
    phone: Optional[str]
    email: Optional[str]
    source: str
    status: str
    service_interest: Optional[str]
    notes: Optional[str]
    campaign_name: Optional[str]
    created_at: datetime
    updated_at: datetime


class GlobalLeadUpdate(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None


@router.get("/leads-inbox", response_model=list[GlobalLeadOut])
def leads_inbox(
    source: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 200,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Lead, Studio.name, Studio.slug)
        .join(Studio, Lead.studio_id == Studio.id)
        .where(Studio.is_platform == False)  # noqa: E712
    )
    if source:
        stmt = stmt.where(Lead.source == source)
    if status:
        stmt = stmt.where(Lead.status == status)
    if search:
        q = f"%{search}%"
        stmt = stmt.where(
            (Lead.name.ilike(q)) | (Lead.phone.ilike(q)) | (Lead.email.ilike(q))
        )
    stmt = stmt.order_by(Lead.created_at.desc()).limit(limit)

    rows = db.execute(stmt).all()
    return [
        GlobalLeadOut(
            id=str(r.Lead.id),
            studio_id=str(r.Lead.studio_id),
            studio_name=r[1],
            studio_slug=r[2],
            name=r.Lead.name,
            phone=r.Lead.phone,
            email=r.Lead.email,
            source=r.Lead.source,
            status=r.Lead.status,
            service_interest=r.Lead.service_interest,
            notes=r.Lead.notes,
            campaign_name=r.Lead.campaign_name,
            created_at=r.Lead.created_at,
            updated_at=r.Lead.updated_at,
        )
        for r in rows
    ]


@router.patch("/leads/{lead_id}")
def update_global_lead(
    lead_id: uuid.UUID,
    payload: GlobalLeadUpdate,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    if payload.status is not None:
        lead.status = payload.status
    if payload.notes is not None:
        lead.notes = payload.notes
    db.commit()
    return {"status": "updated"}


# ── Global Contacts (all clients across studios) ──────────────────────────────

class GlobalClientOut(BaseModel):
    id: str
    studio_id: str
    studio_name: str
    studio_slug: str
    full_name: str
    phone: Optional[str]
    email: Optional[str]
    is_active: bool
    created_at: datetime


class GlobalAppointmentOut(BaseModel):
    id: str
    studio_id: str
    studio_name: str
    studio_slug: str
    client_name: str
    client_phone: Optional[str]
    title: str
    starts_at: datetime
    status: str
    total_price_cents: int


@router.get("/contacts", response_model=list[GlobalClientOut])
def global_contacts(
    search: Optional[str] = None,
    studio_id: Optional[str] = None,
    limit: int = 300,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Client, Studio.name, Studio.slug)
        .join(Studio, Client.studio_id == Studio.id)
        .where(Studio.is_platform == False)  # noqa: E712
    )
    if studio_id:
        stmt = stmt.where(Client.studio_id == studio_id)
    if search:
        q = f"%{search}%"
        stmt = stmt.where(
            (Client.full_name.ilike(q)) | (Client.phone.ilike(q)) | (Client.email.ilike(q))
        )
    stmt = stmt.order_by(Client.created_at.desc()).limit(limit)

    rows = db.execute(stmt).all()
    return [
        GlobalClientOut(
            id=str(r.Client.id),
            studio_id=str(r.Client.studio_id),
            studio_name=r[1],
            studio_slug=r[2],
            full_name=r.Client.full_name,
            phone=r.Client.phone,
            email=r.Client.email,
            is_active=r.Client.is_active,
            created_at=r.Client.created_at,
        )
        for r in rows
    ]


@router.get("/appointments", response_model=list[GlobalAppointmentOut])
def global_appointments(
    search: Optional[str] = None,
    studio_id: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = 300,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Appointment, Client.full_name, Client.phone, Studio.name, Studio.slug)
        .join(Client, Appointment.client_id == Client.id)
        .join(Studio, Appointment.studio_id == Studio.id)
        .where(Studio.is_platform == False)  # noqa: E712
    )
    if studio_id:
        stmt = stmt.where(Appointment.studio_id == studio_id)
    if status:
        stmt = stmt.where(Appointment.status == status)
    if search:
        q = f"%{search}%"
        stmt = stmt.where(
            (Client.full_name.ilike(q)) | (Client.phone.ilike(q))
        )
    stmt = stmt.order_by(Appointment.starts_at.desc()).limit(limit)

    rows = db.execute(stmt).all()
    return [
        GlobalAppointmentOut(
            id=str(r.Appointment.id),
            studio_id=str(r.Appointment.studio_id),
            studio_name=r[3],
            studio_slug=r[4],
            client_name=r[1],
            client_phone=r[2],
            title=r.Appointment.title,
            starts_at=r.Appointment.starts_at,
            status=r.Appointment.status,
            total_price_cents=r.Appointment.total_price_cents,
        )
        for r in rows
    ]


@router.get("/wallet-system", tags=["SuperAdmin"])
def wallet_system_status(_admin: User = Depends(require_superadmin)):
    """Return status of all Wallet environment variables — superadmin only."""
    apple_vars = {
        "APPLE_WALLET_PASS_TYPE_ID": bool(os.getenv("APPLE_WALLET_PASS_TYPE_ID")),
        "APPLE_WALLET_TEAM_ID": bool(os.getenv("APPLE_WALLET_TEAM_ID")),
        "APPLE_WALLET_CERT_PEM": bool(os.getenv("APPLE_WALLET_CERT_PEM")),
        "APPLE_WALLET_CERT_KEY_PEM": bool(os.getenv("APPLE_WALLET_CERT_KEY_PEM")),
        "APPLE_WALLET_WWDR_PEM": bool(os.getenv("APPLE_WALLET_WWDR_PEM")),
    }
    google_vars = {
        "GOOGLE_WALLET_SERVICE_ACCOUNT_JSON": bool(os.getenv("GOOGLE_WALLET_SERVICE_ACCOUNT_JSON")),
        "GOOGLE_WALLET_ISSUER_ID": bool(os.getenv("GOOGLE_WALLET_ISSUER_ID")),
    }
    return {
        "apple": {
            "configured": all(apple_vars.values()),
            "vars": apple_vars,
        },
        "google": {
            "configured": all(google_vars.values()),
            "vars": google_vars,
        },
    }


@router.get("/health", tags=["SuperAdmin"])
def platform_health(db: Session = Depends(get_db), _admin: User = Depends(require_superadmin)):
    """Returns health status for all studios: WhatsApp connection + failed message jobs."""
    import urllib.request as _req
    import json as _json

    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)

    studios = db.execute(
        select(Studio, StudioSettings)
        .join(StudioSettings, StudioSettings.studio_id == Studio.id, isouter=True)
    ).all()

    results = []
    for studio, settings in studios:
        # --- Failed message jobs last 24h ---
        failed_count = db.scalar(
            select(func.count(MessageJob.id)).where(
                MessageJob.studio_id == studio.id,
                MessageJob.status == "failed",
                MessageJob.created_at >= cutoff,
            )
        ) or 0

        pending_count = db.scalar(
            select(func.count(MessageJob.id)).where(
                MessageJob.studio_id == studio.id,
                MessageJob.status == "pending",
                MessageJob.scheduled_at <= datetime.now(timezone.utc) - timedelta(minutes=5),
            )
        ) or 0

        # --- WhatsApp Green API status ---
        wa_status = "not_configured"
        if settings and settings.whatsapp_provider == "green_api" and settings.whatsapp_instance_id and settings.whatsapp_api_key:
            try:
                from app.utils.green_api import instance_url
                url = instance_url(settings.whatsapp_instance_id, "getStateInstance", settings.whatsapp_api_key)
                with _req.urlopen(_req.Request(url), timeout=5) as resp:
                    data = _json.loads(resp.read())
                    state = data.get("stateInstance", "unknown")
                    wa_status = "connected" if state == "authorized" else f"disconnected:{state}"
            except Exception as e:
                wa_status = f"error:{str(e)[:60]}"

        has_alert = failed_count > 0 or pending_count > 0 or (wa_status not in ("not_configured", "connected"))

        results.append({
            "studio_id": str(studio.id),
            "studio_name": studio.name,
            "wa_status": wa_status,
            "wa_instance_id": settings.whatsapp_instance_id if settings else None,
            "wa_provider": settings.whatsapp_provider if settings else None,
            "failed_jobs_24h": failed_count,
            "stuck_pending_jobs": pending_count,
            "has_alert": has_alert,
        })

    results.sort(key=lambda x: (not x["has_alert"], x["studio_name"]))
    return results


# ── Invoice AI Scan Management ────────────────────────────────────────────────

class InvoiceScanQuotaUpdate(BaseModel):
    quota: int  # 0 = unlimited


@router.get("/invoice-scans/stats", tags=["SuperAdmin"])
def invoice_scan_stats(_admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Get invoice scan usage stats for all studios."""
    from app.models.studio_feature import StudioFeature
    studios = db.query(Studio).filter(Studio.is_active == True).order_by(Studio.name).all()
    result = []
    for s in studios:
        feature = db.query(StudioFeature).filter_by(
            studio_id=s.id, feature="invoice_ai_scan"
        ).first()
        result.append({
            "studio_id": str(s.id),
            "studio_name": s.name,
            "enabled": feature.is_enabled if feature else False,
            "quota": getattr(s, "invoice_scan_quota", 0),
            "used": getattr(s, "invoice_scan_used", 0),
            "reset_month": getattr(s, "invoice_scan_reset_month", None),
            "prompt_tokens": getattr(s, "invoice_scan_prompt_tokens", 0) or 0,
            "completion_tokens": getattr(s, "invoice_scan_completion_tokens", 0) or 0,
            "estimated_cost_usd": float(getattr(s, "invoice_scan_cost_usd", 0) or 0),
        })
    # Sort: most used first
    result.sort(key=lambda x: x["used"], reverse=True)
    total_used = sum(r["used"] for r in result)
    total_cost_usd = sum(r["estimated_cost_usd"] for r in result)
    total_prompt_tokens = sum(r["prompt_tokens"] for r in result)
    total_completion_tokens = sum(r["completion_tokens"] for r in result)
    return {
        "studios": result,
        "total_used": total_used,
        "total_cost_usd": total_cost_usd,
        "total_prompt_tokens": total_prompt_tokens,
        "total_completion_tokens": total_completion_tokens,
    }


@router.put("/studios/{studio_id}/invoice-scan-quota", tags=["SuperAdmin"])
def set_invoice_scan_quota(
    studio_id: str,
    payload: InvoiceScanQuotaUpdate,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Set monthly invoice scan quota for a studio (0 = unlimited)."""
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    studio.invoice_scan_quota = payload.quota
    _audit(db, admin, "set_invoice_scan_quota", studio, {"quota": payload.quota})
    db.commit()
    return {"studio_id": studio_id, "quota": payload.quota}


@router.post("/studios/{studio_id}/invoice-scan-enable", tags=["SuperAdmin"])
def enable_invoice_scan(
    studio_id: str,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Enable invoice AI scan feature for a studio."""
    from app.models.studio_feature import StudioFeature
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    feature = db.query(StudioFeature).filter_by(
        studio_id=studio_id, feature="invoice_ai_scan"
    ).first()
    if feature:
        feature.is_enabled = True
    else:
        db.add(StudioFeature(studio_id=studio_id, feature="invoice_ai_scan", is_enabled=True))
    _audit(db, admin, "enable_invoice_ai_scan", studio)
    db.commit()
    return {"enabled": True}


@router.post("/studios/{studio_id}/invoice-scan-disable", tags=["SuperAdmin"])
def disable_invoice_scan(
    studio_id: str,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Disable invoice AI scan feature for a studio."""
    from app.models.studio_feature import StudioFeature
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    feature = db.query(StudioFeature).filter_by(
        studio_id=studio_id, feature="invoice_ai_scan"
    ).first()
    if feature:
        feature.is_enabled = False
    _audit(db, admin, "disable_invoice_ai_scan", studio)
    db.commit()
    return {"enabled": False}


# ── Phase 0: Module Management ───────────────────────────────────────────────

class ModuleToggle(BaseModel):
    is_enabled: bool
    # Locked = the superadmin's decision for this business, which holds whatever its plan sells (the plan is the
    # ceiling only for unlocked overrides — features._own_enabled). Left out = locked.
    is_locked: Optional[bool] = None


@router.get("/modules", tags=["SuperAdmin"])
def list_modules(_admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """List all registered modules."""
    from app.models.module import Module as ModuleModel
    mods = db.scalars(select(ModuleModel).order_by(ModuleModel.sort_order)).all()
    return [{"id": m.id, "name": m.name, "category": m.category,
             "is_available": m.is_available, "sort_order": m.sort_order,
             "parent_module_id": m.parent_module_id} for m in mods]


@router.get("/studios/{studio_id}/modules", tags=["SuperAdmin"])
def get_studio_module_status(
    studio_id: str,
    _admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Get all modules with enabled status for a studio."""
    from app.core.features import get_studio_modules
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    return get_studio_modules(db, studio_id, studio.subscription_plan)


@router.put("/studios/{studio_id}/modules/{module_id}", tags=["SuperAdmin"])
def set_studio_module(
    studio_id: str,
    module_id: str,
    payload: ModuleToggle,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Enable or disable a specific module for a studio."""
    from app.models.module import StudioModule
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    locked = True if payload.is_locked is None else payload.is_locked
    override = db.query(StudioModule).filter_by(studio_id=studio_id, module_id=module_id).first()
    if override:
        override.is_enabled = payload.is_enabled
        override.enabled_by_id = admin.id
        override.is_locked = locked
    else:
        db.add(StudioModule(
            studio_id=studio_id, module_id=module_id,
            is_enabled=payload.is_enabled, enabled_by_id=admin.id, is_locked=locked,
        ))
    action = f"{'enable' if payload.is_enabled else 'disable'}_module_{module_id}"
    _audit(db, admin, action, studio, {"module": module_id, "enabled": payload.is_enabled, "is_locked": locked})
    db.commit()
    return {"studio_id": studio_id, "module_id": module_id, "is_enabled": payload.is_enabled, "is_locked": locked}


class StudioQuotaOverride(BaseModel):
    limit_value_override: int | None = None
    limit_value_delta: int | None = None
    period_type_override: str | None = None       # None = inherit the plan's period_type
    on_exceed_action_override: str | None = None   # None = inherit the plan's on_exceed_action


@router.get("/studios/{studio_id}/modules/quota-overrides", tags=["SuperAdmin"])
def get_studio_quota_overrides(
    studio_id: str,
    _admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Quota override fields (+ is_locked) for every studio_modules row that
    has any of them set."""
    from app.models.module import StudioModule
    rows = db.query(StudioModule).filter(
        StudioModule.studio_id == studio_id,
        (StudioModule.limit_value_override.isnot(None)) |
        (StudioModule.limit_value_delta.isnot(None)) |
        (StudioModule.period_type_override.isnot(None)) |
        (StudioModule.on_exceed_action_override.isnot(None)) |
        (StudioModule.is_locked == True),  # noqa: E712
    ).all()
    return {
        r.module_id: {
            "limit_value_override": r.limit_value_override,
            "limit_value_delta": r.limit_value_delta,
            "period_type_override": r.period_type_override,
            "on_exceed_action_override": r.on_exceed_action_override,
            "is_locked": r.is_locked,
        } for r in rows
    }


@router.put("/studios/{studio_id}/modules/{module_id}/quota", tags=["SuperAdmin"])
def set_studio_quota_override(
    studio_id: str,
    module_id: str,
    payload: StudioQuotaOverride,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Set (or clear, by passing nulls) this studio's quota override for a
    module — additive to the plan's quota (limit_value_delta) or an outright
    replacement (limit_value_override), without creating a new plan."""
    from app.models.module import StudioModule
    from app.core.features import is_module_enabled, PERIOD_TYPES, ON_EXCEED_ACTIONS
    if payload.period_type_override is not None and payload.period_type_override not in PERIOD_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid period_type_override. Valid: {PERIOD_TYPES}")
    if payload.on_exceed_action_override is not None and payload.on_exceed_action_override not in ON_EXCEED_ACTIONS:
        raise HTTPException(status_code=400, detail=f"Invalid on_exceed_action_override. Valid: {ON_EXCEED_ACTIONS}")
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")

    row = db.query(StudioModule).filter_by(studio_id=studio_id, module_id=module_id).first()
    if not row:
        # No existing override row — create one, but pin is_enabled to what it
        # already resolves to (plan default) so setting a quota doesn't
        # silently grant/revoke module access as a side effect.
        currently_enabled = is_module_enabled(db, studio_id, studio.subscription_plan, module_id)
        row = StudioModule(studio_id=studio_id, module_id=module_id, is_enabled=currently_enabled)
        db.add(row)
    row.limit_value_override = payload.limit_value_override
    row.limit_value_delta = payload.limit_value_delta
    row.period_type_override = payload.period_type_override
    row.on_exceed_action_override = payload.on_exceed_action_override
    _audit(db, admin, "set_studio_quota_override", studio, {"module": module_id, **payload.model_dump()})
    db.commit()
    return {"studio_id": studio_id, "module_id": module_id, **payload.model_dump()}


@router.get("/studios/{studio_id}/usage", tags=["SuperAdmin"])
def get_studio_usage(
    studio_id: str,
    _admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Usage dashboard for a single studio — used/limit/remaining/percent/
    reset/history per quota-configured module, from the generic engine."""
    from app.core.features import get_usage_dashboard
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    return get_usage_dashboard(db, studio_id, studio.subscription_plan)


@router.get("/plan-modules", tags=["SuperAdmin"])
def get_plan_modules(_admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Get module list per plan."""
    from app.models.module import PlanModule
    rows = db.query(PlanModule).all()
    result: dict = {}
    for r in rows:
        result.setdefault(r.plan, []).append(r.module_id)
    return result


def _business_type_out(r) -> dict:
    return {"business_type": r.business_type, "display_name": r.display_name,
            "icon": r.icon, "color": r.color, "sort_order": r.sort_order,
            "is_directory_only": r.is_directory_only, "is_active": r.is_active,
            "aliases": r.aliases or [], "osm_tag": r.osm_tag,
            "terms": r.terms or {}, "message_defaults": r.message_defaults or {},
            "default_modules": r.default_modules, "default_services": r.default_services}


@router.get("/business-types", tags=["SuperAdmin"])
def get_business_types(_admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """The business types (תחומי עסק) — the one list, inactive ones included."""
    from app.services.business_types import type_rows
    return [_business_type_out(r) for r in type_rows(db, include_inactive=True)]


class BusinessTypeIn(BaseModel):
    display_name: Optional[str] = None
    icon: Optional[str] = None
    color: Optional[str] = None
    sort_order: Optional[int] = None
    is_directory_only: Optional[bool] = None
    is_active: Optional[bool] = None
    aliases: Optional[list[str]] = None
    osm_tag: Optional[str] = None
    terms: Optional[dict[str, str]] = None              # the field's words; a word left empty is removed
    message_defaults: Optional[dict[str, str]] = None   # the field's default texts ({"aftercare": …})


# Message texts a field may define (app/services/business_types.message_default)
_FIELD_MESSAGE_KEYS = ("aftercare",)


def _apply_business_type(r, payload: BusinessTypeIn) -> None:
    import re as _re
    data = payload.model_dump(exclude_unset=True)
    if "display_name" in data:
        if not (data["display_name"] or "").strip():
            raise HTTPException(400, "חסר שם לתחום")
        r.display_name = data["display_name"].strip()
    if "icon" in data:
        if not _re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", data["icon"] or ""):
            raise HTTPException(400, "שם אייקון לא תקין (שם אייקון של Lucide, למשל scissors)")
        r.icon = data["icon"]
    if "color" in data:
        if not _re.fullmatch(r"#[0-9a-fA-F]{6}", data["color"] or ""):
            raise HTTPException(400, "צבע לא תקין (למשל #7c3aed)")
        r.color = data["color"].lower()
    if "sort_order" in data:
        r.sort_order = data["sort_order"]
    if "is_directory_only" in data:
        r.is_directory_only = bool(data["is_directory_only"])
    if "is_active" in data:
        if not data["is_active"] and r.business_type == "other":
            raise HTTPException(400, "אי אפשר לכבות את 'אחר' — אליו משויכים עסקים שהתחום שלהם לא מוכר")
        r.is_active = bool(data["is_active"])
    if "aliases" in data:
        r.aliases = sorted({a.strip() for a in (data["aliases"] or []) if a and a.strip()})
    if "osm_tag" in data:
        r.osm_tag = (data["osm_tag"] or "").strip() or None
    if "terms" in data:
        from app.data.business_types import TERM_LABELS
        words = dict(r.terms or {})
        for k, v in (data["terms"] or {}).items():
            if k not in TERM_LABELS:
                raise HTTPException(400, f"מילה לא מוכרת: {k}")
            v = (v or "").strip()
            if len(v) > 30:
                raise HTTPException(400, "מילה ארוכה מדי (עד 30 תווים)")
            if v:
                words[k] = v
            else:
                words.pop(k, None)   # back to the generic word
        r.terms = words
    if "message_defaults" in data:
        texts = dict(r.message_defaults or {})
        for k, v in (data["message_defaults"] or {}).items():
            if k not in _FIELD_MESSAGE_KEYS:
                raise HTTPException(400, f"הודעה לא מוכרת: {k}")
            v = (v or "").strip()
            if len(v) > 2000:
                raise HTTPException(400, "הנוסח ארוך מדי (עד 2000 תווים)")
            if v:
                texts[k] = v
            else:
                texts.pop(k, None)   # back to the generic text
        r.message_defaults = texts


class BusinessTypeCreate(BusinessTypeIn):
    business_type: str
    display_name: str


@router.post("/business-types", tags=["SuperAdmin"])
def create_business_type(payload: BusinessTypeCreate, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """A new business type, added without code. Its name and aliases must not collide with an existing type."""
    import re as _re
    from app.models.module import BusinessTypeTemplate
    from app.services.business_types import match_business_type, type_rows
    key = (payload.business_type or "").strip().lower()
    if not _re.fullmatch(r"[a-z][a-z0-9_]{1,40}", key):
        raise HTTPException(400, "מזהה התחום באנגלית: אותיות קטנות, ספרות וקו תחתון (למשל yoga_studio)")
    if db.get(BusinessTypeTemplate, key):
        raise HTTPException(400, "תחום עם המזהה הזה כבר קיים")
    existing = [(t.business_type, t.display_name, t.aliases) for t in type_rows(db, include_inactive=True)]
    for name in [payload.display_name, *(payload.aliases or [])]:
        clash = match_business_type(name, existing)
        if clash:
            raise HTTPException(400, f"'{name}' כבר מזוהה עם התחום {clash}")
    r = BusinessTypeTemplate(business_type=key, display_name=payload.display_name.strip(),
                             default_modules=["crm", "calendar", "payments", "whatsapp"], default_services=[],
                             icon="store", color="#475569", sort_order=500, aliases=[])
    _apply_business_type(r, payload)
    db.add(r)
    _audit(db, admin, "create_business_type", None, {"business_type": key})
    db.commit()
    return _business_type_out(r)


@router.get("/business-types/other-notes", tags=["SuperAdmin"])
def business_type_other_notes(_admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Businesses that chose "אחר" and what they wrote about their business — real demand for a new type."""
    rows = db.query(Studio).filter(Studio.business_type == "other", Studio.business_type_note.isnot(None),
                                   Studio.is_platform.is_(False)).order_by(Studio.created_at.desc()).limit(200).all()
    return [{"studio_id": str(s.id), "name": s.name, "note": s.business_type_note,
             "created_at": s.created_at.isoformat() if s.created_at else None} for s in rows]


@router.get("/business-types/word-changes", tags=["SuperAdmin"])
def business_type_word_changes(_admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """What owners renamed for their own business, grouped by field, word and new word — when several
    businesses of a field make the same change, it is a candidate for the field's default."""
    from app.data.business_types import GENERIC_TERMS, TERM_LABELS
    from app.models.module import BusinessTypeTemplate
    from app.models.studio_settings import StudioSettings
    types = {t.business_type: t for t in db.query(BusinessTypeTemplate).all()}
    groups: dict[tuple, list[str]] = {}
    rows = (db.query(Studio.name, Studio.business_type, StudioSettings.business_terms)
            .join(StudioSettings, StudioSettings.studio_id == Studio.id)
            .filter(Studio.is_platform.is_(False)).all())
    for name, bt, own in rows:
        for k, v in (own or {}).items():
            if k in TERM_LABELS and isinstance(v, str) and v.strip():
                groups.setdefault((bt, k, v.strip()), []).append(name)
    changes = []
    for (bt, k, word), names in groups.items():
        t = types.get(bt)
        field_word = ((t.terms if t else None) or {}).get(k) or GENERIC_TERMS[k]
        changes.append({"business_type": bt, "type_label": t.display_name if t else bt, "term": k,
                        "term_label": TERM_LABELS[k], "field_word": field_word, "owner_word": word,
                        "count": len(names), "studios": sorted(names)[:10]})
    changes.sort(key=lambda c: (-c["count"], c["type_label"], c["term"]))
    from app.data.business_types import GENERIC_MESSAGES
    return {"changes": changes, "term_labels": TERM_LABELS, "generic_terms": GENERIC_TERMS,
            "message_keys": {"aftercare": "הודעה אחרי טיפול"}, "generic_messages": GENERIC_MESSAGES}


@router.patch("/business-types/{key}", tags=["SuperAdmin"])
def update_business_type(key: str, payload: BusinessTypeIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.module import BusinessTypeTemplate
    from app.services.business_types import match_business_type, type_rows
    r = db.get(BusinessTypeTemplate, key)
    if not r:
        raise HTTPException(404, "התחום לא נמצא")
    others = [(t.business_type, t.display_name, t.aliases) for t in type_rows(db, include_inactive=True) if t.business_type != key]
    for name in [payload.display_name, *(payload.aliases or [])]:
        clash = match_business_type(name, others) if name else None
        if clash:
            raise HTTPException(400, f"'{name}' כבר מזוהה עם התחום {clash}")
    _apply_business_type(r, payload)
    if payload.terms:
        # an owner's word that is now the field's own is no longer a change of theirs
        from app.models.studio_settings import StudioSettings
        for st in (db.query(StudioSettings).join(Studio, Studio.id == StudioSettings.studio_id)
                   .filter(Studio.business_type == key).all()):
            own = dict(st.business_terms or {})
            kept = {k: v for k, v in own.items() if (r.terms or {}).get(k) != v}
            if kept != own:
                st.business_terms = kept
    _audit(db, admin, "update_business_type", None, {"business_type": key, **payload.model_dump(exclude_unset=True)})
    db.commit()
    return _business_type_out(r)


@router.put("/studios/{studio_id}/business-type", tags=["SuperAdmin"])
def set_studio_business_type(
    studio_id: str,
    payload: dict,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Set business type and optionally load default modules."""
    from app.models.module import BusinessTypeTemplate, StudioModule
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    from app.services.business_types import resolve_business_type
    try:
        bt = resolve_business_type(db, payload.get("business_type"), strict=True)   # only a type from the list
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    studio.business_type = bt
    # Optionally load defaults
    if payload.get("load_defaults"):
        tmpl = db.query(BusinessTypeTemplate).filter_by(business_type=bt).first()
        if tmpl:
            for mod_id in tmpl.default_modules:
                existing = db.query(StudioModule).filter_by(
                    studio_id=studio_id, module_id=mod_id
                ).first()
                if not existing:
                    db.add(StudioModule(studio_id=studio_id, module_id=mod_id,
                                        is_enabled=True, enabled_by_id=admin.id))
    _audit(db, admin, "set_business_type", studio, {"business_type": bt})
    db.commit()
    return {"studio_id": studio_id, "business_type": bt}


@router.delete("/studios/{studio_id}/clients", tags=["SuperAdmin"])
def delete_all_studio_clients(studio_id: str, _admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.client_points_ledger import ClientPointsLedger
    from app.models.appointment import Appointment
    from app.models.payment import Payment
    # Delete in FK-safe order: dependents before clients
    db.query(ClientPointsLedger).filter(ClientPointsLedger.studio_id == studio_id).delete(synchronize_session=False)
    db.query(MessageJob).filter(MessageJob.studio_id == studio_id).delete(synchronize_session=False)
    db.query(Payment).filter(Payment.studio_id == studio_id).delete(synchronize_session=False)
    db.query(Appointment).filter(Appointment.studio_id == studio_id).delete(synchronize_session=False)
    db.query(Client).filter(Client.studio_id == studio_id).delete(synchronize_session=False)
    db.commit()
    return {"deleted": True, "studio_id": studio_id}


# ── Package Editor ────────────────────────────────────────────────────────────

class PlanModuleUpdate(BaseModel):
    plan: str
    module_ids: list[str]


class PlanQuotaUpdate(BaseModel):
    plan: str
    module_id: str
    limit_value: int | None = None
    period_type: str = "unlimited"
    on_exceed_action: str = "block"
    auto_increase_by: int | None = None


@router.get("/packages", tags=["SuperAdmin"])
def get_packages(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Get current module list for all plans, plus per-plan quota config."""
    from app.models.module import PlanModule, Module, Plan
    from app.models.subscription import Subscription
    all_modules = db.scalars(select(Module).where(Module.is_available == True).order_by(Module.sort_order)).all()
    plan_rows = db.query(PlanModule).all()
    plan_map: dict = {}
    quota_map: dict = {}
    for row in plan_rows:
        plan_map.setdefault(row.plan, []).append(row.module_id)
        quota_map.setdefault(row.plan, {})[row.module_id] = {
            "limit_value": row.limit_value, "period_type": row.period_type,
            "on_exceed_action": row.on_exceed_action, "auto_increase_by": row.auto_increase_by,
        }
    plans = db.scalars(select(Plan).where(Plan.is_active == True).order_by(Plan.sort_order)).all()
    sub_counts = dict(db.execute(
        select(Subscription.plan_id, func.count(Subscription.id))
        .where(Subscription.status.in_(["trial", "active", "past_due", "grace_period"]))
        .group_by(Subscription.plan_id)
    ).all())
    return {
        "plans": [p.id for p in plans],
        "plan_details": {
            p.id: {"display_name": p.display_name, "is_visible": p.is_visible,
                   "is_purchasable": p.is_purchasable, "active_subscriptions_count": sub_counts.get(p.id, 0)}
            for p in plans
        },
        "modules": [{"id": m.id, "name": m.name, "category": m.category,
                     "parent_module_id": m.parent_module_id} for m in all_modules],
        "plan_modules": plan_map,
        "plan_quotas": quota_map,
    }


@router.put("/packages", tags=["SuperAdmin"])
def update_package(payload: PlanModuleUpdate, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Replace the module list for a plan. Preserves each retained module's
    existing quota config (only inclusion changes, not limit_value/period_type/
    on_exceed_action) — quota is edited separately via PUT /packages/quota."""
    from app.models.module import PlanModule
    existing = {r.module_id: r for r in db.query(PlanModule).filter(PlanModule.plan == payload.plan).all()}
    keep = set(payload.module_ids)
    for mid, row in existing.items():
        if mid not in keep:
            db.delete(row)
    for mid in payload.module_ids:
        if mid not in existing:
            db.add(PlanModule(plan=payload.plan, module_id=mid))
    _audit(db, admin, "update_package", details={"plan": payload.plan, "modules": payload.module_ids})
    db.commit()
    return {"plan": payload.plan, "modules": payload.module_ids}


@router.put("/packages/quota", tags=["SuperAdmin"])
def update_package_quota(payload: PlanQuotaUpdate, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Set quota config (limit/period/on-exceed-action) for a plan×module.
    The module must already be included in the plan (via PUT /packages)."""
    from app.models.module import PlanModule
    if payload.period_type not in PERIOD_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid period_type. Valid: {PERIOD_TYPES}")
    if payload.on_exceed_action not in ON_EXCEED_ACTIONS:
        raise HTTPException(status_code=400, detail=f"Invalid on_exceed_action. Valid: {ON_EXCEED_ACTIONS}")
    row = db.query(PlanModule).filter_by(plan=payload.plan, module_id=payload.module_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Module is not included in this plan")
    row.limit_value = payload.limit_value
    row.period_type = payload.period_type
    row.on_exceed_action = payload.on_exceed_action
    row.auto_increase_by = payload.auto_increase_by
    _audit(db, admin, "update_package_quota", details=payload.model_dump())
    db.commit()
    return {"plan": payload.plan, "module_id": payload.module_id, "quota": payload.model_dump(exclude={"plan", "module_id"})}


# ── Plan Management Center (Generic Plans Engine step 5) ──────────────────────
# CRUD over the plans table itself (steps 1-4 only ever read/seeded it).
# Module/quota assignment stays on PUT /packages, /packages/quota above —
# these endpoints only manage the Plan row's own fields and lifecycle.

_PLAN_ID_RE = re.compile(r"^[a-z0-9_]+$")


def _validate_plan_id(plan_id: str) -> str:
    plan_id = plan_id.strip().lower()
    if not plan_id or not _PLAN_ID_RE.match(plan_id):
        raise HTTPException(status_code=400, detail="Plan ID must contain only lowercase letters, digits, and underscores")
    return plan_id


_PLAN_KINDS = ("management", "advertising")       # app/models/module.Plan.kind (the commercial plan, T01)


class PlanFields(BaseModel):
    display_name: str
    kind: str = "management"
    price_cents: int = 0
    currency: str = "ILS"
    billing_period_days: int = 30
    trial_days: int = 0
    stripe_price_id: str | None = None
    scope_bizcontrol: bool = True
    is_purchasable: bool = True
    is_visible: bool = True
    sort_order: int = 0
    price_monthly_cents: int | None = None
    price_annual_cents: int | None = None
    sale_price_cents: int | None = None
    sale_expires_at: datetime | None = None


class PlanCreateIn(PlanFields):
    id: str


class PlanUpdateIn(BaseModel):
    display_name: Optional[str] = None
    price_cents: Optional[int] = None
    currency: Optional[str] = None
    billing_period_days: Optional[int] = None
    trial_days: Optional[int] = None
    stripe_price_id: Optional[str] = None
    scope_bizcontrol: Optional[bool] = None
    is_purchasable: Optional[bool] = None
    is_visible: Optional[bool] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None
    price_monthly_cents: Optional[int] = None
    price_annual_cents: Optional[int] = None
    sale_price_cents: Optional[int] = None
    sale_expires_at: Optional[datetime] = None


class PlanDuplicateIn(BaseModel):
    new_id: str
    display_name: Optional[str] = None


_ACTIVE_SUB_STATUSES = ["trial", "active", "past_due", "grace_period"]


def _plan_out(plan, active_subscriptions_count: int, db: Session | None = None) -> dict:
    version, on_older = None, 0
    if db is not None:
        from app.models.plan_version import PlanVersion
        from app.models.subscription import Subscription
        version = db.scalar(select(func.max(PlanVersion.version)).where(PlanVersion.plan_id == plan.id))
        if version:
            on_older = db.scalar(
                select(func.count(Subscription.id))
                .join(PlanVersion, PlanVersion.id == Subscription.plan_version_id)
                .where(Subscription.plan_id == plan.id, Subscription.status.in_(_ACTIVE_SUB_STATUSES),
                       PlanVersion.version < version)
            ) or 0
    return {
        "id": plan.id, "display_name": plan.display_name, "kind": getattr(plan, "kind", "management") or "management",
        "version": version or 1, "subscriptions_on_older_versions": on_older,
        "price_cents": plan.price_cents,
        "currency": plan.currency, "billing_period_days": plan.billing_period_days,
        "trial_days": plan.trial_days, "stripe_price_id": plan.stripe_price_id,
        "scope_bizcontrol": plan.scope_bizcontrol, "is_purchasable": plan.is_purchasable,
        "is_visible": plan.is_visible, "sort_order": plan.sort_order, "is_active": plan.is_active,
        "price_monthly_cents": plan.price_monthly_cents, "price_annual_cents": plan.price_annual_cents,
        "sale_price_cents": plan.sale_price_cents,
        "sale_expires_at": plan.sale_expires_at.isoformat() if plan.sale_expires_at else None,
        "active_subscriptions_count": active_subscriptions_count,
    }


def _active_sub_count(db: Session, plan_id: str) -> int:
    from app.models.subscription import Subscription
    return db.scalar(
        select(func.count(Subscription.id)).where(
            Subscription.plan_id == plan_id, Subscription.status.in_(_ACTIVE_SUB_STATUSES)
        )
    ) or 0


@router.get("/plans", tags=["SuperAdmin"])
def list_plans(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Full plan records for the Plan Management Center — richer than
    GET /packages, which only lists plan IDs for the module/quota grid."""
    from app.models.module import Plan
    from app.models.subscription import Subscription
    plans = db.scalars(select(Plan).order_by(Plan.sort_order)).all()
    counts = dict(db.execute(
        select(Subscription.plan_id, func.count(Subscription.id))
        .where(Subscription.status.in_(_ACTIVE_SUB_STATUSES))
        .group_by(Subscription.plan_id)
    ).all())
    return [_plan_out(p, counts.get(p.id, 0), db) for p in plans]


@router.post("/plans", tags=["SuperAdmin"])
def create_plan(payload: PlanCreateIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.module import Plan
    plan_id = _validate_plan_id(payload.id)
    if db.get(Plan, plan_id):
        raise HTTPException(status_code=409, detail="Plan ID already exists")
    fields = payload.model_dump(exclude={"id"})
    if fields.get("kind") not in _PLAN_KINDS:
        raise HTTPException(status_code=400, detail="סוג מסלול לא מוכר")
    plan = Plan(id=plan_id, **fields)
    db.add(plan)
    db.flush()
    from app.services import plan_versions
    plan_versions.current(db, plan_id)                    # version 1
    _audit(db, admin, "create_plan", details={"plan_id": plan_id, **fields})
    db.commit()
    return _plan_out(plan, 0, db)


@router.put("/plans/{plan_id}", tags=["SuperAdmin"])
def update_plan(plan_id: str, payload: PlanUpdateIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.module import Plan
    plan = db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    changes = payload.model_dump(exclude_unset=True)
    from app.services import plan_versions
    before = plan_versions.snapshot(plan)
    for field, value in changes.items():
        setattr(plan, field, value)
    new_version = plan_versions.bump_if_changed(db, plan, before, str(admin.id))
    details = {"plan_id": plan_id, "changes": changes}
    if new_version is not None:
        details["new_version"] = new_version.version     # existing subscriptions keep theirs
    _audit(db, admin, "update_plan", details=details)
    db.commit()
    return _plan_out(plan, _active_sub_count(db, plan_id), db)


@router.delete("/plans/{plan_id}", tags=["SuperAdmin"])
def delete_plan(plan_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Blocked if any subscription (active or not — even a canceled/expired
    one keeps its historical plan_id) still references this plan, so
    deleting never orphans a foreign key or loses history."""
    from app.models.module import Plan, PlanModule
    from app.models.subscription import Subscription
    plan = db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    in_use = db.scalar(select(func.count(Subscription.id)).where(Subscription.plan_id == plan_id)) or 0
    if in_use > 0:
        raise HTTPException(status_code=409, detail=f"Cannot delete — {in_use} subscription(s) reference this plan")
    db.query(PlanModule).filter(PlanModule.plan == plan_id).delete()
    db.delete(plan)
    _audit(db, admin, "delete_plan", details={"plan_id": plan_id})
    db.commit()
    return {"deleted": plan_id}


@router.post("/plans/{plan_id}/duplicate", tags=["SuperAdmin"])
def duplicate_plan(plan_id: str, payload: PlanDuplicateIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Copies pricing + every plan_modules row (module inclusion + quota
    config). Never copies stripe_price_id (two plans must not silently share
    a Stripe Price) and starts unpublished/not-purchasable so it can be
    reviewed before going live — same reasoning as a new plan being a draft."""
    from app.models.module import Plan, PlanModule
    src = db.get(Plan, plan_id)
    if not src:
        raise HTTPException(status_code=404, detail="Plan not found")
    new_id = _validate_plan_id(payload.new_id)
    if db.get(Plan, new_id):
        raise HTTPException(status_code=409, detail="Plan ID already exists")

    new_plan = Plan(
        id=new_id,
        display_name=payload.display_name or f"{src.display_name} (עותק)", kind=src.kind,
        price_cents=src.price_cents, currency=src.currency, billing_period_days=src.billing_period_days,
        trial_days=src.trial_days, stripe_price_id=None,
        scope_bizcontrol=src.scope_bizcontrol, is_purchasable=False, is_visible=False,
        sort_order=src.sort_order + 1,
        price_monthly_cents=src.price_monthly_cents, price_annual_cents=src.price_annual_cents,
        sale_price_cents=None, sale_expires_at=None,
    )
    db.add(new_plan)
    db.flush()
    for row in db.query(PlanModule).filter(PlanModule.plan == plan_id).all():
        db.add(PlanModule(
            plan=new_id, module_id=row.module_id, limit_value=row.limit_value,
            period_type=row.period_type, on_exceed_action=row.on_exceed_action,
            auto_increase_by=row.auto_increase_by,
        ))
    from app.services import plan_versions
    plan_versions.current(db, new_id)                     # version 1 of the copy
    _audit(db, admin, "duplicate_plan", details={"from": plan_id, "to": new_id})
    db.commit()
    return _plan_out(new_plan, 0, db)


@router.post("/plans/{plan_id}/publish", tags=["SuperAdmin"])
def publish_plan(plan_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.module import Plan
    plan = db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    plan.is_visible = True
    _audit(db, admin, "publish_plan", details={"plan_id": plan_id})
    db.commit()
    return _plan_out(plan, _active_sub_count(db, plan_id), db)


@router.post("/plans/{plan_id}/unpublish", tags=["SuperAdmin"])
def unpublish_plan(plan_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.module import Plan
    plan = db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    plan.is_visible = False
    _audit(db, admin, "unpublish_plan", details={"plan_id": plan_id})
    db.commit()
    return _plan_out(plan, _active_sub_count(db, plan_id), db)


@router.get("/plans/{plan_id}/preview", tags=["SuperAdmin"])
def preview_plan_for_studio(
    plan_id: str, studio_id: str, addon_ids: Optional[str] = None,
    admin: User = Depends(require_superadmin), db: Session = Depends(get_db),
):
    """
    Read-only "what if this studio were on plan_id" — reuses
    get_studio_modules()/get_usage_dashboard() (app/core/features.py) with
    plan_id passed in place of the studio's actual subscription_plan. Never
    writes anything; the studio's real plan/modules/quotas are untouched.

    addon_ids (comma-separated, optional): simulates "what if exactly these
    add-ons were active" instead of the studio's real ones — lets the Preview
    UI toggle add-ons on/off and see the effect in real time. Omit the param
    entirely to preview with the studio's actual active add-ons; pass an
    empty string to simulate "no add-ons at all".
    """
    from app.models.module import Plan
    from app.models.addon import Addon
    from app.core.features import get_studio_modules, get_usage_dashboard
    plan = db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")

    addon_ids_override = None
    if addon_ids is not None:
        addon_ids_override = [a for a in addon_ids.split(",") if a.strip()]

    available_addons = db.scalars(
        select(Addon).where(Addon.is_active == True)  # noqa: E712
    ).all()
    from app.models.addon import PlanAddon
    plan_addon_ids = {r.addon_id for r in db.query(PlanAddon).filter(PlanAddon.plan_id == plan_id).all()}
    available_addons = [a for a in available_addons if a.applies_to_all_plans or a.id in plan_addon_ids]

    return {
        "studio_id": studio_id,
        "studio_name": studio.name,
        "current_plan_id": studio.subscription_plan,
        "preview_plan_id": plan_id,
        "modules": get_studio_modules(db, studio_id, plan_id, addon_ids_override),
        "quotas": get_usage_dashboard(db, studio_id, plan_id, addon_ids_override=addon_ids_override),
        "available_addons": [{"id": a.id, "display_name": a.display_name} for a in available_addons],
    }


@router.get("/plans/dashboard", tags=["SuperAdmin"])
def plans_dashboard(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """
    Per-plan rollup for the Plan Management Center's overview strip: studio
    counts by subscription status, estimated MRR, and how many studios are
    near/over a quota. Sourced from Subscription (step 4) — not Payment,
    which is client-of-the-studio revenue, not studio-subscribes-to-
    BizControl revenue (see GET /platform-analytics for that, a different
    metric entirely, kept separate on purpose).
    """
    from app.models.module import Plan
    from app.models.subscription import Subscription
    from app.core.features import get_usage_dashboard

    plans = db.scalars(select(Plan).order_by(Plan.sort_order)).all()
    result = []
    for plan in plans:
        status_counts = dict(db.execute(
            select(Subscription.status, func.count(Subscription.id))
            .where(Subscription.plan_id == plan.id)
            .group_by(Subscription.status)
        ).all())
        active_count = sum(status_counts.get(s, 0) for s in _ACTIVE_SUB_STATUSES)
        mrr_cents = plan.price_cents * status_counts.get("active", 0)

        near_quota = over_quota = 0
        studio_ids = [r[0] for r in db.execute(
            select(Subscription.studio_id).where(
                Subscription.plan_id == plan.id, Subscription.status.in_(_ACTIVE_SUB_STATUSES)
            )
        ).all()]
        for sid in studio_ids:
            for entry in get_usage_dashboard(db, sid, plan.id):
                if entry["limit"] is None:
                    continue
                if entry["used"] >= entry["limit"]:
                    over_quota += 1
                elif entry["percent"] is not None and entry["percent"] >= 80:
                    near_quota += 1

        result.append({
            "plan_id": plan.id,
            "display_name": plan.display_name,
            "status_counts": status_counts,
            "active_count": active_count,
            "mrr_cents": mrr_cents,
            "near_quota_count": near_quota,
            "over_quota_count": over_quota,
        })
    return result


# ── Add-ons (Generic Plans Engine step 6) ──────────────────────────────────────
# Standalone entities, not tied to one plan — see app/models/addon.py and
# app/core/features.py's Add-ons precedence policy (is_locked). CRUD here
# mirrors the Plan CRUD above almost exactly on purpose (same lifecycle
# shape: draft on create/duplicate, publish/unpublish, delete only if unused).

_ACTIVE_ADDON_STATUSES = ["active"]


class AddonFields(BaseModel):
    display_name: str
    description: Optional[str] = None
    price_cents: int = 0
    currency: str = "ILS"
    billing_type: str = "monthly"  # one_time | monthly | yearly
    applies_to_all_plans: bool = False
    is_visible: bool = True
    is_purchasable: bool = True
    sort_order: int = 0


class AddonCreateIn(AddonFields):
    id: str


class AddonUpdateIn(BaseModel):
    display_name: Optional[str] = None
    description: Optional[str] = None
    price_cents: Optional[int] = None
    currency: Optional[str] = None
    billing_type: Optional[str] = None
    applies_to_all_plans: Optional[bool] = None
    is_visible: Optional[bool] = None
    is_purchasable: Optional[bool] = None
    is_active: Optional[bool] = None
    sort_order: Optional[int] = None


class AddonDuplicateIn(BaseModel):
    new_id: str
    display_name: Optional[str] = None


_BILLING_TYPES = ("one_time", "monthly", "yearly")


def _validate_billing_type(billing_type: str) -> None:
    if billing_type not in _BILLING_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid billing_type. Valid: {_BILLING_TYPES}")


def _active_studio_addon_count(db: Session, addon_id: str) -> int:
    from app.models.addon import StudioAddon
    return db.scalar(
        select(func.count(StudioAddon.id)).where(
            StudioAddon.addon_id == addon_id, StudioAddon.status.in_(_ACTIVE_ADDON_STATUSES)
        )
    ) or 0


def _addon_out(addon, active_count: int, plan_ids: list[str] | None = None) -> dict:
    return {
        "id": addon.id, "display_name": addon.display_name, "description": addon.description,
        "price_cents": addon.price_cents, "currency": addon.currency, "billing_type": addon.billing_type,
        "applies_to_all_plans": addon.applies_to_all_plans, "is_visible": addon.is_visible,
        "is_purchasable": addon.is_purchasable, "is_active": addon.is_active, "sort_order": addon.sort_order,
        "active_studio_count": active_count,
        "plan_ids": plan_ids if plan_ids is not None else [],
    }


@router.get("/addons", tags=["SuperAdmin"])
def list_addons(plan_id: Optional[str] = None, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """All add-ons, or (with ?plan_id=) only those available on that plan —
    applies_to_all_plans=true ones, plus anything listed in plan_addons."""
    from app.models.addon import Addon, PlanAddon
    addons = db.scalars(select(Addon).order_by(Addon.sort_order)).all()
    plan_map: dict[str, list[str]] = {}
    for row in db.query(PlanAddon).all():
        plan_map.setdefault(row.addon_id, []).append(row.plan_id)

    if plan_id:
        addons = [a for a in addons if a.applies_to_all_plans or plan_id in plan_map.get(a.id, [])]

    return [_addon_out(a, _active_studio_addon_count(db, a.id), plan_map.get(a.id, [])) for a in addons]


@router.post("/addons", tags=["SuperAdmin"])
def create_addon(payload: AddonCreateIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon
    _validate_billing_type(payload.billing_type)
    addon_id = _validate_plan_id(payload.id)  # same slug rule as plans
    if db.get(Addon, addon_id):
        raise HTTPException(status_code=409, detail="Addon ID already exists")
    fields = payload.model_dump(exclude={"id"})
    addon = Addon(id=addon_id, **fields)
    db.add(addon)
    _audit(db, admin, "create_addon", details={"addon_id": addon_id, **fields})
    db.commit()
    return _addon_out(addon, 0)


@router.put("/addons/{addon_id}", tags=["SuperAdmin"])
def update_addon(addon_id: str, payload: AddonUpdateIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon
    addon = db.get(Addon, addon_id)
    if not addon:
        raise HTTPException(status_code=404, detail="Addon not found")
    changes = payload.model_dump(exclude_unset=True)
    if "billing_type" in changes:
        _validate_billing_type(changes["billing_type"])
    for field, value in changes.items():
        setattr(addon, field, value)
    _audit(db, admin, "update_addon", details={"addon_id": addon_id, "changes": changes})
    db.commit()
    return _addon_out(addon, _active_studio_addon_count(db, addon_id))


@router.delete("/addons/{addon_id}", tags=["SuperAdmin"])
def delete_addon(addon_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Blocked if any studio_addons row (any status — keeps history intact)
    still references this addon, same guard style as delete_plan."""
    from app.models.addon import Addon, PlanAddon, AddonModule
    from app.models.addon import StudioAddon
    addon = db.get(Addon, addon_id)
    if not addon:
        raise HTTPException(status_code=404, detail="Addon not found")
    in_use = db.scalar(select(func.count(StudioAddon.id)).where(StudioAddon.addon_id == addon_id)) or 0
    if in_use > 0:
        raise HTTPException(status_code=409, detail=f"Cannot delete — {in_use} studio(s) reference this add-on")
    db.query(PlanAddon).filter(PlanAddon.addon_id == addon_id).delete()
    db.query(AddonModule).filter(AddonModule.addon_id == addon_id).delete()
    db.delete(addon)
    _audit(db, admin, "delete_addon", details={"addon_id": addon_id})
    db.commit()
    return {"deleted": addon_id}


@router.post("/addons/{addon_id}/duplicate", tags=["SuperAdmin"])
def duplicate_addon(addon_id: str, payload: AddonDuplicateIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon, AddonModule, PlanAddon
    src = db.get(Addon, addon_id)
    if not src:
        raise HTTPException(status_code=404, detail="Addon not found")
    new_id = _validate_plan_id(payload.new_id)
    if db.get(Addon, new_id):
        raise HTTPException(status_code=409, detail="Addon ID already exists")

    new_addon = Addon(
        id=new_id, display_name=payload.display_name or f"{src.display_name} (עותק)",
        description=src.description, price_cents=src.price_cents, currency=src.currency,
        billing_type=src.billing_type, applies_to_all_plans=src.applies_to_all_plans,
        is_visible=False, is_purchasable=False, sort_order=src.sort_order + 1,
    )
    db.add(new_addon)
    db.flush()
    for row in db.query(AddonModule).filter(AddonModule.addon_id == addon_id).all():
        db.add(AddonModule(addon_id=new_id, module_id=row.module_id, limit_delta=row.limit_delta))
    for row in db.query(PlanAddon).filter(PlanAddon.addon_id == addon_id).all():
        db.add(PlanAddon(addon_id=new_id, plan_id=row.plan_id))
    _audit(db, admin, "duplicate_addon", details={"from": addon_id, "to": new_id})
    db.commit()
    return _addon_out(new_addon, 0)


@router.post("/addons/{addon_id}/publish", tags=["SuperAdmin"])
def publish_addon(addon_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon
    addon = db.get(Addon, addon_id)
    if not addon:
        raise HTTPException(status_code=404, detail="Addon not found")
    addon.is_visible = True
    _audit(db, admin, "publish_addon", details={"addon_id": addon_id})
    db.commit()
    return _addon_out(addon, _active_studio_addon_count(db, addon_id))


@router.post("/addons/{addon_id}/unpublish", tags=["SuperAdmin"])
def unpublish_addon(addon_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon
    addon = db.get(Addon, addon_id)
    if not addon:
        raise HTTPException(status_code=404, detail="Addon not found")
    addon.is_visible = False
    _audit(db, admin, "unpublish_addon", details={"addon_id": addon_id})
    db.commit()
    return _addon_out(addon, _active_studio_addon_count(db, addon_id))


class AddonPlansIn(BaseModel):
    plan_ids: list[str]


@router.put("/addons/{addon_id}/plans", tags=["SuperAdmin"])
def set_addon_plans(addon_id: str, payload: AddonPlansIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Replace which plans this add-on is offered on (ignored entirely if
    applies_to_all_plans=true — set that via PUT /addons/{id} instead)."""
    from app.models.addon import Addon, PlanAddon
    if not db.get(Addon, addon_id):
        raise HTTPException(status_code=404, detail="Addon not found")
    db.query(PlanAddon).filter(PlanAddon.addon_id == addon_id).delete()
    for plan_id in payload.plan_ids:
        db.add(PlanAddon(addon_id=addon_id, plan_id=plan_id))
    _audit(db, admin, "update_addon", details={"addon_id": addon_id, "plan_ids": payload.plan_ids})
    db.commit()
    return {"addon_id": addon_id, "plan_ids": payload.plan_ids}


class AddonModulesIn(BaseModel):
    module_ids: list[str]


@router.get("/addons/{addon_id}/modules", tags=["SuperAdmin"])
def get_addon_modules(addon_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon, AddonModule
    if not db.get(Addon, addon_id):
        raise HTTPException(status_code=404, detail="Addon not found")
    rows = db.query(AddonModule).filter(AddonModule.addon_id == addon_id).all()
    return {"module_ids": [r.module_id for r in rows], "deltas": {r.module_id: r.limit_delta for r in rows if r.limit_delta is not None}}


@router.put("/addons/{addon_id}/modules", tags=["SuperAdmin"])
def set_addon_modules(addon_id: str, payload: AddonModulesIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Replace which modules this add-on grants. Preserves each retained
    module's limit_delta — same pattern as PUT /packages for plans."""
    from app.models.addon import Addon, AddonModule
    if not db.get(Addon, addon_id):
        raise HTTPException(status_code=404, detail="Addon not found")
    existing = {r.module_id: r for r in db.query(AddonModule).filter(AddonModule.addon_id == addon_id).all()}
    keep = set(payload.module_ids)
    for mid, row in existing.items():
        if mid not in keep:
            db.delete(row)
    for mid in payload.module_ids:
        if mid not in existing:
            db.add(AddonModule(addon_id=addon_id, module_id=mid))
    _audit(db, admin, "update_addon", details={"addon_id": addon_id, "modules": payload.module_ids})
    db.commit()
    return {"addon_id": addon_id, "module_ids": payload.module_ids}


class AddonModuleDeltaIn(BaseModel):
    limit_delta: Optional[int] = None


@router.put("/addons/{addon_id}/modules/{module_id}/delta", tags=["SuperAdmin"])
def set_addon_module_delta(addon_id: str, module_id: str, payload: AddonModuleDeltaIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """The module must already be granted by the add-on (PUT .../modules first)."""
    from app.models.addon import AddonModule
    row = db.query(AddonModule).filter_by(addon_id=addon_id, module_id=module_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Module is not granted by this add-on")
    row.limit_delta = payload.limit_delta
    _audit(db, admin, "update_addon", details={"addon_id": addon_id, "module_id": module_id, "limit_delta": payload.limit_delta})
    db.commit()
    return {"addon_id": addon_id, "module_id": module_id, "limit_delta": payload.limit_delta}


@router.get("/studios/{studio_id}/addons", tags=["SuperAdmin"])
def get_studio_addons(studio_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    from app.models.addon import Addon, StudioAddon
    rows = db.scalars(
        select(StudioAddon).where(StudioAddon.studio_id == studio_id, StudioAddon.status.in_(_ACTIVE_ADDON_STATUSES))
    ).all()
    addons_by_id = {a.id: a for a in db.query(Addon).all()}
    return [
        {
            "id": str(r.id), "addon_id": r.addon_id,
            "addon_name": addons_by_id[r.addon_id].display_name if r.addon_id in addons_by_id else r.addon_id,
            "status": r.status, "source": r.source, "purchased_at": r.purchased_at.isoformat(),
            "current_period_end": r.current_period_end.isoformat() if r.current_period_end else None,
            "price_cents_at_purchase": r.price_cents_at_purchase,
        }
        for r in rows
    ]


@router.post("/studios/{studio_id}/addons/{addon_id}", tags=["SuperAdmin"])
def assign_studio_addon(studio_id: str, addon_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Manually activate an add-on for a studio (source='admin_assigned') —
    e.g. after a phone/manual sale. Self-service purchase is a future
    extension that would create the exact same row shape with
    source='self_service' via app/core/billing.py's PaymentProvider — see
    project_generic_plans_engine memory."""
    from app.models.addon import Addon, StudioAddon
    addon = db.get(Addon, addon_id)
    if not addon:
        raise HTTPException(status_code=404, detail="Addon not found")
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    existing = db.scalar(
        select(StudioAddon).where(
            StudioAddon.studio_id == studio_id, StudioAddon.addon_id == addon_id,
            StudioAddon.status.in_(_ACTIVE_ADDON_STATUSES),
        )
    )
    if existing:
        raise HTTPException(status_code=409, detail="This add-on is already active for this studio")

    period_end = None
    if addon.billing_type == "monthly":
        period_end = datetime.now(timezone.utc) + timedelta(days=30)
    elif addon.billing_type == "yearly":
        period_end = datetime.now(timezone.utc) + timedelta(days=365)

    row = StudioAddon(
        studio_id=studio_id, addon_id=addon_id, status="active", source="admin_assigned",
        current_period_end=period_end, price_cents_at_purchase=addon.price_cents,
    )
    db.add(row)
    _audit(db, admin, "assign_studio_addon", studio, {"addon_id": addon_id})
    db.commit()
    return {"studio_id": studio_id, "addon_id": addon_id, "status": "active"}


@router.delete("/studios/{studio_id}/addons/{addon_id}", tags=["SuperAdmin"])
def remove_studio_addon(studio_id: str, addon_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Cancels (soft) rather than deletes — keeps purchase history intact,
    same reasoning as Subscription's cancel flow (step 4)."""
    from app.models.addon import StudioAddon
    studio = db.query(Studio).filter_by(id=studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    rows = db.scalars(
        select(StudioAddon).where(
            StudioAddon.studio_id == studio_id, StudioAddon.addon_id == addon_id,
            StudioAddon.status.in_(_ACTIVE_ADDON_STATUSES),
        )
    ).all()
    if not rows:
        raise HTTPException(status_code=404, detail="No active instance of this add-on for this studio")
    for row in rows:
        row.status = "canceled"
        row.canceled_at = datetime.now(timezone.utc)
    _audit(db, admin, "remove_studio_addon", studio, {"addon_id": addon_id})
    db.commit()
    return {"studio_id": studio_id, "addon_id": addon_id, "status": "canceled"}


@router.get("/addons/dashboard", tags=["SuperAdmin"])
def addons_dashboard(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """
    Per-add-on rollup: how many studios have it active, estimated revenue,
    and usage rate — same shape/reasoning as GET /plans/dashboard. "Usage
    rate" is the average utilization (get_usage_dashboard()'s percent)
    across the quota-granting modules this add-on adds a delta for, among
    studios that have it active; module-only add-ons (no limit_delta
    anywhere) report usage_rate=None — there's no quota number to measure.
    """
    from app.models.addon import Addon, AddonModule, StudioAddon
    from app.core.features import get_usage_dashboard

    addons = db.scalars(select(Addon).order_by(Addon.sort_order)).all()
    result = []
    for addon in addons:
        active_rows = db.scalars(
            select(StudioAddon).where(StudioAddon.addon_id == addon.id, StudioAddon.status.in_(_ACTIVE_ADDON_STATUSES))
        ).all()
        active_count = len(active_rows)

        if addon.billing_type == "one_time":
            revenue_cents = sum(r.price_cents_at_purchase for r in active_rows)
        else:
            revenue_cents = addon.price_cents * active_count

        quota_module_ids = [r.module_id for r in db.query(AddonModule).filter(
            AddonModule.addon_id == addon.id, AddonModule.limit_delta.isnot(None)
        ).all()]

        usage_rate = None
        if quota_module_ids and active_rows:
            percents = []
            for row in active_rows:
                studio = db.get(Studio, row.studio_id)
                if not studio:
                    continue
                for entry in get_usage_dashboard(db, row.studio_id, studio.subscription_plan):
                    if entry["quota_key"] in quota_module_ids and entry["percent"] is not None:
                        percents.append(entry["percent"])
            if percents:
                usage_rate = round(sum(percents) / len(percents), 1)

        result.append({
            "addon_id": addon.id,
            "display_name": addon.display_name,
            "active_studio_count": active_count,
            "revenue_cents": revenue_cents,
            "billing_type": addon.billing_type,
            "usage_rate_percent": usage_rate,
        })
    return result


# ── Global Platform Analytics ─────────────────────────────────────────────────

@router.get("/platform-analytics", tags=["SuperAdmin"])
def platform_analytics(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Aggregate metrics across all studios for the SuperAdmin dashboard."""
    from app.models.appointment import Appointment
    from app.models.payment import Payment
    from app.models.client import Client
    from app.models.message_job import MessageJob
    from app.models.studio_feature import StudioFeature
    import pytz
    from datetime import datetime, timezone, timedelta

    tz = pytz.timezone("Asia/Jerusalem")
    now = datetime.now(tz)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    thirty_days_ago = (now - timedelta(days=30)).astimezone(timezone.utc)

    # MRR (all payments this month)
    mrr_cents = db.scalar(select(func.sum(Payment.amount_cents)).where(
        Payment.status == "paid", Payment.type == "payment",
        Payment.created_at >= month_start,
    )) or 0

    # Appointments today
    appts_today = db.scalar(select(func.count(Appointment.id)).where(
        Appointment.starts_at >= today_start,
        Appointment.status != "canceled",
    )) or 0

    # Total appointments this month
    appts_month = db.scalar(select(func.count(Appointment.id)).where(
        Appointment.starts_at >= month_start,
        Appointment.status.in_(["done", "scheduled"]),
    )) or 0

    # Messages sent this month
    messages_sent = db.scalar(select(func.count(MessageJob.id)).where(
        MessageJob.status == "sent",
        MessageJob.sent_at >= month_start,
    )) or 0

    # Total clients
    total_clients = db.scalar(select(func.count(Client.id))) or 0

    # Top 5 studios by revenue this month
    top_studios = db.execute(
        select(Studio.name, Studio.slug, func.sum(Payment.amount_cents).label("rev"))
        .join(Payment, Payment.studio_id == Studio.id)
        .where(Payment.status == "paid", Payment.type == "payment", Payment.created_at >= month_start)
        .group_by(Studio.id, Studio.name, Studio.slug)
        .order_by(func.sum(Payment.amount_cents).desc())
        .limit(5)
    ).all()

    # At-risk studios (no appointment in 30 days, active subscription)
    active_studio_ids = db.scalars(
        select(Studio.id).where(Studio.is_active == True, Studio.is_platform == False)  # noqa
    ).all()
    recent_active = set(db.scalars(
        select(func.distinct(Appointment.studio_id)).where(
            Appointment.starts_at >= thirty_days_ago
        )
    ).all())
    at_risk_count = sum(1 for sid in active_studio_ids if sid not in recent_active)

    # Plan distribution
    plan_dist = db.execute(
        select(Studio.subscription_plan, func.count(Studio.id))
        .where(Studio.is_active == True, Studio.is_platform == False)  # noqa
        .group_by(Studio.subscription_plan)
    ).all()

    return {
        "mrr_ils": mrr_cents / 100,
        "appts_today": appts_today,
        "appts_month": appts_month,
        "messages_sent_month": messages_sent,
        "total_clients": total_clients,
        "at_risk_studios": at_risk_count,
        "top_studios": [
            {"name": r.name, "slug": r.slug, "revenue_ils": (r.rev or 0) / 100}
            for r in top_studios
        ],
        "plan_distribution": [
            {"plan": plan, "count": count} for plan, count in plan_dist
        ],
    }


# ── Hero Slides (BizFind carousel) ───────────────────────────────────────────

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}

from app.api.upload_routes import _cloudinary_upload as _upload_to_cloudinary


@router.get("/hero-slides")
def list_hero_slides(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != "superadmin":
        raise HTTPException(403, "Forbidden")
    rows = db.execute(
        text("SELECT id, url, label, sort_order, is_active, created_at FROM hero_slides ORDER BY sort_order, created_at")
    ).fetchall()
    return [{"id": str(r[0]), "url": r[1], "label": r[2], "sort_order": r[3], "is_active": r[4], "created_at": str(r[5])} for r in rows]


@router.post("/hero-slides", status_code=201)
def upload_hero_slide(
    file: UploadFile = File(...),
    label: str = Form(""),
    sort_order: int = Form(0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "superadmin":
        raise HTTPException(403, "Forbidden")
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(400, "Only image files are allowed")
    file_bytes = file.file.read()
    slide_id = str(uuid.uuid4()).replace("-", "")
    cloud_url = _upload_to_cloudinary(file_bytes, "bizfind/hero", slide_id)
    if not cloud_url:
        os.makedirs("uploads/hero", exist_ok=True)
        ext = (file.filename or "img.jpg").rsplit(".", 1)[-1].lower()
        fname = f"hero_{slide_id[:16]}.{ext}"
        with open(f"uploads/hero/{fname}", "wb") as f:
            f.write(file_bytes)
        cloud_url = f"/uploads/hero/{fname}"
    db.execute(
        text("INSERT INTO hero_slides (url, label, sort_order) VALUES (:url, :label, :sort)"),
        {"url": cloud_url, "label": label, "sort": sort_order}
    )
    db.commit()
    row = db.execute(
        text("SELECT id, url, label, sort_order FROM hero_slides WHERE url=:url ORDER BY created_at DESC LIMIT 1"),
        {"url": cloud_url}
    ).fetchone()
    return {"id": str(row[0]), "url": row[1], "label": row[2], "sort_order": row[3]}


@router.patch("/hero-slides/{slide_id}")
def update_hero_slide(
    slide_id: str,
    payload: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "superadmin":
        raise HTTPException(403, "Forbidden")
    updates = []
    params: dict = {"sid": slide_id}
    if "label" in payload:
        updates.append("label = :label")
        params["label"] = payload["label"]
    if "sort_order" in payload:
        updates.append("sort_order = :sort_order")
        params["sort_order"] = payload["sort_order"]
    if "is_active" in payload:
        updates.append("is_active = :is_active")
        params["is_active"] = payload["is_active"]
    if not updates:
        raise HTTPException(400, "Nothing to update")
    db.execute(text(f"UPDATE hero_slides SET {', '.join(updates)} WHERE id = :sid"), params)
    db.commit()
    return {"ok": True}


@router.delete("/hero-slides/{slide_id}")
def delete_hero_slide(
    slide_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "superadmin":
        raise HTTPException(403, "Forbidden")
    db.execute(text("DELETE FROM hero_slides WHERE id = :sid"), {"sid": slide_id})
    db.commit()
    return {"ok": True}


@router.delete("/invoices/{invoice_id}")
def admin_hard_delete_invoice(
    invoice_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Superadmin FULL wipe: deletes the invoice AND its payment, reverses
    loyalty points, deletes any linked credit notes, and cleans up message jobs
    that reference this transaction. Makes it as if the transaction never happened.
    """
    if current_user.role != "superadmin":
        raise HTTPException(403, "סופר-אדמין בלבד")

    inv = db.execute(
        text("SELECT * FROM invoices WHERE id = :id"),
        {"id": invoice_id}
    ).fetchone()
    if not inv:
        raise HTTPException(404, "מסמך לא נמצא")
    inv = dict(inv._mapping)

    # If this is a credit note, also resolve original invoice for payment lookup
    _orig_inv = None
    if inv.get("credits_invoice_id"):
        orig = db.execute(
            text("SELECT * FROM invoices WHERE id = :id"),
            {"id": inv["credits_invoice_id"]}
        ).fetchone()
        if orig:
            _orig_inv = dict(orig._mapping)

    # 1. Delete linked credit notes (and their items) first
    credits = db.execute(
        text("SELECT id FROM invoices WHERE credits_invoice_id = :id"),
        {"id": invoice_id}
    ).fetchall()
    for cr in credits:
        db.execute(text("DELETE FROM invoice_items WHERE invoice_id = :id"), {"id": cr[0]})
        db.execute(text("DELETE FROM invoices WHERE id = :id"), {"id": cr[0]})

    # If this invoice IS a credit note, update the original invoice status
    if inv.get("credits_invoice_id"):
        db.execute(
            text("UPDATE invoices SET status='issued', credited_by_id=NULL WHERE id=:id"),
            {"id": inv["credits_invoice_id"]}
        )

    # 2. Find and delete the linked payment (source = 'payment', source_id = payment.id)
    # Resolve payment_id: from direct invoice or from original (if credit note)
    _src_inv = inv if inv.get("source") == "payment" else (_orig_inv if _orig_inv and _orig_inv.get("source") == "payment" else None)
    payment_id = _src_inv.get("source_id") if _src_inv else None
    client_id = inv.get("client_id") or (_orig_inv.get("client_id") if _orig_inv else None)

    # Reverse loyalty points by appointment_id (ledger has no payment_id column)
    points_to_reverse = 0
    appt_id_for_points = inv.get("appointment_id") or (
        # fallback: source_id is appt when source='appointment'
        inv.get("source_id") if inv.get("source") == "appointment" else None
    )
    if client_id and appt_id_for_points:
        points_rows = db.execute(
            text("""
                SELECT COALESCE(SUM(delta_points), 0)
                FROM client_points_ledger
                WHERE appointment_id = :aid AND delta_points > 0
            """),
            {"aid": str(appt_id_for_points)}
        ).fetchone()
        points_to_reverse = int(points_rows[0]) if points_rows else 0

        if points_to_reverse > 0:
            db.execute(
                text("""
                    UPDATE clients
                    SET loyalty_points = GREATEST(0, COALESCE(loyalty_points, 0) - :pts)
                    WHERE id = :cid
                """),
                {"pts": points_to_reverse, "cid": str(client_id)}
            )

        db.execute(
            text("DELETE FROM client_points_ledger WHERE appointment_id = :aid AND delta_points > 0"),
            {"aid": str(appt_id_for_points)}
        )

    # Delete ALL payments linked to this appointment (covers deposit, final payment, manual invoices)
    _appt_id = (
        inv.get("appointment_id")
        or (_orig_inv.get("appointment_id") if _orig_inv else None)
    )
    if payment_id:
        db.execute(text("DELETE FROM payments WHERE id = :pid"), {"pid": str(payment_id)})
    if _appt_id:
        # Also wipe all other payments for this appointment (e.g., deposit + final payment)
        db.execute(text("DELETE FROM payments WHERE appointment_id = :aid"), {"aid": str(_appt_id)})

    # 3. Delete any message_jobs that referenced this invoice (receipt links etc.)
    appt_id = inv.get("appointment_id")
    if appt_id:
        db.execute(
            text("""
                DELETE FROM message_jobs
                WHERE appointment_id = :aid
                  AND reminder_type IN ('receipt_link', 'receipt_link_email', 'post_payment', 'aftercare')
            """),
            {"aid": appt_id}
        )

    # 4. Delete invoice items and the invoice itself
    doc_type   = inv.get("doc_type")
    studio_id  = inv.get("studio_id")
    doc_number = inv.get("doc_number")

    db.execute(text("DELETE FROM invoice_items WHERE invoice_id = :id"), {"id": invoice_id})
    db.execute(text("DELETE FROM invoices WHERE id = :id"), {"id": invoice_id})

    # 5. Reset ALL series counters for this studio based on remaining invoices.
    #    Each doc_type series is set to MAX(remaining doc_number)+1, or 1000 if none left.
    for _dt in ["invoice_tax", "receipt", "invoice_tax_receipt", "credit", "transaction"]:
        _max = db.execute(
            text("""
                SELECT COALESCE(MAX(doc_number), 999)
                FROM invoices
                WHERE studio_id = :sid AND doc_type = :dt
            """),
            {"sid": str(studio_id), "dt": _dt}
        ).scalar()
        db.execute(
            text("""
                INSERT INTO invoice_series (studio_id, doc_type, next_number)
                VALUES (:sid, :dt, :nn)
                ON CONFLICT (studio_id, doc_type)
                DO UPDATE SET next_number = :nn
            """),
            {"sid": str(studio_id), "dt": _dt, "nn": int(_max) + 1}
        )

    # Read back the new next_number for the deleted doc's series (for the response)
    new_next = db.execute(
        text("SELECT next_number FROM invoice_series WHERE studio_id=:sid AND doc_type=:dt"),
        {"sid": str(studio_id), "dt": doc_type}
    ).scalar()

    db.commit()
    return {
        "ok": True,
        "deleted_doc_number": doc_number,
        "next_series_number": new_next,
        "deleted_payment": str(payment_id) if payment_id else None,
        "points_reversed": points_to_reverse if client_id else 0,
    }


# ── Manual Birthday Sweep ─────────────────────────────────────────────────────

@router.post("/sweep-birthday-messages")
def manual_sweep_birthday_messages(
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Manually run today's birthday sweep (same logic as the daily cron) for
    every studio — enqueues a personal message to each club member whose
    birthday is exactly 2 days away. Dedup prevents duplicates if already sent."""
    from app.services.message_worker import sweep_birthday_messages
    count = sweep_birthday_messages(db)
    return {"ok": True, "messages_enqueued": count}


# ── BizFind — Import Businesses (unclaimed listings, see business_routes.py) ──

class ImportBusinessesIn(BaseModel):
    city: str
    category: str
    osm_tag: str
    limit: int = 50


@router.post("/businesses/import")
def import_businesses(payload: ImportBusinessesIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Seeds `businesses` from OpenStreetMap for one city/category at a time.
    Safe to re-run — dedupes against already-imported rows. See
    app/services/osm_import.py for the shared logic (same function backs
    scripts/import_osm_businesses.py)."""
    from app.services.osm_import import import_osm_businesses

    try:
        result = import_osm_businesses(db, payload.city.strip(), payload.category.strip(), payload.osm_tag.strip(), payload.limit)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"ייבוא מ-OpenStreetMap נכשל: {e}")
    return result


@router.get("/businesses")
def list_imported_businesses(
    city: Optional[str] = None,
    claim_status: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    """Lists businesses imported for the Claim flow, newest first."""
    conditions = []
    params: dict = {"limit": min(limit, 200), "offset": offset}
    if city:
        conditions.append("city = :city")
        params["city"] = city
    if claim_status:
        conditions.append("claim_status = :claim_status")
        params["claim_status"] = claim_status
    where = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    rows = db.execute(
        text(f"""
            SELECT id, name, slug, category, city, address, phone, claim_status, created_at
            FROM businesses {where}
            ORDER BY created_at DESC LIMIT :limit OFFSET :offset
        """),
        params,
    ).fetchall()
    total = db.execute(text(f"SELECT COUNT(*) FROM businesses {where}"), params).scalar()

    return {
        "businesses": [
            {
                "id": str(r[0]), "name": r[1], "slug": r[2], "category": r[3],
                "city": r[4], "address": r[5], "phone": r[6],
                "claim_status": r[7], "created_at": r[8].isoformat() if r[8] else None,
            }
            for r in rows
        ],
        "total": total,
        "offset": offset,
    }


@router.delete("/businesses/{business_id}/google-match")
def clear_business_google_match(business_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Forces a fresh Google Places lookup on next page view — for when the
    saved match turned out to be the wrong business (find_place_id has no
    address to disambiguate with when OSM didn't provide one, so an
    occasional bad match is expected, especially for older imports made
    before the category-hint improvement in app/services/google_places.py)."""
    result = db.execute(
        text("DELETE FROM business_sources WHERE business_id=:bid AND source='google'"),
        {"bid": business_id},
    )
    db.commit()
    return {"ok": True, "cleared": result.rowcount}


@router.delete("/businesses/{business_id}")
def delete_business(business_id: str, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Permanently removes an imported (unclaimed) business — for cleaning
    up bad imports, e.g. wrong category/OSM-tag combination. Refuses to
    delete a claimed business (that's a real studio's record now, not
    just an import)."""
    row = db.execute(text("SELECT claim_status FROM businesses WHERE id=:id"), {"id": business_id}).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="עסק לא נמצא")
    if row.claim_status == "claimed":
        raise HTTPException(status_code=409, detail="לא ניתן למחוק עסק שכבר נתבע")
    db.execute(text("DELETE FROM businesses WHERE id=:id"), {"id": business_id})
    db.commit()
    return {"ok": True}


# Reversible portal moderation, independent of owner's listing visibility.
class PortalVisibilityIn(BaseModel):
    hidden: bool

def require_portal_moderator(
    request: Request, creds: HTTPAuthorizationCredentials = Depends(bearer),
    db: Session = Depends(get_db),
) -> tuple[User, bool]:
    """Only portal moderation accepts the limited token. The central auth
    dependency rejects this token type everywhere else."""
    from app.core.security import decode_token, issued_before
    from app.core import superadmin_2fa
    if not creds:
        raise HTTPException(401, "Missing token")
    try:
        data = decode_token(creds.credentials)
    except Exception:
        raise HTTPException(401, "Invalid token")
    if data.get("type") != "portal_moderation":
        user = require_superadmin(get_current_user(request, creds, db))
        if getattr(user, "impersonated_by", None):
            raise HTTPException(403, "Real superadmin required")
        return user, False
    try:
        uid, sid = uuid.UUID(data["user_id"]), uuid.UUID(data["studio_id"])
    except (ValueError, TypeError, KeyError):
        raise HTTPException(401, "Invalid token payload")
    user = db.scalar(select(User).where(User.id == uid, User.studio_id == sid, User.is_active == True))
    if not user or issued_before(data, user.password_changed_at):
        raise HTTPException(401, "Session revoked")
    if user.role != "superadmin" or superadmin_2fa.needs_setup(user):
        raise HTTPException(403, "Super admin access required")
    return user, True


@router.post("/portal-listings/create-handoff")
def portal_moderation_handoff(admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """A one-time 2-minute exchange code with a 30-minute scoped token.
    No regular access or refresh token crosses into the public portal."""
    import jwt
    from app.core.security import JWT_SECRET, JWT_ALG
    if getattr(admin, "impersonated_by", None):
        raise HTTPException(403, "Real superadmin required")
    now = datetime.now(timezone.utc)
    token = jwt.encode({
        "user_id": str(admin.id), "studio_id": str(admin.studio_id),
        "type": "portal_moderation", "iat": now.timestamp(),
        "exp": now + timedelta(minutes=30),
    }, JWT_SECRET, algorithm=JWT_ALG)
    row = db.execute(text("INSERT INTO auth_handoff_codes (token, refresh_token) VALUES (:t, NULL) RETURNING code"),
                     {"t": token}).one()
    _audit(db, admin, "portal_moderation_session")
    db.commit()
    return {"code": str(row[0])}


@router.get("/portal-listings/access")
def portal_moderation_access(moderator: tuple[User, bool] = Depends(require_portal_moderator)):
    return {"allowed": True, "scoped": moderator[1]}

@router.get("/portal-listings")
def portal_listings(q: str = "", hidden_only: bool = False, offset: int = 0,
                    admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT * FROM (
          SELECT s.id, s.name, s.slug, 'studio' AS kind, ss.marketplace_admin_hidden AS hidden,
                 ss.marketplace_visible AS owner_visible
          FROM studios s JOIN studio_settings ss ON ss.studio_id=s.id
          WHERE NOT s.is_platform
          UNION ALL
          SELECT b.id, b.name, b.slug, 'import' AS kind, b.marketplace_admin_hidden AS hidden, true AS owner_visible
          FROM businesses b WHERE b.claim_status='unclaimed'
        ) listings
        WHERE (NOT :hidden_only OR hidden) AND (name ILIKE :q OR slug ILIKE :q)
        ORDER BY hidden DESC, name, kind, id LIMIT 101 OFFSET :offset
    """), {"q": f"%{q[:120]}%", "hidden_only": hidden_only, "offset": max(offset, 0)}).mappings().all()
    return {"listings": [dict(r) for r in rows[:100]], "has_more": len(rows)>100}

@router.patch("/portal-listings/{kind}/{listing_id}")
def portal_visibility(kind: str, listing_id: uuid.UUID, payload: PortalVisibilityIn,
                      moderator: tuple[User, bool] = Depends(require_portal_moderator), db: Session = Depends(get_db)):
    admin, scoped = moderator
    if scoped and not payload.hidden:
        raise HTTPException(403, "Restore requires the main superadmin session")
    studio = None
    if kind == "studio":
        studio = db.get(Studio, listing_id)
        if not studio or studio.is_platform:
            raise HTTPException(404, "Listing not found")
        settings = db.get(StudioSettings, listing_id)
        if not settings:
            raise HTTPException(404, "Listing not found")
        settings.marketplace_admin_hidden = payload.hidden
    elif kind == "import":
        row = db.execute(text("""
            UPDATE businesses SET marketplace_admin_hidden=:hidden
            WHERE id=:id AND claim_status='unclaimed' RETURNING id
        """), {"id": listing_id, "hidden": payload.hidden}).first()
        if not row:
            raise HTTPException(404, "Listing not found")
    else:
        raise HTTPException(404, "Listing not found")
    _audit(db, admin, "portal_listing_hide" if payload.hidden else "portal_listing_restore",
           studio, {"kind": kind, "listing_id": str(listing_id)})
    db.commit()
    return {"hidden": payload.hidden}
