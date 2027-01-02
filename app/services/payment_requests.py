"""A link to pay, sent to a client on WhatsApp (the owner, 2026-10-24): "the card terminal isn't connected to the
system — at the end of the payment, send the client a link". From the till (the cart's items, and who sold them) or
from an appointment (what is left to pay). The client opens /pay/r/<id> — the business's logo, what it is for, the
business's Bit / PayBox / bank transfer — and taps "שילמתי", with a picture of the payment if they like; the business
hears it at once (the bell, a push) and approves: the sale is recorded then — in the till (api/pos_routes.pos_checkout)
or as the appointment's payment (crud/payment.create_payment) — with its receipt. Like the deposit
(services/deposit_report), and the same page look.

A card payment through the link needs a clearing company (Grow) — not yet; the link offers what the business has."""
from __future__ import annotations

import io
import logging
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.appointment import Appointment
from app.models.client import Client
from app.models.notification import Notification
from app.models.payment_request import PaymentRequest
from app.models.studio import Studio
from app.models.studio_settings import StudioSettings

log = logging.getLogger(__name__)

MAX_BYTES = 10 * 1024 * 1024
MAX_SIDE = 1600
OPEN = ("waiting", "reported")
# how the business got the money — what both the till and an appointment's payment take
METHODS = ("cash", "bit", "paybox", "credit_card", "bank_transfer")


def link(req: PaymentRequest) -> str:
    from app.crud.automation import _site
    return f"{_site()}/pay/r/{req.id}"


def _ils(cents: int) -> str:
    v = cents / 100
    return f"₪{v:g}" if v == int(v) else f"₪{v:.2f}"


