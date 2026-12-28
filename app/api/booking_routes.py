"""
Public Online Booking API — Phase 3B.
No auth required (public endpoints). Studio must have self_booking_enabled=True.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.utils.phone import Phone
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.limiter import rate_limit
from app.core.sites import logo_address
from app.core.studio_access import raise_if_management_unavailable
from fastapi import Depends

router = APIRouter(prefix="/book", tags=["PublicBooking"])


# ── Public studio info ────────────────────────────────────────────────────────

@router.get("/{slug}/info")
def get_booking_info(slug: str, db: Session = Depends(get_db)):
    """Public studio info for the booking page."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.service import Service
    from app.models.user import User

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(404, "העסק לא נמצא")
    raise_if_management_unavailable(db, studio)

    settings = db.get(StudioSettings, studio.id)
    if not settings or not getattr(settings, "self_booking_enabled", False):
        raise HTTPException(403, "קביעת תור אונליין לא פעילה בעסק הזה")

    services = db.scalars(
        select(Service).where(
            Service.studio_id == studio.id,
            Service.is_active == True,  # noqa
            Service.is_bookable_online == True,  # noqa
        ).order_by(Service.sort_order)
    ).all()

    artists = db.scalars(
        select(User).where(
            User.studio_id == studio.id,
            User.is_active == True,  # noqa
            User.role.in_(["artist", "owner", "admin"]),
        )
    ).all()

    return {
        "studio_id": str(studio.id),
        "studio_name": studio.name,
        "logo_url": logo_address(studio.logo_url, getattr(settings, "logo_filename", None)),
        "primary_color": studio.primary_color or "#7c3aed",
        "locale": (getattr(settings, "default_locale", None) or "he"),   # the business's language — the page speaks it
        "timezone": getattr(settings, "timezone", "Asia/Jerusalem") or "Asia/Jerusalem",
        "calendar_start_hour": getattr(settings, "calendar_start_hour", "09") or "09",
        "calendar_end_hour": getattr(settings, "calendar_end_hour", "21") or "21",
        "services": [
            {
                "id": str(s.id), "name": s.name,
                "duration_minutes": s.duration_minutes,
                "price_ils": s.price_cents / 100,
                "color": s.color,
                "description": s.description,
                "requires_consultation": s.requires_consultation,
                "staff_ids": [str(ss.user_id) for ss in s.staff],
            }
            for s in services
        ],
        "artists": [
            {"id": str(a.id), "name": a.display_name or a.email}
            for a in artists
        ],
    }


# ── Available slots ───────────────────────────────────────────────────────────

