"""
Who may receive MARKETING — one definition, used by every marketing send path and enforced again at
the single point every queued message passes through (message_worker.process_due_jobs).

What the two client flags mean is taken from what the system itself tells the client, not from the
column names:
- clients.marketing_consent is the checkbox on the club sign-up form (LandingPageTemplate):
  "אני מאשר/ת קבלת עדכונים, הטבות והודעות שיווקיות מ-<studio>". False = did not agree to marketing.
- clients.whatsapp_opted_out is set by the personal unsubscribe link (invite_routes.optout_via_invite),
  whose page tells the client "לא תקבל/י יותר הודעות שיווקיות אוטומטיות", by a "הסר" reply on WhatsApp
  (webhook_routes, is_unsubscribe_reply) and by the switch on the client card — record_unsubscribe /
  set_receives_marketing keep when and how (marketing_opted_out_at/_via). The same link is in the
  marketing e-mails ("להסרה מרשימת הדיוור"), so it covers every channel.

Both flags stop MARKETING ONLY — the owner decided (2026-09-24) that reminders, confirmations,
cancellation notices, aftercare, receipts and every other service message always go out. This module
is the only place that reads them to decide what is sent (a test enforces that).

Marketing = a message whose purpose is promotion rather than the client's own booking or purchase:
broadcasts (תפוצות), club invitations, birthday benefits. Every message type must be listed in exactly
one of the two sets below; a test fails when a new type appears unclassified.
"""
from __future__ import annotations

import os
import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import Select, func, select

from app.models.client import Client

MARKETING_TYPES = frozenset({
    "broadcast",             # תפוצות (main.tick_broadcasts)
    "club_invite",           # הזמנה למועדון (crud/automation.maybe_enqueue_club_invite)
    "club_invite_email",
    "app_invite",            # הזמנה לאפליקציית BizFind (services/app_invite.py)
    "app_invite_email",
    "birthday_manual",       # קופון יום הולדת שנשלח ידנית — הודעות ישנות; היום "שלח עכשיו" כותב birthday-YYYY-MM
})
MARKETING_PREFIXES = (
    "birthday-",             # קופון יום הולדת אוטומטי (message_worker.sweep_birthday_messages, crud/client on join)
    "birthday_email-",
)

SERVICE_TYPES = frozenset({
    # the client's own appointments
    "new_appointment", "reschedule", "appointment_cancelled", "no_show",
    "1day", "3day", "7day", "same_day", "2hours", "clock_in_nudge", "1day_email", "3day_email", "7day_email", "same_day_email",
    "deposit_24h", "aftercare", "post_payment",
    "payment_request",       # a link to pay for what the client bought (services/payment_requests)
    "health_form",           # the link to fill the health declaration before the treatment (services/health_forms)
    # receipts and purchases
    "receipt_link", "receipt_link_email", "pos_receipt",
    "gift_card_voucher", "gift_card_receipt_link", "gift_card_receipt_link_email",
    "gift_card_buyer_thanks", "gift_card_buyer_thanks_email",
    # requests the client made
    "waitlist_notify", "waitlist_joined", "waitlist_join", "booking_request_new", "booking_new_notification",
    # a response to the client's own action (joining the club / redeeming points) — kept as service,
    # i.e. their behaviour is unchanged; listed separately so the owner can decide otherwise
    "club_welcome", "points_celebration",
    "lucky_win",             # a Lucky Club winner told what they won and until when (services/lucky_draw.notify) — theirs
                             # already, like a receipt; sent only when the owner presses it
    # to the studio's staff, not to clients
    "new_lead", "manual",
    "deposit_reported",      # a client says they paid the deposit (services/deposit_report)
    "payment_request_reported",   # a client says they paid through a payment link (services/payment_requests)
    "card_payment",               # a client paid by card through PayMe — told to the business (services/card_pay)
    "task_assigned", "task_overdue", "task_done",   # a worker's task (services/team_tasks)
    "schedule_published",                           # a worker's shifts for the week (services/schedule)
    "swap_request", "swap_answer", "request_decided", "late_nudge",   # a worker's requests — swaps, time off (services/staff_requests)
    "viki_summary",                                  # ויקי's weekly / monthly summary, to the owner (services/viki_summary)
    "crm",                   # from BizControl to a business's owner (the superadmin's CRM — services/platform_outreach)
})
SERVICE_PREFIXES = (
    "plan_",     # subscription notices to the studio owner
    "notify-",   # class and membership notifications (app/services/notifications.py)
)


