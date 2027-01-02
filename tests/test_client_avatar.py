import io
from datetime import datetime, timedelta, timezone

from PIL import Image
from tests.conftest import register_and_login


def _image(color="blue"):
    image = Image.new("RGB", (450, 600), color)
    exif = image.getexif()
    exif[270] = "private original description"
    out = io.BytesIO()
    image.save(out, "JPEG", exif=exif)
    return out.getvalue()


def _client(client, auth, name):
    result = client.post("/api/clients", headers=auth, json={"full_name": name})
    assert result.status_code == 201, result.text
    return result.json()


def test_avatar_private_replacement_removal_and_calendar_metadata(client):
    owner = register_and_login(client, "avatar-owner", "owner@avatar-owner.com")
    other = register_and_login(client, "avatar-other", "owner@avatar-other.com")
    record = _client(client, owner, "Client With Photo")
    cid = record["id"]
    assert record["profile_avatar_version"] is None
    url = f"/api/clients/{cid}/avatar"
    assert client.get(url, headers=owner).status_code == 404
    me = client.get("/api/auth/me", headers=owner).json()
    starts = datetime.now(timezone.utc) + timedelta(days=7)
    appt = client.post("/api/appointments", headers=owner, json={
        "client_id": cid, "artist_id": me["id"], "title": "Service", "starts_at": starts.isoformat(),
        "ends_at": (starts + timedelta(hours=1)).isoformat(),
    })
    assert appt.status_code == 201, appt.text
    assert appt.json()["client_avatar_version"] is None
    aid = appt.json()["id"]
    version0 = client.get("/api/appointments/version", headers=owner).json()["version"]
    upload = {"file": ("portrait.jpg", _image(), "image/jpeg")}
    assert client.post(url, headers=other, files=upload).status_code == 404
    assert client.get(url, headers=other).status_code == 404
    assert client.delete(url, headers=other).status_code == 404
    bad = client.post(url, headers=owner, files={"file": ("malicious.jpg", b"not image", "image/jpeg")})
    assert bad.status_code == 400
    response = client.post(url, headers=owner, files=upload)
    assert response.status_code == 200, response.text
    stamp = response.json()["profile_avatar_version"]
    assert stamp
    photo = client.get(url, headers=owner)
    assert photo.status_code == 200
    assert photo.headers["content-type"] == "image/jpeg"
    assert "no-store" in photo.headers["cache-control"]
    assert len(photo.content) <= 128 * 1024
    with Image.open(io.BytesIO(photo.content)) as converted:
        assert converted.size == (256, 256)
        assert not converted.getexif()
    assert client.get(url).status_code in (401, 403)
    assert client.get(url, headers=other).status_code == 404
    assert client.get(f"/api/clients/{cid}/photos", headers=owner).json() == []
    prof = client.get(f"/api/clients/{cid}/profile", headers=owner).json()
    assert prof["client"]["profile_avatar_version"] == stamp
    assert "profile_avatar" not in prof["client"]
    [first] = client.get("/api/clients", headers=owner).json()
    assert first["profile_avatar_version"] == stamp
    assert "profile_avatar" not in first
    assert client.get(f"/api/appointments/{aid}", headers=owner).json()["client_avatar_version"] == stamp
    [cal] = client.get("/api/appointments", headers=owner).json()
    assert cal["client_avatar_version"] == stamp
    version1 = client.get("/api/appointments/version", headers=owner).json()["version"]
    assert version1 != version0
    # Replacement updates all screens without adding a treatment photo.
    v2 = client.post(url, headers=owner, files={"file": ("new.jpg", _image("red"), "image/jpeg")}).json()["profile_avatar_version"]
    assert v2 != stamp
    assert client.get(url, headers=owner).content != photo.content
    assert client.get(f"/api/appointments/{aid}", headers=owner).json()["client_avatar_version"] == v2
    v_before = client.get("/api/appointments/version", headers=owner).json()["version"]
    assert client.delete(url, headers=owner).json()["profile_avatar_version"] is None
    assert client.get(url, headers=owner).status_code == 404
    assert client.get(f"/api/clients/{cid}/profile", headers=owner).json()["client"]["profile_avatar_version"] is None
    assert client.get(f"/api/appointments/{aid}", headers=owner).json()["client_avatar_version"] is None
    assert client.get("/api/appointments/version", headers=owner).json()["version"] != v_before


def test_avatar_worker_can_see_their_booking_but_not_other_clients(client):
    owner = register_and_login(client, "avatar-worker", "owner@avatar-worker.com")
    assigned = _client(client, owner, "Booked Client")
    unrelated = _client(client, owner, "Unrelated Client")
    response = client.post("/api/users/artists", headers=owner, json={
        "email": "worker@avatar-worker.com", "password": "secret123", "display_name": "Worker", "role": "artist"
    })
    assert response.status_code == 201, response.text
    artist = response.json()["id"]
    token = client.post("/api/auth/login-by-email", json={"email": "worker@avatar-worker.com", "password": "secret123"}).json()["access_token"]
    worker = {"Authorization": f"Bearer {token}"}
    for record in (assigned, unrelated):
        url = f"/api/clients/{record['id']}/avatar"
        assert client.post(url, headers=owner, files={"file": ("p.jpg", _image(), "image/jpeg")}).status_code == 200
        assert client.get(url, headers=worker).status_code == 404
    starts = datetime.now(timezone.utc) + timedelta(days=7)
    appointment = client.post("/api/appointments", headers=owner, json={
        "client_id": assigned["id"], "artist_id": artist, "title": "Service", "starts_at": starts.isoformat(),
        "ends_at": (starts + timedelta(hours=1)).isoformat(),
    })
    assert appointment.status_code == 201, appointment.text
    url = f"/api/clients/{assigned['id']}/avatar"
    result = client.get(url, headers=worker)
    assert result.status_code == 200, result.text
    assert client.get(f"/api/clients/{unrelated['id']}/avatar", headers=worker).status_code == 404
    assert client.post(url, headers=worker, files={"file": ("p.jpg", _image(), "image/jpeg")}).status_code == 403
    assert client.delete(url, headers=worker).status_code == 403
