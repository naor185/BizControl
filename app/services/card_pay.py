"""Card payments on our own payment page, PayMe behind it (the owner, 2026-12-13: "the page in our design, our logo —
PayMe behind it, not seen"). For a business with both PayMe keys (services/payme), the deposit page (/pay/<appointment>)
and the link to pay (/pay/r/<id>) show card fields: the card number, expiry and CVV are PayMe's own secure boxes inside
our page (Hosted Fields), so the card never reaches our server — the page gets a one-time token for it.

The charge:
1. generate-sale — the amount comes from the appointment / the request, never from the page; the installments are the
   business's (a deposit is always one payment; a request: what the business set, the client doesn't choose).
2. pay-sale with the token (and the browser's details, so the bank can run 3D Secure). PayMe answers paid, declined,
   or "the bank asks the client to confirm" — the page then goes to the bank's page and comes back with ?card=<id>.
3. settle(): PayMe is asked again (get-sales) — completed, for exactly this amount — and only then the deposit / the
   request is approved the usual way: the payment, its receipt, the client's message (verify_sent_payment /
   payment_requests.approve), and the business hears of it (a push). PayMe's callback (unsigned for a direct seller)
   only triggers the same check. A charge turns "paid" once (a conditional update), so the callback and the page
   checking at the same moment can't record it twice.
The receipt is BizControl's: PayMe's invoices need an outside service the business doesn't have (the owner, 2026-12-13)."""
from __future__ import annotations

import logging
import os
import uuid
from datetime import datetime, timezone

import httpx
from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.deps import AuthContext
from app.models.appointment import Appointment
from app.models.card_charge import CardCharge
from app.models.client import Client
from app.models.payment_request import PaymentRequest
from app.models.studio import Studio
from app.models.user import User
from app.services import payme

log = logging.getLogger("bizcontrol.card_pay")

KINDS = ("deposit", "request")

# PayMe's codes → what the client reads (docs.payme.io errors); anything else: PayMe's own words (in the page's language)
_FRIENDLY = {
    "20004": "חברת האשראי סירבה לחיוב — נסו כרטיס אחר",
    "21001": "הכרטיס חסום — נסו כרטיס אחר",
    "21002": "הכרטיס חסום — נסו כרטיס אחר",
    "21004": "תוקף הכרטיס פג",
    "21005": "מספר הכרטיס שגוי",
    "355": "מספר הכרטיס שגוי",
    "21006": "הגעתם למסגרת האשראי — נסו כרטיס אחר",
    "21007": "צריך להזין את ה-CVV ואת תעודת הזהות של בעל הכרטיס",
    "21008": "ה-CVV או תעודת הזהות שגויים",
    "354": "ה-CVV שגוי",
    "356": "תוקף הכרטיס שגוי",
    "21017": "האימות מול הבנק לא הושלם — נסו שוב",
    "513": "התשלום כבר נשלח לפני רגע — חכו דקה לפני שמנסים שוב",
    "351": "אי אפשר לחלק את הסכום הזה לתשלומים — פנו לעסק",
    "358": "אי אפשר לחלק את הסכום הזה לתשלומים — פנו לעסק",
    "312": "אי אפשר לחלק את הסכום הזה לתשלומים — פנו לעסק",
    "420": "אי אפשר לשלם בכרטיס הזה — נסו כרטיס אחר או פנו לעסק",
    "720": "ביט לא מופעל בחשבון ה-PayMe של העסק",
    "23001": "התשלום בביט נדחה",
    "23002": "התשלום בביט בוטל",
    "23003": "עבר הזמן לתשלום בביט — נסו שוב",
}
FAILED = "התשלום לא עבר — נסו שוב או כרטיס אחר"
UNREACHABLE = "לא הצלחנו להגיע לחברת האשראי — נסו שוב בעוד רגע"


