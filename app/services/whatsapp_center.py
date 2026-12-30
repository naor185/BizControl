"""The WhatsApp center: which provider each message goes through, Meta's numbers, what was really delivered, and whether
Green API may be turned off.

Everything starts off — with no number turned on, every message goes through Green API exactly as before.
- A business with its own Meta number turned on sends from it. BizControl's own number (studio_id NULL) sends the
  one-time codes and the company's messages; it serves every business without a Meta number of its own only if the
  superadmin allows it (`wa:platform_serves`) — sending for many businesses from one number needs Meta's approval.
- Clients keep getting the business's own wording (services/whatsapp_wording): Meta approves that text itself. Until it
  does, the message goes through Green API word for word; the general templates (services/whatsapp_templates) are only
  for when Green is off. Free text goes only within 24 hours of the client's own message. Anything else is decided BEFORE sending: Green API, or — with Green off — an e-mail (message_worker).
- A message Meta refused is never sent again through Green API: the client could get it twice.
"""
from __future__ import annotations

import json
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services import meta_whatsapp as meta
from app.services import whatsapp_templates as wt
from app.services import whatsapp_wording as wording
from app.services.credential_service import decrypt, encrypt
from app.services.marketing import is_marketing
from app.utils.logger import get_logger

log = get_logger(__name__)

SECRETS = {"token": "META_WHATSAPP_ACCESS_TOKEN", "app_secret": "META_WHATSAPP_APP_SECRET",
           "verify_token": "META_WHATSAPP_VERIFY_TOKEN"}
ESSENTIAL = ("appt_confirmed", "appt_reminder")        # a business's number isn't turned on without these
RANK = {"accepted": 0, "sent": 1, "delivered": 2, "read": 3}
WINDOW = timedelta(hours=24)
REMINDERS = ("1day", "3day", "7day", "same_day", "2hours")
NEW_A_DAY = 30              # new wordings sent for approval by themselves, per account


class NotCovered(ValueError):
    """Green API is off and Meta doesn't allow this message — the queue sends it by e-mail instead."""


# ── settings ─────────────────────────────────────────────────────────────────

def cfg(db: Session, key: str) -> str | None:
    row = db.execute(text("SELECT value FROM platform_config WHERE key = :k"), {"k": f"wa:{key}"}).fetchone()
    return row[0] if row else None


def set_cfg(db: Session, key: str, value: str | None) -> None:
    if value:
        db.execute(text("""INSERT INTO platform_config (key, value, updated_at) VALUES (:k, :v, NOW())
                           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()"""),
                   {"k": f"wa:{key}", "v": value})
    else:
        db.execute(text("DELETE FROM platform_config WHERE key = :k"), {"k": f"wa:{key}"})


def secret(db: Session, name: str) -> str | None:
    saved = cfg(db, name)
    if saved:
        try:
            return decrypt(saved)
        except Exception:
            log.error("[whatsapp_center] %s can't be read — save it again", name)
            return None
    return os.getenv(SECRETS[name]) or None


def set_secret(db: Session, name: str, value: str) -> None:
    set_cfg(db, name, encrypt(value))


def green_off(db: Session) -> bool:
    return cfg(db, "green_off") == "1"


# ── numbers ──────────────────────────────────────────────────────────────────

def _numbers(db: Session, where: str = "TRUE", **p) -> list[dict]:
    return [dict(r) for r in db.execute(text(f"SELECT * FROM whatsapp_numbers WHERE {where} ORDER BY created_at"), p).mappings()]


def number(db: Session, number_id) -> dict | None:
    return next(iter(_numbers(db, "id = :i", i=str(number_id))), None)


def token_of(db: Session, n: dict) -> str:
    token = None
    if n["token_encrypted"]:
        try:
            token = decrypt(n["token_encrypted"])
        except Exception:
            token = None
    else:
        token = secret(db, "token")
    if not token:
        raise meta.MetaError("לא הוגדר מפתח גישה של Meta")
    return token


