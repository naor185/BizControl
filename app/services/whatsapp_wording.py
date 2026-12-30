"""The business's own wording through Meta (the owner, 2026-12-31: "the same wording, only the sending changes").

Meta sends only texts it approved, with fields for what changes. So a ready message is split: what changes (the client's
name, the service, who gives it, a date, a time, a link, an amount, points, a code) becomes a field, and the rest stays
word for word. That text is what Meta approves. It is found again by its fingerprint, so a client gets either exactly
what the business wrote or nothing through Meta — never something close."""
from __future__ import annotations

import hashlib
import re

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.marketing import is_marketing
from app.services.whatsapp_templates import KINDS, clean

PREFIX = "bc_w_"
MAX_BODY = 1024
# a one-time text (typed by hand, a broadcast) has nothing to approve in advance
ONE_TIME = frozenset({"manual", "broadcast", "crm"})
_EXAMPLE = {"name": ("נועה", "Noa"), "text": ("פגישה", "Session"), "date": ("15/03/2027",) * 2, "time": ("14:30",) * 2,
            "link": ("https://www.biz-control.com/example",) * 2, "number": ("120",) * 2, "code": ("AB12CD34",) * 2}
_PATTERNS = (
    ("link", r"https?://[^\s<>\"]*[^\s<>\".,;:!?)]"),
    ("date", r"(?<!\d)\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?(?!\d)"),
    ("time", r"(?<!\d)\d{1,2}:\d{2}(?!\d)"),
    ("number", r"(?<=₪)\s?\d+(?:,\d{3})*(?:\.\d+)?|(?<![\d.,])\d+(?:,\d{3})*(?:\.\d+)?(?=\s?₪|\s?ש\"ח|\s+(?:נקודות|נק'|points?)\b)"
               r"|(?<=יתרה: )\d+(?:,\d{3})*|(?<=צברת )\d+(?:,\d{3})*"),
    ("code", r"\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{4,}\b"),
    ("text", r"(?<=יום )(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)(?=,)"),
)


def _business(db: Session, studio_id) -> tuple[str, str]:
    """Its name, and the phone it shows the public (never the private one for alerts)."""
    from app.models.studio import Studio
    from app.models.studio_settings import StudioSettings
    studio, s = db.get(Studio, studio_id), db.get(StudioSettings, studio_id)
    return clean(studio.name if studio else ""), clean((s.marketplace_whatsapp or s.marketplace_phone) if s else "")


def frame(db: Session, studio_id, kind: str | None, body: str, lang: str) -> str:
    """A message from BizControl's number, which serves many businesses (the owner, 2026-12-31): it opens with the
    business's name, says it's an automatic message nobody reads replies to, and sends questions to the business.
    The business's text between them stays as it is."""
    name, phone = _business(db, studio_id)
    if not name:
        return body
    ask = KINDS.get(kind or "") != ("team_update",)          # the business's own team doesn't need to be told whom to ask
    to = f"{name}: {phone}" if phone else name
    if lang == "en":
        top, foot = f"Message from *{name}*", ([f"Questions? Contact {to}"] if ask else []) + [
            "🤖 An automatic message from BizControl. Please don't reply to this message."]
    else:
        top, foot = f"הודעה מ-*{name}*", ([f"יש שאלות? אפשר לפנות ל{to}"] if ask else []) + [
            "🤖 הודעה אוטומטית ממערכת ההודעות של BizControl. אין להשיב להודעה זו."]
    return "\n".join([top, "", body.strip(), "", "—", *foot])


def _known(db: Session, job, shared: bool) -> list[tuple[str, str]]:
    """What the system itself put in this message."""
    from app.models.appointment import Appointment
    from app.models.client import Client
    from app.models.user import User
    out = []
    if shared:                              # one account for many businesses: the same wording is approved once for all
        out += [("text", v) for v in _business(db, job.studio_id)]
    client = db.get(Client, job.client_id) if job.client_id else None
    appt = db.get(Appointment, job.appointment_id) if job.appointment_id else None
    if client is not None:
        out.append(("name", client.full_name))
    if appt is not None:
        out.append(("text", appt.title))
        worker = db.get(User, appt.artist_id) if appt.artist_id else None
        if worker is not None:
            out.append(("text", worker.display_name))
    return [(k, clean(v)) for k, v in out if v and len(clean(v)) >= 2]