def friendly(code: str | None, details: str | None) -> str:
    return _FRIENDLY.get(str(code or "")) or (details or "").strip()[:200] or FAILED


def _api_base() -> str:
    from app.core.sites import BIZCONTROL_URL
    railway = os.getenv("RAILWAY_PUBLIC_DOMAIN")
    return (os.getenv("API_BASE_URL") or (f"https://{railway}" if railway else "") or BIZCONTROL_URL).rstrip("/")


# ── what is paid ─────────────────────────────────────────────────────────────────────────────────────────────────────

class _Target:
    def __init__(self, studio_id, amount_cents: int, installments: int, what: str, page: str, client: Client | None,
                 done: bool):
        self.studio_id, self.amount_cents, self.installments = studio_id, amount_cents, installments
        self.what, self.page, self.client, self.done = what, page, client, done


def _target(db: Session, kind: str, target_id) -> _Target:
    if kind == "deposit":
        appt = db.get(Appointment, target_id)
        if not appt:
            raise HTTPException(404, "הקישור לא נמצא")
        client = db.get(Client, appt.client_id) if appt.client_id else None
        return _Target(appt.studio_id, int(appt.deposit_amount_cents or 0), 1, f"מקדמה — {appt.title or 'תור'}",
                       f"/pay/{appt.id}", client, done=appt.payment_verified_at is not None)
    if kind == "request":
        req = db.get(PaymentRequest, target_id)
        if not req:
            raise HTTPException(404, "הקישור לא נמצא")
        client = db.get(Client, req.client_id) if req.client_id else None
        appt = db.get(Appointment, req.appointment_id) if req.appointment_id else None
        what = (appt.title if appt and appt.title else None) or ", ".join(i.get("description", "") for i in (req.items or []))
        return _Target(req.studio_id, int(req.amount_cents or 0), max(1, int(req.installments or 1)),
                       (what or "תשלום")[:200], f"/pay/r/{req.id}", client, done=req.status in ("paid", "canceled"))
    raise HTTPException(400, "סוג תשלום לא מוכר")


def page_setup(db: Session, kind: str, target_id) -> dict | None:
    """The card fields' part of a payment page — None when the business can't take cards (or the sum is under ₪5).
    PayMe asks for the payer's name, phone and e-mail: the client's own, from the client card — the owner, 2026-12-13:
    "the client's phone is saved, why type it again; no e-mail in the payment". Not shown on the page; the link is the
    client's own (sent to their WhatsApp, an unguessable address)."""
    t = _target(db, kind, target_id)
    setup = payme.card_setup(db, t.studio_id)
    if not setup or t.amount_cents < payme.MIN_CENTS:
        return None
    c = t.client
    return {**setup, "installments": t.installments,
            "payer": {"full_name": (c.full_name or "") if c else "", "phone": (c.phone or "") if c else "",
                      "email": (c.email or "") if c else ""}}


# ── the charge ───────────────────────────────────────────────────────────────────────────────────────────────────────

def _open_target(db: Session, kind: str, target_id) -> _Target:
    t = _target(db, kind, target_id)
    if t.done:
        raise HTTPException(409, "התשלום כבר התקבל" if kind == "deposit" else "הקישור כבר שולם או בוטל")
    if not payme.card_setup(db, t.studio_id):
        raise HTTPException(400, "אי אפשר לשלם באשראי בעסק הזה")
    if t.amount_cents < payme.MIN_CENTS:
        raise HTTPException(400, "תשלום באשראי אפשרי מ-₪5")
    return t