def sender(db: Session, studio_id) -> dict | None:
    """The Meta number this message goes from, or None — Green API."""
    if studio_id:
        own = _numbers(db, "studio_id = :s AND active", s=str(studio_id))
        if own:
            return own[0]
        if cfg(db, "platform_serves") != "1":
            return None
    return next(iter(_numbers(db, "studio_id IS NULL AND active")), None)


def _own_green(db: Session, studio_id) -> bool:
    return bool(db.execute(text("""SELECT 1 FROM studio_settings WHERE studio_id = :s AND whatsapp_provider = 'green_api'
                                   AND COALESCE(whatsapp_instance_id, '') <> ''"""), {"s": str(studio_id)}).fetchone())


def connect(db: Session, studio_id, waba_id: str, phone_number_id: str, token: str | None) -> dict:
    """Checked with Meta first; saved turned off."""
    n = {"waba_id": waba_id, "phone_number_id": phone_number_id, "token_encrypted": encrypt(token) if token else None}
    t = token or token_of(db, n)
    state = meta.number_state(phone_number_id, waba_id, t)
    if not state["webhook"]:
        meta.subscribe(waba_id, t)
        state["webhook"] = True
    nid = str(uuid.uuid4())
    db.execute(text("""INSERT INTO whatsapp_numbers (id, studio_id, waba_id, phone_number_id, token_encrypted, state, checked_at)
                       VALUES (:i, :s, :w, :p, :t, CAST(:st AS jsonb), NOW())"""),
               {"i": nid, "s": str(studio_id) if studio_id else None, "w": waba_id, "p": phone_number_id,
                "t": n["token_encrypted"], "st": json.dumps(state)})
    db.flush()
    sync_templates(db, waba_id, t)
    return number(db, nid)


def refresh(db: Session, n: dict) -> dict:
    """Ask Meta for the number's state and its templates. A failure is kept and shown; it never turns sending off."""
    try:
        t = token_of(db, n)
        state = meta.number_state(n["phone_number_id"], n["waba_id"], t)
        sync_templates(db, n["waba_id"], t)
        db.execute(text("UPDATE whatsapp_numbers SET state = CAST(:s AS jsonb), checked_at = NOW(), last_error = NULL WHERE id = :i"),
                   {"s": json.dumps(state), "i": n["id"]})
    except meta.MetaError as e:
        db.execute(text("UPDATE whatsapp_numbers SET last_error = :e, checked_at = NOW() WHERE id = :i"),
                   {"e": str(e), "i": n["id"]})
    return number(db, n["id"])


# ── templates ────────────────────────────────────────────────────────────────

def _save_template(db: Session, waba_id, name, language, status, category=None, reason=None) -> None:
    db.execute(text("""
        INSERT INTO whatsapp_templates (waba_id, name, language, status, category, reason) VALUES (:w, :n, :l, :s, :c, :r)
        ON CONFLICT (waba_id, name, language) DO UPDATE SET status = EXCLUDED.status,
            category = COALESCE(EXCLUDED.category, whatsapp_templates.category), reason = EXCLUDED.reason, updated_at = NOW()
    """), {"w": waba_id, "n": name, "l": language, "s": str(status).upper()[:32], "c": category, "r": reason})


def sync_templates(db: Session, waba_id: str, token: str) -> None:
    ours = {t.name for t in wt.TEMPLATES.values()}
    rows = [r for r in meta.templates(waba_id, token) if r.get("name") in ours or str(r.get("name")).startswith(wording.PREFIX)]
    there = {(r["name"], r.get("language") or "") for r in rows}
    for old in template_rows(db, waba_id):
        if (old["name"], old["language"]) not in there:
            db.execute(text("DELETE FROM whatsapp_templates WHERE waba_id = :w AND name = :n AND language = :l"),
                       {"w": waba_id, "n": old["name"], "l": old["language"]})
    for r in rows:
        reason = r.get("rejected_reason")
        _save_template(db, waba_id, r["name"], r.get("language") or "", r.get("status") or "", r.get("category"),
                       None if reason in (None, "NONE") else str(reason))


