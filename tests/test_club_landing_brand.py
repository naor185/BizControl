"""The classic club landing template has one tenant-specific color, not tenant-wide data changes."""
from sqlalchemy import select

from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from tests.conftest import register_and_login


def test_club_template_is_classic_with_tenant_specific_color_and_reset(client, db_session):
    a = register_and_login(client, "club-test-a", "owner-a@example.com")
    b = register_and_login(client, "club-test-b", "owner-b@example.com")
    sa = db_session.scalar(select(Studio).where(Studio.slug == "club-test-a"))
    sb = db_session.scalar(select(Studio).where(Studio.slug == "club-test-b"))
    settings_a = db_session.get(StudioSettings, sa.id)
    settings_b = db_session.get(StudioSettings, sb.id)
    settings_a.landing_page_active_template = 2
    settings_b.landing_page_brand_color = "#734a26"
    db_session.commit()

    changed = client.patch("/api/studio/automation", headers=a, json={
        "landing_page_brand_color": "#087da7", "landing_page_active_template": 3,
    })
    assert changed.status_code == 200, changed.text
    assert changed.json()["landing_page_brand_color"] == "#087da7"
    db_session.refresh(settings_a)
    assert settings_a.landing_page_active_template == 2
    assert settings_a.landing_page_brand_color == "#087da7"

    for path in ("/api/public/landing/club-test-a", f"/api/public/studio/{sa.id}"):
        public = client.get(path)
        assert public.status_code == 200, public.text
        assert public.json()["landing_page_active_template"] == 1
        assert public.json()["landing_page_brand_color"] == "#087da7"

    assert client.get("/api/studio/automation", headers=b).json()["landing_page_brand_color"] == "#734a26"
    assert client.get("/api/public/landing/club-test-b").json()["landing_page_brand_color"] == "#734a26"
    assert client.patch("/api/studio/automation", headers=a, json={
        "landing_page_brand_color": "invalid"}).status_code == 422
    reset = client.patch("/api/studio/automation", headers=a, json={"landing_page_brand_color": None})
    assert reset.status_code == 200, reset.text
    assert reset.json()["landing_page_brand_color"] is None
    for path in ("/api/public/landing/club-test-a", f"/api/public/studio/{sa.id}"):
        assert client.get(path).json()["landing_page_brand_color"] is None
    assert client.get("/api/studio/automation", headers=b).json()["landing_page_brand_color"] == "#734a26"
