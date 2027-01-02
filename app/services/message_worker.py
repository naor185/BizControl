from __future__ import annotations
from datetime import datetime, timezone, timedelta, date
from sqlalchemy import select
from sqlalchemy.orm import Session
import pytz

from app.models.message_job import MessageJob
from app.models.studio_settings import StudioSettings
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.studio import Studio
from app.models.notification import Notification
from app.crud.push import enqueue_push_to_customer_by_phone
from app.services.marketing import ensure_unsubscribe_option, is_marketing, may_receive_marketing, refusal_reason

_CHANNEL_LABEL = {"whatsapp": "וואטסאפ", "email": "מייל", "push": "פוש"}


def _notify_message_failed(db: Session, job: MessageJob) -> None:
    """Surface a permanently-failed message (exhausted its retries, RETRY_AFTER_MINUTES)
    as an in-app notification, so the studio finds out from the bell icon
    instead of only by noticing a client never got confirmation."""
    try:
        recipient = None
        if job.client_id:
            client = db.get(Client, job.client_id)
            recipient = client.full_name if client else None
        elif job.recipient_user_id:
            from app.models.user import User
            user = db.get(User, job.recipient_user_id)
            recipient = (user.display_name or user.email) if user else None
        recipient = recipient or job.to_phone or "לקוח"
        ch_label = _CHANNEL_LABEL.get(job.channel, job.channel)
        # the queue and its technical errors are the superadmin's (owner, 2026-10-11) — the business is told what
        # didn't reach whom, and that BizControl was alerted (integration_alerts.alert_account_failure)
        db.add(Notification(
            studio_id=job.studio_id,
            type="message_failed",
            title=f"הודעת {ch_label} נכשלה",
            body=f"ההודעה ל{recipient} לא נשלחה. צוות BizControl קיבל התראה ומטפל."[:500],
            action_url=f"/clients/{job.client_id}" if job.client_id else None,
        ))
    except Exception:
        log.exception("[message_worker] failed to create failure notification for job %s", job.id)

_REMINDER_LABELS = {"1day": "מחר", "7day": "בעוד שבוע", "3day": "בעוד 3 ימים", "same_day": "היום", "2hours": "בעוד שעתיים"}
# messages that belong before the appointment — not sent once it has begun (process_due_jobs)
BEFORE_APPOINTMENT = frozenset({
    "1day", "3day", "7day", "same_day", "2hours", "clock_in_nudge", "1day_email", "3day_email", "7day_email", "same_day_email",
    "new_appointment", "reschedule", "deposit_24h", "health_form",
})
# A message that didn't go is tried again 2, 10 and 30 minutes later — then it has failed. Tries in a row a minute apart
# all fell inside one short outage (2026-10-20: Green API "starting" for a few minutes, 12 messages lost for good).
RETRY_AFTER_MINUTES = (2, 10, 30)
from app.crud.automation import format_template, pay_link
from app.utils.logger import get_logger

log = get_logger(__name__)

_IL_TZ = pytz.timezone("Asia/Jerusalem")


def _normalize_phone(to_phone: str) -> str:
    clean = to_phone.replace("+", "").replace(" ", "").replace("-", "")
    if clean.startswith("0") and len(clean) >= 9:
        clean = "972" + clean[1:]
    if not clean.endswith("@c.us"):
        clean = f"{clean}@c.us"
    return clean


