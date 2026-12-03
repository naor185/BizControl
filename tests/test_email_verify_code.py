"""A new business verifies its e-mail with a 6-digit code typed in the app, or the link (the owner, 2026-12-03: a phone's
mail app didn't open the link). Until then the app shows only the code screen (/api/auth/me must_verify_email);
businesses from before aren't asked. Local test database; the e-mails are caught here, nothing is sent."""
import re

import pytest
from sqlalchemy import select

import app.services.email_center as ec
from app.models.user import User
from tests.test_coupons import _business

MAILS: list[str] = []


@pytest.fixture(autouse=True)
def _catch_mails(monkeypatch, db_session):
    """After the test database's own catcher (conftest), so this one is in place — keeps each e-mail's text."""
    MAILS.clear()
    monkeypatch.setattr(ec, "send_email", lambda db, **kw: MAILS.append(kw.get("html_content") or "") or True)
    yield


def _code(html: str) -> str:
    return re.search(r">(\d{6})</span>", html).group(1)


def _sign_up(client, email="newbiz@example.com"):
    r = client.post("/api/marketplace/auth/register", json={
        "business_name": "סטודיו חדש", "category": "piercing", "city": "חיפה", "owner_name": "רותם לוי",
        "email": email, "password": "secret123"})
    assert r.status_code in (200, 201), r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_a_new_business_is_closed_until_the_code_from_the_mail_is_typed(client):
    h = _sign_up(client)
    assert client.get("/api/auth/me", headers=h).json()["must_verify_email"] is True
    code = _code(MAILS[0])
    assert "/verify-email?token=" in MAILS[0]                     # the link is still in it

    wrong = "000000" if code != "000000" else "111111"
    bad = client.post("/api/auth/verify-code", headers=h, json={"code": wrong})
    assert bad.status_code == 400 and "נותרו 4" in bad.json()["detail"]
    assert client.get("/api/auth/me", headers=h).json()["must_verify_email"] is True

    ok = client.post("/api/auth/verify-code", headers=h, json={"code": f" {code[:3]} {code[3:]} "})   # spaces are fine
    assert ok.status_code == 200, ok.text
    me = client.get("/api/auth/me", headers=h).json()
    assert (me["must_verify_email"], me["email_verified"]) == (False, True)


def test_five_wrong_codes_end_the_code_and_a_new_mail_brings_a_new_one(client, db_session):
    h = _sign_up(client, "tries@example.com")
    first = _code(MAILS[0])
    wrong = "000000" if first != "000000" else "111111"
    for _ in range(5):
        client.post("/api/auth/verify-code", headers=h, json={"code": wrong})
    late = client.post("/api/auth/verify-code", headers=h, json={"code": first})
    assert late.status_code == 400 and "בוטל" in late.json()["detail"]          # even the right one — it's over

    old_token = db_session.scalar(select(User.email_verify_token).where(User.email == "tries@example.com"))
    assert client.post("/api/auth/resend-verification", headers=h).status_code == 200
    second = _code(MAILS[-1])
    db_session.expire_all()
    assert db_session.scalar(select(User.email_verify_token).where(User.email == "tries@example.com")) != old_token
    assert client.post("/api/auth/verify-code", headers=h, json={"code": second}).status_code == 200
    assert client.get("/api/auth/me", headers=h).json()["must_verify_email"] is False


def test_the_link_opens_it_too(client, db_session):
    h = _sign_up(client, "link@example.com")
    token = re.search(r"verify-email\?token=([\w\-]+)", MAILS[0]).group(1)
    assert client.post("/api/marketplace/auth/verify-email", json={"token": token}).status_code == 200
    assert client.get("/api/auth/me", headers=h).json()["must_verify_email"] is False
    u = db_session.scalar(select(User).where(User.email == "link@example.com"))
    db_session.refresh(u)
    assert u.email_verify_code_hash is None          # the code is spent with the link


def test_a_business_from_before_isnt_asked(client, db_session):
    h, _ = _business(client, db_session, slug="verify-old")
    me = client.get("/api/auth/me", headers=h).json()
    assert me["must_verify_email"] is False
