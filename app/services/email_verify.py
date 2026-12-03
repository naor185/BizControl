"""E-mail verification for a business that signed up by itself: one e-mail with a link AND a 6-digit code.

The owner (2026-12-03): a phone's mail app didn't open the link, so the code is typed in BizControl instead. A business
that signs up from now on can't work until it's verified (users.email_verify_required — the app shows only the
code screen); businesses from before aren't asked. Every new e-mail mints a new link and code — the old ones stop."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

LIFETIME = timedelta(days=7)
MAX_TRIES = 5          # wrong codes before this code stops working — a new one is sent


def _hash(user_id, code: str) -> str:
    return hashlib.sha256(f"{user_id}:{code}".encode()).hexdigest()


def issue(user) -> tuple[str, str]:
    """A fresh link token and code for `user` (its id already set) — whatever was sent before stops working."""
    token = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    user.email_verify_token = token
    user.email_verify_code_hash = _hash(user.id, code)
    user.email_verify_attempts = 0
    user.email_verify_sent_at = datetime.now(timezone.utc)
    return token, code


def link(token: str) -> str:
    from app.core.sites import BIZFIND_URL
    return f"{BIZFIND_URL}/verify-email?token={token}"


def expired(user) -> bool:
    sent = user.email_verify_sent_at
    if not sent:
        return False
    if sent.tzinfo is None:
        sent = sent.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - sent > LIFETIME


def mark_verified(user) -> None:
    user.email_verified = True
    user.email_verify_token = None
    user.email_verify_code_hash = None
    user.email_verify_attempts = 0


def check_code(user, code: str) -> None:
    """Verifies `user` when `code` is theirs; otherwise ValueError with what to tell them. A wrong code is counted on
    the user — the caller commits either way."""
    if user.email_verified:
        return
    digits = "".join(ch for ch in (code or "") if ch.isdigit())
    # the system's wording for codes (core/i18n has them in English)
    if not user.email_verify_code_hash:
        raise ValueError("אין קוד פעיל — בקשו קוד חדש")
    if expired(user):
        raise ValueError("הקוד פג תוקף — בקשו קוד חדש")
    if (user.email_verify_attempts or 0) >= MAX_TRIES:
        raise ValueError(f"הקוד בוטל אחרי {MAX_TRIES} ניסיונות שגויים — בקשו קוד חדש")
    if len(digits) != 6 or not hmac.compare_digest(_hash(user.id, digits), user.email_verify_code_hash):
        user.email_verify_attempts = (user.email_verify_attempts or 0) + 1
        left = MAX_TRIES - user.email_verify_attempts
        raise ValueError(f"קוד שגוי — נותרו {left} ניסיונות" if left > 1
                         else "קוד שגוי — נותר ניסיון אחד" if left == 1
                         else f"הקוד בוטל אחרי {MAX_TRIES} ניסיונות שגויים — בקשו קוד חדש")
    mark_verified(user)
