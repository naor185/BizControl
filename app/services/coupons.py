"""
Coupons — one code field for every kind: the business's own coupons (models/coupon.Coupon: a code the owner writes,
a percent, a category, a source, how many uses, until when), the birthday coupons the system makes per client
(models/birthday_coupon.BirthdayCoupon) and a Lucky Club percent prize's personal code (models/lucky_draw.
LuckyDrawWinner.code — once, the winner's own, until its last day). find() says whether a code works now (and why not, in plain Hebrew),
redeem() records the use on a payment or a till sale, release() gives it back when that sale is voided, report()
adds up the uses for the owner: per coupon, per category, per source — uses, what is left, money in, discount given.
"""
from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.birthday_coupon import BirthdayCoupon
from app.models.coupon import Coupon, CouponOffer, CouponUse
from app.models.lucky_draw import LuckyDrawWinner
from app.services.classes import today_il

BIRTHDAY_CATEGORY = "יום הולדת"
DISCOUNT_NOTE = "[מערכת] קופון"          # the discount's row in payments starts with this
CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,31}$")


def clean_code(code: str) -> str:
    return (code or "").strip().upper()


@dataclass
class Hit:
    """A code that works right now."""
    code: str
    percent: int
    coupon: Coupon | None = None
    birthday: BirthdayCoupon | None = None
    lucky: LuckyDrawWinner | None = None

    @property
    def min_cents(self) -> int | None:
        """The lowest price it works on (the owner's coupons only) — None: any price."""
        return self.coupon.min_amount_cents if self.coupon is not None and self.coupon.min_amount_cents else None

    @property
    def label(self) -> str:
        kind = "קופון יום הולדת" if self.birthday else "קוד פרס מהגרלה" if self.lucky else "קופון"
        floor = f" (מ-{shekels(self.min_cents)} ₪)" if self.min_cents else ""
        return f"{kind} {self.code} — {self.percent}% הנחה{floor}"


def shekels(cents: int) -> str:
    return f"{cents / 100:,.0f}" if cents % 100 == 0 else f"{cents / 100:,.2f}"


def check_minimum(hit: Hit, before_cents: int) -> None:
    """A coupon with a lowest price works only from it up ("20% on tattoos over 1,000 ₪", the owner 2026-12-01) —
    ValueError (Hebrew, for the screen) below it."""
    if hit.min_cents and int(before_cents) < hit.min_cents:
        raise ValueError(f"הקופון {hit.code} חל מ-{shekels(hit.min_cents)} ₪ ומעלה — הסכום כאן {shekels(int(before_cents))} ₪")


def uses_of(db: Session, coupon: Coupon) -> int:
    return db.scalar(select(func.count(CouponUse.id)).where(CouponUse.coupon_id == coupon.id)) or 0


def state(db: Session, c: Coupon, used: int | None = None) -> str:
    """active | stopped | expired | used_up"""
    if not c.is_active:
        return "stopped"
    if c.expires_on and c.expires_on < today_il():
        return "expired"
    if c.max_uses is not None and (used if used is not None else uses_of(db, c)) >= c.max_uses:
        return "used_up"
    return "active"


def find(db: Session, studio_id, code: str, client_id=None, *, lock: bool = False) -> Hit:
    """The coupon behind a code, if it can be used now — ValueError (Hebrew, for the screen) when not."""
    code = clean_code(code)
    if not code:
        raise ValueError("לא הוקלד קוד קופון")
    q = select(Coupon).where(Coupon.studio_id == studio_id, Coupon.code == code)
    c = db.scalar(q.with_for_update() if lock else q)
    if c:
        from app.core.features import has_module
        if not has_module(db, studio_id, "coupons"):
            raise ValueError("קופונים לא כלולים במסלול של העסק")
        st = state(db, c)
        if st == "stopped":
            raise ValueError(f"הקופון {code} הופסק")
        if st == "expired":
            raise ValueError(f"תוקף הקופון {code} פג")
        if st == "used_up":
            raise ValueError(f"הקופון {code} כבר נוצל עד הסוף")
        if c.once_per_client:
            if not client_id:
                raise ValueError(f"הקופון {code} הוא פעם אחת ללקוח — צריך לבחור לקוח")
            if db.scalar(select(CouponUse.id).where(CouponUse.coupon_id == c.id, CouponUse.client_id == client_id).limit(1)):
                raise ValueError(f"הלקוח כבר השתמש בקופון {code}")
        return Hit(code=code, percent=c.discount_percent, coupon=c)

    b = db.scalar(select(BirthdayCoupon).where(BirthdayCoupon.studio_id == studio_id, BirthdayCoupon.code == code))
    if b:
        from app.services import club
        if not club.club_on(db, studio_id):
            raise ValueError(club.OFF)
        if b.status != "active":
            raise ValueError(f"קופון יום ההולדת {code} כבר נוצל" if b.status == "redeemed" else f"קופון יום ההולדת {code} לא בתוקף")
        if b.expires_at < datetime.now(timezone.utc):
            raise ValueError(f"תוקף קופון יום ההולדת {code} פג")
        if client_id and b.client_id != client_id:
            raise ValueError(f"קופון יום ההולדת {code} שייך ללקוח אחר")
        return Hit(code=code, percent=b.discount_percent, birthday=b)

    q = select(LuckyDrawWinner).where(LuckyDrawWinner.studio_id == studio_id, LuckyDrawWinner.code == code)
    w = db.scalar(q.with_for_update() if lock else q)
    if w:
        if w.status == "redeemed":
            raise ValueError(f"קוד הפרס {code} כבר נוצל")
        if w.status == "canceled":
            raise ValueError(f"קוד הפרס {code} בוטל — ההגרלה נמחקה")
        if w.status == "expired" or (w.expires_on and w.expires_on < today_il()):
            raise ValueError(f"תוקף קוד הפרס {code} פג")
        if client_id and w.client_id != client_id:
            raise ValueError(f"קוד הפרס {code} שייך ללקוח אחר")
        return Hit(code=code, percent=int(w.prize_value or 0), lucky=w)
    raise ValueError(f"אין קופון בקוד {code}")


