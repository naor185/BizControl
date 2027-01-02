import os
from datetime import datetime, timedelta, timezone
from uuid import UUID
from sqlalchemy.orm import Session
import pytz

from app.models.studio_settings import StudioSettings
from app.models.client import Client
from app.models.appointment import Appointment
from app.models.client_points_ledger import ClientPointsLedger
from app.models.message_job import MessageJob
from app.models.studio import Studio
from app.services.email_center import studio_email_allowed as _email_ok
from app.services.business_types import studio_terms
from app.crud.push import enqueue_push_to_studio_admins, enqueue_push_to_customer_by_phone

# a line that is only this says nothing when it's empty ("🖼️ תיק עבודות: ", "📍 ניווט: ") — left out, as long as
# nothing else on that line is filled in (a worker with no portfolio of their own, _portfolio; the place, not in a
# deposit request — enqueue_confirmation_message)
_LINE_GOES_WHEN_EMPTY = ("portfolio_link", "map_link", "studio_address")


def format_template(template: str, context: dict) -> str:
    """Replaces placeholders like {client_name} with values from context."""
    if not template:
        return ""
    for key in _LINE_GOES_WHEN_EMPTY:
        ph = "{" + key + "}"
        if key in context and not context[key] and ph in template:
            template = "\n".join(l for l in template.split("\n") if ph not in l or l.count("{") > 1)
    for key, value in context.items():
        placeholder = "{" + key + "}"
        template = template.replace(placeholder, str(value or ""))
    return template

def smart_format(template: str, context: dict) -> str:
    """
    Smart template formatting:
    - If template contains {placeholders} → replaces them as usual.
    - If template is plain text (no {}) → appends relevant details automatically.
    """
    if not template:
        return ""
    if "{" not in template:
        # Plain text mode – build details block automatically
        lines = [template.strip(), ""]
        if context.get("client_name"):
            lines.append(f"👤 {context['client_name']}")
        if context.get("appointment_title"):
            lines.append(f"💼 {context['appointment_title']}")
        if context.get("appointment_date") and context.get("appointment_time"):
            lines.append(f"📅 {context['appointment_date']} בשעה {context['appointment_time']}")
        elif context.get("appointment_date"):
            lines.append(f"📅 {context['appointment_date']}")
        has_dep = context.get("deposit_amount") and float(context.get("deposit_amount", 0)) > 0
        if has_dep:
            lines.append(f"💳 מקדמה: {context['deposit_amount']} ₪")
        if has_dep and context.get("payment_link"):
            lines.append(f"🔗 {context['payment_link']}")
        if context.get("studio_address"):
            lines.append(f"📍 {context['studio_address']}")
        if context.get("map_link"):
            lines.append(f"🗺️ ניווט: {context['map_link']}")
        if context.get("payment_amount"):
            lines.append(f"💰 סכום ששולם: {context['payment_amount']} ₪")
        if context.get("points_total"):
            lines.append(f"⭐ יתרת נקודות: {context['points_total']}")
        return "\n".join(lines).strip()
    return format_template(template, context)


def _site() -> str:
    return os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app")


def pay_link(appt: Appointment) -> str:
    """The appointment's payment page — the business's ways to pay, and "שילמתי" with a picture of the payment, which
    tells the business at once (services/deposit_report). A reply on WhatsApp may reach nobody: most businesses send
    through the platform's number (the owner, 2026-10-15)."""
    return f"{_site()}/pay/{appt.id}"


def _portfolio(db: Session | None, settings: StudioSettings, appt: Appointment) -> str:
    """The portfolio sent about an appointment — the one of whoever gives it (the owner, 2026-12-14: "an appointment
    with another worker sends MY portfolio"). Their own link if they gave one; the owner's appointments without one —
    the business's link from the settings, as always; another worker without one — none, never someone else's."""
    from app.models.user import User
    worker = db.get(User, appt.artist_id) if db is not None and appt.artist_id else None
    if worker is not None and worker.studio_id == appt.studio_id:
        if (worker.portfolio_link or "").strip():
            return worker.portfolio_link.strip()
        if worker.role != "owner":
            return ""
    return settings.studio_portfolio_link or ""


def _build_context(settings: StudioSettings, client: Client, appt: Appointment, artist_name: str = "", db: Session | None = None) -> dict:
    deposit_amount = appt.deposit_amount_cents / 100 if appt.deposit_amount_cents else 0
    bank_details = ""
    if settings.bank_name or settings.bank_branch or settings.bank_account:
        bank_details = f"{settings.bank_name or ''} | סניף {settings.bank_branch or ''} | חשבון {settings.bank_account or ''}"
    return {
        "client_name": client.full_name or "",
        "appointment_title": appt.title or "",
        "appointment_date": appt.starts_at.astimezone(pytz.timezone(settings.timezone or "Asia/Jerusalem")).strftime("%d/%m/%Y"),
        "appointment_time": appt.starts_at.astimezone(pytz.timezone(settings.timezone or "Asia/Jerusalem")).strftime("%H:%M"),
        "payment_link": pay_link(appt),
        "deposit_amount": f"{deposit_amount:.0f}" if deposit_amount == int(deposit_amount) else f"{deposit_amount:.2f}",
        "artist_name": artist_name,
        # the business's word for the one giving the service (אמן/ית, מניקוריסטית, מטפל/ת…) — {staff_title}
        "staff_title": studio_terms(db, appt.studio_id)["staff"] if db is not None else "נותן/ת השירות",
        "studio_address": settings.studio_address or "",
        "map_link": settings.studio_map_link or "",
        "portfolio_link": _portfolio(db, settings, appt),
        "bit_link": settings.bit_link or "",
        "paybox_link": settings.paybox_link or "",
        "bank_details": bank_details,
        "cancellation_free_days": str(settings.cancellation_free_days or 7),
        "deposit_lock_days": str(settings.deposit_lock_days or 7),
        "loyalty_points": str(client.loyalty_points or 0),
        "join_link": f"{_site()}/join/{appt.studio_id}",
        "contact_phone": "",
    }


