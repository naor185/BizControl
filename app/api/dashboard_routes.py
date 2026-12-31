from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import select, func, extract, case, or_, and_
from datetime import datetime, timezone, timedelta
import json
import pytz

from app.core.database import get_db
from app.core.deps import AuthContext, require_studio_ctx
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.client_points_ledger import ClientPointsLedger
from app.models.payment import Payment
from app.crud.payment import money_received, net_cents, points_used_cents
from app.models.pos_transaction import PosTransaction
from app.models.message_job import MessageJob
from app.models.studio_settings import StudioSettings
from app.models.user import User
from app.models.studio import Studio
from app.models.service import Service
from app.models.product import Product
from app.core.features import get_studio_modules
from app.services import vat

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _money_in(db: Session, studio_id, start: datetime, end: datetime) -> int:
    """The money that came in between start and end, in agorot: paid payments (a credit note's refund taken off, paying
    with club points left out — crud/payment.net_cents, money_received) and paid till sales. The analytics' revenue
    and the dashboard's — one definition."""
    pay = db.scalar(
        select(func.sum(net_cents())).where(
            Payment.studio_id == studio_id, Payment.status == "paid",
            Payment.created_at >= start, Payment.created_at < end,
            money_received(),
        )
    ) or 0
    pos = db.scalar(
        select(func.sum(PosTransaction.total_cents)).where(
            PosTransaction.studio_id == studio_id, PosTransaction.status == "paid",
            PosTransaction.created_at >= start, PosTransaction.created_at < end,
        )
    ) or 0
    return int(pay + pos)


def _money_by_day(db: Session, studio_id, start: datetime, end: datetime, tz_name: str) -> dict:
    """_money_in for each day (the business's own calendar day) — {date: agorot}."""
    out: dict = {}
    pay_day = func.date(func.timezone(tz_name, Payment.created_at))
    for day, cents in db.execute(
        select(pay_day, func.sum(net_cents())).where(
            Payment.studio_id == studio_id, Payment.status == "paid",
            Payment.created_at >= start, Payment.created_at < end,
            money_received(),
        ).group_by(pay_day)
    ).all():
        out[day] = out.get(day, 0) + int(cents or 0)
    pos_day = func.date(func.timezone(tz_name, PosTransaction.created_at))
    for day, cents in db.execute(
        select(pos_day, func.sum(PosTransaction.total_cents)).where(
            PosTransaction.studio_id == studio_id, PosTransaction.status == "paid",
            PosTransaction.created_at >= start, PosTransaction.created_at < end,
        ).group_by(pos_day)
    ).all():
        out[day] = out.get(day, 0) + int(cents or 0)
    return out

@router.get("/stats")
def get_dashboard_stats(
    year: Optional[int] = Query(None),
    month: Optional[int] = Query(None),
    ctx: AuthContext = Depends(require_studio_ctx), 
    db: Session = Depends(get_db)
):
    """Get aggregated statistics for the studio dashboard."""
    # 1. Get Studio Timezone
    settings = db.get(StudioSettings, ctx.studio_id)
    tz_name = settings.timezone if settings and settings.timezone else "Asia/Jerusalem"
    
    tz = pytz.timezone(tz_name)
    now_local = datetime.now(tz)
    
    today_start = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = now_local.replace(hour=23, minute=59, second=59, microsecond=999999)

    # 1. Appointments Today (Always for today)
    appointments_today = db.scalar(
        select(func.count(Appointment.id))
        .where(
            Appointment.studio_id == ctx.studio_id,
            Appointment.starts_at >= today_start,
            Appointment.starts_at <= today_end,
            Appointment.status.notin_(["canceled", "no_show"])
        )
    ) or 0

    # 2. Total Clients
    total_clients = db.scalar(
        select(func.count(Client.id))
        .where(Client.studio_id == ctx.studio_id, Client.is_active == True)
    ) or 0

    # 3. Revenue from paid payments + POS transactions (filtered by month/year if provided). A refund is its own
    # row with a positive amount (a credit note, money given back for a course) — it is taken off, not added
    # (it used to be added, as the day's revenue below never did).
    revenue_query = select(func.sum(case((Payment.type == "refund", -Payment.amount_cents), else_=Payment.amount_cents))).where(
        Payment.studio_id == ctx.studio_id,
        Payment.status == "paid",
        money_received(),
    )
    pos_revenue_query = select(func.sum(PosTransaction.total_cents)).where(
        PosTransaction.studio_id == ctx.studio_id,
        PosTransaction.status == "paid",
    )

    if year and month:
        start_date = datetime(year, month, 1, tzinfo=tz)
        end_date = datetime(year + 1, 1, 1, tzinfo=tz) if month == 12 else datetime(year, month + 1, 1, tzinfo=tz)
        revenue_query = revenue_query.where(Payment.created_at >= start_date, Payment.created_at < end_date)
        pos_revenue_query = pos_revenue_query.where(PosTransaction.created_at >= start_date, PosTransaction.created_at < end_date)
    elif year:
        start_date = datetime(year, 1, 1, tzinfo=tz)
        end_date = datetime(year + 1, 1, 1, tzinfo=tz)
        revenue_query = revenue_query.where(Payment.created_at >= start_date, Payment.created_at < end_date)
        pos_revenue_query = pos_revenue_query.where(PosTransaction.created_at >= start_date, PosTransaction.created_at < end_date)

    total_revenue_cents = (db.scalar(revenue_query) or 0) + (db.scalar(pos_revenue_query) or 0)

    # 4. Pending Automations / Messages
    pending_messages = db.scalar(
        select(func.count(MessageJob.id))
        .where(
            MessageJob.studio_id == ctx.studio_id,
            MessageJob.status == "pending"
        )
    ) or 0

    # 5. Pending Payment Verifications
    pending_payment_verifications = db.scalar(
        select(func.count(Appointment.id))
        .where(
            Appointment.studio_id == ctx.studio_id,
            Appointment.payment_sent_at.is_not(None),
            Appointment.payment_verified_at.is_(None)
        )
    ) or 0

    # 6. Professional Financials (Advanced) - Now uses filtered revenue
    if settings:
        vat_rate = float(settings.vat_percent if settings.vat_percent is not None else vat.DEFAULT_RATE) / 100
        income_tax_rate = float(settings.income_tax_percent or 10.0) / 100
        social_rate = float(settings.social_security_percent or 5.0) / 100
    else:
        vat_rate = vat.DEFAULT_RATE / 100
        income_tax_rate = 0.10
        social_rate = 0.05

    # Gross is the filtered total_revenue_cents
    gross = total_revenue_cents
    vat_amount = int(gross * (vat_rate / (1 + vat_rate))) # VAT is included in gross
    gross_excl_vat = gross - vat_amount
    
    income_tax_amount = int(gross_excl_vat * income_tax_rate)
    social_security_amount = int(gross_excl_vat * social_rate)
    
    net_income = gross_excl_vat - income_tax_amount - social_security_amount

    return {
        "appointments_today": appointments_today,
        "total_clients": total_clients,
        "total_revenue_cents": total_revenue_cents,
        "pending_messages": pending_messages,
        "pending_payment_verifications": pending_payment_verifications,
        "financials": {
            "vat_amount_cents": vat_amount,
            "income_tax_cents": income_tax_amount,
            "social_security_cents": social_security_amount,
            "net_income_cents": net_income,
            "gross_income_cents": gross,
            "vat_rate": vat_rate * 100 # Include the actual rate used
        }
    }