def discount_of(hit: Hit, before_cents: int) -> int:
    return max(0, round(before_cents * hit.percent / 100))


def held(db: Session, studio_id, code: str, percent: int) -> Hit:
    """A code a payment link was sent with (services/payment_requests) — honoured when the link is paid, as it was then:
    its percent then, whatever happened to it since (stopped, expired, its last use taken). Never for a code typed now —
    that is find()'s."""
    code = clean_code(code)
    c = db.scalar(select(Coupon).where(Coupon.studio_id == studio_id, Coupon.code == code))
    b = None if c else db.scalar(select(BirthdayCoupon).where(BirthdayCoupon.studio_id == studio_id, BirthdayCoupon.code == code))
    w = None if (c or b) else db.scalar(select(LuckyDrawWinner).where(LuckyDrawWinner.studio_id == studio_id, LuckyDrawWinner.code == code))
    return Hit(code=code, percent=int(percent), coupon=c, birthday=b, lucky=w)


def redeem(db: Session, studio_id, hit: Hit, *, before_cents: int, client_id=None, user_id=None,
           payment=None, pos_transaction_id=None, recheck: bool = True) -> CouponUse:
    """Records the use (the caller commits). Checks the limits again under a lock, so two sales at the same moment
    cannot both take the last use. On a payment (an appointment, a membership, a class, a course, a room rental)
    the discount gets its own row in payments — "[מערכת] קופון …", for the same thing — so what the client owes
    is closed, while the money reports leave it out (it is not money, like paying with club points).
    recheck False: a code held() for a paid link — it was checked when the link was sent."""
    from app.models.payment import Payment
    if recheck:
        if hit.coupon is not None or hit.lucky is not None:
            hit = find(db, studio_id, hit.code, client_id, lock=True)
        check_minimum(hit, before_cents)
    discount = discount_of(hit, before_cents)
    use = CouponUse(studio_id=studio_id, coupon_id=hit.coupon.id if hit.coupon else None,
                    birthday_coupon_id=hit.birthday.id if hit.birthday else None,
                    lucky_winner_id=hit.lucky.id if hit.lucky else None, code=hit.code, client_id=client_id,
                    payment_id=payment.id if payment is not None else None, pos_transaction_id=pos_transaction_id,
                    before_cents=before_cents, discount_cents=discount, used_by=user_id)
    if payment is not None and discount > 0:
        row = Payment(studio_id=studio_id, client_id=payment.client_id, appointment_id=payment.appointment_id,
                      membership_id=payment.membership_id, class_booking_id=payment.class_booking_id,
                      course_enrollment_id=payment.course_enrollment_id, room_rental_id=payment.room_rental_id,
                      rental_package_id=payment.rental_package_id, amount_cents=discount, currency=payment.currency or "ILS",
                      type="payment", status="paid", method="other",
                      notes=f"{DISCOUNT_NOTE} {hit.code} — {hit.percent}% הנחה")
        db.add(row)
        db.flush()
        use.discount_payment_id = row.id
    db.add(use)
    if hit.birthday is not None:
        from app.crud.birthday_coupon import apply_coupon
        if payment is not None:
            apply_coupon(db, hit.birthday, payment_id=payment.id, appointment_id=payment.appointment_id)
        else:
            hit.birthday.status = "redeemed"
            hit.birthday.redeemed_at = datetime.now(timezone.utc)
    if hit.lucky is not None:                            # the prize is given — the draw's page and the client's card say so
        hit.lucky.status, hit.lucky.redeemed_at, hit.lucky.redeemed_by = "redeemed", datetime.now(timezone.utc), user_id
    return use