def start(db: Session, kind: str, target_id, token: str, meta_data_jwt: str | None, language: str = "he") -> dict:
    """The client tapped "pay" with a card token. Returns {status: paid | redirect (url) | failed (message) | pending,
    charge}."""
    t = _open_target(db, kind, target_id)
    token = (token or "").strip()
    if not token or len(token) > 120:
        raise HTTPException(400, "פרטי הכרטיס חסרים — נסו שוב")

    charge = CardCharge(id=uuid.uuid4(), studio_id=t.studio_id, kind=kind, target_id=target_id,
                        amount_cents=t.amount_cents, installments=t.installments, status="started")
    db.add(charge)
    db.commit()

    from app.crud.automation import _site
    studio = db.get(Studio, t.studio_id)
    try:
        sale = payme.generate_sale(
            db, t.studio_id, price_cents=t.amount_cents, product=f"{studio.name if studio else ''} — {t.what}",
            transaction_id=str(charge.id), installments=t.installments,
            callback_url=f"{_api_base()}/api/public/card/callback",
            return_url=f"{_site().rstrip('/')}{t.page}?card={charge.id}", language=language)
    except payme.PaymeError as e:
        return _failed(db, charge, e.code, e.details)
    except httpx.HTTPError:
        _failed(db, charge, "unreachable", UNREACHABLE)
        raise HTTPException(503, UNREACHABLE)
    charge.payme_sale_id = str(sale["payme_sale_id"])
    db.commit()

    try:
        res = payme.pay_sale(db, t.studio_id, payme_sale_id=charge.payme_sale_id, buyer_key=token,
                             meta_data_jwt=meta_data_jwt, language=language)
    except httpx.HTTPError:
        log.warning("[card] pay-sale unreachable, charge %s — the callback / the page settle it", charge.id)
        return {"status": "pending", "charge": str(charge.id)}
    code = str(res.get("status_code"))
    if code == "5" and res.get("redirect_url"):
        charge.status = "challenge"
        db.commit()
        return {"status": "redirect", "url": str(res["redirect_url"]), "charge": str(charge.id)}
    if code == "1":
        return _failed(db, charge, str(res.get("status_error_code") or ""), str(res.get("status_error_details") or ""))
    if code == "0":
        charge.card_mask = str(res.get("buyer_card_mask") or "")[:32] or None
        db.commit()
    return {"status": settle(db, charge), "charge": str(charge.id)}


def start_bit(db: Session, kind: str, target_id, language: str = "he", come_back: bool = True) -> dict:
    """Bit through PayMe: a sale with PayMe's Bit page — a QR to scan on a computer (the till), the Bit app on a phone.
    Returns {status: "bit", url, charge} — the page shows the url and waits (settle, as with a card). come_back: PayMe
    sends the client back to our payment page when done (not when the page is in a frame on the till)."""
    t = _open_target(db, kind, target_id)
    if not payme.bit_on(db, t.studio_id):
        raise HTTPException(400, "ביט לא מופעל בחשבון ה-PayMe של העסק")
    if t.installments > 1:
        raise HTTPException(400, "בביט אפשר לשלם רק בתשלום אחד")
    charge = CardCharge(id=uuid.uuid4(), studio_id=t.studio_id, kind=kind, target_id=target_id,
                        amount_cents=t.amount_cents, installments=1, status="started", method="bit")
    db.add(charge)
    db.commit()
    from app.crud.automation import _site
    studio = db.get(Studio, t.studio_id)
    try:
        sale = payme.generate_sale(
            db, t.studio_id, price_cents=t.amount_cents, product=f"{studio.name if studio else ''} — {t.what}",
            transaction_id=str(charge.id), installments=1, callback_url=f"{_api_base()}/api/public/card/callback",
            return_url=f"{_site().rstrip('/')}{t.page}?card={charge.id}" if come_back else None,
            language=language, payment_method="bit")
    except payme.PaymeError as e:
        return _failed(db, charge, e.code, e.details)
    except httpx.HTTPError:
        _failed(db, charge, "unreachable", UNREACHABLE)
        raise HTTPException(503, UNREACHABLE)
    if not sale.get("sale_url"):
        return _failed(db, charge, "no-url", "PayMe returned no Bit page")
    charge.payme_sale_id = str(sale["payme_sale_id"])
    db.commit()
    return {"status": "bit", "url": str(sale["sale_url"]), "charge": str(charge.id)}