def create(db: Session, studio_id, user_id, *, client_id, appointment_id=None, items=None, discount_cents: int = 0,
           amount_cents: int | None = None, performer_id=None, installments: int = 1, channel: str = "link",
           send_receipt: bool = True, role: str | None = "owner", no_points: bool = False,
           points_redeemed: int = 0, coupon_code: str | None = None, delivery: str = "whatsapp", request_key=None) -> PaymentRequest:
    """The request, and the WhatsApp to the client with its link. From an appointment: amount_cents (what is left);
    from the till: the items (and the discount) make the amount. installments: the card payments the business set
    (PayMe — the client doesn't choose; the owner, 2026-12-13). channel "till": the card / Bit payment is taken on the
    business's own screen at the till — no message, no client needed (services/card_pay).

    points_redeemed / coupon_code (the owner, 2026-12-21): the client's club points and a coupon, checked now — the link
    asks for what is left after them. Nothing comes off yet: the points and the coupon's use are taken when it's paid
    (approve). From the till, discount_cents already holds the coupon's discount (as the till's own checkout)."""
    if delivery not in ("whatsapp", "bizfind") or (delivery == "bizfind" and channel != "link"):
        raise HTTPException(400, "אופן שליחה לא תקין")
    if channel not in ("link", "till"):
        raise HTTPException(400, "סוג בקשה לא מוכר")
    till = channel == "till"
    client = db.get(Client, client_id) if client_id else None
    if client_id and (not client or client.studio_id != studio_id):
        raise HTTPException(404, "הלקוח לא נמצא")
    if not till and not client:
        raise HTTPException(404, "הלקוח לא נמצא")
    if not till and not client.phone:
        raise HTTPException(400, "ללקוח אין מספר טלפון")
    recipient = None
    existing = None
    if delivery == "bizfind":
        from app.services.bizfind_payments import verified_customer_for_client
        recipient = verified_customer_for_client(db, client)
        if recipient is None:
            raise HTTPException(409, "לא נמצא חשבון BizFind מאומת ללקוח. אפשר לשלוח בוואטסאפ.")
        if request_key is None:
            raise HTTPException(400, "חסר מזהה בקשה")
        # Serialize only retries of this request, and only in this business.
        from sqlalchemy import text
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": str(studio_id) + ":" + str(request_key)})
        existing = db.scalar(select(PaymentRequest).where(PaymentRequest.studio_id == studio_id,
            PaymentRequest.request_key == request_key))
        if existing is not None:
            if existing.client_id != client.id or existing.marketplace_customer_id != recipient:
                raise HTTPException(409, "מזהה הבקשה כבר בשימוש")
    if till and appointment_id:
        raise HTTPException(400, "סוג בקשה לא מוכר")
    appt = None
    clean: list[dict] = []
    if appointment_id:
        appt = db.get(Appointment, appointment_id)
        if not appt or appt.studio_id != studio_id:
            raise HTTPException(404, "התור לא נמצא")
        if client is None or appt.client_id != client.id:
            raise HTTPException(400, "התור שייך ללקוח אחר")
        if not amount_cents or amount_cents <= 0:
            raise HTTPException(400, "יש לבחור סכום")
        base = total = int(amount_cents)
    else:
        for it in items or []:
            qty, price = int(it.get("quantity") or 1), int(it.get("unit_price_cents") or 0)
            desc = str(it.get("description") or "").strip()[:300]
            if qty <= 0 or price < 0 or not desc:
                raise HTTPException(400, "פריט לא תקין")
            clean.append({"product_id": it.get("product_id") or None, "description": desc, "quantity": qty,
                          "unit_price_cents": price})
        if not clean:
            raise HTTPException(400, "העגלה ריקה")
        base = sum(i["quantity"] * i["unit_price_cents"] for i in clean)
        total = max(0, base - max(0, int(discount_cents or 0)))
        if total <= 0:
            raise HTTPException(400, "יש לבחור סכום")

    # A coupon and club points — checked now, taken when it's paid
    hit, coupon_off = None, 0
    if coupon_code and coupon_code.strip():
        from app.services import coupons
        try:
            hit = coupons.find(db, studio_id, coupon_code, client.id if client else None)
            coupons.check_minimum(hit, base)
        except ValueError as e:
            raise HTTPException(400, str(e))
        coupon_off = coupons.discount_of(hit, base)
        if appt:
            total -= coupon_off
        elif int(discount_cents or 0) + 1 < coupon_off:  # the till's discount_cents takes it off (± an agora of rounding)
            raise HTTPException(400, "הנחת הקופון לא נכללה בסכום — נסו שוב")
    points = max(0, int(points_redeemed or 0))
    if points:
        from app.services import club
        if client is None:
            raise HTTPException(400, "נקודות מועדון — צריך לבחור לקוח")
        if not club.club_on(db, studio_id):
            raise HTTPException(400, club.OFF)
        if int(client.loyalty_points or 0) < points:
            raise HTTPException(400, f"ללקוח יש {int(client.loyalty_points or 0)} נקודות בלבד")
        total -= points * 100
    if (hit is not None or points) and total <= 0:
        raise HTTPException(400, "אחרי ההנחה לא נשאר מה לשלם — אשרו את התשלום בחלון עצמו")
    if performer_id:
        from app.models.user import User
        p = db.get(User, performer_id)
        if not p or p.studio_id != studio_id or not p.is_active:
            raise HTTPException(400, "איש הצוות לא נמצא")
    from app.services import payme
    card = payme.card_setup(db, studio_id) is not None and total >= payme.MIN_CENTS
    installments = int(installments or 1)
    if installments < 1 or installments > payme.MAX_INSTALLMENTS:
        raise HTTPException(400, "מספר תשלומים לא תקין")
    if installments > payme.max_installments(role):
        raise HTTPException(403, f"יותר מ-{payme.TEAM_MAX_INSTALLMENTS} תשלומים — רק בעל העסק או מנהל")
    if installments > 1 and not card:
        raise HTTPException(400, "חלוקה לתשלומים אפשרית רק בתשלום באשראי, מ-₪5 — והאשראי לא מחובר לעסק")
    if till and not card:
        raise HTTPException(400, "אי אפשר לשלם באשראי בעסק הזה")

    if existing is not None:
        if (existing.amount_cents != total or existing.items != clean
                or existing.appointment_id != (appt.id if appt else None)
                or existing.installments != installments):
            raise HTTPException(409, "הבקשה הקודמת כבר נוצרה בסכום אחר. יש לפתוח בקשה חדשה.")
        return existing

    req = PaymentRequest(studio_id=studio_id, client_id=client.id if client else None,
                         appointment_id=appt.id if appt else None, channel=channel, send_receipt=bool(send_receipt),
                         marketplace_customer_id=recipient, request_key=request_key if recipient else None,
                         items=clean, discount_cents=max(0, int(discount_cents or 0)) if not appt else 0,
                         amount_cents=total, installments=installments, performer_id=performer_id or None,
                         no_points=bool(no_points), created_by=user_id, status="waiting",
                         points_redeemed=points, coupon_code=hit.code if hit else None,
                         coupon_percent=hit.percent if hit else None, coupon_discount_cents=coupon_off, base_cents=base)
    db.add(req)
    db.flush()
    if till:                                   # paid right here, on the till's screen — nothing to send
        db.commit()
        db.refresh(req)
        return req

    if recipient:
        from app.services.bizfind_payments import queue_request_push
        queue_request_push(db, req)
        db.commit()
        db.refresh(req)
        return req

    from app.models.message_job import MessageJob
    studio = db.get(Studio, studio_id)
    first = (client.full_name or "").split(" ")[0]
    what = (appt.title if appt and appt.title else None) or (clean[0]["description"] if len(clean) == 1 else None)
    saved = base - total                              # a discount, a coupon, club points — the client sees it was taken off
    body = (f"היי {first} 👋\n"
            + (f"לתשלום ב{studio.name if studio else 'עסק'}: {_ils(total)}" + (f" · {what}" if what else "")) + "\n"
            + (f"(אחרי הנחה של {_ils(saved)})\n" if saved > 0 else "")
            + (f"אפשר לשלם באשראי ב-{installments} תשלומים\n" if installments > 1
               else "אפשר לשלם גם באשראי\n" if card else "")
            + f"{link(req)}")
    db.add(MessageJob(studio_id=studio_id, client_id=client.id, appointment_id=appt.id if appt else None,
                      channel="whatsapp", to_phone=client.phone, body=body, reminder_type="payment_request",
                      scheduled_at=datetime.now(timezone.utc), status="pending"))
    db.commit()
    db.refresh(req)
    return req