def forget_payment(db: Session, payment_id) -> None:
    """A payment is being deleted — its coupon's discount row goes with it (the use itself cascades)."""
    from app.models.payment import Payment
    for u in db.scalars(select(CouponUse).where(CouponUse.payment_id == payment_id)).all():
        if u.discount_payment_id:
            row = db.get(Payment, u.discount_payment_id)
            if row is not None:
                db.delete(row)


def release(db: Session, *, pos_transaction_id=None, payment_id=None) -> int:
    """A voided till sale or a credited payment gives its coupon back — a birthday coupon is active again, and a
    payment's discount row ("[מערכת] קופון …") no longer closes a bill (a deleted payment's use goes with it — the row
    cascades)."""
    from app.models.payment import Payment
    if pos_transaction_id is None and payment_id is None:
        raise ValueError("release: a till sale or a payment")
    where = (CouponUse.pos_transaction_id == pos_transaction_id) if pos_transaction_id is not None \
        else (CouponUse.payment_id == payment_id)
    uses = db.scalars(select(CouponUse).where(where)).all()
    for u in uses:
        if u.birthday_coupon_id:
            b = db.get(BirthdayCoupon, u.birthday_coupon_id)
            if b and b.status == "redeemed":
                b.status = "active" if b.expires_at >= datetime.now(timezone.utc) else "expired"
                b.redeemed_at = None
        if u.lucky_winner_id:
            w = db.get(LuckyDrawWinner, u.lucky_winner_id)
            if w and w.status == "redeemed":
                w.status = "expired" if w.expires_on and w.expires_on < today_il() else "pending"
                w.redeemed_at, w.redeemed_by = None, None
        if u.discount_payment_id:
            row = db.get(Payment, u.discount_payment_id)
            if row is not None and row.status == "paid":
                row.status = "void"
        db.delete(u)
    return len(uses)


# ── the owner's report ────────────────────────────────────────────────────────

def _totals(rows) -> dict:
    return {"uses": sum(r["uses"] for r in rows), "paid_cents": sum(r["paid_cents"] for r in rows),
            "discount_cents": sum(r["discount_cents"] for r in rows), "clicks": sum(r.get("clicks", 0) for r in rows)}


def report(db: Session, studio_id) -> dict:
    """Every coupon with its numbers, the birthday coupons as one line, and the sums by category and by source."""
    stats = {cid: (int(n), int(before), int(disc)) for cid, n, before, disc in db.execute(
        select(CouponUse.coupon_id, func.count(CouponUse.id), func.coalesce(func.sum(CouponUse.before_cents), 0),
               func.coalesce(func.sum(CouponUse.discount_cents), 0))
        .where(CouponUse.studio_id == studio_id, CouponUse.coupon_id.is_not(None)).group_by(CouponUse.coupon_id)).all()}
    coupons = []
    for c in db.scalars(select(Coupon).where(Coupon.studio_id == studio_id).order_by(Coupon.created_at.desc())).all():
        n, before, disc = stats.get(c.id, (0, 0, 0))
        coupons.append({
            "id": str(c.id), "code": c.code, "discount_percent": c.discount_percent, "category": c.category, "source": c.source,
            "max_uses": c.max_uses, "once_per_client": c.once_per_client, "min_amount_cents": c.min_amount_cents,
            "expires_on": c.expires_on.isoformat() if c.expires_on else None, "is_active": c.is_active, "note": c.note,
            "state": state(db, c, n), "uses": n, "left": (max(0, c.max_uses - n) if c.max_uses is not None else None),
            "clicks": c.link_clicks, "paid_cents": before - disc, "discount_cents": disc, "created_at": c.created_at.isoformat(),
        })

    b_issued, b_active = db.execute(
        select(func.count(BirthdayCoupon.id), func.count(BirthdayCoupon.id).filter(BirthdayCoupon.status == "active"))
        .where(BirthdayCoupon.studio_id == studio_id)).one()
    b_n, b_before, b_disc = db.execute(
        select(func.count(CouponUse.id), func.coalesce(func.sum(CouponUse.before_cents), 0), func.coalesce(func.sum(CouponUse.discount_cents), 0))
        .where(CouponUse.studio_id == studio_id, CouponUse.birthday_coupon_id.is_not(None))).one()
    birthday = {"issued": int(b_issued), "active": int(b_active), "uses": int(b_n),
                "paid_cents": int(b_before) - int(b_disc), "discount_cents": int(b_disc)}

    def group(key: str, extra: list[dict]) -> list[dict]:
        out: dict[str, list] = {}
        for c in coupons:
            out.setdefault(c[key] or "ללא", []).append(c)
        rows = [{"name": k, "coupons": len(v), **_totals(v)} for k, v in out.items()] + extra
        return sorted(rows, key=lambda r: (-r["paid_cents"], r["name"]))

    birthday_row = [{"name": BIRTHDAY_CATEGORY, "coupons": birthday["issued"], "uses": birthday["uses"],
                     "paid_cents": birthday["paid_cents"], "discount_cents": birthday["discount_cents"], "clicks": 0}] if birthday["issued"] else []
    return {
        "coupons": coupons,
        "birthday": birthday,
        "by_category": group("category", birthday_row),
        "by_source": group("source", [{**birthday_row[0], "name": "אוטומטי — יום הולדת"}] if birthday_row else []),
        "totals": _totals(coupons + ([{"uses": birthday["uses"], "paid_cents": birthday["paid_cents"],
                                        "discount_cents": birthday["discount_cents"]}] if birthday["uses"] else [])),
    }