def is_marketing(reminder_type: str | None) -> bool:
    if not reminder_type:
        return False
    return reminder_type in MARKETING_TYPES or reminder_type.startswith(MARKETING_PREFIXES)


def is_classified(reminder_type: str) -> bool:
    return (is_marketing(reminder_type) or reminder_type in SERVICE_TYPES
            or reminder_type.startswith(SERVICE_PREFIXES))


def refusal_reason(client: Client | None) -> str | None:
    """Why this client may not receive marketing, or None when they may."""
    if client is None:
        return "הלקוח לא נמצא"
    if not client.is_active:
        return "הלקוח לא פעיל"
    if client.whatsapp_opted_out:
        return "הלקוח הסיר את עצמו מהודעות שיווקיות"
    if client.marketing_consent is False:
        return "הלקוח לא אישר קבלת הודעות שיווקיות"
    return None


def may_receive_marketing(client: Client | None) -> bool:
    return refusal_reason(client) is None


def receives_marketing(client: Client) -> bool:
    """The client's own choice, shown as the single switch on the client card: agreed to marketing and
    did not unsubscribe. (Whether the client is active is checked separately, by may_receive_marketing.)"""
    return bool(client.marketing_consent) and not client.whatsapp_opted_out


def set_receives_marketing(client: Client, on: bool) -> None:
    """The client card switch. On = the client agreed (again) — both flags allow marketing.
    Off = the owner stopped it, recorded like the unsubscribe link does (via 'owner')."""
    if on:
        client.marketing_consent, client.whatsapp_opted_out = True, False
        client.marketing_opted_out_at = client.marketing_opted_out_via = None
    elif not client.whatsapp_opted_out:
        client.whatsapp_opted_out = True
        client.marketing_opted_out_at, client.marketing_opted_out_via = datetime.now(timezone.utc), "owner"


def record_unsubscribe(db, client: Client, via: str) -> bool:
    """The client asked to stop marketing — the unsubscribe link ('link') or a "הסר" reply on WhatsApp ('whatsapp').
    Recorded once, with when and how, and the owner is told (a notification in the bell). False if already out."""
    if client.whatsapp_opted_out:
        return False
    from app.models.notification import Notification
    client.whatsapp_opted_out = True
    client.marketing_opted_out_at, client.marketing_opted_out_via = datetime.now(timezone.utc), via
    how = 'בתשובת "הסר" בוואטסאפ' if via == "whatsapp" else "בקישור ההסרה"
    db.add(Notification(
        studio_id=client.studio_id,
        type="client_optout",
        title=f"{client.full_name} הוסר/ה מרשימת ההודעות",
        body=f"{client.phone or client.email or ''} ביקש/ה {how} לא לקבל יותר הודעות שיווקיות".strip(),
        action_url=f"/clients/{client.id}",
    ))
    return True


# What a client writes back on WhatsApp to be taken off the list — the whole message, not a word inside one
# ("אפשר להסיר את התור?" is about an appointment, not the list).
_UNSUBSCRIBE_REPLIES = frozenset({
    "הסר", "הסרה", "להסרה", "הסירו", "תסירו", "תסיר",
    "הסר אותי", "הסירו אותי", "תסירו אותי", "תסיר אותי",
    "הסר מהרשימה", "הסר אותי מהרשימה", "הסירו אותי מהרשימה", "תסירו אותי מהרשימה", "תסיר אותי מהרשימה",
    "הסר מרשימת התפוצה", "הסר אותי מרשימת התפוצה", "הסירו אותי מרשימת התפוצה", "תסירו אותי מרשימת התפוצה",
    "הסר מהתפוצה", "הסר אותי מהתפוצה", "הסירו אותי מהתפוצה", "תסירו אותי מהתפוצה",
    "stop", "unsubscribe", "remove", "remove me",
})
_POLITE_WORDS = frozenset({"בבקשה", "תודה", "please", "pls"})


def is_unsubscribe_reply(text: str | None) -> bool:
    words = re.sub(r"[^\w\s]", " ", (text or "").lower()).split()
    return " ".join(w for w in words if w not in _POLITE_WORDS) in _UNSUBSCRIBE_REPLIES