def submit_templates(db: Session, n: dict) -> dict:
    """Send Meta the templates this account doesn't have yet, in Hebrew and English."""
    t = token_of(db, n)
    sync_templates(db, n["waba_id"], t)
    have = {(r["name"], r["language"]) for r in template_rows(db, n["waba_id"])}
    sent, errors = 0, []
    for tpl in wt.TEMPLATES.values():
        if tpl is wt.CODE and n["studio_id"]:
            continue                                      # codes go only from BizControl's own number
        for lang in ("he", "en"):
            if (tpl.name, lang) in have:
                continue
            try:
                r = meta.create_template(n["waba_id"], t, wt.creation_payload(tpl, lang))
                _save_template(db, n["waba_id"], tpl.name, lang, r.get("status") or "PENDING", r.get("category") or tpl.category)
                sent += 1
            except meta.MetaError as e:
                errors.append(f"{tpl.label} ({lang}): {e}")
    return {"submitted": sent, "errors": errors}


def _served(db: Session, n: dict) -> list:
    """The businesses whose messages go from this number."""
    if n["studio_id"]:
        return [n["studio_id"]]
    if cfg(db, "platform_serves") != "1":
        return []
    return [r[0] for r in db.execute(text("""SELECT id FROM studios s WHERE is_active AND NOT EXISTS (
        SELECT 1 FROM whatsapp_numbers w WHERE w.studio_id = s.id AND w.active)"""))]


def wordings(db: Session, n: dict) -> list[dict]:
    """The business's own texts and where each stands with Meta."""
    from app.core.i18n import studio_locale
    rows = {(r["name"], r["language"]): r for r in template_rows(db, n["waba_id"])}
    found: dict[tuple, dict] = {}
    for sid in _served(db, n):
        for w in wording.recent(db, sid, studio_locale(db, sid), shared=not n["studio_id"]):
            found.setdefault((w["name"], w["lang"]), {**w, "count": 0})["count"] += w["count"]
    out = []
    for w in sorted(found.values(), key=lambda w: -w["count"]):
        r = rows.get((w["name"], w["lang"]))
        moved = r["category"] if r and r["category"] and r["category"] != w["category"] else None
        out.append({**w, "status": r["status"] if r else None, "reason": r["reason"] if r else None, "moved_to": moved,
                    "ready": bool(r and r["status"] == "APPROVED" and not moved)})
    return out


def submit_wordings(db: Session, n: dict, limit: int = 100) -> dict:
    t, sent, errors = token_of(db, n), 0, []
    for w in [w for w in wordings(db, n) if not w["status"]][:limit]:
        try:
            _submit_wording(db, n, t, w)
            sent += 1
        except meta.MetaError as e:
            errors.append(f"{wt.label(wt.group(w['kind']))}: {e}")
    return {"submitted": sent, "errors": errors}


def _submit_wording(db: Session, n: dict, token: str, w: dict) -> None:
    r = meta.create_template(n["waba_id"], token, wording.payload(w))
    _save_template(db, n["waba_id"], w["name"], w["lang"], r.get("status") or "PENDING", r.get("category") or w["category"])


def _own_wording(db: Session, n: dict, job, lang: str) -> dict | None:
    """This message in the business's own words, if Meta approved them. A new wording is sent for approval by itself."""
    w = wording.of_job(db, job, lang, shared=not n["studio_id"]) if job is not None else None
    if w is None:
        return None
    row = db.execute(text("SELECT status, category FROM whatsapp_templates WHERE waba_id = :w AND name = :n AND language = :l"),
                     {"w": n["waba_id"], "n": w["name"], "l": lang}).fetchone()
    if row:
        return w if row[0] == "APPROVED" and (not row[1] or row[1] == w["category"]) else None
    today = db.execute(text("""SELECT COUNT(*) FROM whatsapp_templates WHERE waba_id = :w AND name LIKE 'bc_w_%'
                               AND created_at > NOW() - INTERVAL '1 day'"""), {"w": n["waba_id"]}).scalar()
    if today < NEW_A_DAY:
        try:
            _submit_wording(db, n, token_of(db, n), w)
        except meta.MetaError as e:
            log.warning("[whatsapp_center] a wording wasn't accepted for approval: %s", e)
            if not e.retry:                 # shown in the center, and not sent again with every message
                _save_template(db, n["waba_id"], w["name"], lang, "REJECTED", w["category"], str(e)[:300])
    return None


