"""A scheduled broadcast (תפוצה) going out: one WhatsApp message (MessageJob) per client it is for — only clients who
may get marketing (services/marketing), each with their own fields filled ({client_name}, {points_balance}) and their
own unsubscribe link. A coupon code written in it is recorded as sent to them, so the till offers it when they pay
(services/coupons.record_offers, the owner 2026-12-01). Moved here from main.py's scheduler (2026-12-01) as is."""
from __future__ import annotations

import logging
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.broadcast import Broadcast
from app.models.message_job import MessageJob
from app.services.marketing import unsubscribe_link

_log = logging.getLogger("bizcontrol.broadcasts")

# A broadcast goes out slowly, one message every 12 to 25 seconds, never in a burst (2026-12-02): two broadcasts of
# 150 and 120 went at about one a second (the worker sends 20 due messages every 20 seconds), and WhatsApp restricted
# the business's number for spam ("החשבון שלך מוגבל כרגע") — a day of reminders and confirmations failed after it.
# 150 messages now take about 45 minutes. The business's own messages (reminders, confirmations) are due "now", so
# the worker, which takes the earliest due first, sends them between the broadcast's.
GAP_SECONDS = (12.0, 25.0)


def send_due(db: Session) -> int:
    """Every broadcast whose time has come; how many went out."""
    now = datetime.now(timezone.utc)
    due = db.scalars(select(Broadcast).where(Broadcast.status == "scheduled", Broadcast.scheduled_at <= now)).all()
    for b in due:
        b.status = "processing"
        db.commit()
        # Only clients who may receive marketing (app/services/marketing.py); the dispatcher
        # re-checks each message at send time.
        from app.services.marketing import broadcast_recipients_query
        clients = db.scalars(broadcast_recipients_query(b.studio_id, b.audience)).all()
        from app.services.marketing import fill_broadcast
        at = now
        for client in clients:
            personalized_body = fill_broadcast(b.body, client)        # {client_name}, {points_balance}

            # Opt-out link — a personal link per recipient so a broadcast
            # never goes out without a way to unsubscribe. If the studio
            # placed {optout_link} in the text, fill it in there; otherwise
            # append a default footer.
            optout_link = unsubscribe_link(db, b.studio_id, client.id)
            if "{optout_link}" in personalized_body:
                personalized_body = personalized_body.replace("{optout_link}", f"להסרה מרשימת התפוצה: {optout_link}")
            else:
                personalized_body = f"{personalized_body}\n\nלהסרה מרשימת התפוצה: {optout_link}"

            db.add(MessageJob(
                studio_id=b.studio_id,
                client_id=client.id,
                channel="whatsapp",
                to_phone=client.phone,
                body=personalized_body,
                media_url=b.media_url or None,
                scheduled_at=at,
                status="pending",
                reminder_type="broadcast",
                dedup_key=f"bc:{b.id}:{client.id}",      # who it went to — its results (services/viki_learning)
            ))
            at += timedelta(seconds=random.uniform(*GAP_SECONDS))
        # a coupon code written in it went to these clients — the till offers it when they pay (2026-12-01)
        from app.services.coupons import codes_in, record_offers
        record_offers(db, b.studio_id, codes_in(db, b.studio_id, b.body), [c.id for c in clients], broadcast_id=b.id)
        b.status = "sent"
        b.sent_count = len(clients)
        db.commit()
        _log.info("Broadcast %s sent to %d recipients", b.id, len(clients))
    return len(due)
