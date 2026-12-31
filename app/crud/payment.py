from __future__ import annotations
from uuid import UUID
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models.payment import Payment
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.lead import Lead

def award_points(db: Session, studio_id, client: Client, payment: Payment, percent, appointment_id=None) -> int:
    """Club points for a paid payment — the percent of its amount, a point worth ₪1 — recorded as
    "Cashback for payment <id>", so deleting the payment takes them back (delete_payment)."""
    from app.models.client_points_ledger import ClientPointsLedger
    points = int(payment.amount_cents / 100.0 * (percent / 100.0))
    if points > 0:
        client.loyalty_points = int(client.loyalty_points or 0) + points
        db.add(ClientPointsLedger(studio_id=studio_id, client_id=client.id, appointment_id=appointment_id,
                                  payment_id=payment.id, delta_points=points, reason=f"Cashback for payment {payment.id}"))
    return points


def money_received():
    """Paying with club points is recorded as a payment too (notes "[מערכת] …", create_payment) — the business got no
    money for it, so every sum of what was paid leaves it out."""
    from sqlalchemy import or_
    return or_(Payment.notes.is_(None), ~Payment.notes.ilike("[מערכת]%"))


def net_cents():
    """A payment's amount, a refund's as minus — summed, what was paid less what was given back (a credit note's
    refund, crud/payment.record_refund)."""
    from sqlalchemy import case
    return case((Payment.type == "refund", -Payment.amount_cents), else_=Payment.amount_cents)


def points_used_cents(db: Session, studio_id, start, end, worker_id=None) -> int:
    """What clients paid with club points from start to end, in agorot (1 point = 1 ₪) — not money (money_received): on
    appointments (create_payment's own row) and at the till (it takes them off the total and keeps them in the points
    history). What was credited or voided isn't counted. worker_id: only that worker's appointments and till sales."""
    from app.models.client_points_ledger import ClientPointsLedger
    from app.models.pos_transaction import PosTransaction
    booked = select(func.sum(Payment.amount_cents)).where(
        Payment.studio_id == studio_id, Payment.status == "paid", Payment.type != "refund",
        Payment.notes.ilike("[מערכת]%נקודות%"), Payment.created_at >= start, Payment.created_at <= end)
    till = select(func.sum(-ClientPointsLedger.delta_points)).join(
        PosTransaction, PosTransaction.id == ClientPointsLedger.pos_transaction_id).where(
        PosTransaction.studio_id == studio_id, PosTransaction.status == "paid", ClientPointsLedger.delta_points < 0,
        PosTransaction.created_at >= start, PosTransaction.created_at <= end)
    if worker_id is not None:
        booked = booked.join(Appointment, Appointment.id == Payment.appointment_id).where(Appointment.artist_id == worker_id)
        till = till.where(PosTransaction.performer_id == worker_id)
    return int(db.scalar(booked) or 0) + 100 * int(db.scalar(till) or 0)


def clients_paid(db: Session, studio_id, client_ids=None) -> dict:
    """What each client really paid: payments and till sales, less refunds, club points left out — the one sum the client
    card, the club leaderboard and the average per client all show. {client_id: {"paid", "refund", "net", "not_money"}} in
    agorot — not_money: what club points and coupons covered (it closes a bill, it is not money)."""
    from sqlalchemy import case
    from app.models.pos_transaction import PosTransaction
    pay = (select(Payment.client_id,
                  func.coalesce(func.sum(case((Payment.type != "refund", Payment.amount_cents), else_=0)), 0),
                  func.coalesce(func.sum(case((Payment.type == "refund", Payment.amount_cents), else_=0)), 0))
           .where(Payment.studio_id == studio_id, Payment.client_id.is_not(None), Payment.status == "paid", money_received())
           .group_by(Payment.client_id))
    pos = (select(PosTransaction.client_id, func.coalesce(func.sum(PosTransaction.total_cents), 0))
           .where(PosTransaction.studio_id == studio_id, PosTransaction.client_id.is_not(None), PosTransaction.status == "paid")
           .group_by(PosTransaction.client_id))
    if client_ids is not None:
        pay = pay.where(Payment.client_id.in_(client_ids))
        pos = pos.where(PosTransaction.client_id.in_(client_ids))
    settled = (select(Payment.client_id, func.coalesce(func.sum(Payment.amount_cents), 0))
               .where(Payment.studio_id == studio_id, Payment.client_id.is_not(None), Payment.status == "paid",
                      Payment.type != "refund", ~money_received())
               .group_by(Payment.client_id))
    if client_ids is not None:
        settled = settled.where(Payment.client_id.in_(client_ids))
    out: dict = {}
    blank = lambda: {"paid": 0, "refund": 0, "not_money": 0}
    for cid, paid, refund in db.execute(pay).all():
        out[cid] = {**blank(), "paid": int(paid), "refund": int(refund)}
    for cid, total in db.execute(pos).all():
        out.setdefault(cid, blank())["paid"] += int(total)
    for cid, total in db.execute(settled).all():          # club points and coupons: close a bill, not money
        out.setdefault(cid, blank())["not_money"] += int(total)
    for v in out.values():
        v["net"] = v["paid"] - v["refund"]
    return out


