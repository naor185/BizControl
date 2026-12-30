import logging
import os
import uuid
from uuid import UUID as PyUUID
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

log = logging.getLogger(__name__)
from sqlalchemy import or_, func, select, text
from datetime import datetime, date, timedelta, timezone
from typing import Optional

from app.core.database import get_db
from app.core.limiter import rate_limit
from app.core.sites import logo_address
from app.core.studio_access import raise_if_management_unavailable
from app.models.studio import Studio
from app.models.user import User
from app.services import vat as _vat
from app.services import bizfind_theme as _bizfind_theme
from app.models.client import Client
from app.models.appointment import Appointment
from app.models.studio_settings import StudioSettings
from app.models.booking_request import BookingRequest
from app.models.service import Service
from app.models.lead import Lead
from app.api.marketplace_customer_routes import _get_customer_id
from pydantic import BaseModel, EmailStr
from app.utils.phone import Phone

router = APIRouter(prefix="/public", tags=["Public"])

class PublicLandingInfo(BaseModel):
    studio_id: str
    studio_name: str
    theme_primary_color: str
    theme_secondary_color: str
    logo_filename: str | None = None
    landing_page_active_template: int
    landing_page_brand_color: str | None = None
    landing_page_title: str | None = None
    landing_page_description: str | None = None
    landing_page_bg_image: str | None = None
    landing_page_title_font: str = "Heebo"
    landing_page_desc_font: str = "Assistant"
    landing_page_image_1: str | None = None
    landing_page_image_2: str | None = None
    landing_page_image_3: str | None = None
    points_on_signup: int = 0
    club_open: bool = True          # the club is in the business's plan — the join form shows only then
    locale: str = "he"              # the business's language — its pages to clients speak it

class PublicStudioInfo(BaseModel):
    id: str
    name: str
    theme_primary_color: str
    theme_secondary_color: str
    logo_filename: str | None
    landing_page_active_template: int
    landing_page_brand_color: str | None = None
    landing_page_title: str | None
    landing_page_description: str | None
    landing_page_bg_image: str | None = None
    landing_page_title_font: str = "Heebo"
    landing_page_desc_font: str = "Assistant"
    landing_page_image_1: str | None = None
    landing_page_image_2: str | None = None
    landing_page_image_3: str | None = None
    club_open: bool = True
    locale: str = "he"           # the business's language — its pages to clients speak it

class PublicPaymentInfo(BaseModel):
    id: str
    client_name: str
    appointment_title: str
    starts_at: datetime
    deposit_amount_cents: int
    bit_link: str | None
    paybox_link: str | None
    bank_name: str | None
    bank_branch: str | None
    bank_account: str | None
    theme_primary_color: str
    theme_secondary_color: str
    logo_filename: str | None
    payment_sent: bool = False        # the client already tapped "שילמתי"
    payment_verified: bool = False    # the business approved the deposit
    has_proof: bool = False           # a picture of the payment is attached
    locale: str = "he"
    card: dict | None = None          # the card fields (PayMe) — services/card_pay.page_setup; None: no cards

class PaymentConfirmRequest(BaseModel):
    notes: str | None = None

class ClientJoinRequest(BaseModel):
    full_name: str
    phone: Phone
    email: EmailStr | None = None
    birth_date: date | None = None
    marketing_consent: bool = True
    utm_source: str | None = None
    utm_campaign: str | None = None
    utm_medium: str | None = None
    service_interest: str | None = None


class PublicPlatformTheme(BaseModel):
    primary: str
    secondary: str
    accent: str
    background: str
    surface: str
    text: str
    text_muted: str
    heading_font: str
    body_font: str
    bizfind: dict = {}       # BizFind's own look (services/bizfind_theme.py) — an empty field keeps its default


# Safe fallback if the platform studio row is ever missing/misconfigured in
# an environment — this endpoint must never 404/500, since customers/ (fully
# public, no auth) fetches it at boot on every page load.
_DEFAULT_PLATFORM_THEME = PublicPlatformTheme(
    primary="#733912", secondary="#ffffff", accent="#000000",
    background="#ffffff", surface="#ffffff",
    text="#1c2321", text_muted="#5a6561",
    heading_font="Assistant", body_font="Assistant",
)


