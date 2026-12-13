"""Card payments on our own payment pages, PayMe behind them (services/card_pay; the owner, 2026-12-13). PayMe is a
fake here that keeps its sales — generate-sale, pay-sale, get-sales — so nothing leaves the test. A deposit paid by card
is approved the usual way (payment, receipt, the client's message) only after PayMe confirms the sale and its amount;
the bank's check (3D Secure) comes back through PayMe's callback; a decline records nothing; a link to pay keeps the
installments the business set."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from app.models.appointment import Appointment
from app.models.card_charge import CardCharge
from app.models.message_job import MessageJob
from app.models.payment import Payment
from app.models.pos_transaction import PosTransaction
from app.models.studio import Studio
from app.models.user import User
from app.services import payme
from tests.conftest import register_and_login
from tests.test_coupons import _client

PUBLIC = "ab49dd48-1111-2222-3333-444455556666"


class FakePayMe:
    """PayMe's sales as PayMe keeps them. next_pay: what pay-sale does — ok | challenge | decline."""
    def __init__(self):
        self.sales, self.calls, self.next_pay, self.report_price = {}, [], "ok", None

    def __call__(self, env, path, body):
        self.calls.append((path, body))
        if path == "generate-sale":
            sid = f"SALE{len(self.sales) + 1:04d}-TEST"
            self.sales[sid] = {"sale_status": "initial", "sale_price": body["sale_price"], "sale_currency": "ILS",
                               "transaction_id": body["transaction_id"], "installments": body.get("installments", 1)}
            url = f"https://live.payme.io/sale/generate/{sid}" if body.get("sale_payment_method") == "bit" else None
            return 200, {"status_code": 0, "payme_sale_id": sid, "sale_url": url}
        if path == "pay-sale":
            sale = self.sales[body["payme_sale_id"]]
            if self.next_pay == "challenge":
                return 200, {"status_code": 5, "redirect_url": "https://bank.example/3ds", "status_message": "wait"}
            if self.next_pay == "decline":
                sale["sale_status"] = "failed"
                return 200, {"status_code": 1, "status_error_code": 20004, "status_error_details": "Refusal",
                             "sale_status": "failed"}
            sale["sale_status"] = "completed"
            return 200, {"status_code": 0, "sale_status": "completed", "buyer_card_mask": "532610******5846"}
        if path == "get-sales":
            sale = dict(self.sales.get(body["sale_payme_id"]) or {})
            if self.report_price is not None and sale:
                sale["sale_price"] = self.report_price
            return 200, {"status_code": 0, "items_count": 1 if sale else 0, "items": [sale] if sale else []}
        raise AssertionError(path)


@pytest.fixture()
def fake(monkeypatch):
    f = FakePayMe()
    monkeypatch.setattr(payme, "_post", f)
    return f


def _business(client, db, slug, keys=True):
    h = register_and_login(client, slug, f"owner@{slug}.com")
    s = db.scalar(select(Studio).where(Studio.slug == slug))
    if keys:
        payme.save(db, s.id, "MPL12345-TESTKEY1-ABCDEFGH-7654321", "live", None)
        payme.save_public_key(db, s.id, PUBLIC, None)
    return h, s


def _deposit(db, s, cents=20000):
    c = _client(db, s)
    owner = db.scalar(select(User).where(User.studio_id == s.id))
    start = datetime.now(timezone.utc) + timedelta(days=5)
    a = Appointment(studio_id=s.id, client_id=c.id, artist_id=owner.id, title="קעקוע", starts_at=start,
                    ends_at=start + timedelta(hours=2), deposit_amount_cents=cents)
    db.add(a)
    db.commit()
    return a


def _payments(db, appt_id):
    return db.scalars(select(Payment).where(Payment.appointment_id == appt_id)).all()


