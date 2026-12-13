"""The PayMe clearing key on the superadmin's business page (services/payme, the owner 2026-12-13: "I take the API from
them and put it in our system"). The key is checked against PayMe before it's kept, kept encrypted, never returned —
only its last 4 characters — and only the superadmin reaches it. PayMe itself is never called here."""
from sqlalchemy import select

from app.models.audit_log import AuditLog
from app.models.studio_credential import StudioCredential
from app.services import payme
from tests.conftest import register_and_login
from tests.test_nfc_clock import _studio_id, _superadmin

GOOD = "MPL12345-TESTKEY1-ABCDEFGH-7654321"


def _fake_payme(monkeypatch, calls):
    def fake_post(env, path, body):
        calls.append((env, path, body))
        if body.get("seller_payme_id") == GOOD and env == "live":
            return 200, {"status_code": 0, "items_count": 0, "items": []}
        return 500, {"status_code": 1, "status_error_code": 251, "status_error_details": "Seller not found"}
    monkeypatch.setattr(payme, "_post", fake_post)


def test_a_good_key_is_checked_and_kept_encrypted(client, db_session, monkeypatch):
    calls = []
    _fake_payme(monkeypatch, calls)
    sa = _superadmin(client, db_session)
    owner = register_and_login(client, "pm-good", "owner@pm-good.com")
    sid = _studio_id(client, owner)

    assert client.get(f"/api/admin/studios/{sid}/payme", headers=sa).json()["connected"] is False

    r = client.post(f"/api/admin/studios/{sid}/payme", headers=sa, json={"seller_payme_id": f"  {GOOD}\n", "env": "live"})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out == {**out, "connected": True, "env": "live", "tail": "4321"}
    assert GOOD not in r.text                                                        # never sent back
    assert calls == [("live", "get-sales", {"seller_payme_id": GOOD, "page_size": 1})]  # checked once, spaces gone

    row = db_session.scalar(select(StudioCredential).where(StudioCredential.platform == "payme"))
    assert str(row.studio_id) == sid and GOOD not in row.encrypted_value             # encrypted at rest
    assert payme.status(db_session, row.studio_id)["tail"] == "4321"
    log = db_session.scalar(select(AuditLog).where(AuditLog.action == "payme_key_saved"))
    assert log.details == {"env": "live"}                                            # the key isn't in the log

    # disconnecting deletes it
    assert client.delete(f"/api/admin/studios/{sid}/payme", headers=sa).json()["connected"] is False
    db_session.expire_all()
    assert db_session.scalar(select(StudioCredential).where(StudioCredential.platform == "payme")) is None


def test_a_wrong_key_or_wrong_account_kind_is_not_kept(client, db_session, monkeypatch):
    _fake_payme(monkeypatch, [])
    sa = _superadmin(client, db_session)
    sid = _studio_id(client, register_and_login(client, "pm-bad", "owner@pm-bad.com"))

    for body in ({"seller_payme_id": "MPL-WRONG-KEY", "env": "live"},
                 {"seller_payme_id": GOOD, "env": "sandbox"}):                       # a real key in the test account
        r = client.post(f"/api/admin/studios/{sid}/payme", headers=sa, json=body)
        assert r.status_code == 400 and "PayMe לא מכיר את המפתח" in r.json()["detail"]
    assert client.post(f"/api/admin/studios/{sid}/payme", headers=sa, json={"seller_payme_id": "  ", "env": "live"}).status_code == 400
    assert client.post(f"/api/admin/studios/{sid}/payme", headers=sa, json={"seller_payme_id": GOOD, "env": "prod"}).status_code == 400
    assert db_session.scalar(select(StudioCredential).where(StudioCredential.platform == "payme")) is None


def test_only_the_superadmin_reaches_the_key(client, db_session, monkeypatch):
    _fake_payme(monkeypatch, [])
    owner = register_and_login(client, "pm-own", "owner@pm-own.com")
    sid = _studio_id(client, owner)
    assert client.get(f"/api/admin/studios/{sid}/payme", headers=owner).status_code == 403
    assert client.post(f"/api/admin/studios/{sid}/payme", headers=owner,
                       json={"seller_payme_id": GOOD, "env": "live"}).status_code == 403
    assert client.delete(f"/api/admin/studios/{sid}/payme", headers=owner).status_code == 403
