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
    from tests.test_coupons import _client, _appointment
    existing_appointment = _appointment(db_session, studio, _client(db_session, studio))
    appointment_id = str(existing_appointment.id)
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
    from app.api.marketplace_customer_routes import _make_token
    assert client.get("/api/admin/portal-listings/access",headers={"Authorization":"Bearer "+_make_token(str(uuid.uuid4()))}).status_code==401
    assert client.get("/api/admin/portal-listings/access",headers=admin).json()=={"allowed":True,"scoped":False}
    assert {sid,imported}.issubset({x["id"] for x in client.get("/api/admin/portal-listings",headers=admin).json()["listings"]})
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
    appointment = client.get("/api/appointments/"+appointment_id, headers=owner)
    assert appointment.status_code==200 and appointment.json()["id"]==appointment_id
    db_session.expire_all()
    assert db_session.get(Studio,studio.id).is_active
    assert db_session.get(StudioSettings,studio.id).marketplace_visible
    for path in paths:
        assert client.patch(path,headers=admin,json={"hidden":False}).status_code==200
    assert {"remove-studio","remove-import"}.issubset({x["slug"] for x in client.get("/api/marketplace").json()["studios"]})

def test_portal_handoff_has_no_full_admin_token_and_rechecks_authority(client, db_session, monkeypatch):
    from datetime import datetime, timedelta, timezone
    import jwt
    from app.core.security import decode_token, JWT_SECRET, JWT_ALG
    owner=register_and_login(client,"scope-target","owner@scope.example.com")
    admin=register_and_login(client,"scope-admin","admin@scope.example.com")
    user=db_session.scalar(select(User).where(User.email=="admin@scope.example.com"))
    user.role="superadmin"
    db_session.commit()
    endpoint="/api/admin/portal-listings/create-handoff"
    assert client.post(endpoint,headers=owner).status_code==403
    assert client.post(endpoint).status_code==401
    code=client.post(endpoint,headers=admin).json()["code"]
    exchange=client.post("/api/auth/use-handoff",json={"code":code})
    assert exchange.status_code==200
    token=exchange.json()["access_token"]
    assert exchange.json()["refresh_token"] is None
    claims=decode_token(token)
    assert claims["type"]=="portal_moderation"
    assert 1798 < claims["exp"]-claims["iat"] <= 1800
    assert client.post("/api/auth/use-handoff",json={"code":code}).status_code==400
    scoped={"Authorization":"Bearer "+token}
    assert client.get("/api/admin/portal-listings/access",headers=scoped).json()=={"allowed":True,"scoped":True}
    assert client.get("/api/admin/studios",headers=scoped).status_code==401
    assert client.get("/api/admin/portal-listings",headers=scoped).status_code==401
    assert client.post(endpoint,headers=scoped).status_code==401
    assert client.post("/api/auth/create-handoff",headers=scoped).status_code==401
    assert client.post("/api/auth/refresh",json={"refresh_token":token}).status_code==401
    sid=str(db_session.scalar(select(Studio).where(Studio.slug=="scope-target")).id)
    path="/api/admin/portal-listings/studio/"+sid
    assert client.patch(path,headers=scoped,json={"hidden":True}).status_code==200
    assert client.patch(path,headers=scoped,json={"hidden":False}).status_code==403
    expired=jwt.encode({**claims,"exp":int(datetime.now(timezone.utc).timestamp())-1},JWT_SECRET,algorithm=JWT_ALG)
    assert client.get("/api/admin/portal-listings/access",headers={"Authorization":"Bearer "+expired}).status_code==401
    monkeypatch.setenv("SUPERADMIN_REQUIRE_2FA","1")
    assert client.get("/api/admin/portal-listings/access",headers=scoped).status_code==403
    assert client.post(endpoint,headers=admin).status_code==403
    monkeypatch.setenv("SUPERADMIN_REQUIRE_2FA","0")
    user.role="owner"
    db_session.commit()
    assert client.get("/api/admin/portal-listings/access",headers=scoped).status_code==403
    user.role="superadmin"
    user.is_active=False
    db_session.commit()
    assert client.get("/api/admin/portal-listings/access",headers=scoped).status_code==401
    user.is_active=True
    user.password_changed_at=datetime.now(timezone.utc)+timedelta(seconds=1)
    db_session.commit()
    assert client.get("/api/admin/portal-listings/access",headers=scoped).status_code==401