def create_payment(db: Session, studio_id: UUID, data, *, held_coupon=None) -> Payment:
    """held_coupon: a paid payment link's coupon (services/coupons.held) — honoured as the link promised, not checked
    again; with data.coupon_base_cents, the price it was taken from (already off data.amount_cents)."""
    # ensure appointment belongs to studio
    appt = db.scalar(select(Appointment).where(Appointment.id == data.appointment_id, Appointment.studio_id == studio_id))
    if appt is None:
        raise ValueError("Appointment not found")

    client = db.scalar(select(Client).where(Client.id == data.client_id, Client.studio_id == studio_id))
    if client is None:
        raise ValueError("Client not found")

    if data.points_redeemed > 0:
        from app.services import club
        if not club.club_on(db, studio_id):
            raise ValueError(club.OFF)
        if (client.loyalty_points or 0) < data.points_redeemed:
            raise ValueError(f"Not enough points. Client has {client.loyalty_points or 0} points.")
        client.loyalty_points = (client.loyalty_points or 0) - data.points_redeemed
        # Ensure client is marked as club member when they have/use points
        if not client.is_club_member:
            client.is_club_member = True

    # A coupon (the business's own or a birthday one — app/services/coupons.py): the percent comes off the price,
    # or — a split payment's first part — the screen already took it off the full price (coupon_base_cents)
    hit = None
    amount_cents = int(data.amount_cents)
    coupon_code = getattr(data, "coupon_code", None)
    coupon_base = getattr(data, "coupon_base_cents", None)
    if coupon_code or held_coupon is not None:
        from app.services import coupons
        coupon_base = int(coupon_base) if coupon_base is not None else amount_cents
        if held_coupon is not None:
            hit = held_coupon
        else:
            hit = coupons.find(db, studio_id, coupon_code, data.client_id)      # ValueError (Hebrew) when it does not work
            coupons.check_minimum(hit, coupon_base)                              # a coupon with a lowest price (2026-12-01)
        if getattr(data, "coupon_base_cents", None) is None:
            amount_cents = max(0, amount_cents - coupons.discount_of(hit, coupon_base))

    # Reduce cash amount by points redeemed (staff enters total price; points cover part of it)
    if data.points_redeemed > 0:
        amount_cents = max(0, amount_cents - data.points_redeemed * 100)

    obj = Payment(
        studio_id=studio_id,
        appointment_id=data.appointment_id,
        client_id=data.client_id,
        amount_cents=amount_cents,
        currency=data.currency.upper(),
        type=data.type,
        status=data.status,
        method=data.method,
        external_ref=data.external_ref,
        notes=data.notes,
    )
    db.add(obj)
    if hit is not None:
        db.flush()
        coupons.redeem(db, studio_id, hit, before_cents=coupon_base, client_id=data.client_id, payment=obj,
                       recheck=held_coupon is None)
    db.commit()
    db.refresh(obj)

    # Secondary record representing the payment via points (for balancing the appointment bill, not hitting cash reports)
    if data.points_redeemed > 0:
        from app.models.client_points_ledger import ClientPointsLedger
        # Deduct points ledger
        db.add(ClientPointsLedger(
            studio_id=studio_id,
            client_id=client.id,
            appointment_id=appt.id,
            payment_id=obj.id,
            delta_points=-data.points_redeemed,
            reason=f"Points redeemed for payment on appointment {appt.id}"
        ))
        # Points payment record (1 point = 1 ILS)
        points_val_cents = data.points_redeemed * 100
        points_payment = Payment(
            studio_id=studio_id,
            appointment_id=data.appointment_id,
            client_id=data.client_id,
            amount_cents=points_val_cents,
            currency=data.currency.upper(),
            type="payment",
            status="paid",
            method="other",
            notes=f"[מערכת] הלקוח מימש {data.points_redeemed} ש״ח באמצעות נקודות מועדון",
        )
        db.add(points_payment)
        db.commit()

        # Big redemption → festive shareable card + club-join invite (best-effort)
        try:
            from app.crud.automation import maybe_enqueue_points_celebration
            maybe_enqueue_points_celebration(db, studio_id, client, points_val_cents)
        except Exception:
            import logging as _log
            _log.getLogger(__name__).exception("points celebration failed for payment %s", obj.id)

    # Award Cashback if the payment is "paid" and represents positive revenue
    points_earned = 0
    if obj.status == "paid" and obj.type in ("payment", "deposit") and not getattr(data, "no_points", False):
        from app.services.club import cashback_percent
        percent = cashback_percent(db, studio_id, client)
        if percent > 0:
            points_earned = award_points(db, studio_id, client, obj, percent, appointment_id=appt.id)
            if points_earned > 0:
                db.commit()

    # Auto-mark appointment as done when final payment received
    if obj.status == "paid" and obj.type == "payment" and appt.status == "scheduled":
        appt.status = "done"
        db.commit()

    # Club invitation for non-members — fires after payment (main trigger)
    if obj.status == "paid" and obj.type == "payment":
        try:
            from app.crud.automation import maybe_enqueue_club_invite
            maybe_enqueue_club_invite(db, studio_id, client, appointment_id=appt.id)
        except Exception:
            import logging as _l
            _l.getLogger(__name__).exception("club invite error after payment %s", obj.id)
        try:
            from app.services import app_invite
            app_invite.maybe_enqueue(db, studio_id, client, appointment_id=appt.id)
        except Exception:
            import logging as _l
            _l.getLogger(__name__).exception("app invitation error after payment %s", obj.id)

    # Send thank-you message after final payment (always — not just when content configured)
    if obj.status == "paid" and obj.type == "payment" and client.phone:
        try:
            from app.crud.automation import enqueue_post_payment_message
            enqueue_post_payment_message(db, appt, obj.amount_cents, points_earned=points_earned)
        except Exception:
            import logging as _log
            _log.getLogger(__name__).exception("Failed to enqueue post-payment message for appointment %s", appt.id)

    # Attribution revenue tracking — best effort, non-blocking
    if obj.status == "paid" and obj.type in ("payment", "deposit") and obj.amount_cents > 0:
        try:
            from app.services.lead_attribution_service import record_revenue
            lead = None
            if client.phone:
                clean = client.phone.replace("+", "").replace(" ", "").replace("-", "")
                lead = db.scalar(
                    select(Lead).where(
                        Lead.studio_id == studio_id,
                        Lead.phone.in_([client.phone, f"+{clean}", clean]),
                        Lead.status == "booked",
                    )
                )
            if lead and record_revenue(db, lead.id, obj.amount_cents):
                db.commit()
        except Exception:
            pass

    # Record product sales if any
    if hasattr(data, 'product_items') and data.product_items:
        from app.models.product import Product
        from app.models.product_sale import ProductSale

        for item in data.product_items:
            product = db.get(Product, item.product_id)
            if not product or product.studio_id != studio_id:
                continue
            
            # Record sale
            unit_price_cents = item.price_cents if item.price_cents is not None else int(product.price * 100)
            total_item_price_cents = unit_price_cents * item.quantity
            
            sale = ProductSale(
                studio_id=studio_id,
                product_id=product.id,
                payment_id=obj.id,
                user_id=appt.artist_id, # Assuming the artist of the appointment gets the credit
                quantity=item.quantity,
                unit_price_cents=unit_price_cents,
                total_price_cents=total_item_price_cents
            )
            db.add(sale)
            
            # Decrement stock
            product.stock_quantity = (product.stock_quantity or 0) - item.quantity
        
        db.commit()

    # Auto-create invoice/receipt for paid transactions (best-effort, non-blocking)
    send_receipt = getattr(data, "send_receipt", True)
    if obj.status == "paid" and obj.type in ("payment", "deposit"):
        try:
            _auto_create_invoice(db, studio_id, obj, appt, client, send_receipt=send_receipt)
        except Exception:
            import logging as _log
            _log.getLogger(__name__).exception("[auto-invoice] FAILED for payment %s (type=%s amount=%s)", obj.id, obj.type, obj.amount_cents)

    return obj