def get_public(db: Session, request_id) -> PaymentRequest:
    req = db.get(PaymentRequest, request_id)
    if not req:
        raise HTTPException(404, "הקישור לא נמצא")
    return req


def public_view(db: Session, req: PaymentRequest) -> dict:
    """What the link shows the client — this request only: the business, what it is for, how to pay."""
    from app.core.i18n import studio_locale
    from app.core.sites import logo_address
    studio = db.get(Studio, req.studio_id)
    s = db.get(StudioSettings, req.studio_id)
    client = db.get(Client, req.client_id) if req.client_id else None
    appt = db.get(Appointment, req.appointment_id) if req.appointment_id else None
    return {
        "status": req.status,
        "business_name": studio.name if studio else "",
        "logo_url": logo_address(studio.logo_url if studio else None, s.logo_filename if s else None),
        "client_first_name": (client.full_name or "").split(" ")[0] if client else "",
        "title": appt.title if appt else None,
        "items": [{"description": i["description"], "quantity": i["quantity"], "unit_price_cents": i["unit_price_cents"]}
                  for i in (req.items or [])],
        # the till's own discount (its coupon's is a line of its own), the coupon and the club points the link took off
        "discount_cents": max(0, int(req.discount_cents or 0) - (int(req.coupon_discount_cents or 0) if not req.appointment_id else 0)),
        "base_cents": req.base_cents,
        "coupon": ({"code": req.coupon_code, "percent": req.coupon_percent, "discount_cents": int(req.coupon_discount_cents or 0)}
                   if req.coupon_code else None),
        "points_cents": int(req.points_redeemed or 0) * 100,
        "amount_cents": req.amount_cents,
        "bit_link": s.bit_link if s else None,
        "paybox_link": s.paybox_link if s else None,
        "bank_name": s.bank_name if s else None,
        "bank_branch": s.bank_branch if s else None,
        "bank_account": s.bank_account if s else None,
        "reported": req.reported_at is not None,
        "has_proof": bool(req.proof_url),
        "locale": studio_locale(db, req.studio_id),
        "installments": req.installments or 1,
        "card": _card_setup(db, req) if req.status in OPEN else None,      # PayMe's card fields (services/card_pay)
    }