def marketing_optouts(db, studio_id) -> list[dict]:
    """Every active client who does not get marketing, newest first, and why: 'link' / 'whatsapp' (asked to be
    removed), 'owner' (switched off on the client card), 'unknown' (removed before how was recorded) or
    'no_consent' (did not agree on the sign-up form)."""
    from sqlalchemy import or_
    rows = db.scalars(
        select(Client).where(
            Client.studio_id == studio_id,
            Client.is_active.is_(True),
            or_(Client.whatsapp_opted_out.is_(True), Client.marketing_consent.is_(False)),
        ).order_by(Client.marketing_opted_out_at.desc().nulls_last(), Client.full_name)
    ).all()
    return [{
        "client_id": str(c.id),
        "full_name": c.full_name,
        "phone": c.phone,
        "is_club_member": bool(c.is_club_member),
        "reason": (c.marketing_opted_out_via or "unknown") if c.whatsapp_opted_out else "no_consent",
        "opted_out_at": c.marketing_opted_out_at.isoformat() if c.whatsapp_opted_out and c.marketing_opted_out_at else None,
    } for c in rows]


def unsubscribe_link(db, studio_id, client_id, commit: bool = True) -> str:
    """The client's personal unsubscribe link (invite_routes.optout_via_invite). The only place it is built."""
    from app.api.invite_routes import create_invite_token
    frontend_url = os.getenv("FRONTEND_URL", "https://bizcontrol-seven.vercel.app").rstrip("/")
    return f"{frontend_url}/optout/{create_invite_token(db, str(studio_id), str(client_id), commit=commit)}"


def ensure_unsubscribe_option(db, job) -> None:
    """Every marketing message carries the client's unsubscribe link, whatever path or custom template
    produced it (the owner's rule: the first marketing message already lets the client opt out).
    Called by the dispatcher right before sending; a message that already has a link is left alone,
    a {optout_link} placeholder is filled in, otherwise a footer is added."""
    body = job.body or ""
    if "/optout/" in body or not job.client_id or job.channel not in ("whatsapp", "email"):
        return
    link = unsubscribe_link(db, job.studio_id, job.client_id, commit=False)   # the dispatcher holds row locks
    if "{optout_link}" in body:
        job.body = body.replace("{optout_link}", link)
    elif job.channel == "email":
        footer = (f"<p style='color:#94a3b8;font-size:12px;margin-top:24px;text-align:center;'>להסרה מהודעות שיווקיות: "
                  f"<a href='{link}' style='color:#94a3b8;'>לחץ כאן</a></p>")
        job.body = body.replace("</body>", footer + "</body>", 1) if "</body>" in body else body + footer
    else:
        job.body = f"{body}\n\nלהסרה מהודעות שיווקיות: {link}"


def marketing_audience_conditions() -> tuple:
    """The same rule as may_receive_marketing, as SQL conditions on Client."""
    return (
        Client.is_active.is_(True),
        Client.whatsapp_opted_out.is_(False),
        Client.marketing_consent.is_(True),
    )


def broadcast_recipients_query(studio_id, audience: str) -> Select:
    """Everyone a broadcast (תפוצה) goes to. Used both for the count shown when it is scheduled and
    when it is actually sent, so the two can never disagree."""
    q = select(Client).where(Client.studio_id == studio_id, Client.phone.isnot(None), *marketing_audience_conditions())
    if audience == "club":
        q = q.where(Client.is_club_member.is_(True))
    elif audience == "non_club":
        q = q.where(Client.is_club_member.is_(False))
    elif audience == "lapsed":
        q = q.where(Client.id.in_(lapsed_client_ids(studio_id)))
    return q


def fill_broadcast(body: str, client) -> str:
    """A broadcast's personal fields — {client_name} and {points_balance}, the client's club points (2026-12-01). A
    test to a number that isn't a client gets a stand-in name and 0."""
    if "{client_name}" in body:
        body = body.replace("{client_name}", (getattr(client, "full_name", None) if client else None) or "לקוח/ה יקר/ה")
    if "{points_balance}" in body:
        body = body.replace("{points_balance}", f"{int(getattr(client, 'loyalty_points', 0) or 0):,}" if client else "0")
    return body


LAPSED_DAYS = 60


def lapsed_client_ids(studio_id) -> Select:
    """The clients who haven't come back: their last real appointment (not canceled, not a no-show) was more than
    LAPSED_DAYS ago, and none is ahead — the clients' analytics' rule ("churn"); ויקי suggests a message to them
    (services/viki, 2026-10-16)."""
    from app.models.appointment import Appointment
    cutoff = datetime.now(timezone.utc) - timedelta(days=LAPSED_DAYS)
    return (select(Appointment.client_id)
            .where(Appointment.studio_id == studio_id, Appointment.client_id.isnot(None),
                   Appointment.status.notin_(("canceled", "no_show")))
            .group_by(Appointment.client_id)
            .having(func.max(Appointment.starts_at) < cutoff))