def record_refund(db: Session, payment: Payment, amount_cents: int, method: str | None = None) -> Payment:
    """The money given back on `payment` (a credit note on its receipt): a refund tied to what was paid for, so the
    income nets out — לוח בקרה, ויקי, the client's balance. Every credit note on a payment records it, from the payments
    page and from the documents page alike (2026-10-26: the documents page issued the credit note only, and the money
    stayed counted as income). Not committed."""
    refund = Payment(
        studio_id=payment.studio_id,
        appointment_id=payment.appointment_id,
        membership_id=payment.membership_id,
        class_booking_id=payment.class_booking_id,
        course_enrollment_id=payment.course_enrollment_id,
        room_rental_id=payment.room_rental_id,
        rental_package_id=payment.rental_package_id,
        client_id=payment.client_id,
        amount_cents=abs(amount_cents),
        currency=payment.currency,
        type="refund",
        status="paid",
        method=method or payment.method,
        notes=f"[זיכוי אוטומטי] עבור תשלום {str(payment.id)[:8]}",
    )
    db.add(refund)
    return refund


def _auto_create_invoice(db: Session, studio_id: UUID, payment: Payment, appt, client, *, send_receipt: bool = True) -> str:
    """Create an invoice/receipt automatically when a payment is recorded."""
    import uuid as _uuid
    from sqlalchemy import text

    # Get invoice settings
    settings_row = db.execute(
        text("SELECT * FROM invoice_settings WHERE studio_id = :sid"),
        {"sid": str(studio_id)},
    ).fetchone()
    settings = dict(settings_row._mapping) if settings_row else {}
    biz_type = settings.get("business_type", "osek_patur")

    studio_row = db.execute(
        text("SELECT name, logo_url FROM studios WHERE id = :sid"),
        {"sid": str(studio_id)},
    ).fetchone()
    studio_name = studio_row[0] if studio_row else ""
    studio_logo = studio_row[1] if studio_row else None

    # osek_patur → receipt; murshe/chevra_baam → invoice_tax_receipt
    doc_type = "receipt" if biz_type == "osek_patur" else "invoice_tax_receipt"

    # Atomic serial number
    result = db.execute(
        text("""
            INSERT INTO invoice_series (studio_id, doc_type, next_number)
            VALUES (:sid, :dt, 1001)
            ON CONFLICT (studio_id, doc_type)
            DO UPDATE SET next_number = invoice_series.next_number + 1
            RETURNING next_number - 1
        """),
        {"sid": str(studio_id), "dt": doc_type},
    ).fetchone()
    db.commit()
    doc_number = result[0]

    # VAT calculation: payment amount is treated as total (VAT-inclusive for murshe)
    from app.services import vat
    vat_rate = vat.rate_of(settings)            # 0 — a business in Eilat
    if biz_type == "osek_patur":
        subtotal_cents = payment.amount_cents
        vat_amount_cents = 0
        total_cents = payment.amount_cents
    else:
        # Price is VAT-inclusive → extract net
        subtotal_cents = int(round(payment.amount_cents / (1 + vat_rate / 100)))
        vat_amount_cents = payment.amount_cents - subtotal_cents
        total_cents = payment.amount_cents

    invoice_id = str(_uuid.uuid4())
    description = getattr(appt, "title", None) or "שירות"

    appt_id = str(getattr(appt, "id", None) or "") or None

    db.execute(
        text("""
            INSERT INTO invoices (
                id, studio_id, doc_type, doc_number, status,
                client_id, client_name, client_phone,
                business_name, business_type, business_number,
                business_address, business_city, business_phone, business_email, business_logo_url,
                subtotal_cents, vat_rate, vat_amount_cents, total_cents, tip_cents,
                payment_method, source, source_id, appointment_id,
                issued_by_id, issued_at
            ) VALUES (
                :id, :sid, :dt, :dn, 'issued',
                :cid, :cname, :cphone,
                :bname, :btype, :bnum,
                :baddr, :bcity, :bphone, :bemail, :blogo,
                :sub, :vr, :vat, :total, 0,
                :method, 'payment', :src_id, :appt_id,
                NULL, NOW()
            )
        """),
        {
            "id": invoice_id, "sid": str(studio_id), "dt": doc_type, "dn": doc_number,
            "cid": str(client.id) if client else None,
            "cname": client.full_name if client else "אנונימי",
            "cphone": client.phone if client else None,
            "bname": settings.get("business_name") or studio_name,
            "btype": biz_type,
            "bnum": settings.get("business_number"),
            "baddr": settings.get("business_address"),
            "bcity": settings.get("business_city"),
            "bphone": settings.get("business_phone"),
            "bemail": settings.get("business_email"),
            "blogo": settings.get("logo_url") or studio_logo,
            "sub": subtotal_cents, "vr": vat_rate, "vat": vat_amount_cents, "total": total_cents,
            "method": payment.method,
            "src_id": str(payment.id),
            "appt_id": appt_id,
        },
    )

    db.execute(
        text("""
            INSERT INTO invoice_items
                (id, invoice_id, description, quantity, unit_price_cents, total_price_cents, sort_order)
            VALUES (:id, :inv, :desc, 1, :up, :tp, 0)
        """),
        {
            "id": str(_uuid.uuid4()), "inv": invoice_id,
            "desc": description,
            "up": subtotal_cents, "tp": subtotal_cents,
        },
    )
    db.commit()

    # Send receipt link to client via WhatsApp (only if studio explicitly requested it)
    if send_receipt:
        _enqueue_receipt_link(db, studio_id, invoice_id, appt, client)

    return invoice_id


