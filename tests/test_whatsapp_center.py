"""The WhatsApp center (services/whatsapp_center): off by default; what goes through Meta and what doesn't; what really
arrived; and Green API can't be turned off before everything is proven. Meta is a fake — nothing leaves the computer."""
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text

import app.services.message_worker as mw
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.message_job import MessageJob
from app.models.studio import Studio
from app.models.user import User
from app.services import kill_switches, meta_whatsapp as meta, whatsapp_center as center, whatsapp_templates as wt
from app.services.message_worker import send_whatsapp_message as REAL_SEND
from tests.conftest import SENT, register_and_login

URL = "/api/admin/whatsapp"


class FakeMeta:
    def __init__(self):
        self.sent, self.created, self.fail, self.status, self.category = [], [], None, "CONNECTED", "UTILITY"
        self.review = "APPROVED"

    def call(self, method, path, token, payload=None, params=None):
        fields = (params or {}).get("fields", "")
        if path.endswith("/messages"):
            if self.fail:
                raise self.fail
            self.sent.append((path.split("/")[0], payload))
            self.n = getattr(self, "n", 0) + 1
            return {"messages": [{"id": f"wamid.{self.n}"}]}
        if path.endswith("/phone_numbers"):
            return {"data": [{"id": "111111111"}, {"id": "222222222"}]}
        if path.endswith("/message_templates"):
            if method == "POST":
                self.created.append(payload)
                return {"status": self.review, "category": payload["category"]}
            return {"data": [{"name": t.name, "language": lang, "status": "APPROVED",
                              "category": t.category if t is wt.CODE else self.category}
                             for t in wt.TEMPLATES.values() for lang in ("he", "en")]
                    + [{"name": c["name"], "language": c["language"], "status": self.review, "category": c["category"]} for c in self.created]}
        if path.endswith("/subscribed_apps"):
            return {"data": [{"whatsapp_business_api_data": {}}]}
        if "display_phone_number" in fields:
            return {"display_phone_number": "+972 50-000-0000", "status": self.status, "quality_rating": "GREEN"}
        return {}


@pytest.fixture()
def world(client, db_session, monkeypatch):
    kill_switches.clear_cache()
    fake = FakeMeta()
    monkeypatch.setattr(meta, "call", fake.call)
    monkeypatch.setattr(mw, "send_whatsapp_message", REAL_SEND)
    green = []
    monkeypatch.setattr(mw, "_send_via_green", lambda i, k, to, body, media_url=None: green.append((i, to, body)))
    h = register_and_login(client, slug="wa-one", email="owner@wa-one.com")
    studio = db_session.scalar(select(Studio).where(Studio.slug == "wa-one"))
    register_and_login(client, slug="wa-admin", email="boss@wa-admin.com")
    boss = db_session.scalar(select(User).where(User.email == "boss@wa-admin.com"))
    boss.role = "superadmin"
    c = Client(studio_id=studio.id, full_name="דנה\nכהן", phone="0501234567", email="dana@example.com")
    db_session.add(c)
    db_session.execute(text("INSERT INTO platform_config (key, value) VALUES ('platform_wa_instance','7105000000'), ('platform_wa_token','tok')"))
    db_session.commit()
    r = client.post("/api/auth/login", json={"studio_slug": "wa-admin", "email": "boss@wa-admin.com", "password": "password123"})
    admin = {"Authorization": f"Bearer {r.json()['access_token']}"}

    class W:
        pass
    w = W()
    w.http, w.db, w.meta, w.green, w.owner, w.admin, w.studio, w.client = client, db_session, fake, green, h, admin, studio, c
    yield w
    kill_switches.clear_cache()


def job(w, kind="1day", body="תזכורת", appt=True, **k):
    owner = w.db.scalar(select(User).where(User.studio_id == w.studio.id))
    a = None
    if appt:
        a = Appointment(studio_id=w.studio.id, client_id=w.client.id, artist_id=owner.id, title="פגישה", status="scheduled",
                        starts_at=datetime.now(timezone.utc) + timedelta(days=1), ends_at=datetime.now(timezone.utc) + timedelta(days=1, hours=1))
        w.db.add(a)
        w.db.flush()
    j = MessageJob(studio_id=w.studio.id, client_id=w.client.id, appointment_id=a.id if a else None, channel="whatsapp",
                   to_phone=w.client.phone, body=body, reminder_type=kind, scheduled_at=datetime.now(timezone.utc), status="pending", **k)
    w.db.add(j)
    w.db.commit()
    return j