def _failed(db: Session, charge: CardCharge, code: str, details: str) -> dict:
    charge.status, charge.error = "failed", f"{code}: {details}"[:500]
    db.commit()
    log.info("[card] charge %s failed: %s", charge.id, code)
    # code: the page asks for the cardholder's ID only when the card wanted it (21007 / 21008)
    return {"status": "failed", "message": friendly(code, details), "charge": str(charge.id), "code": code}


def settle(db: Session, charge: CardCharge) -> str:
    """Asks PayMe whether the sale is paid — completed, this amount, in shekels — and if so records it, once.
    Returns the charge's status now (unchanged when PayMe can't be asked: the callback or the page will ask again)."""
    if charge.status == "paid" or not charge.payme_sale_id:
        return charge.status
    try:
        sale = payme.get_sale(db, charge.studio_id, charge.payme_sale_id)
    except (httpx.HTTPError, payme.PaymeError) as e:
        log.warning("[card] could not check sale for charge %s: %s", charge.id, e)
        return charge.status
    if not sale:
        return charge.status
    status = str(sale.get("sale_status") or "")
    price = int(sale.get("sale_price") or 0)
    currency = str(sale.get("sale_currency") or "ILS")
    tid = sale.get("transaction_id")
    if status != "completed":
        if status == "failed" and charge.status != "failed":
            charge.status = "failed"
            db.commit()
        return charge.status
    if price != charge.amount_cents or currency != "ILS" or (tid and str(tid) != str(charge.id)):
        log.error("[card] charge %s: PayMe says %s %s (tid %s), expected %s ILS — not recorded",
                  charge.id, price, currency, tid, charge.amount_cents)
        charge.error = f"mismatch: {price} {currency}"
        db.commit()
        _tell_business(db, charge, "תשלום באשראי לא תאם את הסכום — בדקו ב-PayMe",
                       f"התקבל {price / 100:g} {currency} במקום ₪{charge.amount_cents / 100:g}")
        return charge.status

    # paid — turns "paid" exactly once, whoever gets here first (the callback or the page)
    won = db.execute(text("UPDATE card_charges SET status = 'paid', paid_at = now() "
                          "WHERE id = :id AND status <> 'paid' RETURNING id"), {"id": str(charge.id)}).first()
    db.commit()
    db.refresh(charge)
    if not won:
        return "paid"
    _apply(db, charge)
    return "paid"


def _owner_ctx(db: Session, studio_id) -> AuthContext:
    """The business's own hands for recording the payment (the client paid; nobody on the team tapped anything)."""
    owner = db.scalar(select(User).where(User.studio_id == studio_id, User.role == "owner", User.is_active.is_(True))
                      .order_by(User.created_at))
    if owner is None:
        raise RuntimeError("the business has no active owner")
    return AuthContext(studio_id=studio_id, user_id=owner.id, role="owner")