def _card_setup(db: Session, req: PaymentRequest):
    try:
        from app.services.card_pay import page_setup
        return page_setup(db, "request", req.id)
    except Exception:
        log.exception("card setup failed for request %s", req.id)
        return None


def _open(req: PaymentRequest) -> None:
    if req.status == "paid":
        raise HTTPException(409, "התשלום כבר אושר")
    if req.status == "canceled":
        raise HTTPException(409, "הקישור בוטל")


def save_proof(db: Session, req: PaymentRequest, data: bytes) -> None:
    _open(req)
    if not data:
        raise HTTPException(400, "לא התקבלה תמונה")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "התמונה גדולה מדי")
    try:
        from app.services.image_store import open_image
        im = open_image(io.BytesIO(data))
        im.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(400, "זו לא תמונה — צלמו מסך של אישור התשלום")
    im = ImageOps.exif_transpose(im).convert("RGB")
    im.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=85)
    from app.services.image_store import save_image
    url = save_image(out.getvalue(), "image/jpeg", folder=f"payment-proofs/{req.studio_id}", prefix="proof", db=db)
    if not url:
        raise HTTPException(503, "לא הצלחנו לשמור את התמונה — נסו שוב")
    req.proof_url = url
    db.commit()


def report(db: Session, req: PaymentRequest, note: str | None) -> None:
    """The client tapped "שילמתי" — the business is told once."""
    _open(req)
    first = req.reported_at is None
    req.reported_at = req.reported_at or datetime.now(timezone.utc)
    req.status = "reported"
    if note and note.strip():
        req.client_note = note.strip()[:500]
    db.commit()
    if first:
        _notify(db, req)


def _notify(db: Session, req: PaymentRequest) -> None:
    try:
        client = db.get(Client, req.client_id) if req.client_id else None
        title = "דיווח על תשלום בקישור"
        body = f"{client.full_name if client else 'לקוח'} — {_ils(req.amount_cents)}" + (" · עם צילום" if req.proof_url else "")
        target = "/dashboard#payment-requests"
        key = f"payment_request_reported:{req.id}"
        if db.scalar(select(Notification.id).where(Notification.studio_id == req.studio_id, Notification.dedup_key == key)):
            return
        db.add(Notification(studio_id=req.studio_id, type="payment_request", title=title, body=body,
                            action_url=target, dedup_key=key))
        db.commit()
        from app.crud.push import enqueue_push_to_studio_admins
        enqueue_push_to_studio_admins(db, req.studio_id, title=title, body=body, deep_link=target,
                                      reminder_type="payment_request_reported")
    except Exception as e:
        db.rollback()
        log.warning("payment request notification failed for %s: %s", req.id, e)