@router.get("/today-revenue")
def get_today_revenue(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Money received today, in parts that add up to the total: payments for today's appointments, deposits for later
    appointments, payments for earlier appointments, payments not for an appointment (memberships, classes, courses,
    rentals), the till — less refunds. Club points and coupon discounts are not money (money_received)."""
    from datetime import time as _time
    settings = db.get(StudioSettings, ctx.studio_id)
    tz = pytz.timezone(settings.timezone if settings and settings.timezone else "Asia/Jerusalem")
    today = datetime.now(tz).date()
    today_start = tz.localize(datetime.combine(today, _time.min))
    tomorrow_start = tz.localize(datetime.combine(today + timedelta(days=1), _time.min))

    rows = db.execute(
        select(Payment, Appointment, Client)
        .outerjoin(Appointment, Appointment.id == Payment.appointment_id)
        .outerjoin(Client, Client.id == Appointment.client_id)
        .where(
            Payment.studio_id == ctx.studio_id,
            Payment.status == "paid",
            money_received(),
            Payment.created_at >= today_start,
            Payment.created_at < tomorrow_start,
        )
        .order_by(Payment.created_at)
    ).all()

    parts = {"appointments_today_cents": 0, "deposits_today_cents": 0, "earlier_appointments_cents": 0,
             "other_payments_cents": 0, "refunds_cents": 0}
    deposits_today = []
    for payment, appt, client in rows:
        amount = payment.amount_cents or 0
        if payment.type == "refund":
            parts["refunds_cents"] += amount
        elif appt is None:
            parts["other_payments_cents"] += amount
        else:
            appt_day = appt.starts_at.astimezone(tz).date()
            if appt_day == today:
                parts["appointments_today_cents"] += amount
            elif appt_day > today:
                parts["deposits_today_cents"] += amount
                deposits_today.append({"client_name": client.full_name if client else "",
                                       "amount_cents": amount, "appointment_date": appt_day.isoformat()})
            else:
                parts["earlier_appointments_cents"] += amount

    # Today's till sales, each one — the daily table shows them under the appointments (the owner, 2026-10-29: "why
    # isn't the 550 in Bit here?" — it was only a sum in the line above the table)
    from app.models.pos_transaction import PosTransactionItem
    pos_rows = db.scalars(select(PosTransaction).where(
        PosTransaction.studio_id == ctx.studio_id,
        PosTransaction.status == "paid",
        PosTransaction.created_at >= today_start,
        PosTransaction.created_at < tomorrow_start,
    ).order_by(PosTransaction.created_at)).all()
    pos_cents = sum(t.total_cents or 0 for t in pos_rows)
    pos_sales_today = []
    for t in pos_rows:
        client = db.get(Client, t.client_id) if t.client_id else None
        performer = db.get(User, t.performer_id) if t.performer_id else None
        items = db.scalars(select(PosTransactionItem.description).where(PosTransactionItem.transaction_id == t.id)).all()
        pos_sales_today.append({
            "id": str(t.id), "created_at": t.created_at.isoformat(), "total_cents": t.total_cents, "method": t.method,
            "client_id": str(client.id) if client else None, "client_name": client.full_name if client else None,
            "client_phone": client.phone if client else None, "items_text": " + ".join(d for d in items if d),
            "performer_name": (performer.display_name or performer.email) if performer else None,
        })

    total = (parts["appointments_today_cents"] + parts["deposits_today_cents"] + parts["earlier_appointments_cents"]
             + parts["other_payments_cents"] + pos_cents - parts["refunds_cents"])
    return {
        "total_today_cents": total,
        **parts,
        "pos_revenue_cents": pos_cents,
        "pos_sales_today": pos_sales_today,
        "deposits_today": deposits_today,
        "date": today.isoformat(),
    }


@router.get("/daily-payments")
def get_daily_payments(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Get list of today's appointments with payment status for the financial dashboard."""
    # 1. Get Studio Timezone
    settings = db.get(StudioSettings, ctx.studio_id)
    tz_name = settings.timezone if settings and settings.timezone else "Asia/Jerusalem"
    
    tz = pytz.timezone(tz_name)
    now_local = datetime.now(tz)
    
    today_start = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = now_local.replace(hour=23, minute=59, second=59, microsecond=999999)

    stmt = (
        select(Appointment, Client)
        .join(Client, Client.id == Appointment.client_id)
        .where(
            Appointment.studio_id == ctx.studio_id,
            Appointment.starts_at >= today_start,
            Appointment.starts_at <= today_end,
            Appointment.status.notin_(["canceled", "no_show"])
        )
        .order_by(Appointment.starts_at.asc())
    )

    results = db.execute(stmt).all()

    data = []
    for appt, client in results:
        # Calculate paid amount for this appointment
        paid_cents = db.scalar(
            select(func.sum(Payment.amount_cents))
            .where(
                Payment.appointment_id == appt.id,
                Payment.status == "paid",
                Payment.type != "refund"
            )
        ) or 0
        
        refund_cents = db.scalar(
            select(func.sum(Payment.amount_cents))
            .where(
                Payment.appointment_id == appt.id,
                Payment.status == "paid",
                Payment.type == "refund"
            )
        ) or 0
        
        net_paid = paid_cents - refund_cents
        remaining = max(0, (appt.total_price_cents or 0) - net_paid)
        
        data.append({
            "appointment_id": appt.id,
            "client_id": client.id,
            "client_name": client.full_name,
            "client_phone": client.phone,
            "client_loyalty_points": client.loyalty_points or 0,
            "starts_at": appt.starts_at,
            "total_price_cents": appt.total_price_cents,
            "deposit_amount_cents": appt.deposit_amount_cents,
            "paid_cents": net_paid,
            "remaining_cents": remaining,
            "status": appt.status,
            "payment_sent_at": appt.payment_sent_at,
            "payment_verified_at": appt.payment_verified_at
        })

    return data


@router.get("/pending-payments")
def get_pending_payments(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """All appointments where client reported payment but studio hasn't verified yet."""
    stmt = (
        select(Appointment, Client)
        .join(Client, Client.id == Appointment.client_id)
        .where(
            Appointment.studio_id == ctx.studio_id,
            Appointment.payment_sent_at.is_not(None),
            Appointment.payment_verified_at.is_(None),
            Appointment.status.notin_(["canceled", "no_show"]),
        )
        .order_by(Appointment.payment_sent_at.desc())
    )
    results = db.execute(stmt).all()

    data = []
    for appt, client in results:
        paid_cents = db.scalar(
            select(func.sum(net_cents())).where(            # less what a credit note gave back
                Payment.appointment_id == appt.id,
                Payment.status == "paid",
            )
        ) or 0
        data.append({
            "appointment_id": str(appt.id),
            "client_id": str(client.id),
            "client_name": client.full_name,
            "client_phone": client.phone or "",
            "starts_at": appt.starts_at.isoformat(),
            "total_price_cents": appt.total_price_cents,
            "paid_cents": paid_cents,
            "remaining_cents": max(0, (appt.total_price_cents or 0) - paid_cents),
            "payment_sent_at": appt.payment_sent_at.isoformat() if appt.payment_sent_at else None,
        })
    return data


@router.get("/pending-gift-cards")
def get_pending_gift_cards(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Gift-card orders from the public purchase page awaiting staff confirmation of payment."""
    from sqlalchemy import text
    rows = db.execute(
        text("""
            SELECT id, code, amount_cents, bonus_cents, recipient_name,
                   buyer_name, buyer_phone, created_at
            FROM gift_cards
            WHERE studio_id = :sid AND status = 'pending_payment'
            ORDER BY created_at DESC
        """),
        {"sid": str(ctx.studio_id)}
    ).fetchall()
    return [
        {
            "id": str(r[0]),
            "code": r[1],
            "amount_ils": round(r[2] / 100, 2),
            "bonus_ils": round((r[3] or 0) / 100, 2),
            "recipient_name": r[4],
            "buyer_name": r[5],
            "buyer_phone": r[6],
            "created_at": r[7].isoformat() if r[7] else None,
        }
        for r in rows
    ]


@router.get("/pending-visits")
def get_pending_visits(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Appointments that already passed but are still 'scheduled' — studio needs to confirm the visit happened."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=7)

    stmt = (
        select(Appointment, Client)
        .join(Client, Client.id == Appointment.client_id)
        .where(
            Appointment.studio_id == ctx.studio_id,
            Appointment.status == "scheduled",
            Appointment.starts_at < now,
            Appointment.starts_at >= cutoff,
        )
        .order_by(Appointment.starts_at.desc())
    )
    rows = db.execute(stmt).all()

    return [
        {
            "appointment_id": str(appt.id),
            "client_id": str(client.id),
            "client_name": client.full_name,
            "client_phone": client.phone or "",
            "title": appt.title,
            "starts_at": appt.starts_at.isoformat(),
        }
        for appt, client in rows
    ]


@router.get("/analytics")
def get_analytics(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Deep analytics: revenue/appointments by month, artist performance, busiest days."""
    settings = db.get(StudioSettings, ctx.studio_id)
    tz_name = settings.timezone if settings and settings.timezone else "Asia/Jerusalem"
    tz = pytz.timezone(tz_name)
    now = datetime.now(tz)

    # ── Revenue & appointments by month (last 6 months) ──────────────────────
    revenue_by_month = []
    appts_by_month = []
    for i in range(5, -1, -1):
        month = now.month - i
        year = now.year
        while month <= 0:
            month += 12
            year -= 1
        month_start = tz.localize(datetime(year, month, 1))
        if month == 12:
            month_end = tz.localize(datetime(year + 1, 1, 1))
        else:
            month_end = tz.localize(datetime(year, month + 1, 1))

        label = month_start.strftime("%m/%y")

        rev = db.scalar(
            select(func.sum(net_cents())).where(            # less what a credit note gave back
                Payment.studio_id == ctx.studio_id,
                Payment.status == "paid",
                Payment.created_at >= month_start,
                Payment.created_at < month_end,
                money_received(),
            )
        ) or 0
        pos_rev = db.scalar(
            select(func.sum(PosTransaction.total_cents)).where(
                PosTransaction.studio_id == ctx.studio_id,
                PosTransaction.status == "paid",
                PosTransaction.created_at >= month_start,
                PosTransaction.created_at < month_end,
            )
        ) or 0
        revenue_by_month.append({"month": label, "revenue": round((rev + pos_rev) / 100)})

        cnt = db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.studio_id == ctx.studio_id,
                Appointment.status.notin_(["canceled", "no_show"]),
                Appointment.starts_at >= month_start,
                Appointment.starts_at < month_end,
            )
        ) or 0
        appts_by_month.append({"month": label, "count": cnt})

    # ── Artist performance (all time) ─────────────────────────────────────────
    artists_raw = db.scalars(
        select(User).where(
            User.studio_id == ctx.studio_id,
            User.is_active == True,  # noqa: E712
            User.role.in_(["owner", "admin", "artist"]),
        )
    ).all()

    artists = []
    for artist in artists_raw:
        appt_count = db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.studio_id == ctx.studio_id,
                Appointment.artist_id == artist.id,
                Appointment.status.notin_(["canceled", "no_show"]),
            )
        ) or 0
        rev_cents = db.scalar(
            select(func.sum(net_cents())).where(            # less what a credit note gave back
                Payment.studio_id == ctx.studio_id,
                Payment.status == "paid",
                money_received(),
                Payment.appointment_id.in_(
                    select(Appointment.id).where(
                        Appointment.artist_id == artist.id,
                        Appointment.studio_id == ctx.studio_id,
                    )
                ),
            )
        ) or 0
        # the till's sales they did the work for or made (chosen at the till — pos_transactions.performer_id)
        rev_cents += db.scalar(
            select(func.sum(PosTransaction.total_cents)).where(
                PosTransaction.studio_id == ctx.studio_id,
                PosTransaction.status == "paid",
                PosTransaction.performer_id == artist.id,
            )
        ) or 0
        artists.append({
            "name": artist.display_name or artist.email,
            "appointments": appt_count,
            "revenue": round(rev_cents / 100),
        })
    artists.sort(key=lambda a: a["revenue"], reverse=True)

    # ── Busiest days of week (last 90 days) ───────────────────────────────────
    since = now - timedelta(days=90)
    day_rows = db.execute(
        select(
            extract("dow", Appointment.starts_at).label("dow"),
            func.count(Appointment.id).label("cnt"),
        ).where(
            Appointment.studio_id == ctx.studio_id,
            Appointment.status.notin_(["canceled", "no_show"]),
            Appointment.starts_at >= since,
        ).group_by("dow")
    ).all()

    day_names = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
    day_map = {int(r.dow): r.cnt for r in day_rows}
    busiest_days = [{"day": day_names[d], "count": day_map.get(d, 0)} for d in range(7)]

    return {
        "revenue_by_month": revenue_by_month,
        "appts_by_month": appts_by_month,
        "artists": artists,
        "busiest_days": busiest_days,
    }