def template_rows(db: Session, waba_id: str) -> list[dict]:
    return [dict(r) for r in db.execute(text("SELECT * FROM whatsapp_templates WHERE waba_id = :w"), {"w": waba_id}).mappings()]


def approved(db: Session, waba_id: str, key: str, lang: str) -> bool:
    """Approved, and still in the category it was written for — Meta may move one to marketing, which costs more and may
    be held back, so it stops being used for a service message."""
    t = wt.TEMPLATES[key]
    row = db.execute(text("SELECT status, category FROM whatsapp_templates WHERE waba_id = :w AND name = :n AND language = :l"),
                     {"w": waba_id, "n": t.name, "l": lang}).fetchone()
    return bool(row and row[0] == "APPROVED" and (not row[1] or row[1] == t.category))


def _fields(db: Session, job) -> dict[str, str]:
    from app.models.appointment import Appointment
    from app.models.client import Client
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    import pytz
    studio = db.get(Studio, job.studio_id)
    client = db.get(Client, job.client_id) if job.client_id else None
    appt = db.get(Appointment, job.appointment_id) if job.appointment_id else None
    out = {"business": studio.name if studio else "", "client": client.full_name if client else ""}
    if appt is not None:
        s = db.get(StudioSettings, job.studio_id)
        at = appt.starts_at.astimezone(pytz.timezone(getattr(s, "timezone", None) or "Asia/Jerusalem"))
        out.update(date=at.strftime("%d/%m/%Y"), time=at.strftime("%H:%M"))
    # the business's own text may hold other links too (navigation, portfolio) — only the message's own page counts
    for url in re.findall(r"https?://[^\s<>\"]+", job.body or ""):
        if re.search(r"/(pay|receipt|health)/", url):
            out["link"] = url.rstrip(".,;:!?)")
            break
    if appt is not None and "link" not in out and (appt.deposit_amount_cents or 0) > 0 and appt.payment_verified_at is None:
        from app.crud.automation import pay_link
        out["link"] = pay_link(appt)
    return {k: wt.clean(v) for k, v in out.items()}


def _template_for(db: Session, n: dict, job, kind: str | None, lang: str):
    """(template, its values) — the first one approved whose fields are all known."""
    if job is None or kind not in wt.KINDS:
        return None
    fields = _fields(db, job)
    for key in wt.KINDS[kind]:
        t = wt.TEMPLATES[key]
        if all(fields.get(p) for p in t.params) and approved(db, n["waba_id"], key, lang):
            return t, [fields[p] for p in t.params]
    return None


def _window_open(db: Session, n: dict, phone: str) -> bool:
    row = db.execute(text("SELECT last_inbound_at FROM whatsapp_windows WHERE phone_number_id = :n AND phone = :p"),
                     {"n": n["phone_number_id"], "p": phone}).fetchone()
    return bool(row and datetime.now(timezone.utc) - row[0] < WINDOW - timedelta(minutes=5))


# ── sending ──────────────────────────────────────────────────────────────────