def enqueue_confirmation_message(db: Session, appt: Appointment, artist_name: str = "") -> None:
    """Queue confirmation or deposit-request message for a NEW appointment."""
    settings = db.get(StudioSettings, appt.studio_id)
    client = db.get(Client, appt.client_id)
    if not settings or not client:
        return

    context = _build_context(settings, client, appt, artist_name, db)
    now = datetime.now(timezone.utc)
    has_deposit = bool(appt.deposit_amount_cents and appt.deposit_amount_cents > 0)
    from app.services.service_switches import message_on
    if not message_on(settings, "deposit_request" if has_deposit else "confirm"):
        return

    # Strip payment placeholders when no deposit so templates don't leak Bit/Paybox links
    if not has_deposit:
        context["bit_link"] = ""
        context["paybox_link"] = ""
        context["payment_link"] = ""
        context["deposit_amount"] = ""
    else:
        # a deposit request is only about the deposit — the place (address, navigation) and the portfolio come in the
        # message that approves the appointment once it's paid (enqueue_deposit_approved_message). The owner,
        # 2026-12-14: "why does the deposit request come with navigation? that belongs in the approval after it".
        # Also in the business's own text: those lines are left out (format_template).
        context["studio_address"] = ""
        context["map_link"] = ""
        context["portfolio_link"] = ""

    # --- WhatsApp ---
    if client.phone:
        if has_deposit and settings.deposit_request_wa_template:
            wa_body = smart_format(settings.deposit_request_wa_template, context)
        elif settings.confirm_wa_template:
            wa_body = smart_format(settings.confirm_wa_template, context)
        else:
            lines = [
                f"היי {client.full_name} 👋",
                f"התור שלך ל{appt.title} נקבע בהצלחה ✅",
                "",
                f"📅 {context['appointment_date']} בשעה {context['appointment_time']}",
            ]
            if context.get("artist_name"):
                lines.append(f"👤 {context['artist_name']}")
            # the place — on an appointment without a deposit (a deposit request leaves it for the approval)
            if context.get("studio_address"):
                lines += ["", f"📍 {context['studio_address']}"]
            if context.get("map_link"):
                lines.append(f"🗺️ {context['map_link']}")
            if context.get("portfolio_link"):
                lines.append(f"🖼️ תיק עבודות: {context['portfolio_link']}")
            if has_deposit and context.get("payment_link"):
                lines += [
                    "",
                    f"💳 לאישור התור נדרשת מקדמה של ₪{context.get('deposit_amount', '')}",
                    f"לתשלום: {context['payment_link']}",
                    "אחרי התשלום לחצו שם על \"שילמתי\" וצרפו צילום של התשלום — ונאשר את התור ✅",
                ]
            # the free-cancellation days are about the deposit — with none (a consultation), there's no cost to
            # cancel and nothing to say (the owner, 2026-10-26)
            cancellation_days = context.get("cancellation_free_days")
            if has_deposit and cancellation_days:
                lines += ["", f"ביטול ללא עלות עד {cancellation_days} ימים לפני התור."]
            lines += ["", "מחכים לך! 🙏"]
            wa_body = "\n".join(lines)
        # (the map line used to be moved above the payment link here, for WhatsApp's preview — a deposit request has
        # no map any more, and a message without a deposit no payment link)

        db.add(MessageJob(
            studio_id=appt.studio_id, client_id=client.id, appointment_id=appt.id,
            channel="whatsapp", wa_kind="deposit_request" if has_deposit else "appt_confirmed", to_phone=client.phone, body=wa_body,
            scheduled_at=now, status="pending",
        ))

    # --- Email ---
    # Unlike WhatsApp above (which always has a default when the studio
    # never configured confirm_wa_template) this had no fallback at all —
    # a studio that never set confirm_email_template got a WhatsApp
    # confirmation on every new booking but silently zero email, with
    # nothing telling them a channel was missing. enqueue_reschedule_message
    # already has exactly this default-template pattern for its own email;
    # mirrored here.
    email_template = settings.confirm_email_template
    if not email_template:
        deposit_block = ""
        if has_deposit and context.get("payment_link"):
            deposit_block = f"""
            <p style="background:#fef3c7;border-radius:8px;padding:12px 16px;">
                💳 לאישור התור נדרשת מקדמה של ₪{context.get('deposit_amount', '')}<br>
                <a href="{context['payment_link']}">לתשלום לחצו כאן</a> — אחרי התשלום לחצו שם על "שילמתי" וצרפו צילום של התשלום, ונאשר את התור.
            </p>
            """
        address_block = f"<p>📍 {context['studio_address']}</p>" if context.get("studio_address") else ""
        map_block = f'<p><a href="{context["map_link"]}">🗺️ הגעה בוויז/גוגל מפות</a></p>' if context.get("map_link") else ""
        email_template = f"""
        <div dir="rtl" style="font-family: Arial, sans-serif; padding: 20px;">
            <h2 style="color: #333;">התור שלך נקבע בהצלחה ✅</h2>
            <p>שלום {{client_name}},</p>
            <p>התור שלך ל-<strong>{{appointment_title}}</strong> נקבע.</p>
            <p><strong>תאריך:</strong> {{appointment_date}}</p>
            <p><strong>שעה:</strong> {{appointment_time}}</p>
            {address_block}
            {map_block}
            {deposit_block}
            <p>נשמח לראותך! 🙏</p>
            <hr style="border: none; border-top: 1px solid #eaeaea; margin: 20px 0;" />
            <p style="font-size: 12px; color: #888;">הודעה זו נשלחה אוטומטית ממערכת BizControl.</p>
        </div>
        """
    if client.email and _email_ok(db, appt.studio_id, "email_confirmation_enabled"):
        email_body = smart_format(email_template, context)
        db.add(MessageJob(
            studio_id=appt.studio_id, client_id=client.id, appointment_id=appt.id,
            channel="email", to_phone=client.email, subject="✅ אישור תור",
            body=email_body, scheduled_at=now, status="pending",
        ))

    db.commit()

    enqueue_push_to_studio_admins(
        db, appt.studio_id,
        title="תור חדש נקבע",
        body=f"{context['client_name']} — {appt.title}, {context['appointment_date']} {context['appointment_time']}",
        deep_link=f"/calendar?appointment_id={appt.id}",
        reminder_type="new_appointment",
        # the worker whose appointment it is — unless they set it themselves
        worker_id=appt.artist_id if appt.artist_id != appt.created_by_id else None,
    )

    studio = db.get(Studio, appt.studio_id)
    from app.services.bizfind_payments import queue_deposit_push
    # The ordinary confirmation channels stay as they are; an outstanding deposit gets a targeted app notification.
    if has_deposit:
        try:
            if queue_deposit_push(db, appt, client):
                return
        except Exception:
            db.rollback()
            import logging
            logging.getLogger(__name__).exception("BizFind deposit push could not be enqueued")
    enqueue_push_to_customer_by_phone(
        db, appt.studio_id, client.phone,
        title="התור שלך נקבע ✅",
        body=f"{appt.title} · {context['appointment_date']} בשעה {context['appointment_time']}" + (f" · {studio.name}" if studio else ""),
        deep_link=f"/me/business/{studio.slug}" if studio else "/me",
        reminder_type="new_appointment",
    )


