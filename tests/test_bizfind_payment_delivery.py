import uuid
from datetime import datetime,timedelta,timezone
from sqlalchemy import select,text
from app.api.marketplace_customer_routes import _make_token
from app.models.appointment import Appointment
from app.models.client import Client
from app.models.message_job import MessageJob
from app.models.payment_request import PaymentRequest
from app.models.studio import Studio
from app.models.user import User
from app.services import bizfind_payments,payme
from tests.conftest import register_and_login

def account(db,phone,verified=False,email_account=False):
    cid=uuid.uuid4()
    db.execute(text("""INSERT INTO marketplace_customers(id,phone,first_name,last_name,password_hash,phone_verified_at)
        VALUES(:id,:phone,'Demo','Client',:password,:verified)"""),
        {"id":cid,"phone":phone,"password":"not-used-password" if email_account else None,
         "verified":datetime.now(timezone.utc) if verified else None})
    db.commit()
    return cid,{"Authorization":f"Bearer {_make_token(str(cid))}"}

def business(client,db,slug,phone):
    h=register_and_login(client,slug,f"{slug}@example.com")
    s=db.scalar(select(Studio).where(Studio.slug==slug))
    c=Client(studio_id=s.id,full_name="Demo Client",phone=phone)
    db.add(c);db.commit()
    return h,s,c

def test_till_send_to_account_never_whatsapp_and_retries_are_idempotent(client,db_session,monkeypatch):
    def forbid(*a,**kw):raise AssertionError("No external provider")
    monkeypatch.setattr(payme,"_post",forbid)
    h,s,c=business(client,db_session,"bf-till","0500000111")
    cid,customer=account(db_session,"+972500000111") # legacy phone-only OTP account
    _,stranger=account(db_session,"0500000222")
    assert client.get(f"/api/payment-requests/delivery/{c.id}",headers=h).json()=={"bizfind":True,"whatsapp":True}
    key=str(uuid.uuid4())
    body={"client_id":str(c.id),"delivery":"bizfind","request_key":key,"items":[{"description":"Demo","unit_price_cents":15000,"quantity":1}]}
    r=client.post("/api/payment-requests",headers=h,json=body)
    assert r.status_code==201,r.text
    assert r.json()["delivery"]=="bizfind"
    rid=r.json()["id"]
    retry=client.post("/api/payment-requests",headers=h,json=body)
    assert retry.status_code==201 and retry.json()["id"]==rid
    changed={**body,"items":[{"description":"Changed","unit_price_cents":16000,"quantity":1}]}
    assert client.post("/api/payment-requests",headers=h,json=changed).status_code==409
    jobs=db_session.scalars(select(MessageJob).where(MessageJob.studio_id==s.id,
        MessageJob.reminder_type.in_(["payment_request","bizfind_payment"]))).all()
    assert len(jobs)==1 and jobs[0].channel=="push" and jobs[0].recipient_customer_id==cid
    assert jobs[0].deep_link=="/me/payments"
    assert bizfind_payments.push_still_valid(db_session,jobs[0])
    assert "150" not in jobs[0].body
    rows=client.get("/api/marketplace/auth/my-payments",headers=customer).json()
    assert len(rows)==1 and rows[0]["id"]==rid and rows[0]["amount_cents"]==15000
    assert client.get("/api/marketplace/auth/my-payments",headers=stranger).json()==[]
    assert client.get(f"/api/marketplace/auth/my-payments/request/{rid}/checkout",headers=stranger).status_code==404
    assert client.get(f"/api/marketplace/auth/my-payments/request/{rid}/checkout",headers=customer).json()["url"].endswith("/pay/r/"+rid)
    assert client.get("/api/marketplace/auth/my-payments").status_code==401
    req=db_session.get(PaymentRequest,uuid.UUID(rid));assert req.status=="waiting"
    req.status="paid";db_session.commit()
    assert not bizfind_payments.push_still_valid(db_session,jobs[0])

def test_unverified_email_and_ambiguous_accounts_and_cross_business_fallback(client,db_session):
    h,s,c=business(client,db_session,"bf-till-no","0500000333")
    other_h,_,other_c=business(client,db_session,"bf-other","0500000444")
    cid,unverified=account(db_session,"0500000333",email_account=True)
    assert client.get(f"/api/payment-requests/delivery/{c.id}",headers=other_h).status_code==404
    assert client.get(f"/api/payment-requests/delivery/{c.id}",headers=h).json()["bizfind"] is False
    body={"client_id":str(c.id),"delivery":"bizfind","request_key":str(uuid.uuid4()),"items":[{"description":"Demo","unit_price_cents":15000}]}
    assert client.post("/api/payment-requests",headers=h,json=body).status_code==409
    assert client.get("/api/marketplace/auth/my-payments",headers=unverified).json()==[]
    assert client.get("/api/marketplace/auth/my-paid-summary",headers=unverified).json()==[]
    # A real OTP validation sets this field (existing email signup alone doesn't).
    db_session.execute(text("UPDATE marketplace_customers SET phone_verified_at=NOW() WHERE id=:id"),{"id":cid});db_session.commit()
    assert client.get(f"/api/payment-requests/delivery/{c.id}",headers=h).json()["bizfind"] is True
    account(db_session,"+972500000333")  # two account representations: don't guess
    assert client.get(f"/api/payment-requests/delivery/{c.id}",headers=h).json()["bizfind"] is False
    r=client.post("/api/payment-requests",headers=h,json={**body,"delivery":"whatsapp"})
    assert r.status_code==201 and r.json()["delivery"]=="whatsapp"
    job=db_session.scalar(select(MessageJob).where(MessageJob.studio_id==s.id,MessageJob.reminder_type=="payment_request"))
    assert job and job.channel=="whatsapp"