def _green_post(url: str, payload: bytes) -> dict:
    """POST to Green API and return parsed JSON. Raises on HTTP error or error body."""
    import urllib.request, urllib.error, json as _json
    req = urllib.request.Request(url, data=payload, method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            data = _json.loads(raw)
            msg = data.get("message") or data.get("error") or str(data)
        except Exception:
            msg = raw.decode(errors="replace")
        raise RuntimeError(f"Green API HTTP {e.code}: {msg}")

    try:
        data = _json.loads(raw)
    except Exception:
        return {}

    # Green API returns {"error": 400, "message": "..."} or {"statusCode": 400} with HTTP 200
    if "error" in data and data["error"] not in (None, 0, False, ""):
        msg = data.get("message") or str(data["error"])
        raise RuntimeError(f"Green API error: {msg}")
    if data.get("statusCode", 0) not in (0, 200, None):
        raise RuntimeError(f"Green API statusCode: {data}")

    return data


_green_state_cache: dict[str, tuple[str, float]] = {}  # instance_id → (state, expiry_ts)


def _check_green_state(instance_id: str, api_key: str) -> str:
    """Return stateInstance, cached for 60s to avoid hammering Green API."""
    import time as _time, urllib.request as _ur, json as _j
    now = _time.monotonic()
    cached = _green_state_cache.get(instance_id)
    if cached and now < cached[1]:
        return cached[0]
    try:
        from app.utils.green_api import instance_url
        url = instance_url(instance_id, "getStateInstance", api_key)
        with _ur.urlopen(_ur.Request(url), timeout=5) as r:
            state = _j.loads(r.read()).get("stateInstance", "unknown")
    except Exception:
        state = "unknown"
    _green_state_cache[instance_id] = (state, now + 60)
    return state


def _local_path_for_media(media_url: str) -> str | None:
    """Return local filesystem path if media_url points to our own uploads directory."""
    import re
    if not media_url:
        return None
    # Relative URL: /uploads/broadcasts/file.jpg
    if media_url.startswith("/uploads/"):
        return media_url.lstrip("/")
    # Absolute URL pointing to our server: https://xxx/uploads/broadcasts/file.jpg
    m = re.search(r"uploads/broadcasts/[^?#]+", media_url)
    return m.group(0) if m else None


def _send_via_green(instance_id: str, api_key: str, to_phone: str, body: str, media_url: str | None = None) -> None:
    import json as _json, os as _os, base64 as _b64
    from app.utils.green_api import instance_url

    state = _check_green_state(instance_id, api_key)
    if state != "authorized":
        # Green API's own send call returns HTTP 200 the instant it accepts
        # the request onto its queue — that is NOT the same as the linked
        # phone actually being connected and delivering it. Any state other
        # than "authorized" (disconnected, still starting up, sleep mode,
        # flagged, or the status check itself failing) means we can't
        # honestly promise delivery, so fail loudly here instead of reporting
        # a false "sent" success.
        raise RuntimeError(
            f"WhatsApp לא מחובר כראוי (מצב: {state}). "
            "יש לבדוק/לסרוק מחדש QR בהגדרות WhatsApp → אינטגרציות."
        )

    clean = _normalize_phone(to_phone)

    if media_url:
        ext = (media_url.split("?")[0].rsplit(".", 1)[-1].lower()) if "." in media_url else "jpg"
        sent_media = False

        # 1. Try base64 if the file is available locally (avoids URL accessibility issues on Railway)
        local_path = _local_path_for_media(media_url)
        if local_path and _os.path.isfile(local_path):
            try:
                with open(local_path, "rb") as fh:
                    b64data = _b64.b64encode(fh.read()).decode()
                url = instance_url(instance_id, "sendFileByBase64", api_key)
                payload = _json.dumps({
                    "chatId": clean,
                    "base64File": b64data,
                    "fileName": f"media.{ext}",
                    "caption": body,
                }).encode()
                _green_post(url, payload)
                sent_media = True
            except Exception as b64_err:
                log.warning("Green API sendFileByBase64 failed (%s) — trying sendFileByUrl", b64_err)

        # 2. Fall back to sendFileByUrl for absolute external URLs
        if not sent_media and media_url.startswith("http"):
            url = instance_url(instance_id, "sendFileByUrl", api_key)
            payload = _json.dumps({
                "chatId": clean,
                "urlFile": media_url,
                "fileName": f"media.{ext}",
                "caption": body,
            }).encode()
            try:
                _green_post(url, payload)
                sent_media = True
            except Exception as url_err:
                log.warning("Green API sendFileByUrl failed (%s) — falling back to text-only", url_err)

        if sent_media:
            return

    # Plain text message (primary path, or fallback after media failure)
    url = instance_url(instance_id, "sendMessage", api_key)
    payload = _json.dumps({"chatId": clean, "message": body}).encode()
    _green_post(url, payload)


def _get_platform_settings(db: Session):
    """Return platform WhatsApp credentials as fallback.
    Priority: 1) platform_config platform_wa_instance/token  2) system_wa_studio_id  3) PLATFORM_STUDIO_ID env"""
    import os, uuid as _uuid
    from sqlalchemy import text as _t

    # 1. Dedicated platform Green API instance
    try:
        row_i = db.execute(_t("SELECT value FROM platform_config WHERE key='platform_wa_instance'")).fetchone()
        row_t = db.execute(_t("SELECT value FROM platform_config WHERE key='platform_wa_token'")).fetchone()
        if row_i and row_i[0] and row_t and row_t[0]:
            class _PlatformWA:
                whatsapp_provider = "green_api"
                whatsapp_instance_id = row_i[0]
                whatsapp_api_key = row_t[0]
                studio_id = None
            return _PlatformWA()
    except Exception:
        pass

    # 2. Designated system studio
    try:
        row = db.execute(_t("SELECT value FROM platform_config WHERE key='system_wa_studio_id'")).fetchone()
        if row and row[0]:
            settings = db.get(StudioSettings, _uuid.UUID(row[0]))
            if settings and settings.whatsapp_provider == "green_api":
                return settings
    except Exception:
        pass

    # 3. PLATFORM_STUDIO_ID env var
    platform_id = os.getenv("PLATFORM_STUDIO_ID", "")
    if not platform_id:
        return None
    try:
        return db.get(StudioSettings, _uuid.UUID(platform_id))
    except Exception:
        return None


def _log_whatsapp(db: Session, studio_id, phone: str, body: str, status: str,
                   provider: str = "", instance_id: str = "", error: str = "") -> None:
    """Write to whatsapp_logs (best-effort, never raises)."""
    if not db or not studio_id:
        return
    try:
        from sqlalchemy import text as _t
        db.execute(_t("""
            INSERT INTO whatsapp_logs
                (id, studio_id, phone, message, status, provider, instance_id, error_message)
            VALUES
                (gen_random_uuid(), :sid, :ph, :msg, :st, :prov, :iid, :err)
        """), {
            "sid": str(studio_id), "ph": phone,
            "msg": body[:2000] if body else "",
            "st": status, "prov": provider, "iid": instance_id, "err": error,
        })
        db.commit()
    except Exception:
        try: db.rollback()
        except Exception: pass


def send_whatsapp_message(to_phone: str, body: str, settings=None, db: Session | None = None, media_url: str | None = None,
                          footer: bool = True, job=None) -> None:
    # the superadmin stopped WhatsApp (services/kill_switches) — a direct send is refused with a clear reason
    from app.services import kill_switches
    if kill_switches.is_stopped(db, "whatsapp"):
        raise kill_switches.Stopped(kill_switches.REFUSED)
    provider = getattr(settings, "whatsapp_provider", None) if settings else None
    if provider != "green_api":     # anything else left in a business's settings sends from the platform's number
        provider = None
    studio_id = getattr(settings, "studio_id", None) if settings else None
    # Meta's official WhatsApp, when the superadmin turned a number on (services/whatsapp_center) — a message that
    # belongs there never goes on to Green API, also when Meta refused it
    if db is not None:
        from app.services import whatsapp_center
        try:
            meta_number = whatsapp_center.try_send(db, to_phone, body, studio_id, job=job, media_url=media_url)
        except whatsapp_center.NotCovered:
            raise
        except Exception as exc:
            _log_whatsapp(db, studio_id, to_phone, body, "failed", "meta", "", str(exc))
            raise
        if meta_number:
            _log_whatsapp(db, studio_id, to_phone, body, "sent", "meta", meta_number)
            return
    using_platform_fallback = False
    lang = getattr(settings, "default_locale", None) if settings else None     # the business's, before a fallback

    # Fall back to platform WhatsApp if studio has none configured
    if not provider and db is not None:
        platform = _get_platform_settings(db)
        if platform and platform.whatsapp_provider == "green_api":
            settings = platform
            provider = "green_api"
            using_platform_fallback = True

    if not provider:
        raise ValueError("WhatsApp provider not configured for this studio")

    # From BizControl's own number: whose message it is, and that nobody reads replies there (services/whatsapp_wording
    # — the same words as through Meta) — not on a message from the company itself, which the owner may answer
    if using_platform_fallback and footer:
        from app.services.whatsapp_wording import frame
        kind = getattr(job, "wa_kind", None) or getattr(job, "reminder_type", None)
        body = frame(db, studio_id, kind, body, "en" if lang == "en" else "he") if studio_id else body

    instance_id_used = ""
    try:
        if provider == "green_api":
            instance_id = getattr(settings, "whatsapp_instance_id", None)
            api_key = getattr(settings, "whatsapp_api_key", None)
            if not instance_id or not api_key:
                raise ValueError("Green API credentials missing (instance_id or api_key)")
            instance_id_used = instance_id
            _send_via_green(instance_id, api_key, to_phone, body, media_url=media_url)

        else:
            raise ValueError(f"Unknown WhatsApp provider: '{provider}'")

        _log_whatsapp(db, studio_id, to_phone, body, "sent", provider, instance_id_used)

    except Exception as exc:
        _log_whatsapp(db, studio_id, to_phone, body, "failed", provider, instance_id_used, str(exc))
        if db is not None:
            from app.services.integration_alerts import alert_integration_failure
            alert_integration_failure(db, f"WhatsApp ({provider})", str(exc))
        raise


def process_due_jobs(db: Session, limit: int = 20) -> int:
    import pytz as _pytz
    now = datetime.now(timezone.utc)
    israel_tz = _pytz.timezone("Asia/Jerusalem")
    now_israel = datetime.now(israel_tz)
    # Real havdalah time varies with sunset/season, but the studio's ask is a
    # simple fixed cutoff: Shabbat "always ends around 21:00" — so release the
    # block automatically at 21:00 Israel time on Saturday itself, instead of
    # holding every message until the calendar day rolls over to Sunday.
    is_shabbat = now_israel.weekday() == 5 and now_israel.hour < 21  # Saturday, before 21:00

    # The superadmin's emergency stops (services/kill_switches): the whole queue waits, or only its WhatsApp — the jobs
    # stay pending and go out when the switch is back; e-mail and push are not held up behind waiting WhatsApp jobs.
    from app.services import kill_switches
    if kill_switches.is_stopped(db, "messages"):
        return 0
    filters = [MessageJob.status == "pending", MessageJob.scheduled_at <= now]
    if kill_switches.is_stopped(db, "whatsapp"):
        filters.append(MessageJob.channel != "whatsapp")

    stmt = (
        select(MessageJob)
        .where(*filters)
        .order_by(MessageJob.scheduled_at.asc())
        .limit(limit)
        .with_for_update(skip_locked=True)
    )

    jobs = list(db.scalars(stmt).all())
    count = 0
    needs_commit = False
    _shabbat_cache: dict = {}  # studio_id -> block_shabbat_messages bool
    _lang_cache: dict = {}     # studio_id -> the business's language
    _SHABBAT_NOTE = ("עדיין לא נשלחה — חסימת הודעות בשבת פעילה בהגדרות האוטומציה. "
                      "ההודעה תישלח אוטומטית מיד אחרי צאת השבת.")

    for job in jobs:
        try:
            # Skip on Shabbat if studio opted in to shabbat blocking
            if is_shabbat:
                sid = str(job.studio_id)
                if sid not in _shabbat_cache:
                    _s = db.get(StudioSettings, job.studio_id)
                    _shabbat_cache[sid] = bool(getattr(_s, "block_shabbat_messages", False))
                if _shabbat_cache[sid]:
                    # Leave status as pending — will be sent on Sunday — but record
                    # WHY, so a "pending" job in the UI isn't indistinguishable from
                    # one that's genuinely stuck (this was previously silent).
                    if job.last_error != _SHABBAT_NOTE:
                        job.last_error = _SHABBAT_NOTE
                        needs_commit = True
                    continue

            # A message that belongs before the appointment — a reminder, the confirmation, the health link — never
            # goes out once the appointment has begun (2026-10-11: a "retry all failed" sent June's "מחר יש לך תור"
            # reminders in October). Whatever brought it back: a retry, a stuck queue, a worker that was down.
            if getattr(job, "reminder_type", None) in BEFORE_APPOINTMENT and job.appointment_id:
                _appt = db.get(Appointment, job.appointment_id)
                if _appt is not None and _appt.starts_at <= now:
                    job.status = "canceled"
                    job.last_error = "התור כבר התחיל — ההודעה לא נשלחה"
                    count += 1
                    continue
                # nor once the appointment was canceled (2026-10-20: a retry would have confirmed a canceled one)
                if _appt is not None and _appt.status in ("canceled", "no_show"):
                    job.status = "canceled"
                    job.last_error = "התור בוטל — ההודעה לא נשלחה"
                    count += 1
                    continue

            if job.channel == "push" and job.reminder_type in ("bizfind_deposit", "bizfind_payment"):
                from app.services.bizfind_payments import push_still_valid
                if not push_still_valid(db, job):
                    job.status = "canceled"
                    job.last_error = "בקשת התשלום אינה ממתינה או שהחשבון כבר אינו משויך"
                    count += 1
                    continue

            # Club invite: skip if client already joined the club since enqueueing
            if getattr(job, "reminder_type", None) in ("club_invite", "club_invite_email") and job.client_id:
                _client_check = db.get(Client, job.client_id)
                if _client_check and getattr(_client_check, "is_club_member", False):
                    job.status = "canceled"
                    job.last_error = "Client already joined club — invite skipped"
                    db.commit()
                    count += 1
                    continue

            # The plan's WhatsApp messages this month (app/services/message_quota.py)
            if job.channel == "whatsapp":
                from app.services import message_quota
                if not message_quota.can_send(db, job.studio_id):
                    message_quota.out_of_messages(db, job)    # cancelled, or now an e-mail
                    if job.channel != "email":
                        count += 1
                        continue

            if job.channel == "email":
                # a body written as plain lines keeps them — before a marketing footer turns it into HTML
                from app.utils.email_templates import text_as_email_html
                job.body = text_as_email_html(job.body)

            # Marketing goes only to clients who may receive it — checked here, at send time, for every
            # channel and whichever path queued it (app/services/marketing.py). Service messages
            # (confirmations, reminders, receipts…) always go out: the client's unsubscribe covers
            # marketing only, as the unsubscribe page promises.
            if is_marketing(getattr(job, "reminder_type", None)) and job.client_id:
                refusal = refusal_reason(db.get(Client, job.client_id))
                if refusal:
                    job.status = "canceled"
                    job.last_error = f"הודעה שיווקית לא נשלחה: {refusal}"
                    count += 1
                    continue
                ensure_unsubscribe_option(db, job)   # every marketing message lets the client opt out

            # the invitation to the BizFind app goes out only once the app is in the App Store (services/app_invite)
            if getattr(job, "reminder_type", None) in ("app_invite", "app_invite_email"):
                from app.services import app_invite
                if not app_invite.app_live(db):
                    job.status = "canceled"
                    job.last_error = app_invite.NOT_YET
                    count += 1
                    continue

            # a message from the company to a business owner (the superadmin's CRM): BizControl's own name and number
            from app.services import platform_outreach
            from_company = getattr(job, "reminder_type", None) == platform_outreach.KIND

            # A business that works in English talks to its clients in English: the system's own lines, said in the
            # business's language just before they go (services/client_language) — not the company's own messages
            if job.channel in ("whatsapp", "email") and not from_company:
                sid = str(job.studio_id)
                if sid not in _lang_cache:
                    from app.core.i18n import studio_locale
                    _lang_cache[sid] = studio_locale(db, job.studio_id)
                if _lang_cache[sid] == "en":
                    from app.services.client_language import speak
                    if job.channel == "email" and not getattr(job, "subject", None):
                        job.subject = "הודעה מהעסק"
                    job.body = speak(job.body, "en")
                    job.subject = speak(getattr(job, "subject", None), "en")

            if job.channel == "email":
                # All emails go through the central Email Center — no per-studio
                # Resend key path anymore.
                subject = getattr(job, "subject", None) or "הודעה מהעסק"
                from app.services.email_center import send_email as _ec_send
                from app.models.studio import Studio as _Studio
                _studio = db.get(_Studio, job.studio_id)
                studio_name = _studio.name if _studio else "BizControl"
                ok = _ec_send(
                    db,
                    to_email=job.to_phone,
                    subject=subject,
                    html_content=job.body,
                    from_name="BizControl" if from_company else studio_name,
                    studio_id=str(job.studio_id),
                    client_id=str(job.client_id) if job.client_id else None,
                    template_key=getattr(job, "reminder_type", None) or "notification",
                    email_type="system" if from_company else "appointment",
                )
                if not ok:
                    raise ValueError("Email center send failed — check system API key")
            elif job.channel == "push":
                from app.services.push_service import send_push_to_user, send_push_to_customer
                if job.recipient_customer_id:
                    sent_count = send_push_to_customer(
                        db, job.recipient_customer_id,
                        title=getattr(job, "subject", None) or "BizFind",
                        body=job.body,
                        deep_link=getattr(job, "deep_link", None),
                    )
                else:
                    sent_count = send_push_to_user(
                        db, job.recipient_user_id,
                        title=getattr(job, "subject", None) or "BizControl",
                        body=job.body,
                        deep_link=getattr(job, "deep_link", None),
                    )
                if sent_count == 0:
                    # None of their phones has the app — nothing failed, there's just nowhere to send it: no alert to
                    # the superadmin, no "push failed" notice to the business (owner, 2026-10-12: a worker without
                    # the app filled the owner's bell with them)
                    job.status = "canceled"
                    job.last_error = "לנמען אין את האפליקציה בטלפון — לא נשלח"
                    count += 1
                    continue
            else:
                # the company's own messages go from the number every business without its own uses
                settings = None if from_company else db.get(StudioSettings, job.studio_id)
                send_whatsapp_message(job.to_phone, job.body, settings, db=db,
                                      media_url=getattr(job, "media_url", None), footer=not from_company, job=job)
                from app.services import message_quota
                message_quota.count_sent(db, job.studio_id)

            job.status = "sent"
            job.sent_at = now
            job.last_error = None
        except Exception as e:
            from app.services.integration_alerts import alert_account_failure, mask_secrets
            from app.services.whatsapp_center import NotCovered
            if isinstance(e, NotCovered):       # Green API is off and Meta has no template for it: by e-mail, or not at all
                from app.services import message_quota
                message_quota.out_of_messages(db, job, str(e))
                count += 1
                continue
            job.attempts = int(job.attempts or 0) + 1
            job.last_error = mask_secrets(str(e))          # a provider's error can carry the account's key
            alert_account_failure(db, job.studio_id, job.channel, job.last_error)   # the superadmin, by e-mail
            # Meta's final "no", or an answer that was lost (the message may be on its way) — never sent again by itself
            if job.attempts > len(RETRY_AFTER_MINUTES) or getattr(e, "no_retry", False):
                job.status = "failed"
                _notify_message_failed(db, job)
            else:
                job.status = "pending"
                job.scheduled_at = now + timedelta(minutes=RETRY_AFTER_MINUTES[job.attempts - 1])
        count += 1

    if count or needs_commit:
        db.commit()
    return count


DEPOSIT_REMINDER_DEFAULT = (
    "היי {client_name} 👋\n\n"
    "תזכורת: התור שלך בתאריך {date} בשעה {time} עדיין ממתין לאישור מקדמה.\n\n"
    "💰 סכום המקדמה: ₪{deposit_amount}\n"
    "לתשלום — ואחרי התשלום לחצו שם על \"שילמתי\": {payment_link}\n\n"
    "ללא תשלום המקדמה התור אינו מאושר סופית."
)


def deposit_reminder_body(settings: StudioSettings, client: Client, appt: Appointment) -> str:
    """The deposit reminder — the automatic one (sweep_deposit_reminders) and the one sent by hand
    (appointment_routes) — the business's own text, or the default. {payment_link}: the payment page."""
    il_dt = appt.starts_at.astimezone(_IL_TZ)
    deposit_ils = appt.deposit_amount_cents / 100
    template = getattr(settings, "deposit_reminder_wa_template", None) or DEPOSIT_REMINDER_DEFAULT
    return format_template(template, {
        "client_name": client.full_name or "",
        "date": il_dt.strftime("%d/%m/%Y"),
        "time": il_dt.strftime("%H:%M"),
        "deposit_amount": f"{deposit_ils:.0f}" if deposit_ils == int(deposit_ils) else f"{deposit_ils:.2f}",
        "payment_link": pay_link(appt),
    })


def _build_reminder_context(appt: Appointment, client: Client, settings: StudioSettings) -> dict:
    tz = pytz.timezone(settings.timezone or "Asia/Jerusalem")
    local_dt = appt.starts_at.astimezone(tz)
    has_deposit = bool(appt.deposit_amount_cents and appt.deposit_amount_cents > 0)
    deposit_paid = appt.payment_verified_at is not None
    payment_link = pay_link(appt) if has_deposit else ""
    return {
        "client_name": client.full_name,
        "appointment_title": appt.title,
        "appointment_date": local_dt.strftime("%d/%m/%Y"),
        "appointment_time": local_dt.strftime("%H:%M"),
        "payment_link": payment_link,
        "deposit_amount": f"{appt.deposit_amount_cents / 100:.0f}" if appt.deposit_amount_cents else "0",
        "has_deposit": has_deposit,
        "deposit_paid": deposit_paid,
        "studio_address": settings.studio_address or "",
        "map_link": settings.studio_map_link or "",
    }


def _already_enqueued(db: Session, appointment_id, reminder_type: str) -> bool:
    return bool(db.scalar(
        select(MessageJob).where(
            MessageJob.appointment_id == appointment_id,
            MessageJob.reminder_type == reminder_type,
        )
    ))


def _sweep_reminders_for_window(
    db: Session,
    hours_ahead: int,
    window_hours: int = 4,
    reminder_type: str = "",
    enabled_attr: str = "",
    wa_template_attr: str = "",
    wa_default: str = "",
    wa_deposit_default: str = "",
    email_default: str = "",
    email_template_attr: str = "",
) -> int:
    """Generic reminder sweep for any time window ahead of now."""
    now = datetime.now(timezone.utc)
    target_start = now + timedelta(hours=hours_ahead - window_hours / 2)
    target_end   = now + timedelta(hours=hours_ahead + window_hours / 2)

    stmt = (
        select(Appointment, Client, StudioSettings)
        .join(Client, Client.id == Appointment.client_id)
        .join(StudioSettings, StudioSettings.studio_id == Appointment.studio_id)
        .where(
            Appointment.status == "scheduled",
            Appointment.starts_at >= target_start,
            Appointment.starts_at <= target_end,
        )
    )
    rows = db.execute(stmt).all()
    count = 0

    for appt, client, settings in rows:
        # Per-studio toggle check
        if enabled_attr and not getattr(settings, enabled_attr, True):
            continue

        if _already_enqueued(db, appt.id, reminder_type):
            continue

        ctx = _build_reminder_context(appt, client, settings)
        has_deposit = ctx["has_deposit"]
        deposit_paid = ctx["deposit_paid"]

        # Pick WA template: custom from settings → deposit-aware default → generic default
        custom_wa = getattr(settings, wa_template_attr, None) if wa_template_attr else None
        if custom_wa:
            chosen_wa = custom_wa
        elif has_deposit and not deposit_paid and wa_deposit_default:
            chosen_wa = wa_deposit_default
        else:
            chosen_wa = wa_default

        # Add deposit warning line if deposit pending and studio has it enabled
        if (has_deposit and not deposit_paid
                and getattr(settings, "deposit_warning_enabled", True)
                and ctx.get("payment_link")
                and chosen_wa == wa_default):
            chosen_wa = wa_deposit_default or wa_default

        wa_body = format_template(chosen_wa, ctx) if chosen_wa else None
        if client.phone and wa_body:
            db.add(MessageJob(
                studio_id=appt.studio_id,
                client_id=client.id,
                appointment_id=appt.id,
                channel="whatsapp",
                to_phone=client.phone,
                body=wa_body,
                scheduled_at=now,
                status="pending",
                reminder_type=reminder_type,
            ))
            count += 1

        # the owner's own e-mail text (the message templates screen) → the built-in e-mail
        email_template = (getattr(settings, email_template_attr, None) if email_template_attr else None) or email_default
        if email_template and client.email:
            email_body = format_template(email_template, ctx)
            db.add(MessageJob(
                studio_id=appt.studio_id,
                client_id=client.id,
                appointment_id=appt.id,
                channel="email",
                to_phone=client.email,
                body=email_body,
                scheduled_at=now,
                status="pending",
                reminder_type=f"{reminder_type}_email",
            ))
            count += 1

        studio = db.get(Studio, appt.studio_id)
        enqueue_push_to_customer_by_phone(
            db, appt.studio_id, client.phone,
            title=f"תזכורת: יש לך תור {_REMINDER_LABELS.get(reminder_type, 'בקרוב')} 📅",
            body=f"{ctx['appointment_title']} · {ctx['appointment_date']} בשעה {ctx['appointment_time']}" + (f" · {studio.name}" if studio else ""),
            deep_link=f"/me/business/{studio.slug}" if studio else "/me",
            reminder_type=reminder_type,
        )

    if count:
        db.commit()
    return count


def sweep_upcoming_reminders(db: Session) -> int:
    """תזכורת יום לפני התור — נשלחת כ-24 שעות מראש."""
    return _sweep_reminders_for_window(
        db,
        hours_ahead=24,
        window_hours=4,
        reminder_type="1day",
        enabled_attr="reminder_1_day_enabled",
        wa_template_attr="reminder_wa_template",
        email_template_attr="reminder_email_template",
        wa_default=(
            "היי {client_name} 👋\n"
            "תזכורת ידידותית — מחר יש לך תור!\n\n"
            "📋 {appointment_title}\n"
            "📅 {appointment_date} בשעה {appointment_time}\n\n"
            "מחכים לך!"
        ),
        wa_deposit_default=(
            "היי {client_name} 👋\n"
            "תזכורת ידידותית — מחר יש לך תור!\n\n"
            "📋 {appointment_title}\n"
            "📅 {appointment_date} בשעה {appointment_time}\n\n"
            "⚠️ שים לב: טרם שולמה מקדמה בסך ₪{deposit_amount}.\n"
            "לתשלום: {payment_link}\n\n"
            "מחכים לך!"
        ),
        email_default=(
            "<div dir='rtl' style='font-family:Arial,sans-serif;padding:20px'>"
            "<h2>תזכורת לתור מחר 📅</h2>"
            "<p>היי {client_name},</p>"
            "<p>רק מזכירים שיש לנו פגישה מחר — <strong>{appointment_title}</strong>.</p>"
            "<p><strong>מתי?</strong> {appointment_date} בשעה {appointment_time}</p>"
            "<p>נתראה!</p>"
            "</div>"
        ),
    )


def sweep_2hour_reminders(db: Session) -> int:
    """תזכורת כשעתיים לפני התור — only where the owner turned it on (reminder_2_hours_enabled, off by default). The
    hourly tick sees appointments 1.4–2.6 hours ahead, so each is caught once, about two hours before."""
    return _sweep_reminders_for_window(
        db,
        hours_ahead=2,
        window_hours=1.2,
        reminder_type="2hours",
        enabled_attr="reminder_2_hours_enabled",
        wa_template_attr="reminder_2h_wa_template",
        wa_default=(
            "היי {client_name} 👋\n"
            "מזכירים — התור שלך היום בשעה {appointment_time} 📋 {appointment_title}\n\n"
            "מחכים לך!"
        ),
    )


def sweep_7day_reminders(db: Session) -> int:
    """תזכורת שבוע לפני התור."""
    return _sweep_reminders_for_window(
        db,
        hours_ahead=7 * 24,
        window_hours=4,
        reminder_type="7day",
        enabled_attr="reminder_7_days_enabled",
        wa_template_attr="reminder_7day_wa_template",
        wa_default=(
            "היי {client_name} 👋\n"
            "רצינו להזכיר — בעוד שבוע יש לך תור!\n\n"
            "📋 {appointment_title}\n"
            "📅 {appointment_date} בשעה {appointment_time}\n\n"
            "מחכים לך!"
        ),
        wa_deposit_default=(
            "היי {client_name} 👋\n"
            "רצינו להזכיר — בעוד שבוע יש לך תור!\n\n"
            "📋 {appointment_title}\n"
            "📅 {appointment_date} בשעה {appointment_time}\n\n"
            "⚠️ טרם שולמה מקדמה בסך ₪{deposit_amount}.\n"
            "לתשלום: {payment_link}\n\n"
            "מחכים לך!"
        ),
        email_default=(
            "<div dir='rtl' style='font-family:Arial,sans-serif;padding:20px'>"
            "<h2>תזכורת לתור בעוד שבוע 📅</h2>"
            "<p>היי {client_name},</p>"
            "<p>רק מזכירים שיש תור ל-<strong>{appointment_title}</strong> בעוד שבוע.</p>"
            "<p><strong>מתי?</strong> {appointment_date} בשעה {appointment_time}</p>"
            "<p>נתראה!</p>"
            "</div>"
        ),
    )


def sweep_3day_reminders(db: Session) -> int:
    """תזכורת שלושה ימים לפני התור."""
    return _sweep_reminders_for_window(
        db,
        hours_ahead=3 * 24,
        window_hours=4,
        reminder_type="3day",
        enabled_attr="reminder_3_days_enabled",
        wa_template_attr="reminder_3day_wa_template",
        wa_default=(
            "היי {client_name} 👋\n"
            "תזכורת — בעוד שלושה ימים יש לך תור!\n\n"
            "📋 {appointment_title}\n"
            "📅 {appointment_date} בשעה {appointment_time}\n\n"
            "מחכים לך!"
        ),
        wa_deposit_default=(
            "היי {client_name} 👋\n"
            "תזכורת — בעוד שלושה ימים יש לך תור!\n\n"
            "📋 {appointment_title}\n"
            "📅 {appointment_date} בשעה {appointment_time}\n\n"
            "⚠️ טרם שולמה מקדמה בסך ₪{deposit_amount}.\n"
            "לתשלום: {payment_link}\n\n"
            "מחכים לך!"
        ),
        email_default=(
            "<div dir='rtl' style='font-family:Arial,sans-serif;padding:20px'>"
            "<h2>תזכורת לתור בעוד שלושה ימים 📅</h2>"
            "<p>היי {client_name},</p>"
            "<p>רק מזכירים שיש תור ל-<strong>{appointment_title}</strong> בעוד שלושה ימים.</p>"
            "<p><strong>מתי?</strong> {appointment_date} בשעה {appointment_time}</p>"
            "<p>נתראה!</p>"
            "</div>"
        ),
    )


def sweep_same_day_reminders(db: Session, hour: int | None = None) -> int:
    """תזכורת בוקר ביום התור — runs every hour of the morning; each business at the hour it chose (same_day_reminder_hour,
    8 unless changed — the owner, 2026-10-12). `hour` is the hour now in Israel; None (a test, a manual run): every
    business, whatever its hour."""
    now_utc = datetime.now(timezone.utc)
    today_il = now_utc.astimezone(_IL_TZ).date()

    # חלון: כל התורים של היום הנוכחי לפי שעון ישראל
    day_start_utc = _IL_TZ.localize(datetime.combine(today_il, datetime.min.time())).astimezone(timezone.utc)
    day_end_utc   = _IL_TZ.localize(datetime.combine(today_il, datetime.max.time())).astimezone(timezone.utc)

    stmt = (
        select(Appointment, Client, StudioSettings)
        .join(Client, Client.id == Appointment.client_id)
        .join(StudioSettings, StudioSettings.studio_id == Appointment.studio_id)
        .where(
            Appointment.status == "scheduled",
            Appointment.starts_at >= day_start_utc,
            Appointment.starts_at <= day_end_utc,
        )
    )
    rows = db.execute(stmt).all()
    count = 0

    for appt, client, settings in rows:
        if not getattr(settings, "same_day_reminder_enabled", True):
            continue
        if hour is not None and int(getattr(settings, "same_day_reminder_hour", 8) or 8) != hour:
            continue

        if _already_enqueued(db, appt.id, "same_day"):
            continue

        ctx = _build_reminder_context(appt, client, settings)
        has_deposit = ctx["has_deposit"]
        deposit_paid = ctx["deposit_paid"]
        deposit_warning_enabled = getattr(settings, "deposit_warning_enabled", True)

        custom_wa = getattr(settings, "same_day_reminder_wa_template", None)
        if custom_wa:
            wa_body = format_template(custom_wa, ctx)
        else:
            lines = [
                f"בוקר טוב {ctx['client_name']} ☀️",
                f"תזכורת — היום יש לך תור!",
                "",
                f"📋 {ctx['appointment_title']}",
                f"🕐 שעה {ctx['appointment_time']}",
            ]
            if ctx.get("studio_address"):
                lines += ["", f"📍 {ctx['studio_address']}"]
            if ctx.get("map_link"):
                lines.append(f"🗺️ ניווט: {ctx['map_link']}")
            if has_deposit and not deposit_paid and deposit_warning_enabled and ctx.get("payment_link"):
                lines += [
                    "",
                    f"⚠️ שים לב: טרם שולמה מקדמה בסך ₪{ctx['deposit_amount']}.",
                    f"לתשלום: {ctx['payment_link']}",
                ]
            lines += ["", "מחכים לך! 🙌"]
            wa_body = "\n".join(lines)

        if client.phone and wa_body:
            db.add(MessageJob(
                studio_id=appt.studio_id,
                client_id=client.id,
                appointment_id=appt.id,
                channel="whatsapp",
                to_phone=client.phone,
                body=wa_body,
                scheduled_at=now_utc,
                status="pending",
                reminder_type="same_day",
            ))
            count += 1

        # Email same-day reminder
        from app.services.email_center import studio_email_allowed as _email_ok
        if client.email and not _already_enqueued(db, appt.id, "same_day_email") \
                and _email_ok(db, appt.studio_id, "email_reminder_enabled"):
            from app.utils.email_templates import _email_base
            map_row = f'<tr><td style="padding:6px 12px 6px 0;color:#64748b;">🗺️ ניווט:</td><td><a href="{ctx["map_link"]}" style="color:#3b82f6;">לחץ כאן לניווט</a></td></tr>' if ctx.get("map_link") else ""
            deposit_row = f'<tr><td colspan="2" style="padding:8px;background:#fef9c3;border-radius:8px;color:#854d0e;">⚠️ טרם שולמה מקדמה בסך ₪{ctx["deposit_amount"]}. <a href="{ctx["payment_link"]}" style="color:#854d0e;">לתשלום לחץ כאן</a></td></tr>' if (has_deposit and not deposit_paid and deposit_warning_enabled and ctx.get("payment_link")) else ""
            _addr_row = ("<tr><td style='padding:6px 12px 6px 0;color:#64748b;'>📍 כתובת:</td><td style='font-weight:bold;'>" + ctx["studio_address"] + "</td></tr>") if ctx.get("studio_address") else ""
            email_html = (
                f"<p>בוקר טוב <strong>{ctx['client_name']}</strong> ☀️</p>"
                f"<p>תזכורת — <strong>היום יש לך תור!</strong></p>"
                f"<table style='border-collapse:collapse;margin:16px 0;font-size:14px;'>"
                f"<tr><td style='padding:6px 12px 6px 0;color:#64748b;'>📋 שירות:</td><td style='font-weight:bold;'>{ctx['appointment_title']}</td></tr>"
                f"<tr><td style='padding:6px 12px 6px 0;color:#64748b;'>🕐 שעה:</td><td style='font-weight:bold;'>{ctx['appointment_time']}</td></tr>"
                f"{_addr_row}"
                f"{map_row}"
                f"{deposit_row}"
                f"</table>"
                f"<p>מחכים לך! 🙌</p>"
            )
            db.add(MessageJob(
                studio_id=appt.studio_id,
                client_id=client.id,
                appointment_id=appt.id,
                channel="email",
                to_phone=client.email,
                subject=f"☀️ תזכורת לתור היום בשעה {ctx['appointment_time']}",
                body=_email_base("תזכורת לתור היום ☀️", email_html),
                scheduled_at=now_utc,
                status="pending",
                reminder_type="same_day_email",
            ))
            count += 1

        studio = db.get(Studio, appt.studio_id)
        enqueue_push_to_customer_by_phone(
            db, appt.studio_id, client.phone,
            title="תזכורת: יש לך תור היום ☀️",
            body=f"{ctx['appointment_title']} · שעה {ctx['appointment_time']}" + (f" · {studio.name}" if studio else ""),
            deep_link=f"/me/business/{studio.slug}" if studio else "/me",
            reminder_type="same_day",
        )

    if count:
        db.commit()
    log.info("sweep_same_day_reminders: enqueued %d messages for %s", count, today_il)
    return count


def sweep_birthday_messages(db: Session, studio_id=None, today=None) -> int:
    """Runs DAILY — sends a personal birthday WhatsApp + coupon to each club member, when the studio chose
    (birthday_send_timing): on the 1st of their birthday month, or 2 days before their birthday. A day the job did
    not run (the server down at 10:00) is caught up within the window (crud/birthday_coupon.birthday_send_window);
    the shared key keeps it to one message per birthday. Each MessageJob is per-client, so "who received / who
    didn't" shows in the birthday table.
    Pass studio_id to limit the sweep to a single studio (for manual triggers by studio owners)."""
    from app.models.client import Client
    from app.models.studio_settings import StudioSettings
    from app.crud.birthday_coupon import (birthday_message_key, birthday_message_sent, birthday_on,
                                          birthday_send_window, get_or_create_birthday_coupon)
    from sqlalchemy import extract
    import pytz

    now = datetime.now(timezone.utc)
    # Birthday matching is a calendar-date concept — the date in Israel.
    today_il = today or datetime.now(pytz.timezone("Asia/Jerusalem")).date()
    next_month = (today_il.replace(day=1) + timedelta(days=32)).replace(day=1)

    filters = [
        Client.is_club_member.is_(True),
        Client.is_active.is_(True),
        Client.birth_date.isnot(None),
        # this month's birthdays, and next month's (2 days before the 1st falls in this month)
        extract("month", Client.birth_date).in_([today_il.month, next_month.month]),
    ]
    if studio_id is not None:
        filters.append(Client.studio_id == studio_id)

    stmt = (
        select(Client, StudioSettings)
        .join(StudioSettings, StudioSettings.studio_id == Client.studio_id)
        .where(*filters)
    )
    rows = db.execute(stmt).all()
    count = 0
    from app.services.club import club_on
    club_cache: dict = {}

    for client, settings in rows:
        if not getattr(settings, "birthday_automation_enabled", True):
            continue
        if not club_on(db, client.studio_id, club_cache):     # the birthday benefit is the club's — not in the plan
            continue

        # A birthday benefit is marketing: only to clients who may receive it (app/services/marketing.py).
        if not may_receive_marketing(client):
            continue

        timing = getattr(settings, "birthday_send_timing", None) or "month_start"
        year = today_il.year if client.birth_date.month == today_il.month else next_month.year
        birthday = birthday_on(client.birth_date, year)
        send_from, send_until = birthday_send_window(timing, birthday)
        if not (send_from <= today_il <= send_until):
            continue
        target_month, target_year = birthday.month, birthday.year
        reminder_type_wa = birthday_message_key(target_year, target_month)
        if birthday_message_sent(db, client.id, target_year, target_month):
            continue
        if timing == "two_days":
            when = {0: "היום יום ההולדת שלך!", 1: "מחר יום ההולדת שלך!"}.get((birthday - today_il).days, "עוד יומיים יום ההולדת שלך!")
        else:
            when = "חודש יום ההולדת שלך הגיע!"

        from app.services.service_switches import birthday_percent
        discount_percent = birthday_percent(settings)
        coupon = get_or_create_birthday_coupon(
            db,
            studio_id=client.studio_id,
            client_id=client.id,
            month=target_month,
            year=target_year,
            discount_percent=discount_percent,
            client_name=client.full_name or "",
        )

        context = {
            "client_name": client.full_name,
            "benefit_percent": discount_percent,
            "coupon_code": coupon.code,
            "birth_day": client.birth_date.day if client.birth_date else "",
            "birth_month": target_month,
        }

        # Respect a studio's custom template if set; otherwise a warm, personal default worded for when it goes out.
        wa_template = settings.birthday_wa_template
        if not wa_template:
            wa_template = (
                "{client_name} יקר/ה, " + when + " 🎂✨\n"
                "רצינו להיות הראשונים לאחל לך מכל הלב — מזל טוב! 🎉\n"
                "הכנו לך מתנה אישית: {benefit_percent}% הנחה, במיוחד בשבילך לכבוד יום ההולדת ❤️\n\n"
                "קוד הקופון שלך: *{coupon_code}*\n"
                "נשמח לחגוג איתך 🥳"
            )

        if client.phone:
            wa_body = format_template(wa_template, context)
            db.add(MessageJob(
                studio_id=client.studio_id,
                client_id=client.id,
                channel="whatsapp",
                to_phone=client.phone,
                body=wa_body,
                scheduled_at=now,
                status="pending",
                reminder_type=reminder_type_wa,
            ))
            count += 1

        # Email birthday message
        from app.services.email_center import studio_email_allowed as _email_ok
        reminder_type_email = f"birthday_email-{target_year}-{target_month:02d}"
        if client.email and _email_ok(db, client.studio_id, "email_birthday_enabled"):
            already_email = db.scalar(
                select(MessageJob).where(
                    MessageJob.client_id == client.id,
                    MessageJob.reminder_type == reminder_type_email,
                )
            )
            if not already_email:
                from app.utils.email_templates import _email_base
                email_html = (
                    f"<p><strong>{context['client_name']}</strong> יקר/ה, {when} 🎂✨</p>"
                    f"<p>רצינו להיות הראשונים לאחל לך מכל הלב — מזל טוב! 🎉<br>"
                    f"הכנו לך מתנה אישית: <strong>{context['benefit_percent']}% הנחה</strong>, במיוחד בשבילך ליום המיוחד שלך ❤️</p>"
                    f"<div style='background:#fef9c3;border-radius:12px;padding:16px 20px;margin:20px 0;text-align:center;'>"
                    f"<div style='font-size:13px;color:#92400e;margin-bottom:6px;'>קוד הקופון שלך:</div>"
                    f"<div style='font-size:24px;font-weight:900;letter-spacing:4px;color:#1a1a2e;'>{context['coupon_code']}</div>"
                    f"</div>"
                    f"<p style='color:#64748b;font-size:13px;'>הקוד תקף לחודש {target_month}/{target_year}. הזן בקופה בעת התשלום.</p>"
                )
                db.add(MessageJob(
                    studio_id=client.studio_id,
                    client_id=client.id,
                    channel="email",
                    to_phone=client.email,
                    subject=f"🎂 {context['client_name']}, {when.rstrip('!')} — ומתנה מחכה לך!",
                    body=_email_base(f"{when} 🎂", email_html),
                    scheduled_at=now,
                    status="pending",
                    reminder_type=reminder_type_email,
                ))
                count += 1

    if count:
        db.commit()
    log.info("sweep_birthday_messages: enqueued %d birthday messages on %s", count, today_il)
    return count


def sweep_deposit_reminders(db: Session) -> int:
    """
    24 שעות אחרי קביעת תור שדורש מקדמה — אם המקדמה טרם שולמה/אושרה,
    שולחים ללקוח תזכורת לשלם מקדמה לשריון התור.
    לא נשלחת אם: payment_verified_at IS NOT NULL / deposit_amount_cents = 0 / כבר נשלחה.
    """
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(hours=48)
    window_end   = now - timedelta(hours=24)

    appts = db.scalars(
        select(Appointment).where(
            Appointment.deposit_amount_cents > 0,
            Appointment.payment_verified_at.is_(None),
            Appointment.status == "scheduled",
            Appointment.created_at >= window_start,
            Appointment.created_at <= window_end,
            # Only nudge for a deposit while the appointment still has real lead
            # time. Without this, an appointment booked 24-48h ago but scheduled
            # for *today* (or already past) still got a "your appointment is
            # waiting for a deposit" message — pointless and confusing. Same-day/
            # near appointments are still covered by the deposit-warning line in
            # their regular 1-day / same-day reminder.
            Appointment.starts_at >= now + timedelta(hours=24),
        )
    ).all()

    count = 0
    for appt in appts:
        if _already_enqueued(db, appt.id, "deposit_24h"):
            continue

        client = db.get(Client, appt.client_id)
        if not client or not client.phone:
            continue

        settings = db.get(StudioSettings, appt.studio_id)
        from app.services.service_switches import message_on
        if not settings or not message_on(settings, "deposit_reminder"):
            continue

        body = deposit_reminder_body(settings, client, appt)

        db.add(MessageJob(
            studio_id=appt.studio_id,
            client_id=appt.client_id,
            appointment_id=appt.id,
            channel="whatsapp",
            to_phone=client.phone,
            body=body,
            scheduled_at=now,
            status="pending",
            reminder_type="deposit_24h",
        ))
        count += 1

    if count:
        db.commit()
    log.info("sweep_deposit_reminders: enqueued %d deposit reminders", count)
    return count


def _format_lead_label(minutes: int) -> str:
    if minutes >= 7 * 24 * 60 and minutes % (7 * 24 * 60) == 0:
        weeks = minutes // (7 * 24 * 60)
        return "שבוע" if weeks == 1 else f"{weeks} שבועות"
    if minutes >= 24 * 60 and minutes % (24 * 60) == 0:
        days = minutes // (24 * 60)
        return "יום" if days == 1 else f"{days} ימים"
    if minutes >= 60 and minutes % 60 == 0:
        hours = minutes // 60
        return "שעה" if hours == 1 else f"{hours} שעות"
    return f"{minutes} דקות"


def _staff_reminder_already_sent(db: Session, rule_id, target_type: str, target_id, occurrence_date: date) -> bool:
    from app.models.staff_reminder_log import StaffReminderSentLog
    return bool(db.scalar(
        select(StaffReminderSentLog).where(
            StaffReminderSentLog.rule_id == rule_id,
            StaffReminderSentLog.target_type == target_type,
            StaffReminderSentLog.target_id == target_id,
            StaffReminderSentLog.occurrence_date == occurrence_date,
        )
    ))


def clock_in_needed(db: Session, studio_id, user_id, role: str | None, now: datetime | None = None) -> bool:
    """The barcode clock is on, the worker (not the owner) has appointments today and hasn't clocked in — the system
    asks them to scan it at the door (owner, 2026-10-13)."""
    from app.models.work_session import WorkSession
    from app.services import nfc_clock
    if not nfc_clock.on(db.get(StudioSettings, studio_id)) or not nfc_clock.clocks(db, studio_id, role):
        return False
    now = now or datetime.now(timezone.utc)
    if db.scalar(select(WorkSession.id).where(WorkSession.studio_id == studio_id, WorkSession.user_id == user_id,
                                              WorkSession.end_time.is_(None))):
        return False
    today = now.astimezone(_IL_TZ).date()
    start = _IL_TZ.localize(datetime.combine(today, datetime.min.time())).astimezone(timezone.utc)
    return bool(db.scalar(select(Appointment.id).where(
        Appointment.studio_id == studio_id, Appointment.artist_id == user_id, Appointment.status == "scheduled",
        Appointment.starts_at >= start, Appointment.starts_at < start + timedelta(days=1)).limit(1)))


def sweep_clock_in_nudges(db: Session) -> int:
    """With the NFC clock: a worker whose appointment starts within half an hour and who hasn't clocked in gets a push to
    touch the sticker at the door — once a day. A worker without the app: nothing (that's no failure)."""
    from app.models.user import User
    now = datetime.now(timezone.utc)
    rows = db.execute(
        select(Appointment).join(StudioSettings, StudioSettings.studio_id == Appointment.studio_id)
        .where(StudioSettings.nfc_clock_code.isnot(None), Appointment.status == "scheduled", Appointment.artist_id.isnot(None),
               Appointment.starts_at > now, Appointment.starts_at <= now + timedelta(minutes=30))
        .order_by(Appointment.starts_at)
    ).scalars().all()
    day_start = _IL_TZ.localize(datetime.combine(now.astimezone(_IL_TZ).date(), datetime.min.time())).astimezone(timezone.utc)
    count, seen = 0, set()
    for appt in rows:
        if appt.artist_id in seen:
            continue
        seen.add(appt.artist_id)
        worker = db.get(User, appt.artist_id)
        if worker is None or not clock_in_needed(db, appt.studio_id, worker.id, worker.role, now):
            continue
        if db.scalar(select(MessageJob.id).where(MessageJob.recipient_user_id == worker.id,
                                                 MessageJob.reminder_type == "clock_in_nudge",
                                                 MessageJob.created_at >= day_start)):
            continue
        db.add(MessageJob(
            studio_id=appt.studio_id, recipient_user_id=worker.id, appointment_id=appt.id, channel="push",
            subject="עוד לא החתמת כניסה",
            body=f"יש לך תור ב-{appt.starts_at.astimezone(_IL_TZ).strftime('%H:%M')} — סרוק/י את הברקוד שבכניסה כדי להחתים כניסה.",
            reminder_type="clock_in_nudge", scheduled_at=now, status="pending",
        ))
        count += 1
    if count:
        db.commit()
    return count


def sweep_staff_reminders(db: Session, window_minutes: int = 3) -> int:
    """Push reminders to studio staff themselves ('appointment starts in
    30 min', 'task starts in 2 hours') — configured per-studio as an
    admin-managed list of rules with arbitrary lead times (see
    StaffReminderRule), not the fixed 1day/3day/7day/same_day set used for
    customer-facing reminders. Runs every ~2-3 minutes (see main.py) — a
    coarse window like the customer sweeps use (hours) would fire a
    "30 minutes before" reminder hours early or late, since lead times here
    aren't fixed to round day/week boundaries."""
    from app.models.staff_reminder_rule import StaffReminderRule
    from app.models.staff_reminder_log import StaffReminderSentLog
    from app.models.task import Task
    from app.models.device_token import DeviceToken
    from app.api.task_routes import _expand_tasks
    from app.services.push_service import send_push_to_user
    from uuid import UUID as _UUID

    now = datetime.now(timezone.utc)
    rules = db.scalars(select(StaffReminderRule).where(StaffReminderRule.enabled == True)).all()
    if not rules:
        return 0

    rules_by_studio: dict = {}
    for r in rules:
        rules_by_studio.setdefault(r.studio_id, []).append(r)

    count = 0
    for studio_id, studio_rules in rules_by_studio.items():
        appt_rules = [r for r in studio_rules if r.applies_to in ("appointment", "both")]
        for rule in appt_rules:
            window_start = now + timedelta(minutes=rule.lead_minutes)
            window_end = window_start + timedelta(minutes=window_minutes)
            appts = db.scalars(
                select(Appointment).where(
                    Appointment.studio_id == studio_id,
                    Appointment.status == "scheduled",
                    Appointment.starts_at >= window_start,
                    Appointment.starts_at < window_end,
                )
            ).all()
            for appt in appts:
                occurrence_date = appt.starts_at.astimezone(_IL_TZ).date()
                if _staff_reminder_already_sent(db, rule.id, "appointment", appt.id, occurrence_date):
                    continue
                client = db.get(Client, appt.client_id) if appt.client_id else None
                local_time = appt.starts_at.astimezone(_IL_TZ).strftime("%H:%M")
                lead_label = _format_lead_label(rule.lead_minutes)
                send_push_to_user(
                    db, appt.artist_id,
                    title=f"תור מתחיל בעוד {lead_label} ⏰",
                    body=f"{(client.full_name if client else 'לקוח')} בשעה {local_time}" + (f" · {appt.title}" if appt.title else ""),
                    deep_link="/calendar",
                )
                db.add(StaffReminderSentLog(rule_id=rule.id, target_type="appointment", target_id=appt.id, occurrence_date=occurrence_date))
                count += 1

        task_rules = [r for r in studio_rules if r.applies_to in ("task", "both")]
        if task_rules:
            max_lead = max(r.lead_minutes for r in task_rules)
            today_il = now.astimezone(_IL_TZ).date()
            # +2 days buffer on top of the coarse minutes->days conversion,
            # so a lead time that isn't a round number of days (e.g. 90 min)
            # still covers "now" landing near midnight IL time.
            to_date = today_il + timedelta(days=(max_lead // 1440) + 2)
            tasks = db.scalars(select(Task).where(Task.studio_id == studio_id)).all()
            instances = _expand_tasks(list(tasks), today_il, to_date)
            studio_user_ids = list(db.scalars(
                select(DeviceToken.user_id).where(DeviceToken.studio_id == studio_id, DeviceToken.is_active == True).distinct()
            ).all())

            for rule in task_rules:
                window_start = now + timedelta(minutes=rule.lead_minutes)
                window_end = window_start + timedelta(minutes=window_minutes)
                for inst in instances:
                    if not inst.start_time:
                        continue
                    occ_date = date.fromisoformat(inst.date)
                    local_dt = _IL_TZ.localize(datetime.combine(occ_date, datetime.strptime(inst.start_time, "%H:%M").time()))
                    inst_utc = local_dt.astimezone(timezone.utc)
                    if not (window_start <= inst_utc < window_end):
                        continue
                    task_uuid = _UUID(inst.id)
                    if _staff_reminder_already_sent(db, rule.id, "task", task_uuid, occ_date):
                        continue
                    lead_label = _format_lead_label(rule.lead_minutes)
                    for uid in studio_user_ids:
                        send_push_to_user(db, uid, title=f"משימה בעוד {lead_label} 📌", body=inst.title, deep_link="/calendar")
                    db.add(StaffReminderSentLog(rule_id=rule.id, target_type="task", target_id=task_uuid, occurrence_date=occ_date))
                    count += 1

    if count:
        db.commit()
    log.info("sweep_staff_reminders: sent %d staff reminders", count)
    return count