def _record(db: Session, n: dict, phone: str, wamid: str | None, *, studio_id=None, job_id=None, kind=None,
            template=None, is_test=False, error: meta.MetaError | None = None) -> dict:
    row = db.execute(text("""
        INSERT INTO whatsapp_deliveries (wamid, number_id, studio_id, job_id, kind, template, phone_tail, is_test, status,
                                         error_code, error_text, failed_at)
        VALUES (:w, :n, :s, :j, :k, :t, :p, :test, :st, :ec, :et, CASE WHEN :st = 'failed' THEN NOW() END)
        ON CONFLICT (wamid) DO UPDATE SET number_id = EXCLUDED.number_id, studio_id = EXCLUDED.studio_id,
            job_id = EXCLUDED.job_id, kind = EXCLUDED.kind, template = EXCLUDED.template,
            phone_tail = EXCLUDED.phone_tail, is_test = EXCLUDED.is_test
        RETURNING id, status, error_code, error_text
    """), {"w": wamid, "n": n["id"], "s": str(studio_id) if studio_id else None, "j": str(job_id) if job_id else None,
           "k": (kind or "")[:40] or None, "t": template, "p": phone[-4:], "test": is_test,
           "st": "failed" if error else "accepted", "ec": error.code if error else None,
           "et": str(error)[:500] if error else None}).mappings().one()
    db.commit()
    return dict(row)


def _deliver(db: Session, n: dict, phone: str, send, **about) -> dict:
    try:
        wamid = send(n["phone_number_id"], token_of(db, n), phone)
    except meta.MetaError as e:
        _record(db, n, phone, None, error=e, **about)
        raise
    row = _record(db, n, phone, wamid, **about)
    if row["status"] == "failed":                         # Meta's "failed" report was here before us
        raise meta.MetaError(meta.explain(row["error_code"], row["error_text"] or ""), row["error_code"])
    return row


def try_send(db: Session, to_phone: str, body: str, studio_id, job=None, media_url: str | None = None) -> str | None:
    """Send through Meta if this message belongs there. None — it doesn't, and the caller goes on to Green API;
    otherwise the number it went from. Raises MetaError when Meta refused, NotCovered when nothing may send it."""
    n = sender(db, studio_id)
    if n is not None:
        from app.core.i18n import studio_locale
        kind = (getattr(job, "wa_kind", None) or getattr(job, "reminder_type", None)) if job is not None else "manual"
        phone = meta.normalize_phone(to_phone)
        lang = studio_locale(db, studio_id) if studio_id else "he"
        about = {"studio_id": studio_id, "job_id": getattr(job, "id", None), "kind": wt.group(kind)}
        own = _own_wording(db, n, job, lang)
        if own:
            _deliver(db, n, phone, lambda pid, tok, to: meta.send_template(pid, tok, to, own["name"], lang, own["values"]),
                     template="own", **about)
            return n["phone_number_id"]
        # not approved yet: Green API sends it word for word; the general template only when Green is off
        found = _template_for(db, n, job, kind, lang) if green_off(db) else None
        if found:
            t, values = found
            _deliver(db, n, phone, lambda pid, tok, to: meta.send_template(pid, tok, to, t.name, lang, values),
                     template=t.key, **about)
            return n["phone_number_id"]
        if n["studio_id"] is None and studio_id:
            body = wording.frame(db, studio_id, kind, body, lang)
        if body and not media_url and not is_marketing(kind) and _window_open(db, n, phone):
            _deliver(db, n, phone, lambda pid, tok, to: meta.send_text(pid, tok, to, body), **about)
            return n["phone_number_id"]
    if green_off(db):
        raise NotCovered("אין להודעה הזאת תבנית מאושרת ב-WhatsApp הרשמי, והלקוח לא כתב ב-24 השעות האחרונות")
    return None


def send_code(db: Session | None, to_phone: str, code: str) -> bool:
    """A one-time code from BizControl's own number. False — the caller sends it the way it always did; a second copy of
    a code does no harm, being locked out does."""
    if db is None:
        return False
    try:
        n = sender(db, None)
        if n is None or not approved(db, n["waba_id"], "code", "he"):
            return False
        _deliver(db, n, meta.normalize_phone(to_phone),
                 lambda pid, tok, to: meta.send_template(pid, tok, to, wt.CODE.name, "he", [code], code=True),
                 kind="code", template="code")
        return True
    except Exception as e:
        log.warning("[whatsapp_center] a code didn't go through Meta: %s", e)
        try:
            db.rollback()
        except Exception:
            pass
        return False


