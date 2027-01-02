"""A verified customer account can receive existing payment requests, not a second charge ledger."""
from datetime import datetime, timezone
from uuid import UUID
from sqlalchemy import bindparam, select, text
from sqlalchemy.orm import Session
from fastapi import HTTPException

from app.models.client import Client
from app.models.appointment import Appointment
from app.models.payment_request import PaymentRequest
from app.models.studio import Studio
from app.models.message_job import MessageJob
from app.utils.phone import normalize_phone


def phone_forms(phone):
    normalized = normalize_phone(phone)
    if not normalized:
        return []
    forms = {normalized}
    if normalized.startswith("0"):
        forms.update({"972" + normalized[1:], "+972" + normalized[1:], "00972" + normalized[1:]})
    return list(forms)


def verified_customer_for_client(db: Session, client: Client | None):
    """Email signup accepts an unverified optional phone. Never use that alone.
    A passwordless account was created only after OTP; later OTP verifies an email account.
    Ambiguous account variants or duplicate client records fail closed."""
    if not client or not client.is_active or client.is_walk_in:
        return None
    forms = phone_forms(client.phone)
    if not forms:
        return None
    clients = db.scalars(select(Client.id).where(Client.studio_id == client.studio_id,
        Client.is_active.is_(True), Client.phone.in_(forms))).all()
    if len(clients) != 1 or clients[0] != client.id:
        return None
    rows = db.execute(text("""SELECT id, phone_verified_at, password_hash IS NULL AS otp_only
        FROM marketplace_customers WHERE phone IN :phones""").bindparams(bindparam("phones", expanding=True)),
        {"phones": forms}).all()
    if len(rows) != 1 or not (rows[0][1] is not None or rows[0][2]):
        return None
    return rows[0][0]


def clients_for_customer(db: Session, customer_id: UUID):
    row = db.execute(text("SELECT phone FROM marketplace_customers WHERE id=:id"), {"id": customer_id}).first()
    forms = phone_forms(row[0] if row else None)
    if not forms:
        return []
    clients = db.scalars(select(Client).where(Client.is_active.is_(True), Client.is_walk_in.is_(False),
        Client.phone.in_(forms))).all()
    return [c for c in clients if verified_customer_for_client(db, c) == customer_id]


def queue_request_push(db: Session, req: PaymentRequest):
    # No amount, service or client name in the lock-screen notification. The signed-in app shows details.
    db.add(MessageJob(studio_id=req.studio_id, client_id=req.client_id, appointment_id=req.appointment_id,
        recipient_customer_id=req.marketplace_customer_id, channel="push", subject="בקשת תשלום חדשה",
        body="ממתינה לך בקשת תשלום באזור האישי של BizFind.", deep_link="/me/payments",
        reminder_type="bizfind_payment", scheduled_at=datetime.now(timezone.utc), status="pending",
        dedup_key=f"bizfind-payment:{req.id}"))


def queue_deposit_push(db: Session, appointment: Appointment, client: Client):
    """True if this deposit earned a verified-account push. Keep all old channels independently."""
    if appointment.payment_verified_at or appointment.payment_sent_at or appointment.status != "scheduled" or not appointment.deposit_amount_cents:
        return False
    recipient = verified_customer_for_client(db, client)
    if recipient is None:
        return False
    from sqlalchemy.dialects.postgresql import insert
    key = f"bizfind-deposit:{appointment.id}"
    db.execute(insert(MessageJob).values(studio_id=appointment.studio_id, client_id=client.id,
        appointment_id=appointment.id, recipient_customer_id=recipient, channel="push", subject="מקדמה לתור",
        body="ממתינה לך בקשת מקדמה באזור האישי של BizFind.", deep_link="/me/payments",
        reminder_type="bizfind_deposit", scheduled_at=datetime.now(timezone.utc), status="pending", dedup_key=key
    ).on_conflict_do_nothing(index_elements=["studio_id", "dedup_key"], index_where=MessageJob.dedup_key.is_not(None)))
    db.commit()
    return True