@router.get("/platform-theme", response_model=PublicPlatformTheme)
def get_public_platform_theme(db: Session = Depends(get_db)):
    """
    The superadmin-controlled global design system — background/palette/font
    tokens applied platform-wide across BizControl and BizFind. Reuses the
    same platform StudioSettings row app/api/superadmin_routes.py's
    /admin/platform-settings edits (PLATFORM_STUDIO_ID env var, falling back
    to the is_platform flag) — no separate storage, one source of truth.
    """
    platform_studio_id = os.getenv("PLATFORM_STUDIO_ID", "")
    settings = db.get(StudioSettings, platform_studio_id) if platform_studio_id else None
    if not settings:
        studio = db.scalar(select(Studio).where(Studio.is_platform == True))  # noqa: E712
        settings = db.get(StudioSettings, studio.id) if studio else None
    if not settings:
        return _DEFAULT_PLATFORM_THEME
    return PublicPlatformTheme(
        primary=settings.theme_primary_color,
        secondary=settings.theme_secondary_color,
        accent=settings.theme_accent_color,
        background=settings.theme_background_color,
        surface=settings.theme_surface_color,
        text=settings.theme_text_color,
        text_muted=settings.theme_text_muted_color,
        heading_font=settings.landing_page_title_font or "Heebo",
        body_font=settings.landing_page_desc_font or "Assistant",
        bizfind=_bizfind_theme.public(getattr(settings, "bizfind_theme", None)),
    )


@router.get("/business-types")
def get_public_business_types(include_directory: bool = Query(True), db: Session = Depends(get_db)):
    """The one list of business types (תחומי עסק) — for both signups and BizFind. BizControl's
    signup passes include_directory=false: directory-only types (a shop without appointments) are
    listed on BizFind only."""
    from app.services.business_types import list_business_types
    return list_business_types(db, include_directory=include_directory)