def _enqueue_receipt_link(db, studio_id, invoice_id: str, appt, client) -> None:
    """Enqueue a WhatsApp message with the public receipt link after invoice creation."""
    import os as _os
    from app.models.message_job import MessageJob
    from sqlalchemy import select as _sel
    from datetime import datetime, timezone

    if not client or not getattr(client, "phone", None):
        return

    # Dedup — only one receipt link per invoice
    already = db.scalar(
        _sel(MessageJob).where(
            MessageJob.reminder_type == "receipt_link",
            MessageJob.body.like(f"%{invoice_id}%"),
        )
    )
    if already:
        return

    frontend_url = _os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app").rstrip("/")
    receipt_url = f"{frontend_url}/receipt/{invoice_id}"
    title = getattr(appt, "title", None) or "שירות"

    from app.models.message_job import MessageJob
    from app.models.studio_settings import StudioSettings as _RLSettings
    now = datetime.now(timezone.utc)

    _rl_settings = db.get(_RLSettings, studio_id)
    from app.services.service_switches import message_on
    if not message_on(_rl_settings, "receipt_link"):
        return
    custom_tpl = getattr(_rl_settings, "receipt_link_wa_template", None) if _rl_settings else None

    if client.phone:
        if custom_tpl:
            from app.crud.automation import format_template
            receipt_wa_body = format_template(custom_tpl, {
                "client_name": client.full_name or "",
                "service_name": title,
                "appointment_title": title,
                "receipt_link": receipt_url,
            })
        else:
            receipt_wa_body = f"🧾 הקבלה שלך עבור {title}:\n{receipt_url}"
        db.add(MessageJob(
            studio_id=studio_id,
            client_id=client.id,
            appointment_id=getattr(appt, "id", None),
            channel="whatsapp",
            to_phone=client.phone,
            body=receipt_wa_body,
            scheduled_at=now,
            status="pending",
            reminder_type="receipt_link",
        ))

    if getattr(client, "email", None):
        from app.services.email_center import studio_email_allowed as _email_ok
        if not _email_ok(db, studio_id, "email_receipt_enabled"):
            db.commit()
            return
        from app.utils.email_templates import _email_base
        email_html = (
            f"<p>שלום <strong>{client.full_name or ''}</strong>,</p>"
            f"<p>תודה על התשלום! 🙏<br>הקבלה שלך עבור <strong>{title}</strong> מוכנה.</p>"
            f"<p style='margin:24px 0;'>"
            f"<a href='{receipt_url}' style='display:inline-block;background:#1a1a2e;color:white;padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:15px;'>🧾 צפה בקבלה</a>"
            f"</p>"
            f"<p style='color:#94a3b8;font-size:12px;'>הקישור פעיל תמיד — ניתן לשמור או להדפיס בכל עת.</p>"
        )
        db.add(MessageJob(
            studio_id=studio_id,
            client_id=client.id,
            appointment_id=getattr(appt, "id", None),
            channel="email",
            to_phone=client.email,
            subject=f"🧾 הקבלה שלך עבור {title}",
            body=_email_base("הקבלה שלך מוכנה 🧾", email_html),
            scheduled_at=now,
            status="pending",
            reminder_type="receipt_link_email",
        ))

    db.commit()