def send_test(db: Session, n: dict, template_key: str, to_phone: str, lang: str = "he") -> dict:
    t = wt.TEMPLATES[template_key]
    if not approved(db, n["waba_id"], template_key, lang):
        raise ValueError("התבנית הזאת עוד לא מאושרת ב-Meta")
    values = [wt.EXAMPLE[p][lang] for p in t.params]
    return _deliver(db, n, meta.normalize_phone(to_phone),
                    lambda pid, tok, to: meta.send_template(pid, tok, to, t.name, lang, values, code=t is wt.CODE),
                    studio_id=n["studio_id"], kind="test", template=t.key, is_test=True)


# ── what Meta reports (webhook) ──────────────────────────────────────────────

def _when(ts) -> datetime:
    try:
        return datetime.fromtimestamp(int(ts), timezone.utc)
    except (TypeError, ValueError, OverflowError, OSError):
        return datetime.now(timezone.utc)


def on_status(db: Session, s: dict) -> None:
    """sent / delivered / read / failed. They may arrive twice or out of order; one never takes a message back."""
    wamid, status = s.get("id"), s.get("status")
    if not isinstance(wamid, str) or status not in ("sent", "delivered", "read", "failed"):
        return
    err = (s.get("errors") or [{}])[0] if status == "failed" else {}
    code = err.get("code") if isinstance(err.get("code"), int) else None
    why = meta.explain(code, str(err.get("title") or ""))[:500] if status == "failed" else None
    db.execute(text("INSERT INTO whatsapp_deliveries (wamid) VALUES (:w) ON CONFLICT (wamid) DO NOTHING"), {"w": wamid})
    row = db.execute(text("SELECT id, status, job_id FROM whatsapp_deliveries WHERE wamid = :w FOR UPDATE"), {"w": wamid}).fetchone()
    now_is = row[1]
    if now_is == "failed" or (status == "failed" and RANK[now_is] >= 2):
        return
    better = status == "failed" or RANK[status] > RANK[now_is]
    # "read" also means delivered — Meta may skip that report
    stamps = ", ".join(f"{c}_at = COALESCE({c}_at, :at)" for c in (("delivered", "read") if status == "read" else (status,)))
    db.execute(text(f"UPDATE whatsapp_deliveries SET {stamps}, status = :new, error_code = :ec, error_text = :et WHERE id = :i"),
               {"at": _when(s.get("timestamp")), "new": status if better else now_is,
                "ec": code, "et": why, "i": row[0]})
    if status == "failed" and row[2]:
        from app.models.message_job import MessageJob
        from app.services.message_worker import _notify_message_failed
        job = db.get(MessageJob, row[2])
        if job is not None and job.status == "sent":
            job.status, job.last_error = "failed", why
            _notify_message_failed(db, job)


def on_event(db: Session, data: dict) -> None:
    """One signed report from Meta."""
    set_cfg(db, "webhook_at", datetime.now(timezone.utc).isoformat())
    for entry in data.get("entry") or []:
        waba = str(entry.get("id") or "")
        for change in entry.get("changes") or []:
            v, field = change.get("value") or {}, change.get("field")
            if field == "message_template_status_update" and v.get("message_template_name"):
                reason = v.get("reason")
                _save_template(db, waba, v["message_template_name"], v.get("message_template_language") or "",
                               v.get("event") or "", None, None if reason in (None, "NONE") else str(reason))
            elif field == "template_category_update" and v.get("message_template_name") and v.get("new_category"):
                db.execute(text("""UPDATE whatsapp_templates SET category = :c, updated_at = NOW()
                                   WHERE waba_id = :w AND name = :n AND language = :l"""),
                           {"c": v["new_category"], "w": waba, "n": v["message_template_name"],
                            "l": v.get("message_template_language") or ""})
            elif field == "messages":
                pid = str((v.get("metadata") or {}).get("phone_number_id") or "")
                n = next(iter(_numbers(db, "phone_number_id = :p", p=pid)), None)
                if n is None:
                    continue                              # not a number of ours
                for s in v.get("statuses") or []:
                    on_status(db, s)
                names = {c.get("wa_id"): (c.get("profile") or {}).get("name") for c in v.get("contacts") or []}
                for m in v.get("messages") or []:
                    _on_message(db, n, m, names)