def _apply(db: Session, charge: CardCharge) -> None:
    """The deposit / the request approved the usual way. A payment PayMe took is never lost: if it can't be recorded
    (approved by hand meanwhile, canceled…), the business is told to look."""
    ils = f"₪{charge.amount_cents / 100:g}"
    parts = f" · {charge.installments} תשלומים" if charge.installments > 1 else ""
    method = "bit" if charge.method == "bit" else "credit_card"
    try:
        ctx = _owner_ctx(db, charge.studio_id)
        if charge.kind == "deposit":
            appt = db.get(Appointment, charge.target_id)
            if appt is None or appt.payment_verified_at is not None:
                raise RuntimeError("the deposit was already approved or the appointment is gone")
            from app.api.appointment_routes import verify_sent_payment
            verify_sent_payment(appointment_id=appt.id, method=method, send_receipt=True,
                                amount_cents=charge.amount_cents, ctx=ctx, db=db)
            client = db.get(Client, appt.client_id) if appt.client_id else None
            _tell_business(db, charge, "מקדמה שולמה בביט" if method == "bit" else "מקדמה שולמה באשראי",
                           f"{client.full_name if client else 'לקוח'} — {ils}", f"/calendar?appt={appt.id}")
        else:
            req = db.get(PaymentRequest, charge.target_id)
            if req is None:
                raise RuntimeError("the request is gone")
            from app.services import payment_requests
            payment_requests.approve(db, ctx, req, method, bool(req.send_receipt))
            if req.channel != "till":              # at the till the business is looking at it
                client = db.get(Client, req.client_id) if req.client_id else None
                _tell_business(db, charge, "תשלום בביט התקבל" if method == "bit" else "תשלום באשראי התקבל",
                               f"{client.full_name if client else 'לקוח'} — {ils}{parts}", "/dashboard")
    except Exception as e:
        db.rollback()
        log.exception("[card] charge %s paid at PayMe but not recorded", charge.id)
        c = db.get(CardCharge, charge.id)
        if c is not None:
            c.error = f"not recorded: {e}"[:500]
            db.commit()
        _tell_business(db, charge, "תשלום באשראי התקבל — צריך לרשום אותו ידנית",
                       f"{ils}{parts} שולמו ב-PayMe, אבל לא נרשמו אוטומטית (ייתכן ששולם פעמיים) — בדקו")


def _tell_business(db: Session, charge: CardCharge, title: str, body: str, link: str = "/dashboard") -> None:
    try:
        from app.crud.push import enqueue_push_to_studio_admins
        enqueue_push_to_studio_admins(db, charge.studio_id, title=title, body=body, deep_link=link,
                                      reminder_type="card_payment")
        db.commit()
    except Exception as e:
        db.rollback()
        log.warning("[card] could not tell business about charge %s: %s", charge.id, e)


# ── after the bank's page, and PayMe's callback ──────────────────────────────────────────────────────────────────────

def view(db: Session, charge_id) -> dict:
    """The page came back (?card=<id>) or is waiting: the charge as it is now — checked with PayMe while open."""
    charge = db.get(CardCharge, charge_id)
    if charge is None:
        raise HTTPException(404, "התשלום לא נמצא")
    status = settle(db, charge) if charge.status in ("started", "challenge") else charge.status
    out = {"status": status, "kind": charge.kind}
    if status == "failed":
        code, _, details = (charge.error or "").partition(": ")
        out["message"] = friendly(code, details)
    return out


def callback(db: Session, form: dict) -> bool:
    """PayMe's notice (form fields). True: handled (or not ours); False: couldn't check now — PayMe should retry."""
    tid, sale_id = str(form.get("transaction_id") or ""), str(form.get("payme_sale_id") or "")
    charge = None
    try:
        charge = db.get(CardCharge, uuid.UUID(tid)) if tid else None
    except ValueError:
        charge = None
    if charge is None and sale_id:
        charge = db.scalar(select(CardCharge).where(CardCharge.payme_sale_id == sale_id))
    if charge is None or (charge.payme_sale_id and sale_id and charge.payme_sale_id != sale_id):
        log.info("[card] callback for an unknown sale (tid=%s)", tid[:40])
        return True
    notify = str(form.get("notify_type") or "")
    if notify in ("sale-complete", "sale-authorized"):
        if form.get("buyer_card_mask") and not charge.card_mask:
            charge.card_mask = str(form["buyer_card_mask"])[:32]
            db.commit()
        return settle(db, charge) == "paid"
    if notify == "sale-failure":
        if charge.status in ("started", "challenge"):
            _failed(db, charge, str(form.get("status_error_code") or ""), str(form.get("status_error_details") or ""))
        return True
    log.info("[card] callback %s for charge %s — nothing to do", notify, charge.id)
    return True