def test_a_deposit_paid_by_card_is_approved_after_payme_confirms(client, db_session, fake):
    h, s = _business(client, db_session, "card-dep")
    a = _deposit(db_session, s)

    page = client.get(f"/api/public/payment/{a.id}").json()
    assert page["card"] == {"public_key": PUBLIC, "test_mode": False, "installments": 1, "bit": False,
                            "payer": {"full_name": "לקוחה 1", "phone": "0500000001", "email": ""}}   # not typed again
    r = client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "BUYER-1", "meta": "h"})
    assert r.json()["status"] == "paid", r.text

    gen = next(b for p, b in fake.calls if p == "generate-sale")
    charge = db_session.scalar(select(CardCharge).where(CardCharge.target_id == a.id))
    assert gen["sale_price"] == 20000 and "installments" not in gen and gen["transaction_id"] == str(charge.id)
    assert gen["sale_callback_url"].endswith("/api/public/card/callback")
    assert gen["sale_return_url"].endswith(f"/pay/{a.id}?card={charge.id}")
    pay = next(b for p, b in fake.calls if p == "pay-sale")
    assert pay == {"payme_sale_id": charge.payme_sale_id, "buyer_key": "BUYER-1", "language": "he", "meta_data_jwt": "h"}
    assert "seller_payme_id" not in pay                                             # pay-sale takes no key

    db_session.expire_all()
    assert db_session.get(Appointment, a.id).payment_verified_at is not None
    [p] = _payments(db_session, a.id)
    assert (p.amount_cents, p.method, p.type) == (20000, "credit_card", "deposit")
    assert (charge.status, charge.card_mask) == ("paid", "532610******5846")
    assert db_session.scalar(select(MessageJob).where(MessageJob.reminder_type == "card_payment")) is not None
    assert client.get(f"/api/public/payment/{a.id}").json()["card"] is None             # paid — no card form

    # paying again, or PayMe's late callback, records nothing more
    assert client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "BUYER-2"}).status_code == 409
    cb = client.post("/api/public/card/callback", data={"notify_type": "sale-complete", "transaction_id": str(charge.id),
                                                        "payme_sale_id": charge.payme_sale_id})
    assert cb.status_code == 200 and len(_payments(db_session, a.id)) == 1


def test_the_banks_check_comes_back_through_paymes_callback(client, db_session, fake):
    h, s = _business(client, db_session, "card-3ds")
    a = _deposit(db_session, s)
    fake.next_pay = "challenge"
    r = client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "BUYER-1"}).json()
    assert (r["status"], r["url"]) == ("redirect", "https://bank.example/3ds")
    charge = db_session.scalar(select(CardCharge).where(CardCharge.target_id == a.id))
    assert charge.status == "challenge" and _payments(db_session, a.id) == []
    assert client.get(f"/api/public/card/{charge.id}").json()["status"] == "challenge"   # PayMe: still initial

    fake.sales[charge.payme_sale_id]["sale_status"] = "completed"        # the client confirmed at the bank
    for _ in range(2):                                                   # PayMe may send it twice
        cb = client.post("/api/public/card/callback", data={
            "notify_type": "sale-complete", "transaction_id": str(charge.id), "payme_sale_id": charge.payme_sale_id,
            "buyer_card_mask": "4580******1234"})
        assert cb.status_code == 200
    assert len(_payments(db_session, a.id)) == 1
    assert client.get(f"/api/public/card/{charge.id}").json()["status"] == "paid"
    # a callback for a sale that isn't ours is just acknowledged
    assert client.post("/api/public/card/callback", data={"notify_type": "sale-complete", "transaction_id": "x",
                                                          "payme_sale_id": "NOT-OURS"}).status_code == 200


def test_a_declined_card_records_nothing_and_another_card_can_pay(client, db_session, fake):
    h, s = _business(client, db_session, "card-decl")
    a = _deposit(db_session, s)
    fake.next_pay = "decline"
    r = client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "BUYER-1"}).json()
    assert r == {**r, "status": "failed", "message": "חברת האשראי סירבה לחיוב — נסו כרטיס אחר", "code": "20004"}
    en = client.get(f"/api/public/card/{r['charge']}", headers={"X-Lang": "en"}).json()
    assert en["message"] == "The card company refused the charge — try another card"
    assert _payments(db_session, a.id) == []

    fake.next_pay = "ok"
    again = client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "BUYER-2"}).json()
    assert again["status"] == "paid" and len(_payments(db_session, a.id)) == 1


def test_a_wrong_amount_at_payme_is_not_recorded(client, db_session, fake):
    h, s = _business(client, db_session, "card-amt")
    a = _deposit(db_session, s)
    fake.report_price = 100
    r = client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "BUYER-1"}).json()
    assert r["status"] == "started"
    db_session.expire_all()
    assert db_session.get(Appointment, a.id).payment_verified_at is None and _payments(db_session, a.id) == []
    job = db_session.scalar(select(MessageJob).where(MessageJob.reminder_type == "card_payment"))
    assert job is not None and "לא תאם" in job.subject                   # the business is told to look