def enqueue_deposit_approved_message(db: Session, appt: Appointment, artist_name: str = "") -> None:
    """Send full details message after studio owner approves the deposit."""
    settings = db.get(StudioSettings, appt.studio_id)
    client = db.get(Client, appt.client_id)
    from app.services.service_switches import message_on
    if not settings or not client or not message_on(settings, "deposit_approved"):
        return

    context = _build_context(settings, client, appt, artist_name, db)
    now = datetime.now(timezone.utc)

    wa_template = settings.deposit_approved_wa_template
    if not wa_template:
        wa_template = (
            "✅ {client_name}, המקדמה אושרה!\n\n"
            "📅 {appointment_date} בשעה {appointment_time}\n"
            "👤 {artist_name}\n"
            "📍 {studio_address}\n"
            "🗺️ ניווט: {map_link}\n"
            "🖼️ תיק עבודות: {portfolio_link}\n\n"
            "מדיניות ביטולים: ביטול עד {cancellation_free_days} ימים לפני — החזר מלא. "
            "פחות מ-{cancellation_free_days} ימים — ללא החזר. "
            "שינוי תור עד {deposit_lock_days} ימים לפני בלבד.\n\nמחכים לך! 🙏"
        )

    if client.phone:
        db.add(MessageJob(
            studio_id=appt.studio_id, client_id=client.id, appointment_id=appt.id,
            channel="whatsapp", wa_kind="deposit_approved", to_phone=client.phone,
            body=smart_format(wa_template, context),
            scheduled_at=now, status="pending",
        ))

    # Email branch
    if client.email and _email_ok(db, appt.studio_id, "email_deposit_approved_enabled"):
        from app.utils.email_templates import _email_base, text_as_email_html
        email_body = None
        if settings.deposit_approved_wa_template:
            # the studio's WhatsApp text, filled in and laid out for e-mail — it used to go out raw, every
            # {client_name}/{appointment_date}… unfilled
            email_body = text_as_email_html(smart_format(settings.deposit_approved_wa_template, context))
        if not email_body:
            _map_html = ('<p><a href="' + context["map_link"] + '" style="color:#3b82f6;">🗺️ ניווט למיקום</a></p>') if context.get("map_link") else ""
            email_body = (
                f"<p>שלום <strong>{context['client_name']}</strong>,</p>"
                f"<p>✅ המקדמה שלך אושרה! אנו מחכים לראותך.</p>"
                f"<table style='border-collapse:collapse;margin:16px 0;font-size:14px;'>"
                f"<tr><td style='padding:6px 12px 6px 0;color:#64748b;'>📅 תאריך:</td><td style='font-weight:bold;'>{context['appointment_date']} בשעה {context['appointment_time']}</td></tr>"
                f"<tr><td style='padding:6px 12px 6px 0;color:#64748b;'>👥 {studio_terms(db, appt.studio_id)['staff']}:</td><td style='font-weight:bold;'>{context['artist_name']}</td></tr>"
                f"<tr><td style='padding:6px 12px 6px 0;color:#64748b;'>📍 כתובת:</td><td style='font-weight:bold;'>{context['studio_address']}</td></tr>"
                f"</table>"
                f"{_map_html}"
                f"<p style='color:#64748b;font-size:13px;'>מדיניות ביטולים: ביטול עד {context['cancellation_free_days']} ימים לפני — החזר מלא.</p>"
            )
        db.add(MessageJob(
            studio_id=appt.studio_id, client_id=client.id, appointment_id=appt.id,
            channel="email", to_phone=client.email,
            subject="✅ המקדמה אושרה — פרטי התור שלך",
            body=_email_base("המקדמה אושרה! ✅", email_body),
            scheduled_at=now, status="pending",
        ))

    db.commit()