def _on_message(db: Session, n: dict, m: dict, names: dict) -> None:
    phone = str(m.get("from") or "")
    if not phone.isdigit():
        return
    db.execute(text("""INSERT INTO whatsapp_windows (phone_number_id, phone, last_inbound_at) VALUES (:n, :p, :at)
                       ON CONFLICT (phone_number_id, phone) DO UPDATE
                       SET last_inbound_at = GREATEST(whatsapp_windows.last_inbound_at, EXCLUDED.last_inbound_at)"""),
               {"n": n["phone_number_id"], "p": phone, "at": min(_when(m.get("timestamp")), datetime.now(timezone.utc))})
    body = (m.get("text") or {}).get("body") or (m.get("button") or {}).get("text") or ""
    if body and n["studio_id"] and n["active"]:           # as with Green API: "הסר", or a new lead
        from app.api.webhook_routes import _auto_lead, _unsubscribe_reply
        if not _unsubscribe_reply(db, n["studio_id"], phone, body):
            _auto_lead(db, n["studio_id"], "whatsapp", phone, names.get(phone), body)


# ── turning on, and turning Green API off ────────────────────────────────────

def _check(key: str, ok: bool, label: str, detail: str = "") -> dict:
    return {"key": key, "ok": bool(ok), "label": label, "detail": detail}


def number_checks(db: Session, n: dict) -> list[dict]:
    """What must be true before a number starts sending."""
    st = n["state"] or {}
    fresh = n["checked_at"] and datetime.now(timezone.utc) - n["checked_at"] < timedelta(days=1)
    need = ESSENTIAL if n["studio_id"] else ("code",)
    from app.core.i18n import studio_locale
    lang = studio_locale(db, n["studio_id"]) if n["studio_id"] else "he"
    missing = [wt.TEMPLATES[k].label for k in need if not approved(db, n["waba_id"], k, lang)]
    waiting = []
    for kinds, name in ((("appt_confirmed", "new_appointment"), "אישור תור"), (REMINDERS, "תזכורת לתור")):
        used = next((w for w in wordings(db, n) if w["kind"] in kinds), None)       # the one it uses most
        if used and not used["ready"]:
            waiting.append(name)
    tested = db.execute(text("""SELECT 1 FROM whatsapp_deliveries WHERE number_id = :i AND is_test
                                AND status IN ('delivered', 'read') LIMIT 1"""), {"i": n["id"]}).fetchone()
    return [
        _check("connected", st.get("status") == "CONNECTED" and fresh and not n["last_error"], "המספר פעיל ב-Meta",
               n["last_error"] or (st.get("status") or "")),
        _check("webhook", st.get("webhook") and secret(db, "app_secret") and cfg(db, "webhook_at"),
               "Meta מדווחת לנו על מסירה", "" if cfg(db, "webhook_at") else "עוד לא הגיע דיווח חתום"),
        _check("templates", not missing, "התבניות ההכרחיות מאושרות", ", ".join(missing)),
        *([_check("wording", not waiting, "הנוסח שלכם לאישור תור ולתזכורת מאושר", ", ".join(waiting))] if _served(db, n) else []),
        _check("test", tested, "הודעת בדיקה הגיעה לטלפון"),
    ]


def coverage(db: Session) -> list[dict]:
    """The kinds of WhatsApp sent in the last 30 days, and how each would go through Meta."""
    by_email = set(json.loads(cfg(db, "by_email") or "[]"))
    counts: dict[str, int] = {}
    for kind, c in db.execute(text("""SELECT COALESCE(wa_kind, reminder_type), COUNT(*) FROM message_jobs
            WHERE channel = 'whatsapp' AND status = 'sent' AND sent_at > NOW() - INTERVAL '30 days' GROUP BY 1""")):
        counts[wt.group(kind)] = counts.get(wt.group(kind), 0) + c
    return [{"kind": k, "label": wt.label(k), "count": counts[k], "template": wt.KINDS[k][0] if k in wt.KINDS else None,
             "marketing": is_marketing(k) or k == "birthday", "by_email": k in by_email}
            for k in sorted(counts, key=lambda k: -counts[k])]


