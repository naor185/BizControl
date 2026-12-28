"""A business signs up on BizFind once (the owner, 2026-12-01): the sign-up takes the whole business — type, city,
phone, address, description — and BizControl's first steps read it back (GET /api/marketplace/studio/onboarding)
instead of asking again. Cities are suggested from the list. Local test database; the sign-up's e-mails are
caught, nothing is sent."""
import pytest
from sqlalchemy import text
from app.services import vat
from tests.conftest import SENT


def test_the_sign_up_keeps_the_whole_business_and_the_first_steps_read_it(client):
    r = client.post("/api/marketplace/auth/register", json={
        "business_name": "לבנדר פירסינג", "category": "piercing", "city": "ראשון לציון", "owner_name": "נועה כהן",
        "email": "lavender@example.com", "password": "secret123", "phone": "050-1234567",
        "address": "הגפן 12", "description": "פירסינג עדין בסטודיו נקי"})
    assert r.status_code in (200, 201), r.text
    SENT.clear()
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    known = client.get("/api/marketplace/studio/onboarding", headers=h).json()
    assert (known["business_name"], known["city"], known["address"], known["phone"], known["description"]) == \
        ("לבנדר פירסינג", "ראשון לציון", "הגפן 12", "050-1234567", "פירסינג עדין בסטודיו נקי")
    assert known["category"]


def test_an_older_sign_up_without_an_address_doesnt_show_the_city_as_one(client):
    r = client.post("/api/marketplace/auth/register", json={
        "business_name": "מספרה", "category": "barber", "city": "חיפה", "owner_name": "דנה לוי",
        "email": "dana-old@example.com", "password": "secret123"})
    assert r.status_code in (200, 201), r.text
    SENT.clear()
    known = client.get("/api/marketplace/studio/onboarding", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()
    assert (known["city"], known["address"]) == ("חיפה", None)


def test_cities_are_suggested_from_the_list(client):
    names = client.get("/api/marketplace/cities?q=ראשון").json()
    assert "ראשון לציון" in names


@pytest.mark.parametrize("tax_type", ["osek_patur", "osek_murshe", "chevra_baam"])
def test_signup_saves_explicit_tax_type_without_completing_accounting(client, db_session, tax_type):
    payload = {"business_name": "Tax Type Test", "category": "barber", "city": "Test",
               "owner_name": "Test Owner", "email": f"{tax_type}@example.com", "password": "secret123",
               "tax_business_type": tax_type}
    r = client.post("/api/marketplace/auth/register", json=payload)
    assert r.status_code == 201, r.text
    SENT.clear()
    row = db_session.execute(text(
        "SELECT i.business_type, i.business_name, i.vat_rate, i.settings_completed "
        "FROM invoice_settings i JOIN studios s ON i.studio_id=s.id WHERE s.name=:name"
    ), {"name": payload["business_name"]}).one()
    assert row.business_type == tax_type
    assert row.business_name == payload["business_name"]
    assert float(row.vat_rate) == vat.DEFAULT_RATE
    assert row.settings_completed is False
    estimate_rate = db_session.execute(text(
        "SELECT st.vat_percent FROM studio_settings st JOIN studios s ON st.studio_id=s.id WHERE s.name=:name"
    ), {"name": payload["business_name"]}).scalar_one()
    assert float(estimate_rate) == (0 if tax_type == "osek_patur" else vat.DEFAULT_RATE)


def test_signup_rejects_unknown_tax_type_before_registration(client):
    r = client.post("/api/marketplace/auth/register", json={
        "business_name": "Bad Tax Type", "category": "barber", "city": "Test", "owner_name": "Test Owner",
        "email": "bad-tax@example.com", "password": "secret123", "tax_business_type": "unknown"})
    assert r.status_code == 422, r.text


def test_old_signup_leaves_accounting_settings_unchanged(client, db_session):
    r = client.post("/api/marketplace/auth/register", json={
        "business_name": "Old Client Test", "category": "barber", "city": "Test",
        "owner_name": "Test Owner", "email": "old-client@example.com", "password": "secret123"})
    assert r.status_code == 201, r.text
    SENT.clear()
    row = db_session.execute(text(
        "SELECT i.business_type FROM invoice_settings i JOIN studios s ON i.studio_id=s.id WHERE s.name=:name"
    ), {"name": "Old Client Test"}).first()
    assert row is None
    estimate_rate = db_session.execute(text(
        "SELECT st.vat_percent FROM studio_settings st JOIN studios s ON st.studio_id=s.id WHERE s.name=:name"
    ), {"name": "Old Client Test"}).scalar_one()
    assert float(estimate_rate) == vat.DEFAULT_RATE