def list_payments(db: Session, studio_id: UUID, appointment_id: UUID | None = None, client_id: UUID | None = None) -> list[Payment]:
    stmt = select(Payment).where(Payment.studio_id == studio_id)
    if appointment_id:
        stmt = stmt.where(Payment.appointment_id == appointment_id)
    if client_id:
        stmt = stmt.where(Payment.client_id == client_id)
    stmt = stmt.order_by(Payment.created_at.desc())
    return list(db.scalars(stmt).all())

def appointment_balance(db: Session, studio_id: UUID, appointment_id: UUID):
    # ensure appointment exists & belongs to studio
    appt = db.scalar(select(Appointment).where(Appointment.id == appointment_id, Appointment.studio_id == studio_id))
    if appt is None:
        return None

    paid = db.scalar(
        select(func.coalesce(func.sum(Payment.amount_cents), 0))
        .where(
            Payment.studio_id == studio_id,
            Payment.appointment_id == appointment_id,
            Payment.status == "paid",
            Payment.type.in_(["deposit", "payment"]),
        )
    )
    refund = db.scalar(
        select(func.coalesce(func.sum(Payment.amount_cents), 0))
        .where(
            Payment.studio_id == studio_id,
            Payment.appointment_id == appointment_id,
            Payment.status == "paid",
            Payment.type == "refund",
        )
    )

    paid = int(paid or 0)
    refund = int(refund or 0)
    return {
        "appointment_id": appointment_id,
        "currency": "ILS",
        "total_paid_cents": paid,
        "total_refund_cents": refund,
        "net_paid_cents": paid - refund,
    }