def businesses(db: Session) -> list[dict]:
    """Every active business: what it sends through now, and how much in 30 days."""
    rows = db.execute(text("""
        SELECT s.id, s.name, COALESCE(j.c, 0) AS sent
        FROM studios s LEFT JOIN (
            SELECT studio_id, COUNT(*) c FROM message_jobs WHERE channel = 'whatsapp' AND status = 'sent'
            AND sent_at > NOW() - INTERVAL '30 days' GROUP BY studio_id) j ON j.studio_id = s.id
        WHERE s.is_active ORDER BY sent DESC, s.name""")).mappings().all()
    out = []
    for r in rows:
        n = sender(db, r["id"])
        provider = ("meta" if n["studio_id"] else "meta_platform") if n else (
            "none" if green_off(db) else "green" if _own_green(db, r["id"]) else "green_platform")
        out.append({"id": str(r["id"]), "name": r["name"], "sent_30d": r["sent"], "provider": provider})
    return out


def readiness(db: Session) -> list[dict]:
    """Everything that has to be proven before Green API may be turned off — by what really arrived, not by settings."""
    def real(where: str) -> int:
        return db.execute(text(f"""SELECT COUNT(*) FROM whatsapp_deliveries WHERE NOT is_test
            AND status IN ('delivered', 'read') AND created_at > NOW() - INTERVAL '14 days' AND {where}""")).scalar()
    reminders = "kind IN ('1day', '3day', '7day', 'same_day', '2hours')"
    confirmed = "kind IN ('appt_confirmed', 'new_appointment')"
    active = _numbers(db, "active")
    platform = next((n for n in active if n["studio_id"] is None), None)
    bad = [n for n in active if not all(c["ok"] for c in number_checks(db, n) if c["key"] != "test")]
    left = [b["name"] for b in businesses(db) if b["sent_30d"] and not b["provider"].startswith("meta")]
    from app.core.i18n import studio_locale
    kinds = [k for k in coverage(db) if not k["marketing"] and not k["by_email"]]
    langs = {(n["waba_id"], studio_locale(db, n["studio_id"]) if n["studio_id"] else "he") for n in active}
    unready = {wt.group(w["kind"]) for n in active for w in wordings(db, n) if not w["ready"]}
    seen = {wt.group(w["kind"]) for n in active for w in wordings(db, n)}
    gaps = [k["label"] for k in kinds if k["kind"] in unready or (k["kind"] not in seen and (
            not k["template"] or not langs or not all(approved(db, w, k["template"], lang) for w, lang in langs)))]
    total, failed = db.execute(text("""SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'failed') FROM whatsapp_deliveries
        WHERE NOT is_test AND created_at > NOW() - INTERVAL '7 days'""")).one()
    return [
        _check("platform", platform, "המספר של BizControl עובר דרך Meta"),
        _check("numbers", active and not bad, "כל המספרים הפעילים תקינים", ", ".join((n["state"] or {}).get("display_phone_number") or "" for n in bad)),
        _check("codes", real("kind = 'code'"), "קוד אימות אמיתי הגיע ללקוח"),
        _check("confirmations", real(confirmed), "אישור תור אמיתי הגיע ללקוח"),
        _check("reminders", real(reminders), "תזכורת אמיתית הגיעה ללקוח"),
        _check("businesses", not left, "כל העסקים ששולחים הודעות עברו", ", ".join(left[:15])),
        _check("kinds", not gaps, "הנוסח של כל סוגי ההודעות מאושר, או שהוחלט לשלוח במייל", ", ".join(gaps)),
        _check("failures", total and failed / total < 0.05, "פחות מ-5% כשלים בשבוע האחרון", f"{failed}/{total}"),
    ]
