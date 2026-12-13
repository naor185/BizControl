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

import re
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
        return {"connected": False, "env": None, "tail": None, "saved_at": None, "public_key": False, "bit": False}
    key = credential_service.get_credential(db, studio_id, PLATFORM, KEY) or ""
    return {
        "connected": bool(key),
        "env": row.notes if row.notes in BASES else "live",
        "tail": key[-4:] if len(key) >= 8 else None,
        "saved_at": row.injected_at.isoformat() if row.injected_at else None,
        "public_key": bool(credential_service.get_credential(db, studio_id, PLATFORM, PUBLIC_KEY)),   # card fields
        "bit": bit_on(db, studio_id),
    }


def save(db: Session, studio_id: uuid.UUID, seller_payme_id: str, env: str, by: uuid.UUID | None) -> None:
    credential_service.set_credential(db, studio_id, PLATFORM, KEY, seller_payme_id, injected_by=by, notes=env)


def remove(db: Session, studio_id: uuid.UUID) -> bool:
    credential_service.delete_credential(db, studio_id, PLATFORM, PUBLIC_KEY)
    credential_service.delete_credential(db, studio_id, PLATFORM, BIT)
    return credential_service.delete_credential(db, studio_id, PLATFORM, KEY)


# ── the card fields on our own payment page (PayMe Hosted Fields, the owner 2026-12-13: "the page in our design, our
# logo — PayMe behind it") ────────────────────────────────────────────────────────────────────────────────────────────
# The fields' key: the business's PayMe dashboard, ניהול → API ואינטגרציה → "שדות מתארחים אישורי JSAPI" → מפתח API.
# It's public by design (it runs in the client's browser) — kept with the MPL all the same, and shown only to the page
# of a business that has both.
PUBLIC_KEY = "public_key"
_UUID_LIKE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
MIN_CENTS = 500             # PayMe's smallest sale (₪5)
MAX_INSTALLMENTS = 12
# up to 3 payments for everyone; more (to 12) only the owner or a manager chooses (the owner, 2026-12-13: "limit the
# payments to three, and only a manager can raise them if he wants")
TEAM_MAX_INSTALLMENTS = 3
MANAGERS = ("owner", "admin", "superadmin")


def max_installments(role: str | None) -> int:
    return MAX_INSTALLMENTS if role in MANAGERS else TEAM_MAX_INSTALLMENTS


def valid_public_key(key: str) -> bool:
    return bool(_UUID_LIKE.match(key))


def save_public_key(db: Session, studio_id: uuid.UUID, key: str, by: uuid.UUID | None) -> None:
    credential_service.set_credential(db, studio_id, PLATFORM, PUBLIC_KEY, key, injected_by=by)


def _mpl(db: Session, studio_id) -> tuple[str, str] | None:
    """(the MPL, the account kind) — server side only."""
    row = _row(db, studio_id)
    key = credential_service.get_credential(db, studio_id, PLATFORM, KEY) if row else None
    if not key:
        return None
    return key, (row.notes if row.notes in BASES else "live")


def card_setup(db: Session, studio_id) -> dict | None:
    """What the payment page needs to show the card fields — None when the business can't take cards yet.
    bit: PayMe's Bit is on for the business (the superadmin's switch — PayMe turns Bit on in its own app store)."""
    mpl = _mpl(db, studio_id)
    public = credential_service.get_credential(db, studio_id, PLATFORM, PUBLIC_KEY) if mpl else None
    if not mpl or not public:
        return None
    return {"public_key": public, "test_mode": mpl[1] == "sandbox", "bit": bit_on(db, studio_id)}


# Bit through PayMe (the owner, 2026-12-13: "PayMe can take Bit with a QR — I want it"): a sale with
# sale_payment_method "bit" — PayMe's page shows a QR on a computer (the till) and opens the Bit app on a phone. One
# payment only, shekels only. PayMe's account needs the Bit service (its app store) — else error 720.
BIT = "bit"


def bit_on(db: Session, studio_id) -> bool:
    return credential_service.get_credential(db, studio_id, PLATFORM, BIT) == "on"


def set_bit(db: Session, studio_id, on: bool, by: uuid.UUID | None) -> None:
    if on:
        credential_service.set_credential(db, studio_id, PLATFORM, BIT, "on", injected_by=by)
    else:
        credential_service.delete_credential(db, studio_id, PLATFORM, BIT)


class PaymeError(Exception):
    """PayMe answered with an error (status_code 1) — code and details, as PayMe gave them."""
    def __init__(self, code: str, details: str):
        super().__init__(f"{code}: {details}")
        self.code, self.details = code, details


def _call(db: Session, studio_id, path: str, body: dict) -> dict:
    """A call with the business's MPL. Network trouble raises httpx.HTTPError — the outcome is then unknown."""
    mpl = _mpl(db, studio_id)
    if not mpl:
        raise PaymeError("no-key", "PayMe not connected")
    _code, data = _post(mpl[1], path, {"seller_payme_id": mpl[0], **body} if path != "pay-sale" else body)
    return data


def generate_sale(db: Session, studio_id, *, price_cents: int, product: str, transaction_id: str, installments: int,
                  callback_url: str, return_url: str | None, language: str, payment_method: str | None = None) -> dict:
    """A sale waiting for a card (no card yet) — pay_sale charges it. The installments are fixed here: the client
    doesn't choose (more than 1: ILS cards only). payment_method "bit": PayMe's Bit page (sale_url) instead."""
    body = {"sale_price": int(price_cents), "currency": "ILS", "product_name": product[:500],
            "transaction_id": transaction_id[:50], "sale_callback_url": callback_url,
            "language": "en" if language == "en" else "he"}
    if return_url:
        body["sale_return_url"] = return_url
    if payment_method:
        body["sale_payment_method"] = payment_method
    if installments > 1 and payment_method != "bit":
        body["installments"] = int(installments)
    data = _call(db, studio_id, "generate-sale", body)
    if str(data.get("status_code")) != "0" or not data.get("payme_sale_id"):
        raise PaymeError(str(data.get("status_error_code") or ""), str(data.get("status_error_details") or ""))
    return data


def pay_sale(db: Session, studio_id, *, payme_sale_id: str, buyer_key: str, meta_data_jwt: str | None,
             language: str) -> dict:
    """Charges the sale with the card the client typed (its one-time token). PayMe's answer as is: status_code 0 paid,
    1 declined, 5 the bank asks the client to confirm (redirect_url)."""
    body = {"payme_sale_id": payme_sale_id, "buyer_key": buyer_key, "language": "en" if language == "en" else "he"}
    if meta_data_jwt:
        body["meta_data_jwt"] = meta_data_jwt          # the browser's details — lets the bank run 3D Secure
    return _call(db, studio_id, "pay-sale", body)


def get_sale(db: Session, studio_id, payme_sale_id: str) -> dict | None:
    """The sale as PayMe has it now — the only word trusted that it's paid (a callback to a direct seller is unsigned)."""
    data = _call(db, studio_id, "get-sales", {"sale_payme_id": payme_sale_id,
                                               "sale_status": ["initial", "completed", "failed", "authorized",
                                                               "refunded", "partial-refund", "chargeback"]})
    if str(data.get("status_code")) != "0":
        raise PaymeError(str(data.get("status_error_code") or ""), str(data.get("status_error_details") or ""))
    items = data.get("items") or []
    return items[0] if items else None
