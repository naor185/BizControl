"""The superadmin's emergency stops (services/kill_switches — the commercial plan, phase 0, S05, 2026-12-25): a stopped
queue loses nothing, a WhatsApp-only stop lets e-mail go on, a direct WhatsApp send is refused, and only the superadmin
flips a switch — logged. Local test database; the senders are fakes — nothing is sent."""
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

import app.services.message_worker as mw
from app.models.audit_log import AuditLog
from app.models.client import Client
from app.models.message_job import MessageJob
from app.models.studio import Studio
from app.models.user import User
from app.services import kill_switches
from app.services.message_worker import send_whatsapp_message as REAL_SEND   # before the tests' fake replaces it
from tests.conftest import SENT, register_and_login


@pytest.fixture(autouse=True)
def _fresh_switches():
    kill_switches.clear_cache()
    yield
    kill_switches.clear_cache()      # never leave a cached "stopped" to the next test


def _business(client, db, slug):
    h = register_and_login(client, slug=slug, email=f"owner@{slug}.com")
    s = db.scalar(select(Studio).where(Studio.slug == slug))
    c = Client(studio_id=s.id, full_name="דנה", phone="0501234567", email="dana@example.com")
    db.add(c)
    db.commit()
    return h, s, c


def _job(db, studio, client_, channel):
    j = MessageJob(studio_id=studio.id, client_id=client_.id, channel=channel,
                   to_phone=client_.email if channel == "email" else client_.phone, body="שלום",
                   subject="תזכורת" if channel == "email" else None,
                   reminder_type="1day", scheduled_at=datetime.now(timezone.utc), status="pending")
    db.add(j)
    db.commit()
    return j


def test_a_stopped_queue_waits_and_goes_out_when_restored(client, db_session):
    _, s, c = _business(client, db_session, "ks-queue")
    job = _job(db_session, s, c, "email")
    kill_switches.set_stopped(db_session, "messages", True)
    db_session.commit()
    sent_before = len(SENT)                                              # sign-up's own e-mails, if any

    assert mw.process_due_jobs(db_session) == 0
    db_session.refresh(job)
    assert job.status == "pending" and int(job.attempts or 0) == 0      # nothing lost, nothing counted as a failure
    assert len(SENT) == sent_before

    kill_switches.set_stopped(db_session, "messages", False)
    db_session.commit()
    mw.process_due_jobs(db_session)
    db_session.refresh(job)
    assert job.status == "sent"
    assert ("email", "dana@example.com") in SENT
    SENT.clear()                     # the fake sender's own record — nothing real went out


def test_a_whatsapp_stop_holds_whatsapp_and_lets_email_go(client, db_session):
    _, s, c = _business(client, db_session, "ks-wa")
    wa, mail = _job(db_session, s, c, "whatsapp"), _job(db_session, s, c, "email")
    kill_switches.set_stopped(db_session, "whatsapp", True)
    db_session.commit()
    sent_before = len(SENT)

    mw.process_due_jobs(db_session)
    db_session.refresh(wa)
    db_session.refresh(mail)
    assert wa.status == "pending" and int(wa.attempts or 0) == 0
    assert mail.status == "sent"
    assert [kind for kind, _ in SENT[sent_before:]] == ["email"]
    SENT.clear()


def test_a_direct_whatsapp_send_is_refused_while_stopped(db_session):
    kill_switches.set_stopped(db_session, "whatsapp", True)
    db_session.commit()
    with pytest.raises(kill_switches.Stopped):
        REAL_SEND("0501234567", "שלום", None, db=db_session)


def test_only_the_superadmin_flips_a_switch_and_it_is_logged(client, db_session):
    owner, _, _ = _business(client, db_session, "ks-owner")
    assert client.put("/api/admin/kill-switches/whatsapp", json={"stopped": True}, headers=owner).status_code == 403
    assert client.get("/api/admin/kill-switches", headers=owner).status_code == 403

    sa = register_and_login(client, slug="ks-platform", email="sa@ks-platform.com")
    db_session.scalar(select(User).where(User.email == "sa@ks-platform.com")).role = "superadmin"
    db_session.commit()

    assert client.put("/api/admin/kill-switches/nothing", json={"stopped": True}, headers=sa).status_code == 404
    r = client.put("/api/admin/kill-switches/whatsapp", json={"stopped": True}, headers=sa)
    assert r.status_code == 200, r.text
    states = {x["name"]: x["stopped"] for x in r.json()}
    assert states == {"messages": False, "whatsapp": True, "billing": False}
    assert kill_switches.is_stopped(db_session, "whatsapp")
    logged = db_session.scalars(select(AuditLog).where(AuditLog.action == "kill_switch_stop")).all()
    assert len(logged) == 1 and logged[0].details == {"switch": "whatsapp"} and logged[0].admin_email == "sa@ks-platform.com"

    r = client.put("/api/admin/kill-switches/whatsapp", json={"stopped": False}, headers=sa)
    assert {x["name"]: x["stopped"] for x in r.json()}["whatsapp"] is False
    assert not kill_switches.is_stopped(db_session, "whatsapp")