def split(body: str, known: list[tuple[str, str]]) -> tuple[str, list[str], list[str]] | None:
    """(the text with {{1}}…, the values, their kinds) — None when it can't be one of Meta's texts."""
    body = re.sub(r"\n{3,}", "\n\n", re.sub(r"[ \t]+", " ", (body or "").replace("\r", ""))).strip()
    for _, v in known:                      # a name typed with a line break or double spaces
        body = re.sub(r"\s+".join(map(re.escape, v.split())), lambda m, v=v: v, body)
    if not body or "{{" in body or "}}" in body:
        return None
    parts = [("link", _PATTERNS[0][1])] + [(k, re.escape(v) + r"(?!\w)") for k, v in sorted(set(known), key=lambda x: -len(x[1]))]
    parts += list(_PATTERNS[1:])
    kinds = [k for k, _ in parts]
    rx = re.compile("|".join(f"(?P<g{i}>{p})" for i, (_, p) in enumerate(parts)))
    found: list[list] = []                  # [start, end, kind]
    for m in rx.finditer(body):
        kind = kinds[int(m.lastgroup[1:])]
        if found and re.fullmatch(r" *", body[found[-1][1]:m.start()]):
            found[-1][1], found[-1][2] = m.end(), "text"        # Meta refuses two fields in a row — they become one
        else:
            found.append([m.start(), m.end(), kind])
    out, values, at = "", [], 0
    for start, end, _ in found:
        out += body[at:start] + "{{%d}}" % (len(values) + 1)
        values.append(body[start:end].strip())
        at = end
    out += body[at:]
    if out.startswith("{{"):                # nor a field that opens or closes the text
        out = "• " + out
    if out.endswith("}}"):
        out += "\n—"
    if len(out) > MAX_BODY or any(len(v) > 500 for v in values):
        return None
    return out, values, [k for _, _, k in found]


def of_job(db: Session, job, lang: str, shared: bool = False) -> dict | None:
    """The message as Meta would approve it: its name there, its text and its values. `shared` — from BizControl's own
    number, which never sends marketing (the owner, 2026-12-25)."""
    kind = getattr(job, "wa_kind", None) or getattr(job, "reminder_type", None)
    if kind in ONE_TIME or getattr(job, "media_url", None) or (shared and is_marketing(kind)):
        return None
    body = frame(db, job.studio_id, kind, job.body or "", lang) if shared else job.body
    cut = split(body, _known(db, job, shared))
    if cut is None:
        return None
    body, values, kinds = cut
    category = "MARKETING" if is_marketing(kind) else "UTILITY"
    name = PREFIX + hashlib.sha256(f"{category}|{lang}|{body}".encode()).hexdigest()[:24]
    return {"name": name, "text": body, "values": values, "kinds": kinds, "category": category, "kind": kind, "lang": lang}


def payload(w: dict) -> dict:
    """For approval — with made-up examples, never a real client's details."""
    component = {"type": "BODY", "text": w["text"]}
    if w["kinds"]:
        component["example"] = {"body_text": [[_EXAMPLE[k][w["lang"] == "en"] for k in w["kinds"]]]}
    return {"name": w["name"], "language": w["lang"], "category": w["category"], "components": [component]}


def recent(db: Session, studio_id, lang: str, days: int = 60, shared: bool = False) -> list[dict]:
    """The wordings this business really sent lately, the most used first."""
    from types import SimpleNamespace
    rows = db.execute(text("""
        SELECT studio_id, client_id, appointment_id, body, reminder_type, wa_kind, media_url FROM message_jobs
        WHERE studio_id = :s AND channel = 'whatsapp' AND status = 'sent' AND sent_at > NOW() - make_interval(days => :d)
        ORDER BY sent_at DESC LIMIT 1500"""), {"s": str(studio_id), "d": days}).mappings()
    out: dict[str, dict] = {}
    for r in rows:
        w = of_job(db, SimpleNamespace(**r), lang, shared)
        if w:
            out.setdefault(w["name"], {**w, "count": 0})["count"] += 1
    return sorted(out.values(), key=lambda w: -w["count"])
