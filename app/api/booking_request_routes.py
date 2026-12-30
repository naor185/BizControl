"""
Internal API for managing booking requests (pending approval).
Accessible to authenticated studio staff (owner, admin, artist).
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from app.utils.logger import get_logger

log = get_logger(__name__)
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.auth_deps import get_current_user
from app.models.user import User
from app.models.booking_request import BookingRequest
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.studio_settings import StudioSettings
from app.models.message_job import MessageJob
from app.models.lead import Lead

router = APIRouter(prefix="/booking-requests", tags=["BookingRequests"])


class BookingRequestOut(BaseModel):
    id: str
    artist_id: Optional[str]
    artist_name: Optional[str]
    client_name: str
    client_phone: str
    client_email: Optional[str]
    service_name: Optional[str]
    service_note: Optional[str]
    requested_at: datetime
    requested_at_local: str
    status: str
    rejection_reason: Optional[str]
    reviewed_at: Optional[datetime]
    appointment_id: Optional[str]
    created_at: datetime


def _fmt_local(dt: datetime, tz_str: str) -> str:
    from zoneinfo import ZoneInfo
    return dt.astimezone(ZoneInfo(tz_str or "Asia/Jerusalem")).strftime("%d/%m/%Y %H:%M")


def _out(req: BookingRequest, settings: StudioSettings) -> BookingRequestOut:
    artist_name = None
    if req.artist:
        artist_name = req.artist.display_name or req.artist.email
    return BookingRequestOut(
        id=str(req.id),
        artist_id=str(req.artist_id) if req.artist_id else None,
        artist_name=artist_name,
        client_name=req.client_name,
        client_phone=req.client_phone,
        client_email=req.client_email,
        service_name=req.service.name if req.service_id and req.service else None,
        service_note=req.service_note,
        requested_at=req.requested_at,
        requested_at_local=_fmt_local(req.requested_at, settings.timezone or "Asia/Jerusalem"),
        status=req.status,
        rejection_reason=req.rejection_reason,
        reviewed_at=req.reviewed_at,
        appointment_id=str(req.appointment_id) if req.appointment_id else None,
        created_at=req.created_at,
    )


@router.get("", response_model=list[BookingRequestOut])
def list_requests(
    status: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = select(BookingRequest).where(BookingRequest.studio_id == current_user.studio_id)
    if status:
        q = q.where(BookingRequest.status == status)
    else:
        # Default: show pending first, then recent others
        q = q.order_by(
            BookingRequest.status.desc(),  # 'pending' > 'approved'/'rejected' alphabetically
            BookingRequest.created_at.desc()
        )
    reqs = db.scalars(q).all()
    settings = db.get(StudioSettings, current_user.studio_id)
    return [_out(r, settings) for r in reqs]


class ApproveIn(BaseModel):
    pass


class RejectIn(BaseModel):
    reason: Optional[str] = None


@router.patch("/{request_id}/approve")
def approve_request(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = db.scalar(select(BookingRequest).where(
        BookingRequest.id == request_id,
        BookingRequest.studio_id == current_user.studio_id,
    ))
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request is already {req.status}")

    settings = db.get(StudioSettings, current_user.studio_id)
    # The service the client picked (if any) drives the real appointment
    # duration — falls back to the studio's flat default for older requests
    # made before service_id existed, or a since-deleted service.
    duration = req.service.duration_minutes if req.service_id and req.service else (settings.self_booking_slot_minutes or 60)
    ends_at = req.requested_at + timedelta(minutes=duration)

    # Check slot still free — a real overlap check against the full
    # duration, not just an exact-start-time match.
    conflict = db.scalar(
        select(Appointment).where(
            Appointment.studio_id == current_user.studio_id,
            Appointment.artist_id == req.artist_id,
            Appointment.status != "canceled",
            Appointment.starts_at < ends_at,
            Appointment.ends_at > req.requested_at,
        )
    )
    if conflict:
        raise HTTPException(status_code=409, detail="Slot no longer available — choose another time")

    # Find or create client
    client = db.scalar(select(Client).where(
        Client.studio_id == current_user.studio_id,
        Client.phone == req.client_phone,
    ))
    if not client and req.client_email:
        client = db.scalar(select(Client).where(
            Client.studio_id == current_user.studio_id,
            Client.email == req.client_email,
        ))
    if not client:
        client = Client(
            id=uuid.uuid4(),
            studio_id=current_user.studio_id,
            full_name=req.client_name,
            phone=req.client_phone,
            email=req.client_email,
            notes="נרשם דרך דף ההזמנה המקוון",
        )
        db.add(client)
        db.flush()

    service_label = req.service.name if req.service_id and req.service else None
    title = f"{service_label} — {req.client_name}" if service_label else f"הזמנה מקוונת — {req.client_name}"
    # Price/deposit come from the linked service — same source the Services
    # catalog UI edits — so a service configured to require a deposit
    # actually asks for one here too, not just on appointments created
    # manually from the calendar.
    req_service = req.service if req.service_id else None
    appt = Appointment(
        id=uuid.uuid4(),
        studio_id=current_user.studio_id,
        client_id=client.id,
        artist_id=req.artist_id,
        service_id=req.service_id,
        title=title,
        starts_at=req.requested_at,
        ends_at=ends_at,
        status="scheduled",
        notes=req.service_note or "",
        total_price_cents=req_service.price_cents if req_service else 0,
        deposit_amount_cents=(req_service.deposit_amount_cents if req_service and req_service.requires_deposit else 0),
        created_by_id=current_user.id,          # who approved the online request (the owner, 2026-12-13)
        created_via="request",
    )
    db.add(appt)
    db.flush()

    # Update request
    now = datetime.now(timezone.utc)
    req.status = "approved"
    req.reviewed_by_id = current_user.id
    req.reviewed_at = now
    req.appointment_id = appt.id
    if req.lead_id:
        linked_lead = db.get(Lead, req.lead_id)
        if linked_lead:
            linked_lead.status = "booked"

    # Send confirmation to client with public link to view their booking
    local_time = _fmt_local(req.requested_at, settings.timezone or "Asia/Jerusalem")
    artist_name = req.artist.display_name if req.artist else "הצוות"
    from app.core.sites import BIZFIND_URL
    booking_link = f"{BIZFIND_URL}/booking/{req.public_token}" if req.public_token else ""
    link_line = f"\n🔗 צפה בפרטי התור שלך:\n{booking_link}" if booking_link else ""
    custom_tpl = getattr(settings, "booking_request_approved_wa_template", None)
    if custom_tpl:
        from app.crud.automation import format_template
        from app.services.business_types import studio_terms
        confirm_msg = format_template(custom_tpl, {
            "client_name": req.client_name,
            "artist_name": artist_name,
            "staff_title": studio_terms(db, req.studio_id)["staff"],   # the business's word, e.g. מטפל/ת
            "appointment_date": local_time,
            "service_note": req.service_note or "",
            "booking_link": booking_link,
        })
    else:
        confirm_msg = (
            f"✅ התור שלך אושר!\n"
            f"👤 {req.client_name}, התור שלך עם {artist_name} אושר.\n"
            f"📅 {local_time}\n"
            f"📝 {req.service_note or ''}"
            f"{link_line}\n\n"
            f"מחכים לך! 🙏"
        )
    from app.services.service_switches import message_on
    if req.client_phone and message_on(settings, "booking_request_approved"):
        db.add(MessageJob(
            studio_id=current_user.studio_id,
            channel="whatsapp", wa_kind="request_approved",
            to_phone=req.client_phone,
            body=confirm_msg,
            scheduled_at=now,
            status="pending",
        ))

    # Enqueue confirmation automation
    try:
        from app.crud.automation import enqueue_confirmation_message
        enqueue_confirmation_message(db, appt, artist_name=artist_name)
    except Exception as e:
        log.error("[booking-approve] automation failed: %s", e)

    db.commit()
    return {"status": "approved", "appointment_id": str(appt.id)}


@router.patch("/{request_id}/reject")
def reject_request(
    request_id: uuid.UUID,
    payload: RejectIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = db.scalar(select(BookingRequest).where(
        BookingRequest.id == request_id,
        BookingRequest.studio_id == current_user.studio_id,
    ))
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request is already {req.status}")

    settings = db.get(StudioSettings, current_user.studio_id)
    now = datetime.now(timezone.utc)
    req.status = "rejected"
    req.rejection_reason = payload.reason or None
    req.reviewed_by_id = current_user.id
    req.reviewed_at = now
    if req.lead_id:
        linked_lead = db.get(Lead, req.lead_id)
        if linked_lead:
            linked_lead.status = "lost"

    # Notify client
    local_time = _fmt_local(req.requested_at, settings.timezone or "Asia/Jerusalem")
    reason_line = f"\nסיבה: {payload.reason}" if payload.reason else ""
    custom_tpl = getattr(settings, "booking_request_rejected_wa_template", None)
    if custom_tpl:
        from app.crud.automation import format_template
        reject_msg = format_template(custom_tpl, {
            "client_name": req.client_name,
            "appointment_date": local_time,
            "rejection_reason": payload.reason or "",
        })
    else:
        reject_msg = (
            f"❌ בקשת התור שלך ל-{local_time} לא אושרה.{reason_line}\n\n"
            f"ניתן לשריין זמן אחר דרך האתר שלנו. 🙏"
        )
    from app.services.service_switches import message_on
    if req.client_phone and message_on(settings, "booking_request_rejected"):
        db.add(MessageJob(
            studio_id=current_user.studio_id,
            channel="whatsapp", wa_kind="request_declined",
            to_phone=req.client_phone,
            body=reject_msg,
            scheduled_at=now,
            status="pending",
        ))

    db.commit()
    return {"status": "rejected"}
