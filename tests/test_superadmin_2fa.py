"""Two-step sign-in is a must for the superadmin (core/superadmin_2fa — the commercial plan, phase 0, S04, 2026-12-25):
without it the superadmin reaches only the sign-in routes and sets it up there — nobody is locked out — then everything
opens; it can't be turned off; a business owner is not touched. Local test database."""
import pyotp
import pytest
from sqlalchemy import select

from app.models.user import User
from tests.conftest import register_and_login


@pytest.fixture()
def rule_on(monkeypatch):
    monkeypatch.setenv("SUPERADMIN_REQUIRE_2FA", "1")


def _superadmin(client, db, slug="tfa-platform"):
    h = register_and_login(client, slug=slug, email=f"sa@{slug}.com")
    db.scalar(select(User).where(User.email == f"sa@{slug}.com")).role = "superadmin"
    db.commit()
    return h


def test_without_it_the_superadmin_reaches_only_its_setup_then_everything_opens(client, db_session, rule_on):
    sa = _superadmin(client, db_session)

    r = client.get("/api/admin/kill-switches", headers=sa)
    assert r.status_code == 403 and r.json()["detail"] == "2fa_required"
    assert client.get("/api/admin/stats", headers=sa).status_code == 403
    me = client.get("/api/auth/me", headers=sa)
    assert me.status_code == 200 and me.json()["needs_2fa_setup"] is True     # the screen shows the setup

    setup = client.get("/api/auth/2fa/setup", headers=sa).json()                # reachable without it
    code = pyotp.TOTP(setup["secret"]).now()
    assert client.post("/api/auth/2fa/enable", json={"secret": setup["secret"], "code": code}, headers=sa).status_code == 200

    assert client.get("/api/auth/me", headers=sa).json()["needs_2fa_setup"] is False
    assert client.get("/api/admin/kill-switches", headers=sa).status_code == 200


def test_the_superadmin_cant_turn_it_off(client, db_session, rule_on):
    sa = _superadmin(client, db_session, "tfa-off")
    setup = client.get("/api/auth/2fa/setup", headers=sa).json()
    totp = pyotp.TOTP(setup["secret"])
    client.post("/api/auth/2fa/enable", json={"secret": setup["secret"], "code": totp.now()}, headers=sa)
    r = client.post("/api/auth/2fa/disable", json={"code": totp.now()}, headers=sa)
    assert r.status_code == 400
    assert db_session.scalar(select(User).where(User.email == "sa@tfa-off.com")).totp_secret


def test_a_business_owner_is_not_touched(client, db_session, rule_on):
    owner = register_and_login(client, slug="tfa-shop", email="owner@tfa-shop.com")
    me = client.get("/api/auth/me", headers=owner)
    assert me.status_code == 200 and me.json()["needs_2fa_setup"] is False
    assert client.get("/api/clients", headers=owner).status_code == 200
