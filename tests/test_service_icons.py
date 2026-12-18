"""A service's icon (the owner, 2026-12-18 — "Smart Icons"): auto by default (the web picks it from the name — nothing
kept), custom = the owner's pick (a stable name), none = no icon; back to auto in one step; the business may hide every
icon, and each service keeps its own choice. Local test database."""
from tests.test_coupons import _business


def _service(client, h, **extra):
    return client.post("/api/services", headers=h, json={"name": "לק ג'ל בידיים", **extra})


def test_a_new_service_is_auto_and_keeps_no_icon(client, db_session):
    h, _ = _business(client, db_session, slug="icons-auto")
    made = _service(client, h).json()
    assert (made["icon_mode"], made["icon_key"]) == ("auto", None)
    # a key sent with auto isn't kept — auto is worked out from the name every time
    made2 = _service(client, h, icon_mode="auto", icon_key="scissors").json()
    assert (made2["icon_mode"], made2["icon_key"]) == ("auto", None)


def test_custom_none_and_back_to_auto(client, db_session):
    h, _ = _business(client, db_session, slug="icons-modes")
    sid = _service(client, h).json()["id"]

    picked = client.put(f"/api/services/{sid}", headers=h, json={"icon_mode": "custom", "icon_key": "nail-polish"}).json()
    assert (picked["icon_mode"], picked["icon_key"]) == ("custom", "nail-polish")

    # a rename (or any other change) never touches the owner's pick
    renamed = client.put(f"/api/services/{sid}", headers=h, json={"name": "מניקור", "price_cents": 12000}).json()
    assert (renamed["name"], renamed["icon_mode"], renamed["icon_key"]) == ("מניקור", "custom", "nail-polish")

    hidden = client.put(f"/api/services/{sid}", headers=h, json={"icon_mode": "none", "icon_key": None}).json()
    assert (hidden["icon_mode"], hidden["icon_key"]) == ("none", None)
    again = client.put(f"/api/services/{sid}", headers=h, json={"name": "לק ג'ל"}).json()
    assert again["icon_mode"] == "none"                       # "no icon" stays too

    auto = client.put(f"/api/services/{sid}", headers=h, json={"icon_mode": "auto"}).json()
    assert (auto["icon_mode"], auto["icon_key"]) == ("auto", None)

    # kept — read again from the list (a page refresh)
    listed = [s for s in client.get("/api/services?active_only=false", headers=h).json() if s["id"] == sid]
    assert (listed[0]["icon_mode"], listed[0]["icon_key"]) == ("auto", None)


def test_a_wrong_icon_is_refused(client, db_session):
    h, _ = _business(client, db_session, slug="icons-wrong")
    assert _service(client, h, icon_mode="custom").status_code == 422                        # custom with no icon
    assert _service(client, h, icon_mode="sparkly").status_code == 422                       # no such mode
    assert _service(client, h, icon_mode="custom", icon_key="../logo.png").status_code == 422   # a name, never a path
    sid = _service(client, h).json()["id"]
    assert client.put(f"/api/services/{sid}", headers=h, json={"icon_mode": "custom"}).status_code == 422
    assert client.put(f"/api/services/{sid}", headers=h, json={"icon_key": "Nail Polish"}).status_code == 422


def test_one_business_cannot_touch_anothers_icons(client, db_session):
    h1, _ = _business(client, db_session, slug="icons-one")
    h2, _ = _business(client, db_session, slug="icons-two")
    sid = _service(client, h1, icon_mode="custom", icon_key="scissors").json()["id"]
    assert client.put(f"/api/services/{sid}", headers=h2, json={"icon_mode": "none"}).status_code == 404
    assert all(s["id"] != sid for s in client.get("/api/services?active_only=false", headers=h2).json())
    mine = [s for s in client.get("/api/services?active_only=false", headers=h1).json() if s["id"] == sid]
    assert (mine[0]["icon_mode"], mine[0]["icon_key"]) == ("custom", "scissors")


def test_the_business_hides_and_shows_every_icon(client, db_session):
    h, _ = _business(client, db_session, slug="icons-switch")
    sid = _service(client, h, icon_mode="custom", icon_key="nail-polish").json()["id"]

    terms = client.get("/api/studio/upload/terms", headers=h).json()
    assert terms["show_service_icons"] is True                    # on by default
    assert terms["business_type"]                                 # the field helps pick the icons
    assert client.get("/api/studio/automation", headers=h).json()["show_service_icons"] is True

    off = client.patch("/api/studio/automation", headers=h, json={"show_service_icons": False})
    assert off.status_code == 200 and off.json()["show_service_icons"] is False
    assert client.get("/api/studio/upload/terms", headers=h).json()["show_service_icons"] is False
    # switching off hides — every service keeps its own choice
    kept = [s for s in client.get("/api/services?active_only=false", headers=h).json() if s["id"] == sid]
    assert (kept[0]["icon_mode"], kept[0]["icon_key"]) == ("custom", "nail-polish")

    client.patch("/api/studio/automation", headers=h, json={"show_service_icons": True})
    assert client.get("/api/studio/upload/terms", headers=h).json()["show_service_icons"] is True