def signed(w, field, value):
    raw = json.dumps({"entry": [{"id": "999999999", "changes": [{"field": field, "value": value}]}]}).encode()
    sig = "sha256=" + hmac.new(b"app-secret", raw, hashlib.sha256).hexdigest()
    return w.http.post("/api/webhook/whatsapp-cloud", content=raw, headers={"X-Hub-Signature-256": sig})


def report(w, wamid, status, pid="111111111", **k):
    return signed(w, "messages", {"metadata": {"phone_number_id": pid},
                                  "statuses": [{"id": wamid, "status": status, "timestamp": str(int(datetime.now().timestamp())), **k}]})


def connect(w, platform=False):
    assert w.http.put(f"{URL}/secrets", headers=w.admin, json={"token": "T", "app_secret": "app-secret", "verify_token": "V"}).status_code == 200
    r = w.http.post(f"{URL}/numbers", headers=w.admin, json={"studio_id": None if platform else str(w.studio.id), "waba_id": "999999999",
                                                            "phone_number_id": "222222222" if platform else "111111111"})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def turn_on(w, nid, template="appt_reminder"):
    r = w.http.post(f"{URL}/numbers/{nid}/test", headers=w.admin, json={"phone": "0501111111", "template": template})
    assert r.status_code == 200, r.text
    pid = center.number(w.db, nid)["phone_number_id"]
    assert report(w, f"wamid.{w.meta.n}", "delivered", pid).status_code == 200
    r = w.http.put(f"{URL}/numbers/{nid}/active", headers=w.admin, json={"on": True})
    assert r.status_code == 200, r.text
    w.meta.sent.clear()


def approve(w, *kinds):
    """The wording is seen once (Green sends it) and Meta approves it."""
    job(w)
    mw.process_due_jobs(w.db)
    w.green.clear()


def test_only_the_superadmin(world):
    w = world
    assert w.http.get(URL, headers=w.owner).status_code == 403
    assert w.http.put(f"{URL}/green", headers=w.owner, json={"off": True}).status_code == 403
    assert w.http.get(URL, headers=w.admin).status_code == 200


def test_nothing_changes_until_a_number_is_turned_on(world):
    w = world
    connect(w)
    j = job(w)
    mw.process_due_jobs(w.db)
    w.db.refresh(j)
    assert j.status == "sent" and len(w.green) == 1 and w.meta.sent == []


def test_keys_are_encrypted_and_never_shown(world):
    w = world
    connect(w)
    assert w.db.execute(text("SELECT value FROM platform_config WHERE key = 'wa:app_secret'")).scalar() != "app-secret"
    body = w.http.get(URL, headers=w.admin).text
    assert "app-secret" not in body and '"token":true' in body.replace(" ", "")


def test_a_number_turns_on_only_after_a_test_really_arrived(world):
    w = world
    nid = connect(w)
    r = w.http.put(f"{URL}/numbers/{nid}/active", headers=w.admin, json={"on": True})
    assert r.status_code == 409 and "הודעת בדיקה" in r.json()["detail"]
    turn_on(w, nid)


REMINDER = "היי דנה כהן 👋\nמזכירים: מחר תור לפגישה ב-14/03/2027 בשעה 10:30\nמחכים לך! 🙏"


def test_the_business_wording_stays_word_for_word(world):
    """A new wording goes through Green as it is and to Meta for approval; once approved the client gets the same text."""
    w = world
    turn_on(w, connect(w))
    first = job(w, body=REMINDER)
    mw.process_due_jobs(w.db)
    assert REMINDER in w.green[0][2] and w.meta.sent == []                 # sent the same minute, the old way
    asked = w.meta.created[0]
    body = asked["components"][0]
    assert body["text"] == "היי {{1}} 👋\nמזכירים: מחר תור ל{{2}} ב-{{3}} בשעה {{4}}\nמחכים לך! 🙏"
    assert "דנה" not in json.dumps(asked, ensure_ascii=False)               # no client's details in the request
    job(w, body=REMINDER.replace("10:30", "18:00"))
    mw.process_due_jobs(w.db)
    t = w.meta.sent[0][1]["template"]
    said = body["text"]
    for k, p in enumerate(t["components"][0]["parameters"], 1):
        said = said.replace("{{%d}}" % k, p["text"])
    assert t["name"] == asked["name"] and said == REMINDER.replace("10:30", "18:00") and len(w.green) == 1
    assert len(w.meta.created) == 1