def enqueue_reschedule_message(db: Session, appt: Appointment) -> None:
    """
    Queue immediate reschedule message for an existing appointment.
    """
    settings = db.get(StudioSettings, appt.studio_id)
    client = db.get(Client, appt.client_id)
    from app.services.service_switches import message_on
    if not settings or not client or not message_on(settings, "reschedule"):
        return

    tz = pytz.timezone(settings.timezone or "Asia/Jerusalem")
    local_dt = appt.starts_at.astimezone(tz)
    _DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
    day_name = _DAY_NAMES[local_dt.weekday() % 7] if local_dt.weekday() != 6 else "שבת"
    # Python weekday: 0=Mon..6=Sun, Israeli week starts Sunday
    _HE_DAYS = {0: "שני", 1: "שלישי", 2: "רביעי", 3: "חמישי", 4: "שישי", 5: "שבת", 6: "ראשון"}
    day_name = _HE_DAYS.get(local_dt.weekday(), "")

    context = {
        "client_name": client.full_name,
        "appointment_title": appt.title,
        "appointment_date": local_dt.strftime("%d/%m/%Y"),
        "appointment_time": local_dt.strftime("%H:%M"),
        "appointment_day": day_name,
    }

    now = datetime.now(timezone.utc)

    # WhatsApp Reschedule
    wa_template = settings.reschedule_wa_template
    if not wa_template:
        wa_template = (
            "🔄 עדכון תור\n\n"
            "היי {client_name}! 👋\n\n"
            "התור שלך ל *{appointment_title}* עודכן למועד חדש:\n"
            "📅 יום {appointment_day}, {appointment_date}\n"
            "🕐 שעה {appointment_time}\n\n"
            "אם יש שאלות — אנחנו כאן 😊\n"
            "מחכים לראותך! 🙏"
        )

    if client.phone:
        body = smart_format(wa_template, context)
        db.add(MessageJob(
            studio_id=appt.studio_id,
            client_id=client.id,
            appointment_id=appt.id,
            channel="whatsapp", wa_kind="appt_moved",
            to_phone=client.phone,
            body=body,
            scheduled_at=now,
            status="pending",
        ))

    # Email Reschedule
    email_template = settings.reschedule_email_template
    if not email_template:
        email_template = """
        <div dir="rtl" style="font-family: Arial, sans-serif; padding: 20px;">
            <h2 style="color: #333;">עדכון מועד תור 🔄</h2>
            <p>שלום {client_name},</p>
            <p>התור שלך ל-<strong>{appointment_title}</strong> עודכן למועד חדש.</p>
            <p><strong>תאריך חדש:</strong> {appointment_date}</p>
            <p><strong>שעה חדשה:</strong> {appointment_time}</p>
            <p>נשמח לראותך!</p>
            <hr style="border: none; border-top: 1px solid #eaeaea; margin: 20px 0;" />
            <p style="font-size: 12px; color: #888;">הודעה זו נשלחה אוטומטית ממערכת BizControl.</p>
        </div>
        """

    if client.email \
            and _email_ok(db, appt.studio_id, "email_reschedule_enabled"):
        body = smart_format(email_template, context)
        db.add(MessageJob(
            studio_id=appt.studio_id,
            client_id=client.id,
            appointment_id=appt.id,
            channel="email",
            to_phone=client.email,
            subject="🔄 עדכון מועד התור שלך",
            body=body,
            scheduled_at=now,
            status="pending",
        ))

    db.commit()

    studio = db.get(Studio, appt.studio_id)
    enqueue_push_to_customer_by_phone(
        db, appt.studio_id, client.phone,
        title="התור שלך עודכן 🔄",
        body=f"{appt.title} · יום {day_name}, {context['appointment_date']} בשעה {context['appointment_time']}" + (f" · {studio.name}" if studio else ""),
        deep_link=f"/me/business/{studio.slug}" if studio else "/me",
        reminder_type="reschedule",
    )

