"""Deleting a business from the superadmin (superadmin_routes.delete_studio → services/account_deletion.purge_studio)."""
from tests.conftest import register_and_login
from tests.test_nfc_clock import _studio_id, _superadmin


def test_a_business_with_tax_documents_is_not_deleted_and_says_why(client, db_session):
    """The owner, 2026-12-13: deleting a business with 2 receipts showed "no connection to the server" — the database
    keeps tax documents (invoices.studio_id ON DELETE RESTRICT) and the crash had no words. Now it says why."""
    from sqlalchemy import text
    sa = _superadmin(client, db_session)
    keep = _studio_id(client, register_and_login(client, "del-docs", "owner@del-docs.com"))
    gone = _studio_id(client, register_and_login(client, "del-none", "owner@del-none.com"))
    for n in (1000, 1001):
        db_session.execute(text("""INSERT INTO invoices (studio_id, doc_type, doc_number, business_name, business_type, total_cents)
                                   VALUES (:s, 'receipt', :n, 'Studio del-docs', 'exempt', 10000)"""), {"s": keep, "n": n})
    db_session.commit()

    r = client.delete(f"/api/admin/studios/{keep}", headers=sa)
    assert r.status_code == 409 and "לעסק יש 2 מסמכי מס" in r.json()["detail"]
    assert db_session.scalar(text("SELECT count(*) FROM studios WHERE id = :s"), {"s": keep}) == 1
    assert client.delete(f"/api/admin/studios/{keep}", headers={**sa, "X-Lang": "en"}).json()["detail"].startswith(
        "The business has 2 tax documents")

    assert client.delete(f"/api/admin/studios/{gone}", headers=sa).json() == {"status": "deleted"}
    assert db_session.scalar(text("SELECT count(*) FROM studios WHERE id = :s"), {"s": gone}) == 0


def test_ticking_the_documents_deletes_the_business_with_them(client, db_session):
    """The owner, 2026-12-13: "I want to delete them for good" — trial businesses with trial receipts. The delete window
    shows how many documents there are; with the tick (with_documents) they go with the business."""
    from sqlalchemy import text
    from app.models.audit_log import AuditLog
    from sqlalchemy import select
    sa = _superadmin(client, db_session)
    owner = register_and_login(client, "del-trial", "owner@del-trial.com")
    sid = _studio_id(client, owner)
    db_session.execute(text("""INSERT INTO invoices (studio_id, doc_type, doc_number, business_name, business_type, total_cents)
                               VALUES (:s, 'receipt', 1000, 'Studio del-trial', 'exempt', 10000)"""), {"s": sid})
    db_session.commit()

    assert client.get(f"/api/admin/studios/{sid}/tax-documents", headers=sa).json() == {"count": 1}
    assert client.get(f"/api/admin/studios/{sid}/tax-documents", headers=owner).status_code == 403
    assert client.delete(f"/api/admin/studios/{sid}", headers=sa).status_code == 409          # no tick — kept

    r = client.delete(f"/api/admin/studios/{sid}?with_documents=true", headers=sa)
    assert r.json() == {"status": "deleted"}, r.text
    assert db_session.scalar(text("SELECT count(*) FROM studios WHERE id = :s"), {"s": sid}) == 0
    assert db_session.scalar(text("SELECT count(*) FROM invoices WHERE studio_id = :s"), {"s": sid}) == 0
    log = db_session.scalar(select(AuditLog).where(AuditLog.action == "delete_studio"))
    assert log.details == {"slug": "del-trial", "tax_documents_deleted": 1}