def test_a_rejected_wording_keeps_going_through_green(world):
    w = world
    turn_on(w, connect(w))
    w.meta.review = "REJECTED"
    job(w, body=REMINDER), job(w, body=REMINDER)
    mw.process_due_jobs(w.db)
    assert len(w.green) == 2 and w.meta.sent == [] and len(w.meta.created) == 1


def test_every_business_from_one_verified_account(world):
    w = world
    nid = connect(w, platform=True)
    turn_on(w, nid, "code")
    job(w, body=REMINDER)
    mw.process_due_jobs(w.db)
    assert len(w.green) == 1 and w.meta.created == []                       # not before the owner says so
    assert w.http.put(f"{URL}/options", headers=w.admin, json={"platform_serves": True}).status_code == 200
    r = w.http.post(f"{URL}/numbers/{nid}/templates", headers=w.admin)
    assert r.status_code == 200 and r.json()["submitted"] == 1, r.text
    job(w, body=REMINDER), job(w, "birthday-2027-03", "מזל טוב!")
    mw.process_due_jobs(w.db)
    assert [p for p, _ in w.meta.sent] == ["222222222"] and "מזל טוב!" in w.green[1][2]    # never marketing from it


def test_from_the_one_account_the_client_knows_whose_message_it_is(world):
    w = world
    from app.models.studio_settings import StudioSettings
    s = w.db.get(StudioSettings, w.studio.id)
    s.marketplace_phone, s.notification_phone = "03-5551234", "0529999999"
    w.db.commit()
    turn_on(w, connect(w, platform=True), "code")
    center.set_cfg(w.db, "platform_serves", "1")
    for _ in range(2):
        job(w, body=REMINDER)
        mw.process_due_jobs(w.db)
    t, said = w.meta.sent[0][1]["template"], w.meta.created[0]["components"][0]["text"]
    for k, p in enumerate(t["components"][0]["parameters"], 1):
        said = said.replace("{{%d}}" % k, p["text"])
    name = w.studio.name
    assert said.startswith(f"הודעה מ-*{name}*\n") and REMINDER in said and said == w.green[0][2]     # the same through both
    assert f"אפשר לפנות ל{name}: 03-5551234" in said and said.endswith("אין להשיב להודעה זו.") and "0529999999" not in said
    assert name not in json.dumps(w.meta.created[0], ensure_ascii=False)                       # approved once for every business


def test_split_keeps_metas_rules():
    from app.services.whatsapp_wording import split
    assert split("דנה, שלום https://a.example/pay/1", [("name", "דנה")])[0] == "• {{1}}, שלום {{2}}\n—"
    assert split("התור 14/03/2027 10:30 נקבע", [])[:2] == ("התור {{1}} נקבע", ["14/03/2027 10:30"])
    assert split("צברת 17 נקודות, ₪120, ביטול עד 3 ימים", [])[1] == ["17", "120"]
    assert split("א" * 1100, []) is None


def test_a_message_without_a_template_goes_through_green_or_free_text_in_24_hours(world):
    w = world
    turn_on(w, connect(w))
    job(w, "manual", "לשטוף במים")
    mw.process_due_jobs(w.db)
    assert len(w.green) == 1 and w.meta.sent == [] and w.meta.created == []
    signed(w, "messages", {"metadata": {"phone_number_id": "111111111"}, "messages": [
        {"from": "972501234567", "id": "wamid.in", "timestamp": str(int(datetime.now().timestamp())), "type": "text", "text": {"body": "תודה"}}]})
    job(w, "manual", "לשטוף במים")
    mw.process_due_jobs(w.db)
    assert len(w.green) == 1 and w.meta.sent[0][1]["text"]["body"] == "לשטוף במים"