@router.get("/{slug}/slots")
def get_available_slots(
    slug: str,
    service_id: str = Query(...),
    artist_id: Optional[str] = Query(None),
    booking_date: str = Query(..., description="YYYY-MM-DD"),
    db: Session = Depends(get_db),
):
    """Return available time slots for a given service + date."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.service import Service
    from app.models.appointment import Appointment
    import uuid as _uuid

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(404, "העסק לא נמצא")
    raise_if_management_unavailable(db, studio)

    settings = db.get(StudioSettings, studio.id)
    if not settings or not getattr(settings, "self_booking_enabled", False):
        raise HTTPException(403, "קביעת תור אונליין לא פעילה בעסק הזה")

    service = db.get(Service, _uuid.UUID(service_id))
    if not service or service.studio_id != studio.id:
        raise HTTPException(404, "השירות לא נמצא")

    # Parse date
    try:
        target_date = date.fromisoformat(booking_date)
    except ValueError:
        raise HTTPException(400, "תאריך לא תקין")

    # Don't allow past dates
    today = datetime.now(timezone.utc).date()
    if target_date < today:
        return {"slots": [], "date": booking_date}

    tz_str = getattr(settings, "timezone", "Asia/Jerusalem") or "Asia/Jerusalem"
    start_hour = int((getattr(settings, "calendar_start_hour", "09") or "09").split(":")[0])
    end_hour = int((getattr(settings, "calendar_end_hour", "21") or "21").split(":")[0])
    slot_duration = service.duration_minutes

    from app.services.booking_availability import compute_available_slots
    raw_slots = compute_available_slots(
        db, studio.id, tz_str, start_hour, end_hour, slot_duration, target_date, artist_id,
    )
    slots = [
        {"starts_at": starts.isoformat(), "ends_at": ends.isoformat(), "label": label}
        for label, starts, ends in raw_slots
    ]

    return {"slots": slots, "date": booking_date, "service_duration": slot_duration}


# ── Create booking ────────────────────────────────────────────────────────────

class BookingRequest(BaseModel):
    service_id: str
    artist_id: Optional[str] = None
    starts_at: str           # ISO datetime
    ends_at: str             # ISO datetime
    client_name: str
    client_phone: Phone
    client_email: Optional[str] = None
    notes: Optional[str] = None


@router.post("/{slug}/book", dependencies=[rate_limit("10/minute;30/hour", per_business="100/hour")])
def create_booking(slug: str, payload: BookingRequest, db: Session = Depends(get_db)):
    """Create an appointment from a public booking request."""
    import uuid as _uuid
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from app.models.service import Service
    from app.models.client import Client
    from app.models.appointment import Appointment
    from app.models.message_job import MessageJob
    from app.models.user import User

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(404, "העסק לא נמצא")
    raise_if_management_unavailable(db, studio)

    settings = db.get(StudioSettings, studio.id)
    if not settings or not getattr(settings, "self_booking_enabled", False):
        raise HTTPException(403, "קביעת תור אונליין לא פעילה בעסק הזה")

    service = db.get(Service, _uuid.UUID(payload.service_id))
    if not service or service.studio_id != studio.id:
        raise HTTPException(404, "השירות לא נמצא")

    # Find or create client by phone
    client = db.scalar(
        select(Client).where(
            Client.studio_id == studio.id,
            Client.phone == payload.client_phone,
        )
    )
    if not client:
        client = Client(
            studio_id=studio.id,
            full_name=payload.client_name,
            phone=payload.client_phone,
            email=payload.client_email,
        )
        db.add(client)
        db.flush()

    starts = datetime.fromisoformat(payload.starts_at)
    ends = datetime.fromisoformat(payload.ends_at)

    # Check not already booked (double-booking protection)
    conflict = db.scalar(
        select(Appointment).where(
            Appointment.studio_id == studio.id,
            Appointment.status == "scheduled",
            Appointment.starts_at < ends,
            Appointment.ends_at > starts,
        )
    )
    from app.services.google_busy import conflicts as google_conflicts
    from app.services import calendar_blocks
    if (conflict or google_conflicts(db, studio.id, payload.artist_id, starts, ends)     # or the owner's Google
            or calendar_blocks.conflict(db, studio.id, payload.artist_id, starts, ends)):   # or a locked time
        raise HTTPException(409, "זמן זה כבר תפוס. אנא בחר זמן אחר.")

    # the artist must be this business's own (a public request names any id); none chosen — the owner's calendar,
    # since an appointment always has one
    artist = None
    if payload.artist_id:
        try:
            artist = db.get(User, _uuid.UUID(payload.artist_id))
        except ValueError:
            artist = None
    if artist is None or artist.studio_id != studio.id or not artist.is_active:
        artist = db.scalar(select(User).where(User.studio_id == studio.id, User.role == "owner", User.is_active == True))  # noqa
    if artist is None:
        raise HTTPException(409, "אין בעסק איש צוות לקביעת התור")
    artist_id = artist.id
    # client_name / client_phone / color aren't an appointment's — they made every booking here fail (found
    # 2026-12-13); the name and phone are the client's (above), the colour is the service's
    appt = Appointment(
        studio_id=studio.id,
        client_id=client.id,
        service_id=service.id,
        title=service.name,
        starts_at=starts,
        ends_at=ends,
        status="scheduled",
        notes=payload.notes or f"קביעה אונליין",
        artist_id=artist_id,
        total_price_cents=service.price_cents,
        deposit_amount_cents=service.deposit_amount_cents if service.requires_deposit else 0,
        created_via="online",                       # the client, on the booking page
    )
    db.add(appt)
    db.flush()

    # Send confirmation to client — routed through the same
    # enqueue_confirmation_message() every other booking path uses (internal
    # calendar, BizFind request-and-approve) so a service's requires_deposit/
    # deposit_amount_cents actually produces a deposit-request message here
    # too, instead of this endpoint's own hand-rolled body that never
    # mentioned a deposit regardless of the service's settings.
    if client.phone:
        from app.crud.automation import enqueue_confirmation_message
        artist = db.get(User, artist_id) if artist_id else None
        artist_name = artist.display_name if artist else ""
        enqueue_confirmation_message(db, appt, artist_name=artist_name)

    # Notify studio (owner/admin)
    if getattr(settings, "notification_phone", None):
        tz_str = getattr(settings, "timezone", "Asia/Jerusalem") or "Asia/Jerusalem"
        import pytz
        tz = pytz.timezone(tz_str)
        local_start = starts.astimezone(tz)
        body = (
            f"📅 קביעה חדשה אונליין!\n\n"
            f"לקוח: {payload.client_name} ({payload.client_phone})\n"
            f"שירות: {service.name}\n"
            f"תאריך: {local_start.strftime('%d/%m/%Y %H:%M')}"
        )
        db.add(MessageJob(
            studio_id=studio.id,
            channel="whatsapp", to_phone=settings.notification_phone,
            body=body, scheduled_at=datetime.now(timezone.utc),
            status="pending", reminder_type="booking_new_notification",
        ))

    db.commit()
    return {
        "appointment_id": str(appt.id),
        "status": "confirmed",
        "message": f"התור נקבע בהצלחה ל-{service.name}",
    }


# ── Public appointment request (no self_booking required) ────────────────────

class AppointmentRequestIn(BaseModel):
    client_name: str
    client_phone: Phone
    client_email: Optional[str] = None
    service_name: Optional[str] = None
    notes: Optional[str] = None


@router.post("/{slug}/request", status_code=201, dependencies=[rate_limit("10/minute;30/hour", per_business="100/hour")])
def public_request_appointment(
    slug: str,
    payload: AppointmentRequestIn,
    db: Session = Depends(get_db),
):
    """Public endpoint — customer requests an appointment (no specific slot, studio reviews manually)."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    from sqlalchemy import text as _text
    import uuid as _uuid

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(404, "העסק לא נמצא")
    raise_if_management_unavailable(db, studio)
    if studio.subscription_plan == "listing_free":
        raise HTTPException(403, "העסק מפרסם כרטיס בלבד ואינו מקבל בקשות תור במערכת")

    req_id = str(_uuid.uuid4())
    db.execute(
        _text("""
            INSERT INTO booking_requests
                (id, studio_id, client_name, client_phone, client_email,
                 service_note, requested_at, status, created_at)
            VALUES
                (:id, :sid, :name, :phone, :email,
                 :service, NOW(), 'pending', NOW())
        """),
        {
            "id": req_id, "sid": str(studio.id),
            "name": payload.client_name.strip(),
            "phone": payload.client_phone.strip(),
            "email": payload.client_email,
            "service": payload.service_name or payload.notes,
        }
    )

    # WhatsApp notification to studio
    settings = db.get(StudioSettings, studio.id)
    notif_phone = getattr(settings, "notification_phone", None) or getattr(settings, "marketplace_phone", None)
    if notif_phone:
        from app.models.message_job import MessageJob
        body = (
            f"📋 בקשת תור חדשה מ-BizFind!\n"
            f"👤 {payload.client_name}\n"
            f"📞 {payload.client_phone}\n"
            + (f"💼 {payload.service_name}\n" if payload.service_name else "")
            + (f"📝 {payload.notes}\n" if payload.notes else "")
        )
        db.add(MessageJob(
            studio_id=studio.id, channel="whatsapp", to_phone=notif_phone,
            body=body, scheduled_at=datetime.now(timezone.utc),
            status="pending", reminder_type="booking_request_new",
        ))

    db.commit()

    from app.crud.lead_notifications import create_lead_for_booking_request
    create_lead_for_booking_request(
        db, studio.id, req_id,
        name=payload.client_name.strip(), phone=payload.client_phone.strip(),
        email=payload.client_email, service_note=payload.service_name or payload.notes,
    )
    return {"ok": True, "message": "הבקשה נשלחה! העסק יצור איתך קשר בקרוב 📞"}