def test_deposit_reuses_appointment_and_push_only_once(client,db_session):
    h,s,c=business(client,db_session,"bf-deposit","0500000555")
    cid,customer=account(db_session,"0500000555",verified=True,email_account=True)
    owner=db_session.scalar(select(User).where(User.studio_id==s.id))
    now=datetime.now(timezone.utc)+timedelta(days=3)
    appt=Appointment(studio_id=s.id,client_id=c.id,artist_id=owner.id,title="Demo",starts_at=now,
                     ends_at=now+timedelta(hours=1),deposit_amount_cents=8000)
    db_session.add(appt);db_session.commit()
    assert bizfind_payments.queue_deposit_push(db_session,appt,c)
    assert bizfind_payments.queue_deposit_push(db_session,appt,c)
    jobs=db_session.scalars(select(MessageJob).where(MessageJob.studio_id==s.id,MessageJob.reminder_type=="bizfind_deposit")).all()
    assert len(jobs)==1 and jobs[0].recipient_customer_id==cid
    assert bizfind_payments.push_still_valid(db_session,jobs[0])
    assert db_session.scalar(select(PaymentRequest).where(PaymentRequest.studio_id==s.id)) is None
    rows=client.get("/api/marketplace/auth/my-payments",headers=customer).json()
    dep=next(x for x in rows if x["kind"]=="deposit")
    assert dep["amount_cents"]==8000 and dep["status"]=="waiting" and dep["id"]==str(appt.id)
    url=f"/api/marketplace/auth/my-payments/deposit/{appt.id}/checkout"
    assert client.get(url,headers=customer).json()["url"].endswith("/pay/"+str(appt.id))
    appt.payment_sent_at=datetime.now(timezone.utc);db_session.commit()
    assert not bizfind_payments.push_still_valid(db_session,jobs[0])
    assert client.get(url,headers=customer).status_code==409
    assert client.get("/api/marketplace/auth/my-payments",headers=customer).json()[0]["status"]=="reported"
    appt.payment_verified_at=datetime.now(timezone.utc);db_session.commit()
    assert client.get("/api/marketplace/auth/my-payments",headers=customer).json()[0]["status"]=="paid"


def test_health_status_requires_verified_account_and_does_not_expose_answers(client,db_session):
    from app.models.health_form import HealthDeclaration
    _,s,c=business(client,db_session,"bf-health","0500000666")
    cid,owner=account(db_session,"0500000666",verified=True,email_account=True)
    _,other=account(db_session,"0500000777")
    d=HealthDeclaration(studio_id=s.id,client_id=c.id,title="Demo form",status="waiting_client",
        token="test-health-token",token_expires_at=datetime.now(timezone.utc)+timedelta(days=2))
    db_session.add(d);db_session.commit()
    rows=client.get("/api/marketplace/auth/my-health-status",headers=owner).json()
    assert len(rows)==1 and rows[0]["can_fill"] and rows[0]["id"]==str(d.id)
    assert "token" not in rows[0] and "answers" not in rows[0] and "client_signature" not in rows[0]
    assert client.get("/api/marketplace/auth/my-health-status",headers=other).json()==[]
    assert client.get(f"/api/marketplace/auth/my-health-status/{d.id}/open",headers=other).status_code==404
    assert client.get(f"/api/marketplace/auth/my-health-status/{d.id}/open",headers=owner).json()["url"].endswith("/health/test-health-token")

def test_worker_sends_queued_account_push_only_to_recipient(client,db_session,monkeypatch):
    from app.services import push_service,message_worker
    from app.models.studio_settings import StudioSettings
    h,s,c=business(client,db_session,"bf-worker","0500000888")
    cid,_=account(db_session,"0500000888")
    settings=db_session.get(StudioSettings,s.id)
    if settings:
        settings.block_shabbat_messages=False
    db_session.execute(text("DELETE FROM message_jobs"))
    db_session.commit()
    events=[]
    def mock_push(db,recipient,**kw):
        events.append((recipient,kw));return 1
    def forbidden(*a,**kw):
        raise AssertionError("Unexpected other provider")
    monkeypatch.setattr(push_service,"send_push_to_customer",mock_push)
    monkeypatch.setattr(push_service,"send_push_to_user",forbidden)
    monkeypatch.setattr(message_worker,"send_whatsapp_message",forbidden)
    payload={"client_id":str(c.id),"delivery":"bizfind","request_key":str(uuid.uuid4()),"items":[{"description":"Demo","unit_price_cents":15000}]}
    r=client.post("/api/payment-requests",headers=h,json=payload)
    assert r.status_code==201,r.text
    assert message_worker.process_due_jobs(db_session)>=1
    db_session.expire_all()
    job=db_session.scalar(select(MessageJob).where(MessageJob.studio_id==s.id,MessageJob.reminder_type=="bizfind_payment"))
    assert len(events)==1 and events[0][0]==cid and events[0][1]["deep_link"]=="/me/payments"
    assert job.status=="sent"