def code_taken(db: Session, studio_id, code: str, *, not_id: uuid.UUID | None = None) -> bool:
    q = select(Coupon.id).where(Coupon.studio_id == studio_id, Coupon.code == code)
    if not_id:
        q = q.where(Coupon.id != not_id)
    return bool(db.scalar(q.limit(1)) or db.scalar(
        select(BirthdayCoupon.id).where(BirthdayCoupon.studio_id == studio_id, BirthdayCoupon.code == code).limit(1))
        or db.scalar(select(LuckyDrawWinner.id).where(LuckyDrawWinner.studio_id == studio_id,
                                                      LuckyDrawWinner.code == code).limit(1)))


# ── the coupons a client has ─────────────────────────────────────────────────

def codes_in(db: Session, studio_id, text: str) -> list[Coupon]:
    """The business's coupons whose code is written in a text (a broadcast) — as a word of its own, any case."""
    words = {w.upper() for w in re.findall(r"[A-Za-z0-9][A-Za-z0-9_-]{2,31}", text or "")}
    if not words:
        return []
    return list(db.scalars(select(Coupon).where(Coupon.studio_id == studio_id, Coupon.code.in_(words))).all())


def record_offers(db: Session, studio_id, coupons: list[Coupon], client_ids: list, broadcast_id=None) -> None:
    """The coupons in a broadcast went to these clients — the till offers them when they pay (the caller commits)."""
    from sqlalchemy.dialects.postgresql import insert
    rows = [{"studio_id": studio_id, "coupon_id": c.id, "client_id": cid, "broadcast_id": broadcast_id}
            for c in coupons for cid in client_ids]
    if rows:
        db.execute(insert(CouponOffer).values(rows).on_conflict_do_nothing(constraint="uq_coupon_offers_coupon_client"))


def for_client(db: Session, studio_id, client_id) -> list[dict]:
    """What this client can use now — a coupon sent to them in a broadcast, their birthday coupon, a raffle prize's
    code — for the till and the payment screen ("ללקוח יש קופון … — להשתמש?", the owner 2026-12-01). Only what
    find() would let them use right now."""
    codes: list[str] = []
    codes += db.scalars(select(Coupon.code).join(CouponOffer, CouponOffer.coupon_id == Coupon.id)
                        .where(CouponOffer.studio_id == studio_id, CouponOffer.client_id == client_id)
                        .order_by(CouponOffer.sent_at.desc())).all()
    codes += db.scalars(select(BirthdayCoupon.code).where(BirthdayCoupon.studio_id == studio_id, BirthdayCoupon.client_id == client_id,
                                                          BirthdayCoupon.status == "active")).all()
    codes += db.scalars(select(LuckyDrawWinner.code).where(LuckyDrawWinner.studio_id == studio_id, LuckyDrawWinner.client_id == client_id,
                                                           LuckyDrawWinner.code.is_not(None), LuckyDrawWinner.status != "redeemed")).all()
    out, seen = [], set()
    for code in codes:
        if not code or code in seen:
            continue
        seen.add(code)
        try:
            hit = find(db, studio_id, code, client_id)
        except ValueError:
            continue
        if hit.percent <= 0:
            continue
        out.append({"code": hit.code, "discount_percent": hit.percent, "min_amount_cents": hit.min_cents, "label": hit.label,
                    "kind": "birthday" if hit.birthday else "lucky" if hit.lucky else "coupon"})
    return out