def enqueue_cancel_message(db: Session, appt: Appointment) -> None:
    """Send a WhatsApp/Email cancellation notice to the client."""
    settings = db.get(StudioSettings, appt.studio_id)
    client = db.get(Client, appt.client_id)
    from app.services.service_switches import message_on
    if not settings or not client or not message_on(settings, "cancel"):
        return

    context = {
        "client_name": client.full_name,
        "appointment_title": appt.title,
        "appointment_date": appt.starts_at.astimezone(pytz.timezone(settings.timezone or "Asia/Jerusalem")).strftime("%d/%m/%Y"),
        "appointment_time": appt.starts_at.astimezone(pytz.timezone(settings.timezone or "Asia/Jerusalem")).strftime("%H:%M"),
    }

    now = datetime.now(timezone.utc)

    # WhatsApp
    wa_template = settings.cancel_wa_template or "מצטערים, התור שלך בוטל. נשמח לקבוע תור חדש בהקדם!"
    if client.phone:   # a service message — goes out whatever the marketing consent
        body = smart_format(wa_template, context)
        db.add(MessageJob(
            studio_id=appt.studio_id,
            client_id=client.id,
            appointment_id=appt.id,
            channel="whatsapp", wa_kind="appt_canceled",
            to_phone=client.phone,
            body=body,
            scheduled_at=now,
            status="pending",
        ))

    # Email
    email_template = settings.cancel_email_template or "מצטערים, התור שלך בוטל. נשמח לקבוע תור חדש בהקדם!"
    if client.email and _email_ok(db, appt.studio_id, "email_cancel_enabled"):
        body = smart_format(email_template, context)
        db.add(MessageJob(
            studio_id=appt.studio_id,
            client_id=client.id,
            appointment_id=appt.id,
            channel="email",
            to_phone=client.email,
            subject="ביטול תור",
            body=body,
            scheduled_at=now,
            status="pending",
        ))

    db.commit()

    is_no_show = appt.status == "no_show"
    enqueue_push_to_studio_admins(
        db, appt.studio_id,
        title="לקוח לא הגיע לתור" if is_no_show else "תור בוטל",
        body=f"{context['client_name']} — {appt.title}, {context['appointment_date']} {context['appointment_time']}",
        deep_link=f"/calendar?appointment_id={appt.id}",
        reminder_type="no_show" if is_no_show else "appointment_cancelled",
        worker_id=None if is_no_show else appt.artist_id,      # their appointment was cancelled
    )

    if not is_no_show:
        studio = db.get(Studio, appt.studio_id)
        enqueue_push_to_customer_by_phone(
            db, appt.studio_id, client.phone,
            title="התור שלך בוטל",
            body=f"{appt.title} · {context['appointment_date']} בשעה {context['appointment_time']}" + (f" · {studio.name}" if studio else ""),
            deep_link=f"/me/business/{studio.slug}" if studio else "/me",
            reminder_type="appointment_cancelled",
        )