def test_a_link_to_pay_keeps_the_installments_the_business_set(client, db_session, fake):
    h, s = _business(client, db_session, "card-req")
    assert client.get("/api/payment-requests/card", headers=h).json()["card"] is True
    cid = client.post("/api/clients", headers=h, json={"full_name": "דנה כהן", "phone": "0521112233"}).json()["id"]
    r = client.post("/api/payment-requests", headers=h, json={
        "client_id": cid, "installments": 3, "items": [{"description": "קעקוע", "quantity": 1, "unit_price_cents": 90000}]})
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    job = db_session.scalar(select(MessageJob).where(MessageJob.reminder_type == "payment_request"))
    assert "ב-3 תשלומים" in job.body
    page = client.get(f"/api/public/payment-request/{rid}").json()
    assert page["card"]["installments"] == 3 and page["installments"] == 3
    assert page["card"]["payer"]["phone"] == "0521112233"          # the client's own, for PayMe — not typed again

    assert client.post("/api/public/card/pay", json={"kind": "request", "id": rid, "token": "BUYER-1"}).json()["status"] == "paid"
    gen = next(b for p, b in fake.calls if p == "generate-sale")
    assert (gen["sale_price"], gen["installments"]) == (90000, 3)
    txn = db_session.scalar(select(PosTransaction).where(PosTransaction.idempotency_key == f"preq-{rid}"))
    assert (txn.total_cents, txn.method) == (90000, "credit_card")
    assert client.get(f"/api/public/payment-request/{rid}").json()["status"] == "paid"
    assert client.get("/api/payment-requests", headers=h).json() == []


def test_no_card_without_both_keys_or_under_5_shekels(client, db_session, fake):
    h, s = _business(client, db_session, "card-none", keys=False)
    a = _deposit(db_session, s)
    assert client.get(f"/api/public/payment/{a.id}").json()["card"] is None
    assert client.post("/api/public/card/pay", json={"kind": "deposit", "id": str(a.id), "token": "B"}).status_code == 400
    assert client.get("/api/payment-requests/card", headers=h).json()["card"] is False
    cid = client.post("/api/clients", headers=h, json={"full_name": "רון", "phone": "0521112244"}).json()["id"]
    split = client.post("/api/payment-requests", headers=h, json={
        "client_id": cid, "installments": 3, "items": [{"description": "x", "quantity": 1, "unit_price_cents": 90000}]})
    assert split.status_code == 400                                      # payments only by card

    h2, s2 = _business(client, db_session, "card-small")
    small = _deposit(db_session, s2, cents=400)
    assert client.get(f"/api/public/payment/{small.id}").json()["card"] is None
    assert fake.calls == []                                              # PayMe never asked


def test_the_superadmin_saves_the_card_fields_key(client, db_session, fake):
    from tests.test_nfc_clock import _superadmin, _studio_id
    sa = _superadmin(client, db_session)
    owner = register_and_login(client, "card-sa", "owner@card-sa.com")
    sid = _studio_id(client, owner)
    url = f"/api/admin/studios/{sid}/payme/public-key"
    assert client.post(url, headers=sa, json={"public_key": PUBLIC}).status_code == 400          # MPL first
    payme.save(db_session, uuid.UUID(sid), "MPL12345-TESTKEY1-ABCDEFGH-7654321", "live", None)
    assert client.post(url, headers=sa, json={"public_key": "not-a-key"}).status_code == 400
    assert client.post(url, headers=owner, json={"public_key": PUBLIC}).status_code == 403
    out = client.post(url, headers=sa, json={"public_key": f" {PUBLIC}\n"}).json()
    assert out["public_key"] is True and PUBLIC not in str(out)
    assert db_session.scalar(select(func.count()).select_from(CardCharge)) == 0