def delete_all_client_payments(db: Session, studio_id: UUID, client_id: UUID) -> int:
    from app.models.client_points_ledger import ClientPointsLedger
    payments = list(db.scalars(
        select(Payment).where(Payment.studio_id == studio_id, Payment.client_id == client_id)
    ).all())
    count = 0
    for p in payments:
        # revert cashback ledger entries for each payment
        ledger_entries = list(db.scalars(
            select(ClientPointsLedger).where(
                ClientPointsLedger.studio_id == studio_id,
                ClientPointsLedger.client_id == client_id,
                ClientPointsLedger.reason.ilike(f"%Cashback for payment {p.id}%")
            )
        ).all())
        for entry in ledger_entries:
            db.delete(entry)
        db.delete(p)
        count += 1
    # reset client loyalty points to 0
    client = db.scalar(select(Client).where(Client.id == client_id, Client.studio_id == studio_id))
    if client:
        client.loyalty_points = 0
    # delete all ledger entries for this client
    all_ledger = list(db.scalars(
        select(ClientPointsLedger).where(
            ClientPointsLedger.studio_id == studio_id,
            ClientPointsLedger.client_id == client_id,
        )
    ).all())
    for entry in all_ledger:
        db.delete(entry)
    db.commit()
    return count


def _cascade_delete_linked_invoices(db: Session, payment_id: UUID) -> None:
    """Delete all invoices (+ credit notes) linked to this payment. invoice_items cascade via FK."""
    from sqlalchemy import text
    pid = str(payment_id)

    to_delete: set[str] = set()

    direct = db.execute(
        text("SELECT id, credited_by_id FROM invoices WHERE source_id = :pid"),
        {"pid": pid},
    ).fetchall()
    for row in direct:
        to_delete.add(str(row[0]))
        if row[1]:
            to_delete.add(str(row[1]))

    for inv_id in list(to_delete):
        credits = db.execute(
            text("SELECT id FROM invoices WHERE credits_invoice_id = :iid"),
            {"iid": inv_id},
        ).fetchall()
        for r in credits:
            to_delete.add(str(r[0]))

    for inv_id in to_delete:
        db.execute(text("DELETE FROM invoices WHERE id = :id"), {"id": inv_id})