def enqueue_post_payment_message(db: Session, appt: Appointment, amount_cents: int, points_earned: int = 0) -> None:
    from sqlalchemy import select as _select
    settings = db.get(StudioSettings, appt.studio_id)
    client = db.get(Client, appt.client_id)
    from app.services.service_switches import message_on
    if not settings or not client or not message_on(settings, "post_payment"):
        return

    # ── Dedup: skip if post-payment thank-you already sent for this appointment ──
    already = db.scalar(
        _select(MessageJob).where(
            MessageJob.appointment_id == appt.id,
            MessageJob.reminder_type.in_(["post_payment", "aftercare"]),
        )
    )
    if already:
        return

    # ── Build review block — Google only ────────────────────
    from app.services.service_switches import aftercare_on
    aftercare_wanted = aftercare_on(settings)          # off: the thank-you goes without care instructions or review
    review_block = ""
    if settings.review_link_google and aftercare_wanted:
        review_block = (
            "\n\n⭐ נשמח לביקורת שלך בגוגל!\n"
            f"{settings.review_link_google.strip()}"
        )

    # ── Aftercare block — substitute {client_name} first ─────
    aftercare_block = ""
    from app.services.business_types import message_default
    _service_care = service_aftercare(appt)         # a piercing's own instructions, not the studio's tattoo text
    _aftercare = _service_care or (settings.aftercare_message or "").strip() \
        or message_default(db, appt.studio_id, "aftercare").strip()
    if _aftercare and aftercare_wanted:
        aftercare_text = format_template(_aftercare, {"client_name": client.full_name or ""})
        aftercare_block = f"\n\n{aftercare_text}"

    # ── Points block — only for club members ─────────────────
    points_total = client.loyalty_points or 0
    if client.is_club_member:
        if points_earned > 0:
            points_block = f"\n\n🎁 כחבר/ת מועדון צברת {points_earned} נקודות!\nסה\"כ: {points_total} נקודות."
        else:
            points_block = f"\n\n🎁 סה\"כ נקודות במועדון: {points_total} נקודות."
    else:
        points_block = ""

    tz = pytz.timezone(settings.timezone or "Asia/Jerusalem")
    context = {
        "client_name": client.full_name,
        "appointment_title": appt.title,
        "appointment_date": appt.starts_at.astimezone(tz).strftime("%d/%m/%Y"),
        "appointment_time": appt.starts_at.astimezone(tz).strftime("%H:%M"),
        "payment_amount": "",          # intentionally blank — never show amount to client
        "points_earned": str(points_earned) if client.is_club_member else "",
        "points_total": str(points_total) if client.is_club_member else "",
        "review_block": review_block,
        "aftercare_block": aftercare_block,
        "points_block": points_block,
    }

    now = datetime.now(timezone.utc)

    # ── WhatsApp ──────────────────────────────────────────────
    wa_template = settings.post_payment_wa_template
    if not wa_template:
        wa_template = (
            "היי {client_name}! 😊\n"
            "שמחים שבחרת בנו ❤️"
            "{points_block}"
            "{aftercare_block}"
            "{review_block}"
        )
    if client.phone:
        wa_body = smart_format(wa_template, context)
        # Always append aftercare/review if not already embedded in the template
        if aftercare_block and "{aftercare_block}" not in wa_template:
            wa_body += aftercare_block
        if review_block and "{review_block}" not in wa_template:
            wa_body += review_block
        db.add(MessageJob(
            studio_id=appt.studio_id, client_id=client.id, appointment_id=appt.id,
            channel="whatsapp", to_phone=client.phone,
            body=wa_body,
            scheduled_at=now, status="pending",
            reminder_type="post_payment",
        ))

    # ── Email ─────────────────────────────────────────────────
    email_template = settings.post_payment_email_template
    if not email_template:
        review_html = ""
        if settings.review_link_google and aftercare_wanted:
            review_html = (
                f'<h3 style="color:#333;">⭐ נשמח לביקורת שלך בגוגל!</h3>'
                f'<p><a href="{settings.review_link_google.strip()}" style="color:#111;">'
                f'{settings.review_link_google.strip()}</a></p>'
            )
        from html import escape as _esc_ac
        _email_care = _service_care or settings.aftercare_message
        aftercare_html = f'<h3 style="color:#333;">💊 הוראות טיפול</h3><p style="color:#555;">{_esc_ac(_email_care).replace(chr(10), "<br>")}</p>' if _email_care and aftercare_wanted else ""
        points_html = f'<div style="background:#f0fdf4;border-radius:8px;padding:12px 16px;margin:16px 0;"><strong style="color:#166534;">🎁 צברת {points_earned} נקודות!</strong><br><span style="color:#555;">סה"כ: {points_total} נקודות.</span></div>' if points_earned > 0 else ""
        email_template = f"""<div dir="rtl" style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#111;">
  <div style="background:#111;padding:24px 30px;border-radius:12px 12px 0 0;">
    <span style="color:#fff;font-size:20px;font-weight:bold;">תודה על התשלום! 🙏</span>
  </div>
  <div style="padding:24px 30px;background:#fafafa;">
    <p>היי {{client_name}},</p>
    <p>תודה על הביקור! 🙏</p>
    {points_html}
    {aftercare_html}
    {review_html}
  </div>
  <div style="padding:12px 30px;background:#f3f4f6;text-align:center;font-size:11px;color:#9ca3af;border-radius:0 0 12px 12px;">BizControl</div>
</div>"""
    if client.email \
            and _email_ok(db, appt.studio_id, "email_post_payment_enabled"):
        from html import escape as _esc
        email_context = dict(context)
        email_context["client_name"] = _esc(context["client_name"] or "")
        email_context["appointment_title"] = _esc(context["appointment_title"] or "")
        email_body = smart_format(email_template, email_context)
        # Plain-text custom email templates also need aftercare and review appended
        if "{" not in email_template:
            if aftercare_block:
                email_body += aftercare_block
            if review_block:
                email_body += review_block
        db.add(MessageJob(
            studio_id=appt.studio_id, client_id=client.id, appointment_id=appt.id,
            channel="email", to_phone=client.email,
            subject="תודה על הביקור! 🙏",
            body=email_body,
            scheduled_at=now, status="pending",
            reminder_type="aftercare",
        ))

    db.commit()