def test_the_link_is_the_payment_page_not_the_map(world):
    w = world
    turn_on(w, connect(w))
    center.set_cfg(w.db, "green_off", "1")
    w.meta.review = "PENDING"
    job(w, "payment_request", "ניווט https://maps.example/x לתשלום: https://biz.example/pay/r/7", appt=False)
    mw.process_due_jobs(w.db)
    assert w.meta.sent[0][1]["template"]["components"][0]["parameters"][2]["text"] == "https://biz.example/pay/r/7"


@pytest.mark.parametrize("error,status", [(meta.MetaError("לא", 131026), "failed"), (meta.MetaError("עומס", 130429, retry=True), "pending")])
def test_a_refusal_is_final_a_limit_is_retried_and_green_never_sends_a_second_copy(world, error, status):
    w = world
    turn_on(w, connect(w))
    approve(w)
    w.meta.fail = error
    j = job(w)
    mw.process_due_jobs(w.db)
    w.db.refresh(j)
    assert j.status == status and w.green == []
    SENT.clear()                      # the superadmin's alert e-mail (a fake)


def test_a_template_meta_moved_to_marketing_stops_being_used(world):
    w = world
    turn_on(w, connect(w))
    approve(w)
    signed(w, "template_category_update", {"message_template_name": w.meta.created[0]["name"], "message_template_language": "he", "new_category": "MARKETING"})
    job(w)
    mw.process_due_jobs(w.db)
    assert w.meta.sent == [] and len(w.green) == 1


def test_reports_out_of_order_and_a_failure_reaches_the_queue(world):
    w = world
    turn_on(w, connect(w))
    approve(w)
    j = job(w)
    mw.process_due_jobs(w.db)
    wamid = f"wamid.{w.meta.n}"
    state = lambda: w.db.execute(text("SELECT status FROM whatsapp_deliveries WHERE job_id = :j"), {"j": str(j.id)}).scalar()
    report(w, wamid, "read"), report(w, wamid, "sent")
    assert state() == "read"
    w.db.execute(text("UPDATE whatsapp_deliveries SET status = 'sent' WHERE job_id = :j"), {"j": str(j.id)})
    w.db.commit()
    report(w, wamid, "failed", errors=[{"code": 131026, "title": "x"}])
    w.db.refresh(j)
    assert state() == "failed" and j.status == "failed" and "131026" in j.last_error


def test_the_webhook_refuses_what_meta_did_not_sign(world):
    w = world
    connect(w)
    bad = w.http.post("/api/webhook/whatsapp-cloud", content=b"{}", headers={"X-Hub-Signature-256": "sha256=00"})
    assert bad.status_code == 403 and w.http.post("/api/webhook/whatsapp-cloud", content=b"{}").status_code == 403
    q = {"hub.mode": "subscribe", "hub.challenge": "42"}
    assert w.http.get("/api/webhook/whatsapp-cloud", params={**q, "hub.verify_token": "no"}).status_code == 403
    assert w.http.get("/api/webhook/whatsapp-cloud", params={**q, "hub.verify_token": "V"}).text == "42"


def test_codes(world, monkeypatch):
    w = world
    assert center.send_code(w.db, "0501234567", "123456") is False            # nothing turned on: the old way
    turn_on(w, connect(w, platform=True), "code")
    assert center.send_code(w.db, "0501234567", "123456") is True
    comps = w.meta.sent[0][1]["template"]["components"]
    assert comps[0]["parameters"][0]["text"] == "123456" == comps[1]["parameters"][0]["text"]
    assert "123456" not in str(w.db.execute(text("SELECT * FROM whatsapp_deliveries")).all())
    w.meta.fail = meta.MetaError("לא", 131026)
    assert center.send_code(w.db, "0501234567", "123456") is False            # refused: nobody is locked out
    job(w)                                                                     # BizControl's number doesn't serve businesses by itself
    mw.process_due_jobs(w.db)
    assert len(w.green) == 1


def test_green_cannot_be_turned_off_before_everything_is_proven(world, monkeypatch):
    w = world
    turn_on(w, connect(w))
    r = w.http.put(f"{URL}/green", headers=w.admin, json={"off": True})
    assert r.status_code == 409 and "קוד אימות אמיתי" in r.json()["detail"]
    monkeypatch.setattr(center, "readiness", lambda db: [])
    assert w.http.put(f"{URL}/green", headers=w.admin, json={"off": True}).status_code == 200
    w.meta.review = "PENDING"
    j = job(w, "aftercare", "לשטוף במים")
    mw.process_due_jobs(w.db)
    w.db.refresh(j)
    assert w.green == [] and j.channel == "email" and j.status == "pending" and j.to_phone == "dana@example.com"
    nid = w.db.execute(text("SELECT id FROM whatsapp_numbers")).scalar()
    assert w.http.put(f"{URL}/numbers/{nid}/active", headers=w.admin, json={"on": False}).status_code == 409
    assert w.http.put(f"{URL}/green", headers=w.admin, json={"off": False}).status_code == 200


