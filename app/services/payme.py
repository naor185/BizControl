"""Card clearing through PayMe — a business's own PayMe account (a direct seller, docs.payme.io).

PayMe gives the business its seller key — the "MPL" (seller_payme_id) — in the business's PayMe dashboard:
ניהול → API ואינטגרציה (no such page: install "שירות API" from PayMe's app store there). The superadmin pastes it on
the business's page (admin/studios/[id]); it's checked against PayMe first (get-sales: read only, no rate limit) and
kept encrypted (services/credential_service), never shown again — only its last 4 characters. The key is secret:
server side only, never sent to a browser, never logged. A test account (sandbox) and the real one (live) have
different keys, and a key of one is refused by the other.

Stage 1 (the owner, 2026-12-13: "I take the API from them and put it in our system"): keeping the key and checking it.
Charging — the pay links opening PayMe's page, PayMe's callback approving the payment — is the next stage."""
from __future__ import annotations

import uuid

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.studio_credential import StudioCredential
from app.services import credential_service
from app.utils.logger import get_logger

log = get_logger(__name__)

BASES = {"live": "https://live.payme.io/api", "sandbox": "https://sandbox.payme.io/api"}
PLATFORM = "payme"
KEY = "seller_payme_id"     # the credential row; its notes hold the account kind — "live" or "sandbox"

ERR_NOT_FOUND = "PayMe לא מכיר את המפתח הזה — בדקו שהעתקתם את כולו, ושבחרתם נכון חשבון אמיתי או חשבון ניסיון"
ERR_REFUSED = "PayMe לא אישר את המפתח — {}"
ERR_UNREACHABLE = "לא הצלחנו להגיע ל-PayMe — נסו שוב בעוד רגע"


def _post(env: str, path: str, body: dict) -> tuple[int, dict]:
    """One call to PayMe — JSON in, JSON out. PayMe answers an error with status_code 1, usually as HTTP 500."""
    r = httpx.post(f"{BASES[env]}/{path}", json=body, timeout=12)
    try:
        data = r.json()
    except ValueError:
        data = {}
    return r.status_code, data if isinstance(data, dict) else {}


def check_key(seller_payme_id: str, env: str) -> str | None:
    """None when PayMe knows the key in that account kind; otherwise the reason, in the owner's words."""
    try:
        _code, data = _post(env, "get-sales", {"seller_payme_id": seller_payme_id, "page_size": 1})
    except httpx.HTTPError as e:
        log.warning("[payme] check unreachable env=%s: %s", env, type(e).__name__)
        return ERR_UNREACHABLE
    if str(data.get("status_code")) == "0":
        return None
    err = str(data.get("status_error_code") or "")
    log.info("[payme] key refused env=%s code=%s", env, err or "-")
    detail = str(data.get("status_error_details") or err)
    if err == "251" or not detail:      # 251: seller not found
        return ERR_NOT_FOUND
    return ERR_REFUSED.format(detail)


def _row(db: Session, studio_id: uuid.UUID) -> StudioCredential | None:
    return db.scalar(select(StudioCredential).where(
        StudioCredential.studio_id == studio_id, StudioCredential.platform == PLATFORM, StudioCredential.key_name == KEY))


def status(db: Session, studio_id: uuid.UUID) -> dict:
    """What the superadmin sees — never the key itself: connected or not, which account kind, its last 4 characters."""
    row = _row(db, studio_id)
    if not row:
        return {"connected": False, "env": None, "tail": None, "saved_at": None}
    key = credential_service.get_credential(db, studio_id, PLATFORM, KEY) or ""
    return {
        "connected": bool(key),
        "env": row.notes if row.notes in BASES else "live",
        "tail": key[-4:] if len(key) >= 8 else None,
        "saved_at": row.injected_at.isoformat() if row.injected_at else None,
    }


def save(db: Session, studio_id: uuid.UUID, seller_payme_id: str, env: str, by: uuid.UUID | None) -> None:
    credential_service.set_credential(db, studio_id, PLATFORM, KEY, seller_payme_id, injected_by=by, notes=env)


def remove(db: Session, studio_id: uuid.UUID) -> bool:
    return credential_service.delete_credential(db, studio_id, PLATFORM, KEY)
