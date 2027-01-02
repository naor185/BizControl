import uuid
from sqlalchemy import select, text
from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from app.models.user import User
from tests.conftest import register_and_login

def test_portal_removal_is_admin_only_reversible_and_preserves_studio(client, db_session, monkeypatch):
    owner=register_and_login(client,"remove-studio","owner@remove-studio.example.com")
    assert client.patch("/api/studio/automation",headers=owner,json={"marketplace_visible":True,"marketplace_city":"TestCity"}).status_code==200
    studio=db_session.scalar(select(Studio).where(Studio.slug=="remove-studio"))
    studio.business_type="tattoo"
    sid=str(studio.id)
    admin=register_and_login(client,"moderator","admin@moderator.example.com")
    db_session.scalar(select(User).where(User.email=="admin@moderator.example.com")).role="superadmin"
    imported=str(uuid.uuid4())
    db_session.execute(text("INSERT INTO businesses (id,name,slug,category,city) VALUES (:id,'Imported','remove-import','tattoo','TestCity')"),{"id":imported})
    db_session.commit()
    from app.services import google_places
    monkeypatch.setattr(google_places,"find_place_id",lambda *a:None)
    paths=["/api/admin/portal-listings/studio/"+sid,"/api/admin/portal-listings/import/"+imported]
    assert client.get("/api/admin/portal-listings/access").status_code==401
    assert client.get("/api/admin/portal-listings/access",headers=owner).status_code==403
    assert client.get("/api/admin/portal-listings/access",headers=admin).json()=={"allowed":True}
    for path in paths:
        assert client.patch(path,json={"hidden":True}).status_code==401
        assert client.patch(path,headers=owner,json={"hidden":True}).status_code==403
    assert {"remove-studio","remove-import"}.issubset({x["slug"] for x in client.get("/api/marketplace").json()["studios"]})
    for path in paths:
        assert client.patch(path,headers=admin,json={"hidden":True}).status_code==200
    assert {"remove-studio","remove-import"}.isdisjoint({x["slug"] for x in client.get("/api/marketplace").json()["studios"]})
    assert client.get("/api/marketplace/remove-studio").status_code==404
    assert client.get("/api/marketplace/remove-import").status_code==404
    assert client.get("/api/businesses/remove-import").status_code==404
    assert client.get("/api/marketplace/areas/tattoo/TestCity").status_code==404
    assert "remove-studio" not in {x["slug"] for x in client.get("/api/marketplace/sitemap").json()}
    assert {sid,imported}.issubset({x["id"] for x in client.get("/api/admin/portal-listings?hidden_only=true",headers=admin).json()["listings"]})
    assert client.get("/api/auth/me",headers=owner).status_code==200
    db_session.expire_all()
    assert db_session.get(Studio,studio.id).is_active
    assert db_session.get(StudioSettings,studio.id).marketplace_visible
    for path in paths:
        assert client.patch(path,headers=admin,json={"hidden":False}).status_code==200
    assert {"remove-studio","remove-import"}.issubset({x["slug"] for x in client.get("/api/marketplace").json()["studios"]})