# ── Public wait-list join ─────────────────────────────────────────────────────

class WaitListJoinIn(BaseModel):
    client_name: str
    client_phone: Phone
    service_id: Optional[str] = None
    notes: Optional[str] = None


@router.post("/{slug}/wait-list", status_code=201, dependencies=[rate_limit("10/minute;30/hour", per_business="100/hour")])
def public_join_wait_list(slug: str, payload: WaitListJoinIn, db: Session = Depends(get_db)):
    """Public endpoint — client self-joins the wait list for a studio."""
    from app.models.studio import Studio
    import uuid as _uuid2

    studio = db.scalar(select(Studio).where(Studio.slug == slug, Studio.is_active == True))  # noqa
    if not studio:
        raise HTTPException(404, "העסק לא נמצא")
    raise_if_management_unavailable(db, studio)
    if studio.subscription_plan == "listing_free":
        raise HTTPException(403, "העסק מפרסם כרטיס בלבד ואינו מקבל בקשות תור במערכת")

    from app.models.wait_list import WaitListEntry
    entry = WaitListEntry(
        studio_id=studio.id,
        client_name=payload.client_name.strip(),
        client_phone=payload.client_phone.strip(),
        service_id=_uuid2.UUID(payload.service_id) if payload.service_id else None,
        notes=payload.notes,
        status="waiting",
    )
    db.add(entry)
    db.flush()

    # Notify client they were added to the waitlist
    phone = payload.client_phone.strip()
    from app.models.studio_settings import StudioSettings as _SS2
    from app.services.service_switches import message_on
    if phone and message_on(db.get(_SS2, studio.id), "waitlist_joined"):
        from app.models.message_job import MessageJob
        _settings2 = db.get(_SS2, studio.id)
        custom_tpl = getattr(_settings2, "waitlist_joined_wa_template", None) if _settings2 else None
        if custom_tpl:
            from app.crud.automation import format_template
            wl_body = format_template(custom_tpl, {
                "client_name": payload.client_name.strip(),
                "studio_name": studio.name,
            })
        else:
            wl_body = (
                f"שלום {payload.client_name.strip()}! 📋\n\n"
                f"נוספת לרשימת ההמתנה של {studio.name}.\n"
                f"נודיע לך בוואטסאפ כשיתפנה מקום 😊"
            )
        db.add(MessageJob(
            studio_id=studio.id,
            channel="whatsapp",
            to_phone=phone,
            body=wl_body,
            scheduled_at=datetime.now(timezone.utc),
            status="pending",
            reminder_type="waitlist_joined",
        ))

    db.commit()
    return {"message": "נוספת לרשימת ההמתנה! נודיע לך בWhatsApp כשיתפנה מקום 📅"}