def approve(db: Session, ctx, req: PaymentRequest, method: str, send_receipt: bool) -> dict:
    """The business got the money — the sale is recorded now, with its receipt: in the till (the items, who sold them)
    or as the appointment's payment."""
    _open(req)
    if method not in METHODS:
        raise HTTPException(400, f"אמצעי תשלום לא חוקי: {method}")
    # The link's club points and coupon are taken now, as it promised — the client paid what was left after them (a card
    # payment is approved by itself, after the money came in: nothing here may refuse it). The points: as many as the
    # client still has (none when the club was switched off since); the coupon: held, as it was when the link was sent.
    from app.services import club, coupons
    client = db.get(Client, req.client_id) if req.client_id else None
    points = int(req.points_redeemed or 0)
    if points and (client is None or not club.club_on(db, req.studio_id)):
        points = 0
    points = min(points, int(client.loyalty_points or 0)) if points else 0
    held = coupons.held(db, req.studio_id, req.coupon_code, req.coupon_percent or 0) if req.coupon_code else None
    if req.appointment_id:
        from app.crud.payment import create_payment
        from app.schemas.payment import PaymentCreate
        try:
            # amount_cents + the points: create_payment takes the points off it (the coupon came off already — its
            # base is the price before it), so the payment is the money the client paid
            pay = create_payment(db, ctx.studio_id, PaymentCreate(
                appointment_id=req.appointment_id, client_id=req.client_id, amount_cents=req.amount_cents + points * 100,
                points_redeemed=points, coupon_base_cents=req.base_cents if held else None,
                type="payment", status="paid", method=method, notes="שולם בקישור לתשלום", send_receipt=send_receipt,
                no_points=bool(req.no_points)), held_coupon=held)
        except ValueError as e:
            raise HTTPException(404, str(e))
        req.payment_id = pay.id
    else:
        from app.api.pos_routes import CartItem, CheckoutIn, checkout
        # the points' value is part of the till's discount (as at the till): the sale's total is what the client paid
        txn = checkout(CheckoutIn(
            items=[CartItem(**i) for i in req.items], method=method,
            client_id=str(req.client_id) if req.client_id else None,
            discount_cents=int(req.discount_cents or 0) + int(req.points_redeemed or 0) * 100, points_redeemed=points,
            send_receipt=send_receipt, idempotency_key=f"preq-{req.id}", no_points=bool(req.no_points),
            performer_id=str(req.performer_id) if req.performer_id else None), ctx, db, held_coupon=held)
        req.pos_transaction_id = uuid.UUID(str(txn.id))
    req.status, req.paid_at, req.paid_method = "paid", datetime.now(timezone.utc), method
    db.commit()
    return {"status": "paid"}


def cancel(db: Session, req: PaymentRequest) -> None:
    if req.status == "paid":
        raise HTTPException(409, "התשלום כבר אושר")
    req.status = "canceled"
    db.commit()


def open_list(db: Session, studio_id) -> list[dict]:
    """The links still waiting — sent, or reported paid — newest first."""
    rows = db.scalars(select(PaymentRequest).where(PaymentRequest.studio_id == studio_id, PaymentRequest.status.in_(OPEN),
                                                   PaymentRequest.channel == "link")
                      .order_by(PaymentRequest.created_at.desc()).limit(50)).all()
    out = []
    for r in rows:
        client = db.get(Client, r.client_id) if r.client_id else None
        appt = db.get(Appointment, r.appointment_id) if r.appointment_id else None
        out.append({
            "id": str(r.id), "status": r.status, "amount_cents": r.amount_cents, "installments": r.installments or 1,
            "client_name": client.full_name if client else None, "client_id": str(r.client_id) if r.client_id else None,
            "what": (appt.title if appt else None) or ", ".join(i["description"] for i in (r.items or []))[:120],
            "from": "appointment" if r.appointment_id else "till",
            "reported_at": r.reported_at.isoformat() if r.reported_at else None, "proof_url": r.proof_url,
            "client_note": r.client_note, "created_at": r.created_at.isoformat() if r.created_at else None,
            "coupon_code": r.coupon_code, "points_redeemed": int(r.points_redeemed or 0),
        })
    return out
