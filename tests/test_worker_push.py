"""The worker whose appointment it is gets the push too (the owner, 2026-12-14: "I set an appointment for one of my
workers — why doesn't the worker get a push?"). Not when they set it themselves; a cancelled one too."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.models.appointment import Appointment
from app.models.client import Client
from app.models.message_job import MessageJob
from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from app.models.user import User


def _setup(db, slug):
    s = Studio(name=slug, slug=slug, business_type="tattoo")
    db.add(s)
    db.flush()
    db.add(StudioSettings(studio_id=s.id))
    owner = User(studio_id=s.id, email=f"o@{slug}.com", password_hash="x", role="owner", display_name="owner")
    dana = User(studio_id=s.id, email=f"d@{slug}.com", password_hash="x", role="artist", display_name="dana")
    db.add_all([owner, dana])
    db.commit()
    return s, owner, dana


def _appointment(db, studio, worker, created_by, phone):
    cl = Client(studio_id=studio.id, full_name="רותם", phone=phone)
    db.add(cl)
    db.flush()
    start = datetime.now(timezone.utc) + timedelta(days=3)
    appt = Appointment(studio_id=studio.id, client_id=cl.id, artist_id=worker.id, title="קעקוע", starts_at=start,
                       ends_at=start + timedelta(hours=1), status="scheduled", created_by_id=created_by.id)
    db.add(appt)
    db.commit()
    return appt


def _pushed_to(db, studio, kind):
    return set(db.scalars(select(MessageJob.recipient_user_id).where(
        MessageJob.studio_id == studio.id, MessageJob.channel == "push", MessageJob.reminder_type == kind)))


def test_the_worker_gets_a_push_for_an_appointment_set_for_them(db_session):
    from app.crud.automation import enqueue_confirmation_message
    studio, owner, dana = _setup(db_session, "wp1")
    enqueue_confirmation_message(db_session, _appointment(db_session, studio, dana, owner, "0504444441"))
    assert _pushed_to(db_session, studio, "new_appointment") == {owner.id, dana.id}


def test_not_when_the_worker_set_it_themselves(db_session):
    from app.crud.automation import enqueue_confirmation_message
    studio, owner, dana = _setup(db_session, "wp2")
    enqueue_confirmation_message(db_session, _appointment(db_session, studio, dana, dana, "0504444442"))
    assert _pushed_to(db_session, studio, "new_appointment") == {owner.id}


def test_the_worker_hears_their_appointment_was_cancelled(db_session):
    from app.crud.automation import enqueue_cancel_message
    studio, owner, dana = _setup(db_session, "wp3")
    appt = _appointment(db_session, studio, dana, owner, "0504444443")
    appt.status = "canceled"
    db_session.commit()
    enqueue_cancel_message(db_session, appt)
    assert _pushed_to(db_session, studio, "appointment_cancelled") == {owner.id, dana.id}