def test_readiness_goes_green_with_real_deliveries(world):
    w = world
    turn_on(w, connect(w))
    turn_on(w, connect(w, platform=True), "code")
    assert center.send_code(w.db, "0501234567", "123456")
    for _ in range(2):
        job(w), job(w, None, "נקבע", wa_kind="appt_confirmed")
        mw.process_due_jobs(w.db)
    mw.process_due_jobs(w.db)
    for i, pid in ((w.meta.n - 2, "222222222"), (w.meta.n - 1, "111111111"), (w.meta.n, "111111111")):
        report(w, f"wamid.{i}", "delivered", pid)
    checks = {c["key"]: c for c in center.readiness(w.db)}
    assert all(c["ok"] for c in checks.values()), checks


def test_every_template_keeps_metas_rules():
    for t in wt.TEMPLATES.values():
        for lang in ("he", "en"):
            body = t.text(lang)
            assert not body.startswith("{") and not body.rstrip(".! ").endswith("}"), t.key
            assert all("{%s}" % p in body for p in t.params) or t is wt.CODE
    assert set(k for v in wt.KINDS.values() for k in v) <= set(wt.TEMPLATES)


def test_one_button_connects_the_reports_and_finds_the_numbers(world, monkeypatch):
    w = world
    assert w.http.post(f"{URL}/webhook", headers=w.admin).status_code == 409            # no keys yet
    assert w.http.post(f"{URL}/find", headers=w.owner).status_code == 403               # the superadmin only
    w.http.put(f"{URL}/secrets", headers=w.admin, json={"token": "T", "app_secret": "app-secret"})
    subs, calls = [], []

    def call(method, path, token, payload=None, params=None):
        calls.append((method, path, token))
        if path == "app":
            return {"id": "555"}
        if path == "555/subscriptions":
            assert token == "555|app-secret"
            if method == "POST":      # Meta checks the address with the word before it agrees
                r = w.http.get("/api/webhook/whatsapp-cloud", params={"hub.mode": "subscribe", "hub.verify_token": payload["verify_token"], "hub.challenge": "42"})
                assert r.status_code == 200 and r.text == "42"
                subs.append({"object": payload["object"], "callback_url": payload["callback_url"], "active": True,
                             "fields": [{"name": f} for f in payload["fields"].split(",")]})
                return {"success": True}
            return {"data": subs}
        if path == "debug_token":
            return {"data": {"granular_scopes": [{"scope": "whatsapp_business_management", "target_ids": ["999999999", "888888888"]}]}}
        if path == "888888888":
            raise meta.MetaError("no access", 100)
        if path == "999999999":
            return {"name": "BizControl"}
        if path == "999999999/phone_numbers":
            return {"data": [{"id": "111111111", "display_phone_number": "+972 50-000-0000", "verified_name": "BizControl"}]}
        raise AssertionError(path)
    monkeypatch.setattr(meta, "call", call)
    assert w.http.get(URL, headers=w.admin).json()["webhook_connected"] is False
    r = w.http.post(f"{URL}/webhook", headers=w.admin)
    assert r.status_code == 200, r.text
    seen = w.http.get(URL, headers=w.admin).json()
    assert seen["webhook_connected"] and subs[0]["callback_url"] == seen["webhook_url"]
    r = w.http.post(f"{URL}/find", headers=w.admin).json()
    assert r == {"numbers": [{"waba_id": "999999999", "account": "BizControl", "phone_number_id": "111111111",
                              "phone": "+972 50-000-0000", "name": "BizControl"}]}
    subs[0]["active"] = False
    monkeypatch.setattr(meta, "call", lambda m, p, t, payload=None, params=None: {"success": True} if m == "POST" else call(m, p, t, payload, params))
    assert w.http.post(f"{URL}/webhook", headers=w.admin).status_code == 502             # not confirmed: said so