def delete_payment(db: Session, studio_id: UUID, payment_id: UUID, with_appointment: bool = False) -> bool:
    from app.models.client_points_ledger import ClientPointsLedger

    obj = db.scalar(select(Payment).where(Payment.id == payment_id, Payment.studio_id == studio_id))
    if not obj:
        return False

    # 1. Find and revert cashback entries — handle two historical formats:
    #    New format: "Cashback for payment {payment_uuid}"
    #    Old format: "cashback X% on payment ₪..." (linked only by appointment_id)
    seen_ids: set = set()
    cashback_entries: list = []

    # New format — by payment UUID in reason
    for e in db.scalars(
        select(ClientPointsLedger).where(
            ClientPointsLedger.studio_id == studio_id,
            ClientPointsLedger.client_id == obj.client_id,
            ClientPointsLedger.reason.ilike(f"%{obj.id}%"),
            ClientPointsLedger.delta_points > 0,
        )
    ).all():
        if e.id not in seen_ids:
            seen_ids.add(e.id)
            cashback_entries.append(e)

    # Old format — any positive cashback entry on this appointment
    if obj.appointment_id:
        for e in db.scalars(
            select(ClientPointsLedger).where(
                ClientPointsLedger.studio_id == studio_id,
                ClientPointsLedger.client_id == obj.client_id,
                ClientPointsLedger.appointment_id == obj.appointment_id,
                ClientPointsLedger.reason.ilike("%cashback%"),
                ClientPointsLedger.delta_points > 0,
            )
        ).all():
            if e.id not in seen_ids:
                seen_ids.add(e.id)
                cashback_entries.append(e)

    client = db.get(Client, obj.client_id)

    if cashback_entries and client:
        total_points_to_revert = sum(e.delta_points for e in cashback_entries)
        client.loyalty_points = max(0, int(client.loyalty_points or 0) - total_points_to_revert)
        for e in cashback_entries:
            db.delete(e)

    # 2. Restore redeemed points — find negative ledger entries for this appointment
    if obj.appointment_id:
        redeemed_entries = list(db.scalars(
            select(ClientPointsLedger).where(
                ClientPointsLedger.studio_id == studio_id,
                ClientPointsLedger.client_id == obj.client_id,
                ClientPointsLedger.appointment_id == obj.appointment_id,
                ClientPointsLedger.reason.ilike("%redeemed%"),
                ClientPointsLedger.delta_points < 0,
            )
        ).all())
        if redeemed_entries and client:
            total_to_restore = sum(abs(e.delta_points) for e in redeemed_entries)
            client.loyalty_points = int(client.loyalty_points or 0) + total_to_restore
            for e in redeemed_entries:
                db.delete(e)

        # Also delete the shadow "points payment" record created during create_payment
        shadow = db.scalar(
            select(Payment).where(
                Payment.studio_id == studio_id,
                Payment.appointment_id == obj.appointment_id,
                Payment.client_id == obj.client_id,
                Payment.notes.ilike("%מימש%"),
                Payment.id != obj.id,
            )
        )
        if shadow:
            db.delete(shadow)

    # 3. Restore birthday coupon if this payment had one applied
    from app.crud.birthday_coupon import restore_coupon
    restore_coupon(db, payment_id)
    from app.services.coupons import forget_payment
    forget_payment(db, payment_id)

    # 4. Cascade-delete linked invoices/credit-notes (invoice_items cascade via FK)
    _cascade_delete_linked_invoices(db, payment_id)

    # 4b. A payment for a class fee: the fee is open again
    if obj.class_booking_id:
        from app.models.memberships import ClassFee
        fee = db.scalar(select(ClassFee).where(ClassFee.booking_id == obj.class_booking_id, ClassFee.status == "paid"))
        if fee:
            fee.status, fee.paid_at = "pending", None

    # 5. Delete the payment itself
    appt_id = obj.appointment_id
    db.delete(obj)

    # 5. Optionally delete the associated appointment
    if with_appointment and appt_id:
        appt = db.scalar(select(Appointment).where(Appointment.id == appt_id, Appointment.studio_id == studio_id))
        if appt:
            # delete remaining payments on this appointment first
            other_payments = list(db.scalars(select(Payment).where(Payment.appointment_id == appt_id)).all())
            for p in other_payments:
                db.delete(p)
            db.delete(appt)

    db.commit()
    return True