def test_bit_through_payme_once_turned_on(client, db_session, fake):
    h, s = _business(client, db_session, "card-bit")
    a = _deposit(db_session, s)
    assert client.get(f"/api/public/payment/{a.id}").json()["card"]["bit"] is False
    off = client.post("/api/public/card/bit", json={"kind": "deposit", "id": str(a.id)})
    assert off.status_code == 400 and "ביט לא מופעל" in off.json()["detail"]

    payme.set_bit(db_session, s.id, True, None)
    assert client.get(f"/api/public/payment/{a.id}").json()["card"]["bit"] is True
    r = client.post("/api/public/card/bit", json={"kind": "deposit", "id": str(a.id)}).json()
    assert r["status"] == "bit" and r["url"].startswith("https://live.payme.io/sale/generate/")
    gen = next(b for p, b in fake.calls if p == "generate-sale")
    assert gen["sale_payment_method"] == "bit" and "installments" not in gen
    charge = db_session.scalar(select(CardCharge).where(CardCharge.target_id == a.id))
    assert gen["sale_return_url"].endswith(f"?card={charge.id}") and charge.method == "bit"

    fake.sales[charge.payme_sale_id]["sale_status"] = "completed"          # paid in the Bit app
    client.post("/api/public/card/callback", data={"notify_type": "sale-complete", "transaction_id": str(charge.id),
                                                   "payme_sale_id": charge.payme_sale_id})
    [p] = _payments(db_session, a.id)
    assert (p.method, p.amount_cents) == ("bit", 20000)


def test_a_charge_on_the_tills_screen(client, db_session, fake):
    """The till takes the card (or Bit) on its own screen: no WhatsApp, no client needed, not among the waiting links;
    once paid the sale is in the till with the business's installments and receipt switch."""
    h, s = _business(client, db_session, "card-till")
    cart = [{"description": "עגיל", "quantity": 1, "unit_price_cents": 30000}]
    r = client.post("/api/payment-requests", headers=h, json={"channel": "till", "installments": 3, "send_receipt": False,
                                                              "items": cart})
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    assert db_session.scalar(select(MessageJob).where(MessageJob.reminder_type == "payment_request")) is None
    assert client.get("/api/payment-requests", headers=h).json() == []                 # not a waiting link
    assert client.get(f"/api/payment-requests/{rid}/till", headers=h).json()["status"] == "waiting"

    assert client.post("/api/public/card/pay", json={"kind": "request", "id": rid, "token": "BUYER-1"}).json()["status"] == "paid"
    gen = next(b for p, b in fake.calls if p == "generate-sale")
    assert (gen["sale_price"], gen["installments"]) == (30000, 3)
    done = client.get(f"/api/payment-requests/{rid}/till", headers=h).json()
    assert done["status"] == "paid" and done["pos_transaction_id"]
    txn = client.get(f"/api/pos/history/{done['pos_transaction_id']}", headers=h).json()
    assert (txn["total_cents"], txn["method"]) == (30000, "credit_card")
    assert db_session.scalar(select(MessageJob).where(MessageJob.reminder_type == "card_payment")) is None   # no push

    # the window closed without paying — dropped; a paid one stays paid
    other = client.post("/api/payment-requests", headers=h, json={"channel": "till", "items": cart}).json()["id"]
    assert client.post(f"/api/payment-requests/{other}/till-cancel", headers=h).json()["status"] == "canceled"
    assert client.post("/api/public/card/pay", json={"kind": "request", "id": other, "token": "B"}).status_code == 409
    assert client.post(f"/api/payment-requests/{rid}/till-cancel", headers=h).json()["status"] == "paid"

    # a business without cards can't charge at the till
    h2, _ = _business(client, db_session, "card-till-none", keys=False)
    assert client.post("/api/payment-requests", headers=h2, json={"channel": "till", "items": cart}).status_code == 400


def test_up_to_three_payments_more_only_for_the_owner_or_a_manager(client, db_session, fake):
    """The owner, 2026-12-13: "limit the payments to three, and only a manager can raise them if he wants"."""
    from tests.test_worker_permissions import _set, _worker
    h, s = _business(client, db_session, "card-max")
    cart = [{"description": "קעקוע", "quantity": 1, "unit_price_cents": 120000}]
    w_id, w = _worker(client, h, "w@card-max.com")
    _set(client, h, w_id, pos=True)
    m_id, m = _worker(client, h, "m@card-max.com", role="admin")

    assert client.get("/api/payment-requests/card", headers=w).json()["max_installments"] == 3
    assert client.get("/api/payment-requests/card", headers=m).json()["max_installments"] == 12
    assert client.get("/api/payment-requests/card", headers=h).json()["max_installments"] == 12

    till = lambda hh, n: client.post("/api/payment-requests", headers=hh, json={"channel": "till", "installments": n, "items": cart})
    assert till(w, 3).status_code == 201
    over = till(w, 4)
    assert over.status_code == 403 and "רק בעל העסק או מנהל" in over.json()["detail"]
    assert till(m, 6).status_code == 201 and till(h, 12).status_code == 201
    assert till(h, 13).status_code == 400
