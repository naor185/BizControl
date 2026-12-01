"""A business signs up on BizFind once (the owner, 2026-12-01): the sign-up takes the whole business — type, city,
phone, address, description — and BizControl's first steps read it back (GET /api/marketplace/studio/onboarding)
instead of asking again. Cities are suggested from the list. Local test database; the sign-up's e-mails are
caught, nothing is sent."""
from tests.conftest import SENT


def test_the_sign_up_keeps_the_whole_business_and_the_first_steps_read_it(client):
    r = client.post("/api/marketplace/auth/register", json={
        "business_name": "לבנדר פירסינג", "category": "piercing", "city": "ראשון לציון", "owner_name": "נועה כהן",
        "email": "lavender@example.com", "password": "secret123", "phone": "050-1234567",
        "address": "הרצל 100", "description": "פירסינג עדין בסטודיו נקי"})
    assert r.status_code in (200, 201), r.text
    SENT.clear()
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    known = client.get("/api/marketplace/studio/onboarding", headers=h).json()
    assert (known["business_name"], known["city"], known["address"], known["phone"], known["description"]) == \
        ("לבנדר פירסינג", "ראשון לציון", "הרצל 100", "050-1234567", "פירסינג עדין בסטודיו נקי")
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