@router.get("/landing/{slug}", response_model=PublicLandingInfo)
def get_landing_by_slug(slug: str, db: Session = Depends(get_db)):
    studio = db.query(Studio).filter(Studio.slug == slug, Studio.is_active == True).first()  # noqa: E712
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    raise_if_management_unavailable(db, studio)
    settings = db.get(StudioSettings, studio.id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    return PublicLandingInfo(
        studio_id=str(studio.id),
        studio_name=studio.name,
        theme_primary_color=settings.theme_primary_color or "#000000",
        theme_secondary_color=settings.theme_secondary_color or "#ffffff",
        logo_filename=settings.logo_filename,
        landing_page_active_template=1,
        landing_page_brand_color=settings.landing_page_brand_color,
        landing_page_title=settings.landing_page_title,
        landing_page_description=settings.landing_page_description,
        landing_page_bg_image=settings.landing_page_bg_image,
        landing_page_title_font=settings.landing_page_title_font or "Heebo",
        landing_page_desc_font=settings.landing_page_desc_font or "Assistant",
        landing_page_image_1=settings.landing_page_image_1,
        landing_page_image_2=settings.landing_page_image_2,
        landing_page_image_3=settings.landing_page_image_3,
        points_on_signup=_join_gift(db, studio.id, settings),
        club_open=_club_open(db, studio.id),
        locale=settings.default_locale or "he",
    )

def _join_gift(db: Session, studio_id, settings) -> int:
    from app.services.service_switches import join_gift_points
    return join_gift_points(db, studio_id, settings)


def _club_open(db: Session, studio_id) -> bool:
    from app.services.club import club_on
    return club_on(db, studio_id)


@router.get("/studio/{studio_id}", response_model=PublicStudioInfo)
def get_public_studio_info(studio_id: str, db: Session = Depends(get_db)):
    studio = db.query(Studio).filter(Studio.id == studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    raise_if_management_unavailable(db, studio)
    
    settings = db.get(StudioSettings, studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")

    return PublicStudioInfo(
        id=str(studio.id),
        name=studio.name,
        theme_primary_color=settings.theme_primary_color,
        theme_secondary_color=settings.theme_secondary_color,
        logo_filename=settings.logo_filename,
        landing_page_active_template=1,
        landing_page_brand_color=settings.landing_page_brand_color,
        landing_page_title=settings.landing_page_title,
        landing_page_description=settings.landing_page_description,
        landing_page_bg_image=settings.landing_page_bg_image,
        landing_page_title_font=settings.landing_page_title_font or "Heebo",
        landing_page_desc_font=settings.landing_page_desc_font or "Assistant",
        landing_page_image_1=settings.landing_page_image_1,
        landing_page_image_2=settings.landing_page_image_2,
        landing_page_image_3=settings.landing_page_image_3,
        club_open=_club_open(db, studio.id),
        locale=settings.default_locale or "he",
    )

@router.post("/studio/{studio_id}/join", dependencies=[rate_limit("10/minute;60/hour", per_business="150/hour")])
def join_studio(studio_id: str, payload: ClientJoinRequest, db: Session = Depends(get_db)):
    from app.crud.client import _handle_new_club_member

    studio = db.query(Studio).filter(Studio.id == studio_id).first()
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    raise_if_management_unavailable(db, studio)
    from app.services.club import club_on
    if not club_on(db, studio.id):
        raise HTTPException(status_code=404, detail="מועדון הלקוחות לא פעיל אצל העסק")

    full_name_clean = payload.full_name.strip()
    phone_clean = payload.phone.strip() if payload.phone else None
    email_clean = str(payload.email).lower().strip() if payload.email else None
    studio_uuid = PyUUID(studio_id)

    # Match by phone (primary) or email (secondary) — never by name alone,
    # as names are not unique identifiers.
    conditions = []
    if phone_clean:
        conditions.append(Client.phone == phone_clean)
    if email_clean:
        conditions.append(Client.email == email_clean)

    existing = None
    if conditions:
        existing = db.query(Client).filter(
            Client.studio_id == studio_id,
            Client.is_active == True,  # noqa: E712
            or_(*conditions)
        ).first()

    if existing:
        _maybe_create_lead(db, studio_id, existing.full_name, existing.phone, payload)
        # the birth date filled in here was dropped for a client already on file — kept now, for the birthday
        # benefit, when the card has none (the owner, 2026-11-04); a date already on the card is never replaced
        if payload.birth_date and not existing.birth_date:
            existing.birth_date = payload.birth_date
            db.commit()
        if existing.is_club_member:
            return {"message": "Already a club member", "already_member": True, "client_id": existing.id, "loyalty_points": existing.loyalty_points}
        existing.is_club_member = True
        db.commit()
        db.refresh(existing)
        try:
            _handle_new_club_member(db, studio_uuid, existing)
            db.commit()
            db.refresh(existing)
        except Exception as e:
            log.error("Club welcome failed for existing client %s: %s", existing.id, e, exc_info=True)
            db.rollback()
        return {"message": "Successfully joined", "client_id": existing.id, "loyalty_points": existing.loyalty_points}

    try:
        new_client = Client(
            studio_id=studio_uuid,
            full_name=full_name_clean,
            phone=phone_clean,
            email=email_clean,
            birth_date=payload.birth_date,
            loyalty_points=0,
            marketing_consent=payload.marketing_consent,
            is_club_member=True,
            notes="הצטרף דרך דף נחיתה / מועדון לקוחות"
        )
        db.add(new_client)
        db.flush()
        _maybe_create_lead(db, studio_id, new_client.full_name, new_client.phone, payload)
        db.commit()
        db.refresh(new_client)
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        log.error("join_studio client creation failed for studio %s: %s", studio_id, e, exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

    try:
        _handle_new_club_member(db, studio_uuid, new_client)
        db.commit()
        db.refresh(new_client)
    except Exception as e:
        log.error("Club welcome failed for new client %s: %s", new_client.id, e, exc_info=True)
        db.rollback()

    return {"message": "Successfully joined", "client_id": new_client.id, "loyalty_points": new_client.loyalty_points}


def _maybe_create_lead(db: Session, studio_id: str, name: str, phone: str | None, payload: ClientJoinRequest) -> None:
    """Create a lead from landing page signup only when a UTM source is present."""
    source = (payload.utm_source or "").strip().lower()
    if not source:
        return
    # Avoid duplicate leads for same phone in same studio
    if phone:
        exists = db.query(Lead).filter(
            Lead.studio_id == studio_id,
            Lead.phone == phone,
        ).first()
        if exists:
            return
    import uuid as _uuid
    lead = Lead(
        id=_uuid.uuid4(),
        studio_id=studio_id,
        name=name,
        phone=phone,
        email=str(payload.email) if payload.email else None,
        source=source,
        campaign_name=payload.utm_campaign or payload.utm_medium or None,
        service_interest=payload.service_interest or None,
        status="new",
        notes=f"הגיע דרך דף נחיתה — {source}" + (f" / {payload.utm_campaign}" if payload.utm_campaign else ""),
    )
    db.add(lead)
    from app.crud.lead_notifications import notify_new_lead
    notify_new_lead(db, studio_id, lead.id, name, lead.service_interest)

@router.get("/payment/{appointment_id}", response_model=PublicPaymentInfo)
def get_public_payment_info(appointment_id: PyUUID, db: Session = Depends(get_db)):
    from app.models.appointment import Appointment

    row = db.execute(
        select(Appointment, Client, StudioSettings)
        .join(Client, Client.id == Appointment.client_id)
        .join(StudioSettings, StudioSettings.studio_id == Appointment.studio_id)
        .where(Appointment.id == appointment_id)
    ).first()

    if not row:
        raise HTTPException(status_code=404, detail="Appointment not found")

    appt, client, settings = row

    return PublicPaymentInfo(
        id=str(appt.id),
        client_name=client.full_name,
        appointment_title=appt.title,
        starts_at=appt.starts_at,
        deposit_amount_cents=appt.deposit_amount_cents,
        bit_link=settings.bit_link,
        paybox_link=settings.paybox_link,
        bank_name=settings.bank_name,
        bank_branch=settings.bank_branch,
        bank_account=settings.bank_account,
        theme_primary_color=settings.theme_primary_color or "#000000",
        theme_secondary_color=settings.theme_secondary_color or "#ffffff",
        logo_filename=settings.logo_filename,
        payment_sent=appt.payment_sent_at is not None,
        payment_verified=appt.payment_verified_at is not None,
        has_proof=bool(appt.payment_proof_url),
        locale=settings.default_locale or "he",
        card=_card_setup(db, "deposit", appt.id) if not appt.payment_verified_at else None,
    )


def _card_setup(db: Session, kind: str, target_id):
    """The card fields for a payment page — never breaks the page (no cards then, the other ways stay)."""
    try:
        from app.services.card_pay import page_setup
        return page_setup(db, kind, target_id)
    except Exception:
        log.exception("card setup failed for %s %s", kind, target_id)
        return None


@router.post("/payment/{appointment_id}/proof", dependencies=[rate_limit("10/minute;60/hour")])
async def upload_payment_proof(appointment_id: PyUUID, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """The client attaches a picture of the payment (a Bit screenshot…) — services/deposit_report."""
    from app.services import deposit_report
    appt = deposit_report.open_for_report(db, appointment_id)
    data = await file.read(deposit_report.MAX_BYTES + 1)
    deposit_report.save_proof(db, appt, data)
    return {"ok": True}


@router.post("/payment/{appointment_id}/confirm", dependencies=[rate_limit("10/minute;60/hour")])
def confirm_payment_sent(appointment_id: PyUUID, payload: PaymentConfirmRequest, db: Session = Depends(get_db)):
    """The client tapped "שילמתי" — the business is told at once (the bell and a push) and approves it from the
    calendar (services/deposit_report)."""
    from app.services import deposit_report
    appt = deposit_report.open_for_report(db, appointment_id)
    deposit_report.report(db, appt, payload.notes)
    return {"ok": True}


# ── Self-Booking ──────────────────────────────────────────────────────────────

class BookingArtist(BaseModel):
    id: str
    display_name: str
    calendar_color: Optional[str] = None


class BookingStudioInfo(BaseModel):
    studio_name: str
    primary_color: str
    logo_filename: Optional[str] = None
    start_hour: str
    end_hour: str
    slot_minutes: int
    artists: list[BookingArtist]
    self_booking_enabled: bool


class BookingCreateRequest(BaseModel):
    artist_id: str
    date: date          # YYYY-MM-DD
    time: str           # HH:MM
    service_id: Optional[str] = None
    email: Optional[EmailStr] = None
    notes: Optional[str] = None


def _get_booking_studio(slug: str, db: Session):
    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa: E712
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    raise_if_management_unavailable(db, studio)
    settings = db.get(StudioSettings, studio.id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    return studio, settings


@router.get("/book/{slug}", response_model=BookingStudioInfo)
def booking_info(slug: str, db: Session = Depends(get_db)):
    studio, settings = _get_booking_studio(slug, db)

    artists = db.scalars(
        select(User).where(
            User.studio_id == studio.id,
            User.is_active == True,  # noqa: E712
            User.role.in_(["owner", "admin", "artist"]),
        )
    ).all()

    return BookingStudioInfo(
        studio_name=studio.name,
        primary_color=settings.theme_primary_color or "#000000",
        logo_filename=settings.logo_filename,
        start_hour=settings.calendar_start_hour or "08:00",
        end_hour=settings.calendar_end_hour or "22:00",
        slot_minutes=settings.self_booking_slot_minutes or 60,
        artists=[BookingArtist(id=str(u.id), display_name=u.display_name or u.email, calendar_color=u.calendar_color) for u in artists],
        self_booking_enabled=settings.self_booking_enabled,
    )


@router.get("/book/{slug}/slots")
def booking_slots(
    slug: str,
    artist_id: str,
    booking_date: str = Query(..., alias="date"),
    service_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Return list of available HH:MM slots for a given artist + date, sized
    to the chosen service's real duration — not the studio's flat
    self_booking_slot_minutes for every service regardless of how long it
    actually takes. Falls back to that flat value when no service_id is
    given (or it doesn't resolve), for backward compatibility."""
    studio, settings = _get_booking_studio(slug, db)

    if not settings.self_booking_enabled:
        raise HTTPException(status_code=403, detail="Self-booking not enabled")

    try:
        day = date.fromisoformat(booking_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    # Reject past dates
    if day < datetime.now(timezone.utc).date():
        return []

    duration = settings.self_booking_slot_minutes or 60
    if service_id:
        service = db.scalar(select(Service).where(Service.id == service_id, Service.studio_id == studio.id))
        if service:
            duration = service.duration_minutes

    start_hour = int((settings.calendar_start_hour or "08:00").split(":")[0])
    end_hour = int((settings.calendar_end_hour or "22:00").split(":")[0])

    from app.services.booking_availability import compute_available_slots
    raw_slots = compute_available_slots(
        db, studio.id, settings.timezone or "Asia/Jerusalem",
        start_hour, end_hour, duration, day, artist_id,
    )
    return [label for label, _starts, _ends in raw_slots]


@router.post("/book/{slug}", status_code=201)
def create_booking(
    slug: str,
    payload: BookingCreateRequest,
    db: Session = Depends(get_db),
    customer_id: str = Depends(_get_customer_id),
):
    """
    Creates a BookingRequest (pending approval).
    The studio staff approves/rejects via the internal booking-requests API.
    Requires a logged-in BizFind customer (OTP/email) — name and phone are
    taken from the verified account, never trusted from the request body.
    """
    studio, settings = _get_booking_studio(slug, db)

    if not settings.self_booking_enabled:
        raise HTTPException(status_code=403, detail="Self-booking not enabled")

    customer = db.execute(
        text("SELECT phone, first_name, last_name FROM marketplace_customers WHERE id = :id"),
        {"id": customer_id},
    ).fetchone()
    if not customer:
        raise HTTPException(status_code=401, detail="לא מחובר")
    client_phone = customer[0]
    client_name = f"{customer[1]} {customer[2]}".strip() or client_phone

    artist = db.scalar(
        select(User).where(User.id == payload.artist_id, User.studio_id == studio.id, User.is_active == True)  # noqa: E712
    )
    if not artist:
        raise HTTPException(status_code=404, detail="Artist not found")

    # payload.time is one of the local "HH:MM" labels booking_slots() just
    # handed the client — it must be interpreted in the studio's own
    # timezone before converting to UTC for storage, not treated as if it
    # were already UTC (that mismatch used to silently book every online
    # request 2-3 hours off from the slot the customer actually picked).
    from zoneinfo import ZoneInfo
    tz_str = settings.timezone or "Asia/Jerusalem"
    try:
        tz = ZoneInfo(tz_str)
    except Exception:
        import pytz
        tz = pytz.timezone(tz_str)
    try:
        h, m = map(int, payload.time.split(":"))
        requested_at = datetime(payload.date.year, payload.date.month, payload.date.day, h, m, tzinfo=tz).astimezone(timezone.utc)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid time format")

    if requested_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Cannot book in the past")

    # Resolve the chosen service (drives real duration — a studio's flat
    # self_booking_slot_minutes was previously the only thing that mattered,
    # so a 4-hour session and a 15-minute touch-up both silently reserved
    # the exact same generic block).
    duration = settings.self_booking_slot_minutes or 60
    service = None
    if payload.service_id:
        service = db.scalar(select(Service).where(Service.id == payload.service_id, Service.studio_id == studio.id))
        if service:
            duration = service.duration_minutes
    ends_at = requested_at + timedelta(minutes=duration)

    # Check slot not already taken — a real overlap check against the
    # service's full duration, not just an exact-start-time match (which
    # missed a new request that would overlap the tail end of a longer
    # existing appointment starting earlier the same day).
    conflict = db.scalar(
        select(Appointment).where(
            Appointment.studio_id == studio.id,
            Appointment.artist_id == payload.artist_id,
            Appointment.status != "canceled",
            Appointment.starts_at < ends_at,
            Appointment.ends_at > requested_at,
        )
    )
    from app.services.google_busy import conflicts as google_conflicts
    from app.services import calendar_blocks
    if (conflict or google_conflicts(db, studio.id, payload.artist_id, requested_at, ends_at)   # or the owner's Google
            or calendar_blocks.conflict(db, studio.id, payload.artist_id, requested_at, ends_at)):   # or a locked time
        raise HTTPException(status_code=409, detail="Slot no longer available")

    pending_conflict = db.scalar(
        select(BookingRequest).where(
            BookingRequest.studio_id == studio.id,
            BookingRequest.artist_id == uuid.UUID(payload.artist_id),
            BookingRequest.requested_at == requested_at,
            BookingRequest.status == "pending",
        )
    )
    if pending_conflict:
        raise HTTPException(status_code=409, detail="Slot already requested")

    req = BookingRequest(
        id=uuid.uuid4(),
        studio_id=studio.id,
        artist_id=uuid.UUID(payload.artist_id),
        service_id=service.id if service else None,
        client_name=client_name,
        client_phone=client_phone,
        client_email=str(payload.email) if payload.email else None,
        service_note=payload.notes or None,
        requested_at=requested_at,
        status="pending",
    )
    db.add(req)
    db.flush()

    # Notify artist + owner via WhatsApp
    _notify_booking_request(db, req, studio, settings, artist)

    db.commit()

    from zoneinfo import ZoneInfo
    tz = ZoneInfo(settings.timezone or "Asia/Jerusalem")
    local_time = requested_at.astimezone(tz).strftime("%d/%m/%Y %H:%M")

    from app.crud.lead_notifications import create_lead_for_booking_request
    create_lead_for_booking_request(
        db, studio.id, req.id, name=client_name, phone=client_phone,
        email=str(payload.email) if payload.email else None,
        service_note=payload.notes or None,
        requested_local=f"{local_time} · {artist.display_name or artist.email}",
    )

    return {
        "request_id": str(req.id),
        "status": "pending",
        "requested_at": local_time,
        "artist_name": artist.display_name or artist.email,
        "studio_name": studio.name,
        "message": "בקשתך נשלחה! תקבל עדכון לאחר אישור הצוות.",
    }


def _notify_booking_request(db, req: BookingRequest, studio, settings, artist) -> None:
    from app.models.message_job import MessageJob
    from app.services.business_types import studio_terms   # the business's words — אמן/ית, מניקוריסטית, מטפל/ת…
    from app.models.user import User as UserModel

    from zoneinfo import ZoneInfo
    tz = ZoneInfo(settings.timezone or "Asia/Jerusalem")
    local_time = req.requested_at.astimezone(tz).strftime("%d/%m/%Y %H:%M")
    now = datetime.now(timezone.utc)

    msg = (
        f"🔔 בקשת תור חדשה!\n"
        f"👤 {req.client_name} ({req.client_phone})\n"
        f"📅 {local_time}\n"
        f"👥 {studio_terms(db, studio.id)['staff']}: {artist.display_name or artist.email}\n"
        f"📝 {req.service_note or 'ללא הערות'}\n\n"
        f"כנס למערכת לאשר או לדחות."
    )

    # The in-app (bell) notification + push now come from create_lead_for_booking_request,
    # because every appointment request is also a lead.

    # Notify artist via WhatsApp
    if artist.phone:
        db.add(MessageJob(
            studio_id=studio.id, channel="whatsapp", wa_kind="booking_request_new",
            to_phone=artist.phone, body=msg,
            scheduled_at=now, status="pending",
        ))

    # Notify owner (if different from artist)
    owner = db.scalar(select(UserModel).where(
        UserModel.studio_id == studio.id,
        UserModel.role == "owner",
        UserModel.is_active == True,  # noqa: E712
    ))
    if owner and owner.id != artist.id and owner.phone:
        db.add(MessageJob(
            studio_id=studio.id, channel="whatsapp", wa_kind="booking_request_new",
            to_phone=owner.phone, body=msg,
            scheduled_at=now, status="pending",
        ))


# ── Public Receipt ────────────────────────────────────────────────────────────

@router.get("/receipts/{invoice_id}")
def get_public_receipt(invoice_id: str, db: Session = Depends(get_db)):
    from sqlalchemy import text
    row = db.execute(
        text("SELECT * FROM invoices WHERE id = :id"),
        {"id": invoice_id}
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Receipt not found")

    inv = dict(row._mapping)

    items_rows = db.execute(
        text("SELECT * FROM invoice_items WHERE invoice_id = :id ORDER BY sort_order"),
        {"id": invoice_id}
    ).fetchall()

    item_list = []
    for it in items_rows:
        d = dict(it._mapping)
        d["unit_price_ils"] = round(d["unit_price_cents"] / 100, 2)
        d["total_price_ils"] = round(d["total_price_cents"] / 100, 2)
        item_list.append(d)
    from app.api.invoice_routes import add_prices_with_vat
    add_prices_with_vat(item_list, int(inv.get("vat_amount_cents") or 0))

    doc_types = {
        "invoice_tax": "חשבונית מס",
        "receipt": "קבלה",
        "invoice_tax_receipt": "חשבונית מס/קבלה",
        "credit": "זיכוי",
        "transaction": "חשבונית עסקה",
    }
    method_labels = {
        "cash": "מזומן", "bit": "Bit", "paybox": "PayBox",
        "credit_card": "כרטיס אשראי", "bank_transfer": "העברה בנקאית",
        "check": "צ'ק", "other": "אחר",
    }

    issued_at = inv.get("issued_at")
    if issued_at and hasattr(issued_at, "strftime"):
        issued_at_str = issued_at.strftime("%d/%m/%Y %H:%M")
    elif isinstance(issued_at, str):
        issued_at_str = issued_at[:16].replace("T", " ")
    else:
        issued_at_str = ""

    # Club member points
    points_earned = None
    points_total = None
    client_id = inv.get("client_id")
    appointment_id = inv.get("appointment_id")
    if client_id:
        client_row = db.execute(
            text("SELECT loyalty_points, is_club_member FROM clients WHERE id = :id"),
            {"id": str(client_id)},
        ).fetchone()
        if client_row and client_row[1]:
            points_total = int(client_row[0] or 0)
            if appointment_id:
                earned_row = db.execute(
                    text("SELECT COALESCE(SUM(delta_points), 0) FROM client_points_ledger WHERE appointment_id = :aid AND client_id = :cid AND delta_points > 0"),
                    {"aid": str(appointment_id), "cid": str(client_id)},
                ).fetchone()
                earned = int(earned_row[0]) if earned_row else 0
                if earned > 0:
                    points_earned = earned

    return {
        "id": str(inv["id"]),
        "doc_type": inv.get("doc_type"),
        "doc_type_label": doc_types.get(inv.get("doc_type", ""), inv.get("doc_type", "")),
        "doc_number": inv.get("doc_number"),
        "status": inv.get("status"),
        "issued_at": issued_at_str,
        "client_name": inv.get("client_name"),
        "client_phone": inv.get("client_phone"),
        "business_name": inv.get("business_name"),
        "business_type": inv.get("business_type"),
        "business_number": inv.get("business_number"),
        "business_address": inv.get("business_address"),
        "business_city": inv.get("business_city"),
        "business_phone": inv.get("business_phone"),
        "business_email": inv.get("business_email"),
        "business_logo_url": inv.get("business_logo_url"),
        "subtotal_ils": round((inv.get("subtotal_cents") or 0) / 100, 2),
        "vat_rate": inv.get("vat_rate"),
        "vat_amount_ils": round((inv.get("vat_amount_cents") or 0) / 100, 2),
        "shows_vat": _vat.words(inv.get("business_type"), inv.get("vat_rate"))[0],
        "vat_note": _vat.words(inv.get("business_type"), inv.get("vat_rate"))[1],
        "total_ils": round((inv.get("total_cents") or 0) / 100, 2),
        "tip_ils": round((inv.get("tip_cents") or 0) / 100, 2),
        "payment_method": inv.get("payment_method"),
        "payment_method_label": method_labels.get(inv.get("payment_method", ""), inv.get("payment_method") or ""),
        "notes": inv.get("notes"),
        "items": item_list,
        "points_earned": points_earned,
        "loyalty_points_total": points_total,
    }


# ── BizFind in the stores — where the app link (find.biz-control.com/app) leads (services/app_invite.py) ──────────

@router.get("/bizfind-app")
def bizfind_app_links(db: Session = Depends(get_db)):
    """The store links the superadmin set (platform settings) — none yet: the link opens BizFind's website."""
    from app.api.superadmin_routes import _get_platform_settings
    settings = _get_platform_settings(db)
    return {"ios": getattr(settings, "bizfind_ios_url", None), "android": getattr(settings, "bizfind_android_url", None)}


# ── Public booking status (customer link from approval WhatsApp) ─────────────

@router.get("/booking/{token}")
def get_public_booking(token: str, db: Session = Depends(get_db)):
    """No-auth endpoint: customer tracks their booking request by public token."""
    from app.models.booking_request import BookingRequest
    import uuid as _uuid
    try:
        token_uuid = _uuid.UUID(token)
    except ValueError:
        raise HTTPException(status_code=404, detail="לינק לא תקין")

    req = db.scalar(
        select(BookingRequest).where(BookingRequest.public_token == token_uuid)
    )
    if not req:
        raise HTTPException(status_code=404, detail="הזמנה לא נמצאה")

    studio = db.get(Studio, req.studio_id)
    settings = db.get(StudioSettings, req.studio_id)
    artist = db.get(User, req.artist_id) if req.artist_id else None

    from zoneinfo import ZoneInfo
    tz = ZoneInfo((settings.timezone if settings else None) or "Asia/Jerusalem")
    local_time = req.requested_at.astimezone(tz).strftime("%d/%m/%Y %H:%M")

    appt = db.get(Appointment, req.appointment_id) if req.appointment_id else None

    return {
        "status": req.status,
        "client_name": req.client_name,
        "requested_at": local_time,
        "service_note": req.service_note,
        "artist_name": (artist.display_name or artist.email) if artist else None,
        "studio_name": studio.name if studio else None,
        "studio_address": settings.studio_address if settings else None,
        "studio_logo": logo_address(studio.logo_url, settings.logo_filename if settings else None) if studio else None,
        "rejection_reason": req.rejection_reason,
        "appointment_id": str(req.appointment_id) if req.appointment_id else None,
        "appointment_status": appt.status if appt else None,
    }


# ── Public Waitlist (customer joins from BizFind booking page) ───────────────

class WaitlistJoinIn(BaseModel):
    artist_id: Optional[str] = None
    service_note: Optional[str] = None


@router.post("/waitlist/{slug}", status_code=201)
def join_waitlist(
    slug: str,
    payload: WaitlistJoinIn,
    db: Session = Depends(get_db),
    customer_id: str = Depends(_get_customer_id),
):
    """Public: a logged-in BizFind customer joins the studio's waitlist.
    Name and phone come from the verified account, not the request body."""
    from app.models.wait_list import WaitListEntry
    from app.models.message_job import MessageJob

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    raise_if_management_unavailable(db, studio)

    customer = db.execute(
        text("SELECT phone, first_name, last_name FROM marketplace_customers WHERE id = :id"),
        {"id": customer_id},
    ).fetchone()
    if not customer:
        raise HTTPException(status_code=401, detail="לא מחובר")
    phone = customer[0]
    name = f"{customer[1]} {customer[2]}".strip() or phone

    # Prevent duplicate active entries
    existing = db.scalar(
        select(WaitListEntry).where(
            WaitListEntry.studio_id == studio.id,
            WaitListEntry.client_phone == phone,
            WaitListEntry.status.in_(["waiting", "notified"]),
            WaitListEntry.session_id.is_(None),
        )
    )
    if existing:
        return {"id": str(existing.id), "status": existing.status, "already_waiting": True}

    artist_id = None
    if payload.artist_id:
        try:
            import uuid as _uuid
            artist_id = _uuid.UUID(payload.artist_id)
        except ValueError:
            pass

    entry = WaitListEntry(
        studio_id=studio.id,
        client_name=name,
        client_phone=phone,
        preferred_artist_id=artist_id,
        notes=payload.service_note,
        status="waiting",
    )
    db.add(entry)
    db.flush()

    # Confirm to client via WhatsApp
    settings = db.get(StudioSettings, studio.id)
    confirm_msg = (
        f"שלום {name}! 📋\n\n"
        f"נרשמת לרשימת המתנה של {studio.name}.\n"
        f"ברגע שיתפנה מקום, תקבל הודעה מיידית.\n\n"
        f"לביטול הרישום שלח/י 'ביטול' בתשובה להודעה זו."
    )
    db.add(MessageJob(
        studio_id=studio.id,
        channel="whatsapp",
        to_phone=phone,
        body=confirm_msg,
        scheduled_at=datetime.now(timezone.utc),
        status="pending",
        reminder_type="waitlist_join",
    ))
    db.commit()

    return {"id": str(entry.id), "status": "waiting", "already_waiting": False}

# Note: waitlist-status-by-phone and cross-studio bookings-by-phone used to be
# exposed here with no authentication (any phone number, no proof of
# ownership). Removed — the secure, OTP-authenticated equivalents already
# exist at GET /api/marketplace/auth/my-waitlist and /my-bookings, which
# derive the phone from the logged-in customer's JWT instead of trusting a
# query parameter. Confirmed unused by the frontend before removal.