@router.get("/loyalty-stats")
def get_loyalty_stats(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """סטטיסטיקות מועדון נאמנות: נקודות שהוענקו, מומשו, ויתרה כוללת."""
    # נקודות שהוענקו (כל ה-delta_points החיוביים)
    total_awarded = db.scalar(
        select(func.coalesce(func.sum(ClientPointsLedger.delta_points), 0)).where(
            ClientPointsLedger.studio_id == ctx.studio_id,
            ClientPointsLedger.delta_points > 0,
        )
    ) or 0

    # נקודות שמומשו (delta_points שליליים עם reason שמכיל "redeemed")
    total_redeemed = db.scalar(
        select(func.coalesce(func.sum(ClientPointsLedger.delta_points), 0)).where(
            ClientPointsLedger.studio_id == ctx.studio_id,
            ClientPointsLedger.delta_points < 0,
            ClientPointsLedger.reason.ilike("%redeemed%"),
        )
    ) or 0
    total_redeemed = abs(total_redeemed)

    # יתרה כוללת של כל הלקוחות
    total_outstanding = db.scalar(
        select(func.coalesce(func.sum(Client.loyalty_points), 0)).where(
            Client.studio_id == ctx.studio_id,
            Client.is_active == True,
        )
    ) or 0

    # מספר לקוחות עם נקודות
    clients_with_points = db.scalar(
        select(func.count(Client.id)).where(
            Client.studio_id == ctx.studio_id,
            Client.loyalty_points > 0,
            Client.is_active == True,
        )
    ) or 0

    return {
        "total_points_awarded": int(total_awarded),
        "total_points_redeemed": int(total_redeemed),
        "total_points_redeemed_ils": int(total_redeemed),  # 1 נקודה = 1 ש"ח
        "total_outstanding_points": int(total_outstanding),
        "total_outstanding_ils": int(total_outstanding),
        "clients_with_points": int(clients_with_points),
    }


@router.get("/consultation-conversion")
def consultation_conversion(
    period: str = Query("month", pattern="^(week|month|2months)$"),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """אחוזי המרה: לקוחות שביצעו פגישת יעוץ ולאחר מכן קבעו תור אמיתי."""
    from app.models.service import Service

    settings = db.get(StudioSettings, ctx.studio_id)
    tz = pytz.timezone(settings.timezone if settings and settings.timezone else "Asia/Jerusalem")
    period_days = {"week": 7, "month": 30, "2months": 60}[period]
    since = datetime.now(tz) - timedelta(days=period_days)

    # כל תורי היעוץ — לפי כותרת המכילה 'יעוץ' או שם שירות המכיל 'יעוץ'
    consult_service_ids = db.scalars(
        select(Service.id).where(
            Service.studio_id == ctx.studio_id,
            Service.name.ilike("%יעוץ%"),
        )
    ).all()

    # Appointment.service_id is NULL on most rows (most appointments were
    # never linked to a real Service — see the calendar's service-linking
    # history). A bare `service_id.in_(...)` evaluates to SQL NULL, not
    # False, for those rows — which poisons `~consult_filter` below via
    # `NOT (title_match OR NULL)` = NULL, and Postgres's WHERE clause
    # silently drops rows where the condition is NULL rather than True.
    # That made every real follow-up appointment (whose service_id is
    # NULL) vanish from the "converted" count, showing 0% conversion even
    # for clients with an obvious, real follow-up appointment. Guarding
    # with `isnot(None)` keeps this term a real boolean (False, not NULL)
    # whenever service_id is unset, so the OR/NOT stay well-defined.
    consult_filter = or_(
        Appointment.title.ilike("%יעוץ%"),
        and_(Appointment.service_id.isnot(None), Appointment.service_id.in_(consult_service_ids))
        if consult_service_ids else False,
    )

    # קבוצת לקוחות ייחודיים + תאריך יעוץ ראשון לכל אחד
    consult_rows = db.execute(
        select(Appointment.client_id, func.min(Appointment.starts_at).label("first_consult"))
        .where(
            Appointment.studio_id == ctx.studio_id,
            consult_filter,
            Appointment.status.notin_(["canceled", "no_show"]),
        )
        .group_by(Appointment.client_id)
        .having(func.min(Appointment.starts_at) >= since)
    ).all()

    total = len(consult_rows)
    converted = 0

    for row in consult_rows:
        follow_up = db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.studio_id == ctx.studio_id,
                Appointment.client_id == row.client_id,
                ~consult_filter,
                Appointment.starts_at > row.first_consult,
                Appointment.status.notin_(["canceled", "no_show"]),
            )
        ) or 0
        if follow_up > 0:
            converted += 1

    rate = round(converted / total * 100) if total > 0 else 0

    return {
        "total_consultations": total,
        "converted": converted,
        "not_converted": total - converted,
        "conversion_rate": rate,
    }