def list_payments(db: Session, customer_id: UUID):
    clients = clients_for_customer(db, customer_id)
    ids = [c.id for c in clients]
    if not ids:
        return []
    result = []
    # Old WhatsApp requests are not exposed just because a phone matches; only account-targeted ones.
    for req, studio in db.execute(select(PaymentRequest, Studio).join(Studio, Studio.id == PaymentRequest.studio_id)
        .where(PaymentRequest.marketplace_customer_id == customer_id,
               PaymentRequest.client_id.in_(ids), PaymentRequest.channel == "link")
        .order_by(PaymentRequest.created_at.desc()).limit(100)).all():
        result.append({"kind":"request","id":str(req.id),"studio_name":studio.name,"studio_slug":studio.slug,
            "label":"בקשת תשלום","amount_cents":req.amount_cents,"status":req.status,
            "created_at":req.created_at.isoformat() if req.created_at else None})
    # Use the actual appointment deposit, never create a second payment request for it.
    for appt, studio in db.execute(select(Appointment, Studio).join(Studio, Studio.id == Appointment.studio_id)
        .where(Appointment.client_id.in_(ids), Appointment.status == "scheduled",
               Appointment.starts_at >= datetime.now(timezone.utc), Appointment.deposit_amount_cents > 0)
        .order_by(Appointment.starts_at).limit(100)).all():
        result.append({"kind":"deposit","id":str(appt.id),"studio_name":studio.name,"studio_slug":studio.slug,
            "label":"מקדמה לתור","amount_cents":appt.deposit_amount_cents,
            "status":"paid" if appt.payment_verified_at else "reported" if appt.payment_sent_at else "waiting",
            "created_at":appt.created_at.isoformat() if appt.created_at else None,
            "appointment_at":appt.starts_at.isoformat()})
    return result


def checkout_link(db: Session, customer_id: UUID, kind: str, item_id: UUID):
    """An authenticated matching account may open the original unguessable checkout URL.
    Never create a charge here. The established PayMe or manual-payment screen does that."""
    if kind not in ("request","deposit"):
        raise HTTPException(404, "בקשת התשלום לא נמצאה")
    item = next((r for r in list_payments(db, customer_id) if r["kind"] == kind and r["id"] == str(item_id)), None)
    if not item:
        raise HTTPException(404, "בקשת התשלום לא נמצאה")
    if item["status"] != "waiting":
        raise HTTPException(409, "בקשת התשלום אינה ממתינה לתשלום")
    from app.crud.automation import _site
    return {"url": f"{_site().rstrip('/')}/pay/{'r/' if kind == 'request' else ''}{item_id}"}


def push_still_valid(db: Session, job: MessageJob) -> bool:
    """At send time, skip a queued request if it was paid/canceled, the booking passed,
    or the account no longer matches. Delayed Shabbat messages must not solicit stale debt."""
    client = db.get(Client, job.client_id) if job.client_id else None
    if verified_customer_for_client(db, client) != job.recipient_customer_id or not job.recipient_customer_id:
        return False
    if job.reminder_type == "bizfind_deposit":
        a = db.get(Appointment, job.appointment_id) if job.appointment_id else None
        return bool(a and a.client_id == client.id and a.studio_id == job.studio_id
            and a.status == "scheduled" and a.starts_at > datetime.now(timezone.utc)
            and a.deposit_amount_cents and not a.payment_verified_at and not a.payment_sent_at)
    if job.reminder_type == "bizfind_payment":
        try:
            req = db.get(PaymentRequest, UUID((job.dedup_key or "").split(":",1)[1]))
        except (ValueError, IndexError):
            return False
        return bool(req and req.status == "waiting" and req.studio_id == job.studio_id
            and req.client_id == client.id and req.marketplace_customer_id == job.recipient_customer_id)
    return True
