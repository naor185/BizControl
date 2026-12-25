"""Emergency stops — one switch per risky flow, flipped by the superadmin, with no code change and no deploy (the
commercial plan, phase 0, S05 — the owner, 2026-12-25).

Stored in the existing platform_config table (key "kill:<name>", value "1" = stopped). Read with a short cache, so the
message queue (every 20 seconds, many jobs) doesn't ask the database for every message.

A stop loses nothing:
- "messages" — the whole queue (message_jobs: automations, reminders, receipts, broadcasts, push) waits; every job
  stays pending and goes out when the switch is back on (a reminder whose appointment has begun is dropped by the queue's
  own rule, as always).
- "whatsapp" — WhatsApp only, everywhere: the queue's WhatsApp jobs wait, a direct send (the client card, a broadcast,
  a test) is refused with a clear message; e-mail and push go on. For a day like the one a broadcast got a number
  blocked.
- "billing" — the businesses' automatic charge for their plan (services/platform_autopay): no business is charged;
  the charges due wait for the next run after the switch is back. Recording a payment by hand goes on.
One-time login codes are not stopped — a stop must never lock people out. More names (sponsored places) join here
when those flows are built."""
from __future__ import annotations

import time

from sqlalchemy import text
from sqlalchemy.orm import Session

SWITCHES = {
    "messages": "כל ההודעות (התור): אוטומציות, תזכורות, קבלות, תפוצות והתראות — מחכות בתור עד שמחזירים",
    "whatsapp": "WhatsApp בלבד, בכל מקום — האימייל וההתראות ממשיכים",
    # the commercial plan, X1: the businesses' automatic charge for their plan (services/platform_autopay)
    "billing": "החיוב האוטומטי של העסקים על המנוי — אף עסק לא מחויב עד שמחזירים; תשלום ידני ב־CRM ממשיך",
}
STOPPED_NOTE = {
    "messages": "עדיין לא נשלחה — שליחת ההודעות עצורה זמנית בסופר אדמין. תישלח מיד כשהשליחה תחזור.",
    "whatsapp": "עדיין לא נשלחה — שליחת WhatsApp עצורה זמנית בסופר אדמין. תישלח מיד כשהשליחה תחזור.",
}
REFUSED = "שליחת WhatsApp עצורה כרגע (מתג עצירה בסופר אדמין)"


class Stopped(RuntimeError):
    """A send refused because the superadmin stopped this flow."""

_TTL = 10.0                                  # seconds; a switch takes effect within this, everywhere
_cache: dict[str, tuple[float, bool]] = {}


def _key(name: str) -> str:
    return f"kill:{name}"


def _read(db: Session, name: str) -> bool:
    row = db.execute(text("SELECT value FROM platform_config WHERE key = :k"), {"k": _key(name)}).fetchone()
    return bool(row and (row[0] or "").strip() == "1")


def is_stopped(db: Session | None, name: str) -> bool:
    """True while the superadmin has this flow stopped. Never raises: a failure to read means 'not stopped'."""
    if name not in SWITCHES:
        return False
    hit = _cache.get(name)
    now = time.monotonic()
    if hit and now - hit[0] < _TTL:
        return hit[1]
    try:
        if db is not None:
            stopped = _read(db, name)
        else:
            from app.core import database as core_db
            s = core_db.SessionLocal()
            try:
                stopped = _read(s, name)
            finally:
                s.close()
    except Exception:
        return hit[1] if hit else False
    _cache[name] = (now, stopped)
    return stopped


def states(db: Session) -> list[dict]:
    """Every switch, its state and when it last changed — for the superadmin."""
    rows = {r[0]: (r[1], r[2]) for r in db.execute(
        text("SELECT key, value, updated_at FROM platform_config WHERE key LIKE 'kill:%'")).fetchall()}
    out = []
    for name, what in SWITCHES.items():
        value, at = rows.get(_key(name), (None, None))
        out.append({"name": name, "what": what, "stopped": (value or "").strip() == "1",
                    "changed_at": at.isoformat() if at else None})
    return out


def set_stopped(db: Session, name: str, stopped: bool) -> None:
    """Flip one switch (the caller logs who did it and commits)."""
    if name not in SWITCHES:
        raise ValueError(f"unknown switch: {name}")
    db.execute(text("""
        INSERT INTO platform_config (key, value, updated_at) VALUES (:k, :v, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    """), {"k": _key(name), "v": "1" if stopped else "0"})
    _cache.pop(name, None)


def clear_cache() -> None:
    _cache.clear()
