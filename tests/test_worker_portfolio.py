"""Each worker's own portfolio in the messages about their appointments (the owner, 2026-12-14: "an appointment with
another worker sends MY portfolio"). Their own link if they gave one; the owner's appointments without one — the
business's link from the settings; another worker without one — none, and no empty "תיק עבודות:" line."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.models.appointment import Appointment
from app.models.client import Client
from app.models.message_job import MessageJob
from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from app.models.user import User
from tests.conftest import register_and_login

BUSINESS = "https://instagram.com/the-owner"


def _studio(db, slug, **settings):
    s = Studio(name=slug, slug=slug, business_type="tattoo")
    db.add(s)
    db.flush()
    db.add(StudioSettings(studio_id=s.id, studio_portfolio_link=BUSINESS, **settings))
    db.commit()
    return s


def _appointment(db, studio, worker, phone, deposit_cents=0):
    cl = Client(studio_id=studio.id, full_name="רותם", phone=phone)
    db.add(cl)
    db.flush()
    start = datetime.now(timezone.utc) + timedelta(days=3)
    appt = Appointment(studio_id=studio.id, client_id=cl.id, artist_id=worker.id, title="קעקוע",
                       starts_at=start, ends_at=start + timedelta(hours=1), status="scheduled",
                       deposit_amount_cents=deposit_cents)
    db.add(appt)
    db.commit()
    return appt


def _sent(db, appt):
    return db.scalar(select(MessageJob.body).where(MessageJob.appointment_id == appt.id, MessageJob.channel == "whatsapp")
                     .order_by(MessageJob.created_at.desc()))


def _worker(db, studio, name, role="artist", link=None):
    u = User(studio_id=studio.id, email=f"{name}@{studio.slug}.com", password_hash="x", role=role, display_name=name,
             portfolio_link=link)
    db.add(u)
    db.commit()
    return u


def test_the_confirmation_sends_the_portfolio_of_whoever_gives_the_appointment(db_session):
    from app.crud.automation import enqueue_confirmation_message
    studio = _studio(db_session, "pf1")
    owner = _worker(db_session, studio, "owner", role="owner")
    dana = _worker(db_session, studio, "dana", link="https://instagram.com/dana")
    noa = _worker(db_session, studio, "noa")

    a = _appointment(db_session, studio, owner, "0501111111")
    enqueue_confirmation_message(db_session, a, artist_name="owner")
    assert BUSINESS in _sent(db_session, a)

    b = _appointment(db_session, studio, dana, "0501111112")
    enqueue_confirmation_message(db_session, b, artist_name="dana")
    body = _sent(db_session, b)
    assert "https://instagram.com/dana" in body and BUSINESS not in body

    c = _appointment(db_session, studio, noa, "0501111113")
    enqueue_confirmation_message(db_session, c, artist_name="noa")
    body = _sent(db_session, c)
    assert BUSINESS not in body and "תיק עבודות" not in body


def test_a_written_text_drops_the_empty_portfolio_line_only(db_session):
    """The deposit-approved text has "🖼️ תיק עבודות: {portfolio_link}" on a line of its own — gone for a worker without
    a link; the lines around it stay."""
    from app.crud.automation import enqueue_deposit_approved_message
    studio = _studio(db_session, "pf2", studio_map_link="https://maps.example/x")
    noa = _worker(db_session, studio, "noa")
    a = _appointment(db_session, studio, noa, "0502222221", deposit_cents=20000)
    enqueue_deposit_approved_message(db_session, a, artist_name="noa")
    body = _sent(db_session, a)
    assert "תיק עבודות" not in body and BUSINESS not in body
    assert "https://maps.example/x" in body and "מדיניות ביטולים" in body


def test_the_owner_sets_a_workers_portfolio_on_the_team_screen(client):
    owner = register_and_login(client, "pf3", "pf3@example.com")
    r = client.post("/api/users/artists", headers=owner, json={
        "email": "w@pf3.com", "password": "secret123", "display_name": "w", "role": "artist",
        "portfolio_link": " https://instagram.com/w "})
    assert r.status_code == 201, r.text
    assert r.json()["portfolio_link"] == "https://instagram.com/w"
    wid = r.json()["id"]

    r = client.patch(f"/api/users/artists/{wid}", headers=owner, json={"portfolio_link": "https://instagram.com/w2"})
    assert r.status_code == 200 and r.json()["portfolio_link"] == "https://instagram.com/w2"
    r = client.patch(f"/api/users/artists/{wid}", headers=owner, json={"display_name": "w"})      # not sent — kept
    assert r.json()["portfolio_link"] == "https://instagram.com/w2"
    r = client.patch(f"/api/users/artists/{wid}", headers=owner, json={"portfolio_link": ""})       # emptied — none
    assert r.json()["portfolio_link"] is None


def test_a_deposit_request_is_only_about_the_deposit_the_place_comes_with_the_approval(db_session):
    """The owner, 2026-12-14: "why does the deposit request come with navigation? that belongs in the approval after
    it". Not in the default text, and its lines left out of the business's own text; the approval has them."""
    from app.crud.automation import enqueue_confirmation_message, enqueue_deposit_approved_message
    own = ("היי {client_name}\nלאישור התור נדרשת מקדמה של {deposit_amount} ₪\nלתשלום: {payment_link}\n\nמחכים!\n"
           "בכתובת :{studio_address}\n📍 ניווט: {map_link}")
    for slug, template in (("pf4", None), ("pf5", own)):
        studio = _studio(db_session, slug, studio_address="הרצל 1", studio_map_link="https://maps.example/x",
                         deposit_request_wa_template=template)
        dana = _worker(db_session, studio, "dana", link="https://instagram.com/dana")
        a = _appointment(db_session, studio, dana, "0503333331", deposit_cents=20000)
        enqueue_confirmation_message(db_session, a, artist_name="dana")
        body = _sent(db_session, a)
        assert f"/pay/{a.id}" in body and "200" in body
        assert "https://maps.example/x" not in body and "הרצל 1" not in body and "ניווט" not in body
        assert "instagram.com/dana" not in body and "בכתובת" not in body

        enqueue_deposit_approved_message(db_session, a, artist_name="dana")
        approved = _sent(db_session, a)
        assert "https://maps.example/x" in approved and "הרצל 1" in approved and "instagram.com/dana" in approved

    # an appointment without a deposit — the place in the confirmation, as before
    studio = _studio(db_session, "pf6", studio_address="הרצל 1", studio_map_link="https://maps.example/x")
    dana = _worker(db_session, studio, "dana")
    b = _appointment(db_session, studio, dana, "0503333332")
    enqueue_confirmation_message(db_session, b, artist_name="dana")
    assert "https://maps.example/x" in _sent(db_session, b) and "הרצל 1" in _sent(db_session, b)