# ── Advanced Business Analytics ───────────────────────────────────────────────

@router.get("/advanced")
def advanced_analytics(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """
    Comprehensive business analytics:
    Revenue + appointments KPIs, hourly heatmap, revenue by service, avg value trend (client metrics live in /api/clients/analytics).
    """
    from sqlalchemy import text as _t
    sid = str(ctx.studio_id)

    settings = db.get(StudioSettings, ctx.studio_id)
    tz_name = settings.timezone if settings and settings.timezone else "Asia/Jerusalem"
    tz = pytz.timezone(tz_name)
    now = datetime.now(tz)

    # ── KPIs ──────────────────────────────────────────────────────────────────

    # This month boundaries
    mo_start = tz.localize(datetime(now.year, now.month, 1))
    if now.month == 12:
        mo_end = tz.localize(datetime(now.year + 1, 1, 1))
    else:
        mo_end = tz.localize(datetime(now.year, now.month + 1, 1))

    prev_mo_start = (mo_start - timedelta(days=1)).replace(day=1).replace(hour=0, minute=0, second=0, microsecond=0)
    prev_mo_start = tz.localize(datetime(prev_mo_start.year, prev_mo_start.month, 1))

    def _rev(start, end):
        return _money_in(db, ctx.studio_id, start, end)

    rev_this = _rev(mo_start, mo_end)
    rev_prev = _rev(prev_mo_start, mo_start)
    rev_growth = round((rev_this - rev_prev) / rev_prev * 100) if rev_prev > 0 else 0

    appts_this = db.scalar(
        select(func.count(Appointment.id)).where(
            Appointment.studio_id == ctx.studio_id, Appointment.status.notin_(["canceled", "no_show"]),
            Appointment.starts_at >= mo_start, Appointment.starts_at < mo_end,
        )
    ) or 0
    appts_prev = db.scalar(
        select(func.count(Appointment.id)).where(
            Appointment.studio_id == ctx.studio_id, Appointment.status.notin_(["canceled", "no_show"]),
            Appointment.starts_at >= prev_mo_start, Appointment.starts_at < mo_start,
        )
    ) or 0
    appts_growth = round((appts_this - appts_prev) / appts_prev * 100) if appts_prev > 0 else 0

    three_mo_ago = now - timedelta(days=90)

    # Avg appt value last 30 days
    thirty_ago = now - timedelta(days=30)
    avg_value_row = db.execute(_t("""
        SELECT COALESCE(AVG(amount_cents), 0)
        FROM payments
        WHERE studio_id = :sid AND status = 'paid' AND type != 'refund' AND appointment_id IS NOT NULL
          AND created_at >= :since
          AND (notes IS NULL OR notes NOT ILIKE '[מערכת]%%')
    """), {"sid": sid, "since": thirty_ago}).scalar() or 0

    # ── Hourly heatmap (last 90 days) ─────────────────────────────────────────
    hour_rows = db.execute(_t("""
        SELECT
            EXTRACT(DOW FROM starts_at AT TIME ZONE 'Asia/Jerusalem')::int AS dow,
            EXTRACT(HOUR FROM starts_at AT TIME ZONE 'Asia/Jerusalem')::int AS hour,
            COUNT(*) AS cnt
        FROM appointments
        WHERE studio_id = :sid AND status != 'canceled'
          AND starts_at >= :since
        GROUP BY dow, hour
        ORDER BY dow, hour
    """), {"sid": sid, "since": three_mo_ago}).fetchall()

    day_names = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
    heatmap: dict = {}
    for r in hour_rows:
        key = f"{r[0]}-{r[1]}"
        heatmap[key] = {"dow": r[0], "hour": r[1], "count": r[2],
                        "day_label": day_names[r[0]]}

    # Also aggregate by hour only (simpler chart)
    hourly = {}
    for r in hour_rows:
        h = r[1]
        hourly[h] = hourly.get(h, 0) + r[2]
    hourly_list = [{"hour": h, "label": f"{h:02d}:00", "count": hourly.get(h, 0)} for h in range(8, 23)]

    # ── Revenue by service (top 10, last 90 days) ─────────────────────────────
    svc_rows = db.execute(_t("""
        SELECT a.title,
               COUNT(*) AS cnt,
               COALESCE(SUM(p.amount_cents), 0) AS rev
        FROM appointments a
        LEFT JOIN payments p ON p.appointment_id = a.id AND p.status='paid' AND p.type!='refund'
        WHERE a.studio_id = :sid AND a.status != 'canceled'
          AND a.starts_at >= :since
        GROUP BY a.title
        ORDER BY rev DESC
        LIMIT 10
    """), {"sid": sid, "since": three_mo_ago}).fetchall()

    # ── Avg appointment value trend (6 months) ────────────────────────────────
    avg_trend = []
    for i in range(5, -1, -1):
        m = now.month - i; y = now.year
        while m <= 0: m += 12; y -= 1
        ms = tz.localize(datetime(y, m, 1))
        me = tz.localize(datetime(y, m + 1, 1)) if m < 12 else tz.localize(datetime(y + 1, 1, 1))
        avg = db.execute(_t("""
            SELECT COALESCE(AVG(amount_cents), 0) FROM payments
            WHERE studio_id = :sid AND status='paid' AND type!='refund' AND appointment_id IS NOT NULL
              AND created_at >= :ms AND created_at < :me
              AND (notes IS NULL OR notes NOT ILIKE '[מערכת]%%')
        """), {"sid": sid, "ms": ms, "me": me}).scalar() or 0
        avg_trend.append({"month": ms.strftime("%m/%y"), "avg_ils": round(avg / 100)})

    return {
        "kpis": {
            "revenue_this_month_ils": round(rev_this / 100),
            "revenue_growth_pct": rev_growth,
            "appts_this_month": appts_this,
            "appts_growth_pct": appts_growth,
            "avg_appt_value_ils": round(avg_value_row / 100),
        },
        "hourly_heatmap": hourly_list,
        "heatmap_grid": list(heatmap.values()),
        "revenue_by_service": [
            {"service": r[0], "count": r[1], "revenue_ils": round(r[2] / 100)}
            for r in svc_rows
        ],
        "avg_value_trend": avg_trend,
    }


def calendar_fill(db: Session, studio_id, p_start, p_end) -> dict:
    """How full the calendar is from p_start up to (not including) p_end: the appointments' time vs the working time —
    the calendar's hours on the business's working days (settings: work_days, 0 = Sunday), so a day off doesn't count
    as empty time (the owner, 2026-10-15: "98 hours" made no sense). {percent, count, booked_minutes, total_minutes}.
    לוח בקרה and ויקי."""
    tz = pytz.timezone("Asia/Jerusalem")
    settings = db.get(StudioSettings, studio_id)
    start_str = getattr(settings, "calendar_start_hour", None) or "08:00"
    end_str   = getattr(settings, "calendar_end_hour",   None) or "23:00"
    try:
        sh, sm = map(int, start_str.split(":"))
        eh, em = map(int, end_str.split(":"))
        work_min_per_day = (eh * 60 + em) - (sh * 60 + sm)
    except Exception:
        work_min_per_day = 0
    if work_min_per_day <= 0:
        # Fallback: 08:00–23:00 = 15 hours
        work_min_per_day = 15 * 60

    saved_days = getattr(settings, "work_days", None)
    work_days = set(saved_days if saved_days is not None else [0, 1, 2, 3, 4, 5])

    days = sum(1 for i in range((p_end - p_start).days)
               if ((p_start + timedelta(days=i)).weekday() + 1) % 7 in work_days)
    total_min = days * work_min_per_day

    utc_start = tz.localize(datetime(p_start.year, p_start.month, p_start.day)).astimezone(pytz.utc).replace(tzinfo=None)
    utc_end   = tz.localize(datetime(p_end.year,   p_end.month,   p_end.day)).astimezone(pytz.utc).replace(tzinfo=None)

    appts = db.scalars(
        select(Appointment).where(
            Appointment.studio_id == studio_id,
            Appointment.status.notin_(["canceled", "no_show"]),
            Appointment.starts_at >= utc_start,
            Appointment.starts_at <  utc_end,
            Appointment.ends_at.isnot(None),
        )
    ).all()

    booked_min = sum(
        max(0, int((a.ends_at - a.starts_at).total_seconds() / 60))
        for a in appts
    )
    pct = min(100, round(booked_min / total_min * 100)) if total_min else 0
    return {"percent": pct, "count": len(appts), "booked_minutes": booked_min, "total_minutes": total_min}


@router.get("/occupancy")
def get_calendar_occupancy(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """Calendar fill (calendar_fill) — today, this week and the last, this month and the last."""
    tz = pytz.timezone("Asia/Jerusalem")
    today = datetime.now(tz).date()

    def period_data(p_start, p_end):
        return calendar_fill(db, ctx.studio_id, p_start, p_end)

    # Week: Sunday–Saturday (Israel week)
    days_since_sun = (today.weekday() + 1) % 7
    week_start      = today - timedelta(days=days_since_sun)
    week_end        = week_start + timedelta(days=7)
    last_week_start = week_start - timedelta(days=7)
    last_week_end   = week_start

    # Month
    month_start      = today.replace(day=1)
    next_month       = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)
    if month_start.month == 1:
        last_month_start = month_start.replace(year=month_start.year - 1, month=12)
    else:
        last_month_start = month_start.replace(month=month_start.month - 1)
    last_month_end = month_start

    return {
        "today":       period_data(today,            today + timedelta(days=1)),
        "this_week":   period_data(week_start,       week_end),
        "last_week":   period_data(last_week_start,  last_week_end),
        "this_month":  period_data(month_start,      next_month),
        "last_month":  period_data(last_month_start, last_month_end),
    }


# Only "recommended" items can be dismissed — the "required" ones are core
# fundamentals (business details, logo, first service/client/appointment)
# that apply to every studio regardless of preference.
_DISMISSIBLE_SETUP_ITEM_IDS = {
    "staff_member", "payment_method", "self_booking", "first_product", "google_calendar",
}


def _build_setup_items(db: Session, ctx: AuthContext) -> tuple[list[dict], dict]:
    """
    Shared by the GET/dismiss/restore endpoints below. Every `done` flag is
    computed live against real rows — nothing here is a stored score, so it
    can never drift from what's actually true for the studio. Items tagged
    with a module are dropped entirely (not just marked incomplete) when
    that module isn't enabled for this studio, via the same
    get_studio_modules() gate AppShell/business hub already use to hide
    irrelevant nav. Returns (all_module_visible_items, meta) — meta carries
    studio/settings/user for the caller to build its own response shape.
    """
    studio = db.get(Studio, ctx.studio_id)
    settings = db.get(StudioSettings, ctx.studio_id)
    user = db.get(User, ctx.user_id)

    plan = studio.subscription_plan if studio else "free"
    enabled_modules = get_studio_modules(db, ctx.studio_id, plan)

    def count(model) -> int:
        return db.scalar(select(func.count(model.id)).where(model.studio_id == ctx.studio_id)) or 0

    has_business_details = bool(settings and settings.studio_address)
    has_logo = bool(settings and settings.logo_filename)
    has_service = count(Service) > 0
    has_client = count(Client) > 0
    has_appointment = count(Appointment) > 0
    # anyone on the team but the owner — a manager (admin) too: a business that added its manager stayed "not done"
    # (the owner, 2026-10-12)
    has_staff = (db.scalar(
        select(func.count(User.id)).where(User.studio_id == ctx.studio_id, User.role.in_(["admin", "artist", "staff"]),
                                          User.is_active == True)  # noqa: E712
    ) or 0) > 0
    has_payment_method = bool(settings and (settings.bit_link or settings.paybox_link or settings.bank_account))
    has_self_booking = bool(settings and settings.self_booking_enabled)
    has_product = count(Product) > 0
    has_google_calendar = bool(settings and settings.google_calendar_refresh_token)

    all_items = [
        {"id": "business_details",  "label": "עדכנו את פרטי העסק",           "tier": "required",    "done": has_business_details, "href": "/automation?tab=branding", "module": None},
        {"id": "logo",              "label": "העלו לוגו לעסק",               "tier": "required",    "done": has_logo,             "href": "/automation?tab=branding", "module": None},
        {"id": "first_service",     "label": "הוסיפו שירות ראשון",           "tier": "required",    "done": has_service,          "href": "/services",                "module": None},
        {"id": "first_client",      "label": "הוסיפו לקוח ראשון",            "tier": "required",    "done": has_client,           "href": "/clients",                 "module": None},
        {"id": "first_appointment", "label": "קבעו תור ראשון",               "tier": "required",    "done": has_appointment,      "href": "/calendar",                "module": "calendar"},
        {"id": "staff_member",      "label": "הוסיפו איש/אשת צוות",          "tier": "recommended", "done": has_staff,            "href": "/team",                    "module": None},
        {"id": "payment_method",    "label": "הגדירו אמצעי תשלום למקדמות",   "tier": "recommended", "done": has_payment_method,   "href": "/automation?tab=finance",  "module": None},
        {"id": "self_booking",      "label": "הפעילו קביעת תורים עצמאית",    "tier": "recommended", "done": has_self_booking,     "href": "/automation?tab=policy",   "module": None},
        {"id": "first_product",     "label": "הוסיפו מוצר ראשון",            "tier": "recommended", "done": has_product,          "href": "/products",                "module": "products"},
        {"id": "google_calendar",   "label": "חברו את Google Calendar",      "tier": "recommended", "done": has_google_calendar,  "href": "/automation?tab=integrations", "module": None},
    ]

    # Missing key in enabled_modules defaults to True — same "no key = shown"
    # convention business/page.tsx already relies on for its own hub tiles.
    items = [it for it in all_items if it["module"] is None or enabled_modules.get(it["module"], True)]
    for it in items:
        it.pop("module", None)

    return items, {"studio": studio, "settings": settings, "user": user}


def _dismissed_ids(settings: StudioSettings | None) -> set[str]:
    if not settings or not settings.dismissed_setup_items:
        return set()
    try:
        return set(json.loads(settings.dismissed_setup_items))
    except Exception:
        return set()


def _setup_progress_response(items: list[dict], dismissed: set[str], meta: dict) -> dict:
    shown = [it for it in items if it["id"] not in dismissed]
    hidden = [{"id": it["id"], "label": it["label"], "href": it["href"]} for it in items if it["id"] in dismissed]

    completed_count = sum(1 for it in shown if it["done"])
    total_count = len(shown)
    percent = round(completed_count / total_count * 100) if total_count else 100

    user = meta["user"]
    studio = meta["studio"]
    first_name = None
    if user and user.display_name:
        first_name = user.display_name.strip().split(" ")[0] or None

    return {
        "owner_first_name": first_name,
        "studio_name": studio.name if studio else None,
        "items": shown,
        "dismissed_items": hidden,
        "completed_count": completed_count,
        "total_count": total_count,
        "percent": percent,
    }


@router.get("/setup-progress")
def get_setup_progress(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Business-setup checklist for the dashboard's greeting/progress card."""
    items, meta = _build_setup_items(db, ctx)
    dismissed = _dismissed_ids(meta["settings"])
    return _setup_progress_response(items, dismissed, meta)


@router.post("/setup-progress/{item_id}/dismiss")
def dismiss_setup_item(item_id: str, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Mark a 'recommended' checklist item as not relevant for this studio — it stops counting against percent."""
    if item_id not in _DISMISSIBLE_SETUP_ITEM_IDS:
        raise HTTPException(status_code=400, detail="This item can't be dismissed")
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    dismissed = _dismissed_ids(settings)
    dismissed.add(item_id)
    settings.dismissed_setup_items = json.dumps(sorted(dismissed))
    db.commit()

    items, meta = _build_setup_items(db, ctx)
    return _setup_progress_response(items, dismissed, meta)


@router.post("/setup-progress/{item_id}/restore")
def restore_setup_item(item_id: str, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Undo a dismissal — the item counts again."""
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    dismissed = _dismissed_ids(settings)
    dismissed.discard(item_id)
    settings.dismissed_setup_items = json.dumps(sorted(dismissed))
    db.commit()

    items, meta = _build_setup_items(db, ctx)
    return _setup_progress_response(items, dismissed, meta)


# ── לוח בקרה's overview — the redesigned home screen (the owner, 2026-12-18, with a mockup) ────────────────────────────

def _change_pct(now: int, before: int) -> int | None:
    """The change against the period before, in whole percent — None when there is nothing to compare with (never a
    made-up percent)."""
    return round((now - before) / before * 100) if before > 0 else None


@router.get("/overview")
def dashboard_overview(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """What לוח בקרה's cards need beyond the screen's other calls, all from the business's own data: the month's money
    so far against the same days of last month, the last 30 days by day against the 30 before, today's appointments
    (and yesterday's count), the leads of the last 7 days against the 7 before and the latest ones, the signed-in
    user's first name (the greeting) and the business's BizFind cover picture (the greeting's banner)."""
    from datetime import date as _date, time as _time
    from app.models.lead import Lead
    settings = db.get(StudioSettings, ctx.studio_id)
    tz_name = settings.timezone if settings and settings.timezone else "Asia/Jerusalem"
    tz = pytz.timezone(tz_name)
    now = datetime.now(tz)

    def midnight(d: _date) -> datetime:
        return tz.localize(datetime.combine(d, _time()))

    today = now.date()
    day_start, day_end = midnight(today), midnight(today + timedelta(days=1))
    yesterday_start = midnight(today - timedelta(days=1))

    # the month so far, against the same stretch of last month
    month_start = midnight(today.replace(day=1))
    prev_month_start = midnight((today.replace(day=1) - timedelta(days=1)).replace(day=1))
    prev_month_end = min(prev_month_start + (now - month_start), month_start)
    month_cents = _money_in(db, ctx.studio_id, month_start, now)
    prev_month_cents = _money_in(db, ctx.studio_id, prev_month_start, prev_month_end)

    # what was paid with club points this month — not money, so beside it, never in it (the owner, 2026-12-31); none:
    # the business has no club and nobody used points
    from app.services.club import club_on
    points_cents = points_used_cents(db, ctx.studio_id, month_start, now)
    club = {"points_cents": points_cents, "with_points_cents": month_cents + points_cents} \
        if points_cents or club_on(db, ctx.studio_id) else None

    # by day — this month from its 1st (the chart's "החודש"), and the last 30 days (its "30 ימים אחרונים"); one query
    # covers both (on the 31st the 30 days start on the 2nd)
    first_day = today - timedelta(days=29)
    by_day = _money_by_day(db, ctx.studio_id, midnight(min(first_day, today.replace(day=1))), day_end, tz_name)

    def series(start: _date, count: int) -> list[dict]:
        return [{"date": (start + timedelta(days=i)).isoformat(), "cents": by_day.get(start + timedelta(days=i), 0)}
                for i in range(count)]

    month_days = series(today.replace(day=1), today.day)
    days = series(first_day, 30)
    total_30 = sum(d["cents"] for d in days)
    prev_30 = _money_in(db, ctx.studio_id, midnight(first_day - timedelta(days=30)), midnight(first_day))

    # today's appointments — the calendar's, without the cancelled and the no-shows (as /stats counts them)
    active = Appointment.status.notin_(["canceled", "no_show"])
    rows = db.execute(
        select(Appointment, Client.full_name, User.display_name)
        .join(Client, Client.id == Appointment.client_id)
        .join(User, User.id == Appointment.artist_id)
        .where(Appointment.studio_id == ctx.studio_id, active,
               Appointment.starts_at >= day_start, Appointment.starts_at < day_end)
        .order_by(Appointment.starts_at)
    ).all()
    today_list = [{
        "id": str(a.id), "starts_at": a.starts_at.isoformat(), "ends_at": a.ends_at.isoformat() if a.ends_at else None,
        "title": a.title or "", "status": a.status, "client_name": client_name or "", "artist_name": artist_name or "",
        "deposit_pending": bool((a.deposit_amount_cents or 0) > 0 and a.payment_verified_at is None),
    } for a, client_name, artist_name in rows]
    yesterday_count = db.scalar(select(func.count(Appointment.id)).where(
        Appointment.studio_id == ctx.studio_id, active,
        Appointment.starts_at >= yesterday_start, Appointment.starts_at < day_start)) or 0

    # the leads: the last 7 days against the 7 before, and the latest few
    week_ago, two_weeks_ago = now - timedelta(days=7), now - timedelta(days=14)
    leads_7 = db.scalar(select(func.count(Lead.id)).where(Lead.studio_id == ctx.studio_id, Lead.created_at >= week_ago)) or 0
    leads_prev_7 = db.scalar(select(func.count(Lead.id)).where(
        Lead.studio_id == ctx.studio_id, Lead.created_at >= two_weeks_ago, Lead.created_at < week_ago)) or 0
    recent = db.scalars(select(Lead).where(Lead.studio_id == ctx.studio_id).order_by(Lead.created_at.desc()).limit(4)).all()

    me = db.get(User, ctx.user_id)
    name = (me.display_name or "").strip() if me else ""
    return {
        "first_name": name.split()[0] if name else "",
        "cover_url": (settings.marketplace_cover_url if settings else None) or None,
        "revenue": {"month_cents": month_cents, "month_change_pct": _change_pct(month_cents, prev_month_cents),
                    "month_days": month_days,
                    "days": days, "last_30_cents": total_30, "last_30_change_pct": _change_pct(total_30, prev_30)},
        "club_month": club,
        "appointments": {"today": today_list, "today_count": len(today_list),
                         "today_change_pct": _change_pct(len(today_list), yesterday_count)},
        "leads": {"last_7": leads_7, "last_7_change_pct": _change_pct(leads_7, leads_prev_7),
                  "recent": [{"id": str(l.id), "name": l.name, "source": l.source, "status": l.status,
                              "service_interest": l.service_interest, "created_at": l.created_at.isoformat(),
                              "seen": l.seen_at is not None} for l in recent]},
    }
