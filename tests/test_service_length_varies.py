"""A service whose length changes from client to client (the owner, 2026-12-03): "משתנה" in the service form — kept on
the service, and BizFind's business page gets it to show "משך משתנה" instead of minutes. Local test database."""
from app.models.studio_settings import StudioSettings
from tests.test_coupons import _business


def test_a_service_can_have_a_length_that_varies(client, db_session):
    h, s = _business(client, db_session, slug="length-varies")
    made = client.post("/api/services", headers=h, json={"name": "קעקוע", "duration_varies": True}).json()
    assert (made["duration_varies"], made["duration_minutes"]) == (True, 60)       # an online booking still keeps 60

    fixed = client.put(f"/api/services/{made['id']}", headers=h, json={"duration_varies": False, "duration_minutes": 90}).json()
    assert (fixed["duration_varies"], fixed["duration_minutes"]) == (False, 90)

    client.put(f"/api/services/{made['id']}", headers=h, json={"duration_varies": True})
    settings = db_session.get(StudioSettings, s.id) or StudioSettings(studio_id=s.id)
    settings.marketplace_visible = True                  # on BizFind
    db_session.add(settings)
    db_session.commit()
    page = client.get(f"/api/marketplace/{s.slug}").json()
    assert [x["duration_varies"] for x in page["services"] if x["name"] == "קעקוע"] == [True]