def maybe_enqueue_club_invite(db: Session, studio_id, client, appointment_id=None) -> bool:
    """
    שולח הזמנה למועדון ללקוח שאינו חבר — אם הפיצ'ר מופעל בהגדרות.
    מחזיר True אם נוסף ל-queue, False אחרת.
    """
    import os as _os
    from app.models.studio_settings import StudioSettings
    from app.models.studio import Studio

    if not client or not client.phone:
        return False
    from app.services.marketing import may_receive_marketing
    if not may_receive_marketing(client):   # an invitation to the club is marketing
        return False
    if client.is_club_member:
        return False

    settings = db.get(StudioSettings, studio_id)
    if not settings:
        return False

    # בדיקת toggle
    if not getattr(settings, "club_invite_enabled", True):
        return False
    from app.services.club import club_on
    if not club_on(db, studio_id):           # the club is not in the business's plan
        return False

    # dedup — שלחנו פעם אחת בלבד לכל לקוח
    from sqlalchemy import select as _sel
    already = db.scalar(
        _sel(MessageJob).where(
            MessageJob.studio_id == studio_id,
            MessageJob.client_id == client.id,
            MessageJob.reminder_type == "club_invite",
        )
    )
    if already:
        return False

    from app.models.studio import Studio
    from app.services.marketing import unsubscribe_link
    frontend_url = _os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app").rstrip("/")
    studio = db.get(Studio, studio_id)
    slug = studio.slug if studio else None
    join_link = f"{frontend_url}/s/{slug}" if slug else ""
    optout_link = unsubscribe_link(db, studio_id, client.id)
    # what joining really gives — it used to promise 50 points when the owner set 0 (app/services/service_switches.py)
    from app.services.service_switches import join_gift_points
    points_on_signup = join_gift_points(db, studio_id, settings)
    gift_line = (f"הצטרף/י למועדון הלקוחות שלנו וקבל/י {{points_on_signup}} נקודות מתנה לביקור הבא 🎉\n\n"
                 if points_on_signup else "הצטרף/י למועדון הלקוחות שלנו 🎉\n\n")

    template = getattr(settings, "non_member_wa_template", None) or (
        "היי {client_name}! 👋\n\n"
        "שמחים שביקרת אצלנו!\n"
        + gift_line +
        "הרשמה: {join_link}\n\n"
        "להסרה מרשימת ההודעות: {optout_link}"
    )

    body = format_template(template, {
        "client_name": client.full_name or "",
        "points_on_signup": points_on_signup,
        "join_link": join_link,
        "optout_link": optout_link,
    })

    _d = getattr(settings, "club_invite_delay_minutes", None)
    delay = 30 if _d is None else max(0, int(_d))     # 0 = at once (it used to become 30)
    scheduled_at = datetime.now(timezone.utc) + timedelta(minutes=delay)

    if client.phone:
        db.add(MessageJob(
            studio_id=studio_id,
            client_id=client.id,
            appointment_id=appointment_id,
            channel="whatsapp",
            to_phone=client.phone,
            body=body,
            scheduled_at=scheduled_at,
            status="pending",
            reminder_type="club_invite",
        ))

    # Email club invite
    if client.email and _email_ok(db, studio_id, "email_club_invite_enabled"):
        from app.utils.email_templates import _email_base
        from html import escape as _esc
        _join_btn = ('<p><a href="' + join_link + '" style="display:inline-block;background:#1a1a2e;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">הצטרף/י עכשיו</a></p>') if join_link else ""
        email_html = (
            f"<p>היי <strong>{_esc(client.full_name or '')}</strong>! 👋</p>"
            f"<p>שמחים שביקרת אצלנו!</p>"
            + (f"<p>הצטרף/י למועדון הלקוחות שלנו וקבל/י <strong>{points_on_signup} נקודות מתנה</strong> לביקור הבא 🎉</p>"
               if points_on_signup else "<p>הצטרף/י למועדון הלקוחות שלנו 🎉</p>") +
            f"{_join_btn}"
            f"<p style='color:#94a3b8;font-size:12px;margin-top:24px;'>להסרה מרשימת הדיוור: <a href='{optout_link}' style='color:#94a3b8;'>לחץ כאן</a></p>"
        )
        db.add(MessageJob(
            studio_id=studio_id,
            client_id=client.id,
            appointment_id=appointment_id,
            channel="email",
            to_phone=client.email,
            subject=(f"🎁 {points_on_signup} נקודות מתנה מחכות לך — הצטרף/י למועדון" if points_on_signup
                     else "🎁 הצטרף/י למועדון הלקוחות שלנו"),
            body=_email_base("הצטרף/י למועדון הלקוחות שלנו 🎁", email_html),
            scheduled_at=scheduled_at,
            status="pending",
            reminder_type="club_invite_email",
        ))

    db.commit()
    return True


