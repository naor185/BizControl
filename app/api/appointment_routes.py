from __future__ import annotations
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, select
from datetime import datetime, timezone
from app.utils.logger import get_logger

log = get_logger(__name__)

from app.db.deps import get_db
from app.core.deps import require_studio_ctx, AuthContext
from app.core.permissions import no_workers, require_permission, require_roles, worker_may, workers_with, Perms
from app.schemas.appointment import AppointmentCreate, AppointmentUpdate, AppointmentOut
from app.crud.appointment import (
    create_appointment, list_appointments, get_appointment, get_appointment_out, update_appointment, cancel_appointment, hard_delete_appointment
)
from app.models.studio_settings import StudioSettings
from app.models.message_job import MessageJob
from app.utils.google_calendar import get_google_calendar_service, create_google_event, update_google_event, delete_google_event

router = APIRouter(prefix="/appointments", tags=["Appointments"])

ALLOWED_ARTIST_FIELDS = {"status", "notes"}

@router.post(
    "",
    response_model=AppointmentOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(Perms.OWNER, Perms.ADMIN, Perms.RECEPTIONIST, Perms.MANAGER, Perms.ARTIST, "staff"))]
)
def create(payload: AppointmentCreate, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    # a worker — in their own calendar only (the owner, 2026-10-19), unless the owner opened them the whole team's
    if ctx.role in (Perms.ARTIST, "staff") and not worker_may(db, ctx.role, ctx.user_id, "all_calendars"):
        payload = payload.model_copy(update={"artist_id": ctx.user_id})
    _not_on_a_lock(db, ctx.studio_id, payload.artist_id, payload.starts_at, payload.ends_at, getattr(payload, "status", None))
    try:
        created = create_appointment(db, ctx.studio_id, payload, created_by=ctx.user_id)
        # who set it — in the business's activity log too (the owner, 2026-12-13: "מי קבע את התור הזה")
        from app.services.activity_log import record
        new_appt = get_appointment(db, ctx.studio_id, created["id"])
        if new_appt:
            record(db, ctx, "clients", f"קביעת תור{_whose(db, new_appt)}")

        # Sync to Google Calendar
        settings = db.query(StudioSettings).filter(StudioSettings.studio_id == ctx.studio_id).first()
        if settings and settings.google_calendar_refresh_token and settings.google_calendar_client_id and settings.google_calendar_client_secret:
            try:
                service = get_google_calendar_service(
                    settings.google_calendar_client_id, 
                    settings.google_calendar_client_secret, 
                    settings.google_calendar_refresh_token
                )
                
                out_dict = get_appointment_out(db, ctx.studio_id, created["id"])
                title = f"{out_dict['title']} - {out_dict['client_name']}"
                desc = out_dict['notes'] or ""
                
                google_id = create_google_event(
                    service, 
                    title=title, 
                    start_time=payload.starts_at, 
                    end_time=payload.ends_at, 
                    description=desc
                )
                
                appt_obj = get_appointment(db, ctx.studio_id, created["id"])
                if appt_obj:
                    appt_obj.google_event_id = google_id
                    db.commit()
            except Exception as e:
                log.warning("Failed to create Google event: %s", e)

        return get_appointment_out(db, ctx.studio_id, created["id"])
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception as e:
        log.exception("Unexpected error creating appointment")
        raise HTTPException(status_code=500, detail="שגיאה בקביעת התור")

from app.utils.google_calendar import get_google_calendar_service, create_google_event, update_google_event, delete_google_event, list_google_events
import pytz


def _not_on_a_lock(db: Session, studio_id, artist_id, starts_at, ends_at, appt_status) -> None:
    """A task with hours locks the calendar (services/calendar_blocks) — no appointment set or moved onto it."""
    if not starts_at or not ends_at or (appt_status and appt_status != "scheduled"):
        return
    from app.services import calendar_blocks
    hit = calendar_blocks.conflict(db, studio_id, artist_id, starts_at, ends_at)
    if hit:
        raise HTTPException(status_code=409, detail=calendar_blocks.explain(db, studio_id, hit))

@router.get("", response_model=list[AppointmentOut])
def list_(
    start: datetime | None = Query(default=None),
    end: datetime | None = Query(default=None),
    artist_id: UUID | None = Query(default=None),
    client_id: UUID | None = Query(default=None),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    # Artists/staff can only see their own appointments — ignore any artist_id param (unless the owner opened them the
    # whole team's calendar, core/permissions.WORKER_PERMISSIONS)
    if ctx.role in (Perms.ARTIST, "staff") and not worker_may(db, ctx.role, ctx.user_id, "all_calendars"):
        artist_id = ctx.user_id

    db_events = list_appointments(db, ctx.studio_id, start=start, end=end, artist_id=artist_id, client_id=client_id)
    
    # Optional: Merge external Google events natively into the calendar
    # We only do this if they connected a calendar, AND they are querying a time range (standard calendar views)
    settings = db.query(StudioSettings).filter(StudioSettings.studio_id == ctx.studio_id).first()
    if settings and settings.google_calendar_refresh_token and settings.google_calendar_client_id and settings.google_calendar_client_secret and start and end:
        try:
            service = get_google_calendar_service(
                settings.google_calendar_client_id, 
                settings.google_calendar_client_secret, 
                settings.google_calendar_refresh_token
            )
            
            google_events = list_google_events(service, start, end)
            
            # Get a set of already synced google_event_ids in this time range to avoid duplicates
            existing_google_ids = {e.get('google_event_id') for e in db_events if e.get('google_event_id')}
            
            for g_event in google_events:
                g_id = g_event.get('id')
                # Skip if already in DB (synced from BizControl to Google)
                # or if it's purely a Google event that happens to have the exact ID.
                if g_id in existing_google_ids:
                    continue
                    
                g_start = g_event.get('start', {}).get('dateTime') or g_event.get('start', {}).get('date')
                g_end = g_event.get('end', {}).get('dateTime') or g_event.get('end', {}).get('date')
                
                if g_start and g_end:
                    # Parse ISO strings to datetime
                    from dateutil import parser
                    start_dt = parser.isoparse(g_start)
                    end_dt = parser.isoparse(g_end)
                    
                    # Ensure start_dt and end_dt have timezone info, otherwise assume UTC
                    if start_dt.tzinfo is None:
                        start_dt = start_dt.replace(tzinfo=pytz.UTC)
                    if end_dt.tzinfo is None:
                        end_dt = end_dt.replace(tzinfo=pytz.UTC)
                        
                    db_events.append({
                        # Generate a mock UUID for the key mapping in UI since it's external
                        "id": str(UUID(int=0)), # Dummy ID, or just random
                        "studio_id": ctx.studio_id,
                        "client_id": str(UUID(int=0)), # Dummy client
                        "artist_id": str(UUID(int=0)), # Mock artist or default
                        "title": g_event.get('summary', 'Google Event'),
                        "starts_at": start_dt,
                        "ends_at": end_dt,
                        "status": "scheduled",
                        "notes": g_event.get('description', ''),
                        "created_at": datetime.now(pytz.UTC),
                        "client_name": "Google Event",
                        "artist_email": "",
                        "artist_name": "Google",
                        "artist_color": "#4285F4", # Signature Google Calendar Blue
                        "google_event_id": g_id
                    })
        except Exception as e:
            log.warning("Failed to fetch Google Calendar events: %s", e)

    return db_events

@router.get("/version")
def appointments_version(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """
    Cheap polling signal for cross-device live sync: the calendar polls this
    every few seconds and only refetches the full appointment list (heavier —
    joins clients/artists/payments) when the returned string actually changes.
    count catches creates/hard-deletes, max(updated_at) catches edits/status/
    payment changes on existing rows.
    """
    from app.models.appointment import Appointment
    row = db.execute(
        select(func.count(Appointment.id), func.max(Appointment.updated_at))
        .where(Appointment.studio_id == ctx.studio_id)
    ).first()
    count, max_updated = row or (0, None)
    from app.models.client import Client
    avatar_version = db.scalar(select(func.max(Client.profile_avatar_changed_at)).where(Client.studio_id == ctx.studio_id))
    return {"version": f"{count}:{max_updated.isoformat() if max_updated else ''}:{avatar_version.isoformat() if avatar_version else ''}"}

@router.get("/pending-deposits")
def list_pending_deposits(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Return upcoming appointments with an unconfirmed deposit."""
    from app.models.appointment import Appointment
    from app.models.client import Client
    from datetime import datetime, timezone, timedelta
    cutoff = datetime.now(timezone.utc) - timedelta(days=1)
    rows = (
        db.query(Appointment, Client)
        .join(Client, Client.id == Appointment.client_id)
        .filter(
            Appointment.studio_id == ctx.studio_id,
            Appointment.deposit_amount_cents > 0,
            Appointment.payment_verified_at.is_(None),
            Appointment.status.notin_(["canceled", "cancelled", "done", "no_show"]),
            Appointment.starts_at >= cutoff,
        )
        .order_by(Appointment.starts_at)
        .all()
    )
    from app.models.message_job import MessageJob
    from sqlalchemy import select as _sel

    result = []
    for appt, client in rows:
        reminder_job = db.scalar(
            _sel(MessageJob).where(
                MessageJob.appointment_id == appt.id,
                MessageJob.reminder_type == "deposit_24h",
            )
        )
        result.append({
            "appointment_id": str(appt.id),
            "client_name": client.full_name,
            "client_phone": client.phone or "",
            "client_id": str(client.id),
            "title": appt.title,
            "starts_at": appt.starts_at.isoformat() if appt.starts_at else None,
            "deposit_amount_cents": appt.deposit_amount_cents,
            "payment_sent_at": appt.payment_sent_at.isoformat() if appt.payment_sent_at else None,
            "payment_proof_url": appt.payment_proof_url,
            "deposit_reminder_sent": reminder_job is not None,
            "deposit_reminder_sent_at": reminder_job.sent_at.isoformat() if reminder_job and reminder_job.sent_at else None,
        })
    return result


@router.post("/{appointment_id}/send-deposit-reminder")
def send_deposit_reminder_now(
    appointment_id: UUID,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """Manually send a deposit reminder WhatsApp right now (bypasses 24h window)."""
    from app.models.appointment import Appointment
    from app.models.client import Client
    from app.models.message_job import MessageJob
    from app.models.studio_settings import StudioSettings
    from app.services.message_worker import deposit_reminder_body
    from datetime import datetime, timezone
    from sqlalchemy import select as _sel

    appt = db.scalar(
        _sel(Appointment).where(Appointment.id == appointment_id, Appointment.studio_id == ctx.studio_id)
    )
    if not appt:
        raise HTTPException(status_code=404, detail="תור לא נמצא")
    if not appt.deposit_amount_cents:
        raise HTTPException(status_code=400, detail="לתור זה אין מקדמה")

    client = db.get(Client, appt.client_id)
    if not client or not client.phone:
        raise HTTPException(status_code=400, detail="לקוח ללא מספר טלפון")

    settings = db.get(StudioSettings, ctx.studio_id)
    now = datetime.now(timezone.utc)
    body = deposit_reminder_body(settings, client, appt)

    # Remove any previous pending deposit_24h job (avoid double send)
    old_job = db.scalar(
        _sel(MessageJob).where(
            MessageJob.appointment_id == appt.id,
            MessageJob.reminder_type == "deposit_24h",
            MessageJob.status == "pending",
        )
    )
    if old_job:
        db.delete(old_job)

    db.add(MessageJob(
        studio_id=ctx.studio_id,
        client_id=appt.client_id,
        appointment_id=appt.id,
        channel="whatsapp",
        to_phone=client.phone,
        body=body,
        scheduled_at=now,
        status="pending",
        reminder_type="deposit_24h",
    ))
    db.commit()
    return {"ok": True}


def _worker_reach(db: Session, ctx: AuthContext, appt) -> None:
    """A worker acts on the appointments in their own calendar — unless the owner opened them the whole team's
    (core/permissions.WORKER_PERMISSIONS, 2026-10-27)."""
    if ctx.role not in (Perms.ARTIST, "staff") or appt is None:
        return
    artist_id = appt.get("artist_id") if isinstance(appt, dict) else appt.artist_id      # the appointment, or its out dict
    if str(artist_id) != str(ctx.user_id) and not worker_may(db, ctx.role, ctx.user_id, "all_calendars"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="אפשר רק תורים ביומן שלך")


@router.get("/{appointment_id}", response_model=AppointmentOut)
def get_one(appointment_id: UUID, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    obj = get_appointment_out(db, ctx.studio_id, appointment_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _worker_reach(db, ctx, obj)
    return obj

@router.patch("/{appointment_id}", response_model=AppointmentOut)
def patch(appointment_id: UUID, payload: AppointmentUpdate, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    # a worker without management: their own appointments, as they see — or the team's, when the owner opened it
    if ctx.role == "staff" and not worker_may(db, ctx.role, ctx.user_id, "all_calendars"):
        own = get_appointment(db, ctx.studio_id, appointment_id)
        if not own:
            raise HTTPException(status_code=404, detail="Appointment not found")
        if str(own.artist_id) != str(ctx.user_id) or (payload.artist_id is not None and str(payload.artist_id) != str(ctx.user_id)):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="אפשר לשנות רק תורים ביומן שלך")
    if ctx.role == Perms.ARTIST:
        incoming_fields = {k for k, v in payload.model_dump(exclude_unset=True).items()}
        illegal = incoming_fields - ALLOWED_ARTIST_FIELDS
        if illegal:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Artist cannot modify fields: {sorted(illegal)}"
            )
        
        # Verify the appointment belongs to the artist
        existing_appt = get_appointment(db, ctx.studio_id, appointment_id)
        if not existing_appt:
            raise HTTPException(status_code=404, detail="Appointment not found")
        if str(existing_appt.artist_id) != str(ctx.user_id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot modify another artist's appointment")

    # Capture state before update
    existing_appt = get_appointment(db, ctx.studio_id, appointment_id)
    prev_status = existing_appt.status if existing_appt else None
    prev_starts_at = existing_appt.starts_at if existing_appt else None
    # moved onto a locked time (another hour, or another staff member's calendar) — not allowed; other edits are
    changes = payload.model_dump(exclude_unset=True)
    if existing_appt and {"starts_at", "ends_at", "artist_id"} & changes.keys():
        _not_on_a_lock(db, ctx.studio_id, changes.get("artist_id", existing_appt.artist_id),
                       changes.get("starts_at") or existing_appt.starts_at, changes.get("ends_at") or existing_appt.ends_at,
                       changes.get("status", existing_appt.status))

    try:
        obj = update_appointment(db, ctx.studio_id, appointment_id, payload)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception as e:
        log.exception("Unexpected error updating appointment %s", appointment_id)
        raise HTTPException(status_code=500, detail="שגיאה בעדכון התור")
    if not obj:
        raise HTTPException(status_code=404, detail="Appointment not found")

    # If starts_at changed: cancel stale REMINDER jobs (not reschedule notifications)
    # then send a reschedule notification to the client
    try:
        if payload.starts_at and existing_appt and prev_starts_at:
            def _to_utc(dt):
                # A naive value here is FullCalendar's LOCAL (Israel) wall-clock
                # time re-serialized on drag (no `timeZone` prop is set on the
                # calendar, so FullCalendar defaults to "local") — not UTC. The
                # previous tzinfo-stripping comparison treated a naive value as
                # if it were already UTC, comparing local-clock digits against
                # the DB's genuine UTC digits — two different reference frames
                # offset by Israel's UTC+2/+3, which almost never matched even
                # when nothing had actually changed (drag) and could also mask
                # a real change (the modal sends a proper UTC ISO string via
                # toISOString(), so its digits legitimately differ from the
                # naive-stripped DB value by the same offset). Normalize both
                # sides to real UTC before comparing so drag and modal-edit are
                # judged identically.
                import pytz
                if dt.tzinfo is None:
                    return pytz.timezone("Asia/Jerusalem").localize(dt).astimezone(timezone.utc)
                return dt.astimezone(timezone.utc)
            if _to_utc(payload.starts_at) != _to_utc(prev_starts_at):
                from sqlalchemy import update as sa_update
                _REMINDER_TYPES = ["1day", "3day", "7day", "same_day", "same_day_email",
                                   "1day_email", "3day_email", "7day_email"]
                db.execute(
                    sa_update(MessageJob)
                    .where(
                        MessageJob.appointment_id == appointment_id,
                        MessageJob.status == "pending",
                        MessageJob.reminder_type.in_(_REMINDER_TYPES),
                    )
                    .values(status="canceled")
                )
                db.commit()
                log.info("Canceled stale reminder jobs for rescheduled appointment %s", appointment_id)

                # Send reschedule notification from the route (after stale reminders are cleared)
                # Note: update_appointment also tries this, but from here we ensure it always fires
                _appt_after = get_appointment(db, ctx.studio_id, appointment_id)
                if _appt_after and _appt_after.status == "scheduled":
                    from app.crud.automation import enqueue_reschedule_message
                    try:
                        enqueue_reschedule_message(db, _appt_after)
                    except Exception as _re:
                        log.warning("enqueue_reschedule_message failed: %s", _re)
    except Exception as e:
        log.warning("Failed to handle reschedule jobs for %s: %s", appointment_id, e)

    new_status = payload.model_dump(exclude_unset=True).get("status")
    if new_status == "done" and prev_status != "done" and existing_appt and existing_appt.client_id:
        # Send non-member club invitation if client is not a club member
        try:
            from app.models.client import Client
            from app.crud.automation import maybe_enqueue_club_invite
            client = db.get(Client, existing_appt.client_id)
            if maybe_enqueue_club_invite(db, ctx.studio_id, client, appointment_id=existing_appt.id):
                log.info("Queued non-member club invitation for client %s", existing_appt.client_id)
        except Exception as e:
            log.warning("Non-member invitation error: %s", e)
        try:
            from app.services import app_invite
            app_invite.maybe_enqueue(db, ctx.studio_id, db.get(Client, existing_appt.client_id), appointment_id=existing_appt.id)
        except Exception:
            log.exception("app invitation error for client %s", existing_appt.client_id)

    # Sync to Google Calendar
    appt_obj = get_appointment(db, ctx.studio_id, appointment_id)
    if appt_obj and appt_obj.google_event_id:
        settings = db.query(StudioSettings).filter(StudioSettings.studio_id == ctx.studio_id).first()
        if settings and settings.google_calendar_refresh_token and settings.google_calendar_client_id and settings.google_calendar_client_secret:
            try:
                service = get_google_calendar_service(
                    settings.google_calendar_client_id, 
                    settings.google_calendar_client_secret, 
                    settings.google_calendar_refresh_token
                )
                
                out_dict = get_appointment_out(db, ctx.studio_id, appointment_id)
                title = f"{obj['title']} - {out_dict['client_name']}" if 'title' in obj else None
                desc = payload.notes if payload.notes is not None else None
                
                update_google_event(
                    service, 
                    appt_obj.google_event_id,
                    title=title, 
                    start_time=payload.starts_at, 
                    end_time=payload.ends_at, 
                    description=desc
                )
            except Exception as e:
                log.warning("Failed to update Google event: %s", e)

    try:
        return get_appointment_out(db, ctx.studio_id, appointment_id)
    except Exception as e:
        log.exception("Failed to build response for appointment %s", appointment_id)
        raise HTTPException(status_code=500, detail="התור עודכן אבל אירעה שגיאה בטעינת הנתונים")

@router.delete("/{appointment_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel(appointment_id: UUID, reason: str | None = Query(default=None), hard_delete: bool = Query(default=False), ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    # Grab event before canceling to get google_event_id
    appt_obj = get_appointment(db, ctx.studio_id, appointment_id)
    if ctx.role in (Perms.ARTIST, "staff") and appt_obj is not None and str(appt_obj.artist_id) != str(ctx.user_id) \
            and not worker_may(db, ctx.role, ctx.user_id, "all_calendars"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="אפשר לבטל רק תורים ביומן שלך")
    words = f"מחיקת תור{_whose(db, appt_obj)}" if hard_delete and appt_obj is not None else None   # read before it's gone
    google_event_id = appt_obj.google_event_id if appt_obj else None   # a deleted appointment can't be read afterwards
    service_id = appt_obj.service_id if appt_obj else None

    try:
        if hard_delete:
            ok = hard_delete_appointment(db, ctx.studio_id, appointment_id)
        else:
            ok = cancel_appointment(db, ctx.studio_id, appointment_id, reason=reason)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))

    if not ok:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if words:
        from app.services.activity_log import record
        record(db, ctx, "clients", words)

    if google_event_id:
        settings = db.query(StudioSettings).filter(StudioSettings.studio_id == ctx.studio_id).first()
        if settings and settings.google_calendar_refresh_token and settings.google_calendar_client_id and settings.google_calendar_client_secret:
            try:
                service = get_google_calendar_service(
                    settings.google_calendar_client_id,
                    settings.google_calendar_client_secret,
                    settings.google_calendar_refresh_token
                )
                delete_google_event(service, google_event_id)
            except Exception as e:
                log.warning("Failed to delete Google event: %s", e)

    # ── Notify wait list when slot opens ─────────────────────────────────────
    if not hard_delete:
        try:
            from app.api.wait_list_routes import notify_wait_list_on_cancellation
            n = notify_wait_list_on_cancellation(db, ctx.studio_id, service_id)
            if n:
                log.info("Notified %d wait list clients after cancellation", n)
        except Exception:
            log.exception("Wait list notification failed")

    return None

@router.get("/{appointment_id}/deposit-refund")
def deposit_refund_offer(appointment_id: UUID, ctx: AuthContext = Depends(require_permission("receipts")),
                         db: Session = Depends(get_db)):
    """Right after a cancellation: a deposit to give back by the cancellation policy — the calendar asks the owner
    (services/deposit_refund). Only who may issue a credit note is asked."""
    from app.services.deposit_refund import offer
    return {"offer": offer(db, ctx.studio_id, appointment_id)}


def _whose(db: Session, appt) -> str:
    """The activity log: " של דנה כהן · 14.10 11:00" """
    from app.models.client import Client
    from app.services.activity_log import at
    client = db.get(Client, appt.client_id) if appt.client_id else None
    return (f" של {client.full_name}" if client else "") + f" · {at(db, appt.studio_id, appt.starts_at)}"


@router.post("/{appointment_id}/waive-deposit")
def waive_deposit(appointment_id: UUID, ctx: AuthContext = Depends(workers_with("payments")), db: Session = Depends(get_db)):
    """Confirm appointment without collecting a deposit — locks the slot and sends confirmation. Money: the
    management's, and a worker's the owner allowed payments (2026-10-27)."""
    from app.models.appointment import Appointment
    appt = db.get(Appointment, appointment_id)
    if not appt or appt.studio_id != ctx.studio_id:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _worker_reach(db, ctx, appt)
    if appt.payment_verified_at:
        return {"message": "Already verified"}
    appt.payment_verified_at = func.now()
    appt.deposit_amount_cents = 0
    db.commit()
    from app.services.activity_log import record
    record(db, ctx, "money", f"אישור תור בלי מקדמה{_whose(db, appt)}")
    # Send confirmation with full appointment details (same as after deposit approved)
    try:
        from app.crud.automation import enqueue_deposit_approved_message
        from app.models.user import User as _User
        _artist = db.get(_User, appt.artist_id) if appt.artist_id else None
        _artist_name = (_artist.display_name or _artist.email) if _artist else ""
        enqueue_deposit_approved_message(db, appt, artist_name=_artist_name)
    except Exception:
        log.exception("Failed to send waive-deposit confirmation for %s", appointment_id)
    return {"message": "Deposit waived — appointment locked"}


@router.post("/{appointment_id}/verify-payment")
def verify_sent_payment(
    appointment_id: UUID,
    method: str = "bit",
    send_receipt: bool = True,
    amount_cents: int | None = Query(default=None, gt=0),
    # money — the owner's and the managers' (2026-10-15), and a worker's the owner allowed payments (2026-10-27)
    ctx: AuthContext = Depends(workers_with("payments")),
    db: Session = Depends(get_db),
):
    """Studio confirms they received the deposit — opens cashier, records payment, creates receipt.
    amount_cents: what the client really paid, when it isn't the deposit asked (owner, 2026-10-14: "asked 200, paid
    400") — the payment, the receipt, the balance, the client's message and the points follow it; the activity log
    says so."""
    from app.models.payment import Payment
    from app.models.appointment import Appointment
    from app.models.client import Client

    appt = db.get(Appointment, appointment_id)
    if not appt or appt.studio_id != ctx.studio_id:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _worker_reach(db, ctx, appt)

    if appt.payment_verified_at:
        return {"message": "Payment already verified", "invoice_id": None}

    # Mark as verified
    appt.payment_verified_at = func.now()
    asked_cents = appt.deposit_amount_cents or 0
    if amount_cents and amount_cents != asked_cents:
        appt.deposit_amount_cents = amount_cents          # the deposit is what was paid — the message says it

    invoice_id = None
    # Create payment record and auto-generate receipt
    if appt.deposit_amount_cents > 0:
        new_payment = Payment(
            studio_id=ctx.studio_id,
            appointment_id=appt.id,
            client_id=appt.client_id,
            amount_cents=appt.deposit_amount_cents,
            method=method,
            status="paid",
            type="deposit",
            notes=f"מקדמה אושרה — {method}" + (f" (התבקשו ₪{asked_cents / 100:g})" if appt.deposit_amount_cents != asked_cents else ""),
        )
        db.add(new_payment)
        db.flush()  # get new_payment.id before commit

        # Auto-create receipt/invoice — pass send_receipt so WhatsApp link is conditional
        try:
            from app.crud.payment import _auto_create_invoice
            client = db.get(Client, appt.client_id)
            invoice_id = _auto_create_invoice(db, ctx.studio_id, new_payment, appt, client, send_receipt=send_receipt)
        except Exception:
            log.exception("[verify-payment] auto-invoice failed")

    db.commit()
    if asked_cents and appt.deposit_amount_cents != asked_cents:
        from app.services.activity_log import ils, record
        record(db, ctx, "money", f"אישור מקדמה{_whose(db, appt)}: התבקשו {ils(asked_cents)}, התקבלו {ils(appt.deposit_amount_cents)}")

    # ── Loyalty points for deposit (same logic as create_payment) ──────────────
    if appt.deposit_amount_cents > 0:
        try:
            from app.models.client import Client as _Client
            from app.models.client_points_ledger import ClientPointsLedger as _Ledger
            from app.services.club import cashback_percent
            _client = db.get(_Client, appt.client_id)
            _percent = cashback_percent(db, ctx.studio_id, _client)
            if _percent > 0:
                _amount_ils = appt.deposit_amount_cents / 100.0
                _pts = int(_amount_ils * (_percent / 100.0))
                if _pts > 0:
                    _client.loyalty_points = int(_client.loyalty_points or 0) + _pts
                    db.add(_Ledger(
                        studio_id=ctx.studio_id,
                        client_id=_client.id,
                        appointment_id=appt.id,
                        payment_id=new_payment.id,          # a credit note on the deposit takes them back
                        delta_points=_pts,
                        reason=f"Cashback for deposit — {appt.deposit_amount_cents // 100}₪",
                    ))
                    db.commit()
                    log.info("Awarded %d points for deposit on appt %s", _pts, appt.id)
        except Exception as _pe:
            log.warning("Deposit points failed: %s", _pe)

    # שלח הודעת אישור מקדמה עם פרטים מלאים (כתובת, מפה, תיק עבודות, מדיניות ביטולים)
    # הודעה זו נשלחת תמיד — send_receipt שולט רק על קישור הקבלה הפיננסית
    from app.crud.automation import enqueue_deposit_approved_message
    try:
        from app.models.user import User as _User
        _artist = db.get(_User, appt.artist_id) if appt.artist_id else None
        _artist_name = (_artist.display_name or _artist.email) if _artist else ""
        enqueue_deposit_approved_message(db, appt, artist_name=_artist_name)
    except Exception as e:
        log.error("[deposit_approved_msg] failed: %s", e)

    return {"message": "Payment verified and recorded", "invoice_id": invoice_id}


@router.post("/{appointment_id}/mark-done")
def mark_appointment_done(
    appointment_id: UUID,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """Mark appointment done and send aftercare/review message if treatment type requires it."""
    import json as _json
    from sqlalchemy import select
    from app.models.appointment import Appointment
    from app.models.payment import Payment

    appt = db.get(Appointment, appointment_id)
    if not appt or appt.studio_id != ctx.studio_id:
        raise HTTPException(status_code=404, detail="Appointment not found")

    if appt.status == "done":
        return {"message": "Already marked as done"}

    appt.status = "done"
    appt.done_at = func.now()
    db.commit()

    # ── Send aftercare + review message when this completed appointment's
    # service wants one ──
    # Sends if aftercare_message OR any review link is configured in settings,
    # AND (when a real Service is linked) that service's send_aftercare flag
    # allows it — same rule crud/automation.py's enqueue_aftercare_if_needed
    # uses for the OTHER way an appointment gets marked done (editing its
    # status directly). This endpoint previously ignored that flag entirely
    # ("no treatment_type matching needed — every done appointment gets the
    # message"), so which door you used to mark something done silently
    # changed whether aftercare respected the service's own setting.
    try:
        settings = db.get(StudioSettings, ctx.studio_id)
        from app.services.service_switches import aftercare_on
        aftercare_allowed = appt.service.send_aftercare if (appt.service_id and appt.service) else True
        if settings and appt.client_id and aftercare_allowed and aftercare_on(settings):
            from app.crud.automation import service_aftercare
            _has_content = bool(
                service_aftercare(appt) or
                getattr(settings, "aftercare_message", None) or
                getattr(settings, "review_link_google", None) or
                getattr(settings, "review_link_instagram", None) or
                getattr(settings, "review_link_facebook", None) or
                getattr(settings, "review_link_whatsapp", None)
            )
            if _has_content:
                final_payment = db.scalar(
                    select(Payment).where(
                        Payment.appointment_id == appt.id,
                        Payment.studio_id == ctx.studio_id,
                        Payment.type == "payment",
                        Payment.status == "paid",
                    ).order_by(Payment.created_at.desc())
                )
                amount_cents = final_payment.amount_cents if final_payment else 0
                from app.crud.automation import enqueue_post_payment_message
                enqueue_post_payment_message(db, appt, amount_cents)
                log.info("Aftercare message enqueued for appointment %s", appointment_id)
            else:
                log.info("No aftercare content configured for studio %s — skipping", ctx.studio_id)
    except Exception:
        log.exception("Failed to enqueue aftercare message for appointment %s", appointment_id)

    return {"message": "Appointment marked as done"}