def maybe_enqueue_points_celebration(db: Session, studio_id, client, amount_redeemed_cents: int) -> bool:
    """
    שולח ללקוח כרטיס חגיגי (עם קונפטי) כשהוא ממש הרבה נקודות/קאשבק בתשלום אחד —
    מיועד לשיתוף בסטורי, וגם מזמין להצטרף למועדון.
    מחזיר True אם נוסף ל-queue, False אחרת.
    """
    if not client or not client.phone:
        return False

    settings = db.get(StudioSettings, studio_id)
    if not settings or not getattr(settings, "points_celebration_enabled", True):
        return False

    threshold = int(getattr(settings, "points_celebration_threshold_cents", 30000) or 30000)
    if amount_redeemed_cents < threshold:
        return False

    from app.models.studio import Studio
    from app.services.celebration_card import build_points_celebration_png, save_celebration_image
    import logging
    log = logging.getLogger(__name__)

    studio = db.get(Studio, studio_id)
    studio_name = studio.name if studio else "המועדון שלנו"
    frontend_url = os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app").rstrip("/")
    join_link = f"{frontend_url}/s/{studio.slug}" if studio and studio.slug else None

    logo_image = None
    try:
        from sqlalchemy import text as _text
        from app.api.gift_card_routes import _fetch_studio_logo
        row = db.execute(
            _text("""
                SELECT s.logo_url, ss.logo_filename
                FROM studios s
                LEFT JOIN studio_settings ss ON ss.studio_id = s.id
                WHERE s.id = :sid
            """),
            {"sid": str(studio_id)}
        ).fetchone()
        if row:
            logo_image = _fetch_studio_logo(row[0], row[1])
    except Exception:
        log.exception("celebration card logo lookup failed for studio %s", studio_id)

    image_url = None
    try:
        png_bytes = build_points_celebration_png(
            studio_name=studio_name,
            client_name=client.full_name or "",
            amount_saved_ils=amount_redeemed_cents / 100,
            join_link=join_link,
            logo_image=logo_image,
        )
        image_url = save_celebration_image(png_bytes, str(studio_id), db=db)
    except Exception:
        log.exception("celebration card build/save failed for client %s", client.id)

    # the owner's own text ("מימוש נקודות" on the message templates screen) — 1 point = ₪1
    own = (getattr(settings, "points_redeem_wa_template", None) or "").strip()
    body = format_template(own, {
        "client_name": client.full_name or "", "points_used": str(amount_redeemed_cents // 100),
        "discount_amount": f"{amount_redeemed_cents / 100:.0f}", "loyalty_points": str(int(client.loyalty_points or 0)),
        "studio_name": studio_name,
    }) if own else f"🎉 חסכת ₪{amount_redeemed_cents / 100:.0f} היום בזכות המועדון! תודה שאת/ה חלק מהמשפחה של {studio_name} 💫"

    db.add(MessageJob(
        studio_id=studio_id,
        client_id=client.id,
        channel="whatsapp",
        to_phone=client.phone,
        body=body,
        media_url=image_url,
        scheduled_at=datetime.now(timezone.utc),
        status="pending",
        reminder_type="points_celebration",
    ))
    db.commit()
    return True


def service_aftercare(appt: Appointment | None) -> str:
    """The appointment's service's own care instructions — "" when it has none (the business's text goes)."""
    svc = appt.service if (appt is not None and appt.service_id) else None
    return ((svc.aftercare_message if svc is not None else None) or "").strip()


def build_aftercare_message(settings: StudioSettings, client: Client, points_added: int, points_total: int,
                            db: Session | None = None, appt: Appointment | None = None) -> str:
    parts: list[str] = []
    text = service_aftercare(appt) or (settings.aftercare_message or "").strip()
    if not text and db is not None:
        from app.services.business_types import message_default
        text = message_default(db, settings.studio_id, "aftercare").strip()   # the field's own default
    if text:
        # {client_name} used to go out unfilled ("היי {client_name}!")
        parts.append(format_template(text, {"client_name": client.full_name or ""}))

    # Links
    if settings.review_link_google:
        parts.append(f"\n⭐ Google Review:\n{settings.review_link_google.strip()}")
    if settings.review_link_instagram:
        parts.append(f"\n📸 Instagram:\n{settings.review_link_instagram.strip()}")
    if settings.review_link_facebook:
        parts.append(f"\n📘 Facebook:\n{settings.review_link_facebook.strip()}")
    if settings.review_link_whatsapp:
        parts.append(f"\n💬 WhatsApp:\n{settings.review_link_whatsapp.strip()}")

    # Only a club member who actually earned points hears about them — points are no longer given for a
    # completed appointment (only as payment cashback), so this used to say "צברת 0 נקודות" to everyone.
    if client.is_club_member and points_added > 0:
        parts.append(f"\n🎁 נקודות:\nצברת {points_added} נקודות. סה״כ: {points_total}")
    return "\n".join(parts).strip()

def enqueue_aftercare_if_needed(db: Session, appt: Appointment) -> None:
    """
    Idempotent:
    - אם כבר enqueued בעבר -> לא עושה כלום
    - אם הסטטוס לא done -> לא עושה כלום
    """
    if appt.status != "done":
        return
    if appt.automation_enqueued_at is not None:
        return

    settings = db.get(StudioSettings, appt.studio_id)
    client = db.get(Client, appt.client_id)
    if not settings or not client:
        return

    # Dedup: אם כבר נשלחה הודעת post_payment לאותו תור — לא לשלוח aftercare נוסף
    from sqlalchemy import select as _sel_ac
    already_post_payment = db.scalar(
        _sel_ac(MessageJob).where(
            MessageJob.appointment_id == appt.id,
            MessageJob.reminder_type == "post_payment",
        )
    ) if appt.id else None
    if already_post_payment:
        appt.automation_enqueued_at = datetime.now(timezone.utc)
        return

    # Does this appointment's service want an aftercare message? Previously
    # matched by lower-casing the appointment's free-text title and checking
    # whether some treatment_types[].name from a disconnected JSON blob
    # appeared as a substring in it — a rename, a typo, or two treatment
    # types sharing a common substring (e.g. "פירסינג" inside "פירסינג
    # אוזניים") could silently misfire. Now reads the real, linked Service —
    # no service linked (a manual/legacy appointment with just a title) keeps
    # the original default of sending to everyone.
    aftercare_allowed = appt.service.send_aftercare if (appt.service_id and appt.service) else True

    if not aftercare_allowed:
        appt.automation_enqueued_at = datetime.now(timezone.utc)
        return

    # done_at פעם ראשונה
    now = datetime.now(timezone.utc)
    if appt.done_at is None:
        appt.done_at = now

    # נקודות על סיום תור — מבוטל, נקודות ניתנות רק דרך קאשבק על תשלום
    points = 0

    # message job
    delay = int(settings.aftercare_delay_minutes or 0)
    scheduled_at = (appt.done_at or now) + timedelta(minutes=delay)

    body = build_aftercare_message(settings, client, points_added=points, points_total=client.loyalty_points, db=db,
                                   appt=appt)

    # חייב טלפון כדי לשלוח
    if not client.phone:
        # אם אין טלפון: רק נקודות, בלי job
        appt.automation_enqueued_at = now
        return

    db.add(MessageJob(
        studio_id=appt.studio_id,
        client_id=appt.client_id,
        appointment_id=appt.id,
        channel="whatsapp", wa_kind="aftercare",
        to_phone=client.phone,
        body=body,
        scheduled_at=scheduled_at,
        status="pending",
        attempts=0,
    ))

    appt.automation_enqueued_at = now
