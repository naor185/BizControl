"""The superadmin's WhatsApp center (app/services/whatsapp_center.py):
GET    /api/admin/whatsapp                         — the whole picture: settings, numbers, businesses, templates, readiness
PUT    /api/admin/whatsapp/secrets                 — Meta's keys (kept encrypted, never shown again)
POST   /api/admin/whatsapp/webhook                 — connect Meta's delivery reports by itself
POST   /api/admin/whatsapp/find                    — the numbers the saved key may use
POST   /api/admin/whatsapp/numbers                 — connect a number to a business (or to BizControl) — saved turned off
POST   /api/admin/whatsapp/numbers/{id}/refresh    — ask Meta for its state and templates
POST   /api/admin/whatsapp/numbers/{id}/register   — activate the number at Meta with a PIN
POST   /api/admin/whatsapp/numbers/{id}/templates  — send the missing templates for approval
POST   /api/admin/whatsapp/numbers/{id}/test       — a test message
PUT    /api/admin/whatsapp/numbers/{id}/active     — send through it / go back to Green API
DELETE /api/admin/whatsapp/numbers/{id}            — remove one that is off
GET    /api/admin/whatsapp/deliveries              — what happened to the messages
PUT    /api/admin/whatsapp/options                 — kinds that go by e-mail; the platform's number for businesses without one
PUT    /api/admin/whatsapp/green                   — turn Green API off (only when everything is proven) or back on
"""
from __future__ import annotations

import json
import os
import secrets
from datetime import datetime, timezone
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.superadmin_routes import _audit, require_superadmin
from app.core.database import get_db
from app.core.limiter import limiter
from app.models.studio import Studio
from app.models.user import User
from app.services import kill_switches, whatsapp_center as center
from app.services import whatsapp_templates as wt
from app.services.meta_whatsapp import MetaError, find_numbers, register, set_webhook

router = APIRouter(prefix="/admin/whatsapp", tags=["SuperAdmin"])


def _number(db: Session, number_id: UUID) -> dict:
    n = center.number(db, number_id)
    if n is None:
        raise HTTPException(status_code=404, detail="המספר לא נמצא")
    return n


def _out(db: Session, n: dict, names: dict) -> dict:
    rows = {(r["name"], r["language"]): r for r in center.template_rows(db, n["waba_id"])}
    tpls = []
    for t in wt.TEMPLATES.values():
        if t is wt.CODE and n["studio_id"]:
            continue
        for lang in ("he", "en"):
            r = rows.get((t.name, lang))
            tpls.append({"key": t.key, "label": t.label, "lang": lang, "text": t.text(lang), "status": r["status"] if r else None,
                         "reason": r["reason"] if r else None, "ready": center.approved(db, n["waba_id"], t.key, lang),
                         "moved_to": r["category"] if r and r["category"] and r["category"] != t.category else None})
    return {"id": str(n["id"]), "studio_id": str(n["studio_id"]) if n["studio_id"] else None,
            "studio_name": names.get(str(n["studio_id"])) if n["studio_id"] else None, "waba_id": n["waba_id"],
            "phone_number_id": n["phone_number_id"], "own_token": bool(n["token_encrypted"]), "active": n["active"],
            "state": n["state"] or {}, "checked_at": n["checked_at"], "last_error": n["last_error"],
            "checks": center.number_checks(db, n), "templates": tpls,
            "wordings": [{"label": wt.label(wt.group(w["kind"])), **{k: w[k] for k in ("name", "text", "count", "status", "reason", "moved_to", "ready")}}
                         for w in center.wordings(db, n)]}


def _webhook_url(request: Request) -> str:
    base = (os.getenv("PUBLIC_API_URL") or f"https://{request.url.netloc}").rstrip("/")
    return f"{base}/api/webhook/whatsapp-cloud"


def _keys(db: Session) -> tuple[str, str]:
    token, app_secret = center.secret(db, "token"), center.secret(db, "app_secret")
    if not token or not app_secret:
        raise HTTPException(status_code=409, detail="קודם שומרים את מפתח הגישה ואת סוד האפליקציה")
    return token, app_secret


@router.get("")
def overview(request: Request, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    names = {str(i): n for i, n in db.execute(text("SELECT id, name FROM studios"))}
    return {
        "secrets": {k: bool(center.secret(db, k)) for k in center.SECRETS},
        "webhook_url": _webhook_url(request), "webhook_at": center.cfg(db, "webhook_at"),
        "webhook_connected": bool(center.cfg(db, "webhook_connected")),
        "green_off": center.green_off(db), "platform_serves": center.cfg(db, "platform_serves") == "1",
        "stopped": kill_switches.is_stopped(db, "whatsapp"),
        "numbers": [_out(db, n, names) for n in center._numbers(db)],
        "businesses": center.businesses(db), "coverage": center.coverage(db), "readiness": center.readiness(db),
    }


class SecretsIn(BaseModel):
    token: Optional[str] = Field(default=None, max_length=1000)
    app_secret: Optional[str] = Field(default=None, max_length=200)
    verify_token: Optional[str] = Field(default=None, max_length=200)


@router.put("/secrets")
def save_secrets(payload: SecretsIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    saved = {k: v.strip() for k, v in payload.model_dump().items() if v and v.strip()}
    for k, v in saved.items():
        center.set_secret(db, k, v)
    _audit(db, admin, "whatsapp_meta_keys_saved", None, {"saved": sorted(saved)})      # never the keys themselves
    db.commit()
    return {"saved": sorted(saved)}


@router.post("/webhook")
@limiter.limit("10/minute")
def connect_webhook(request: Request, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    token, app_secret = _keys(db)
    word = center.secret(db, "verify_token")
    if not word:
        word = secrets.token_urlsafe(24)
        center.set_secret(db, "verify_token", word)
    db.commit()      # Meta calls /api/webhook/whatsapp-cloud during the next line, and it reads the saved word
    try:
        set_webhook(token, app_secret, _webhook_url(request), word)
    except MetaError as e:
        raise HTTPException(status_code=502, detail=str(e)) from None
    center.set_cfg(db, "webhook_connected", datetime.now(timezone.utc).isoformat())
    _audit(db, admin, "whatsapp_webhook_connected", None, {})
    db.commit()
    return {"ok": True}


@router.post("/find")
@limiter.limit("10/minute")
def find(request: Request, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    try:
        return {"numbers": find_numbers(*_keys(db))}
    except MetaError as e:
        raise HTTPException(status_code=502, detail=str(e)) from None


class NumberIn(BaseModel):
    studio_id: Optional[UUID] = None
    waba_id: str = Field(pattern=r"^\d{6,30}$")
    phone_number_id: str = Field(pattern=r"^\d{6,30}$")
    token: Optional[str] = Field(default=None, max_length=1000)


@router.post("/numbers")
def connect(payload: NumberIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    studio = db.get(Studio, payload.studio_id) if payload.studio_id else None
    if payload.studio_id and studio is None:
        raise HTTPException(status_code=404, detail="עסק לא נמצא")
    try:
        n = center.connect(db, payload.studio_id, payload.waba_id, payload.phone_number_id, (payload.token or "").strip() or None)
    except MetaError as e:
        db.rollback()
        raise HTTPException(status_code=502, detail=str(e)) from None
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="המספר הזה כבר מחובר, או שלעסק כבר יש מספר") from None
    _audit(db, admin, "whatsapp_number_connected", studio, {"phone_number_id": payload.phone_number_id})
    db.commit()
    return {"id": str(n["id"])}


@router.post("/numbers/{number_id}/refresh")
def refresh(number_id: UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    n = center.refresh(db, _number(db, number_id))
    db.commit()
    return {"error": n["last_error"]}


class PinIn(BaseModel):
    pin: str = Field(pattern=r"^\d{6}$")


@router.post("/numbers/{number_id}/register")
@limiter.limit("5/minute")
def activate_at_meta(request: Request, number_id: UUID, payload: PinIn, admin: User = Depends(require_superadmin),
                     db: Session = Depends(get_db)):
    n = _number(db, number_id)
    try:
        register(n["phone_number_id"], center.token_of(db, n), payload.pin)
    except MetaError as e:
        raise HTTPException(status_code=502, detail=str(e)) from None
    _audit(db, admin, "whatsapp_number_registered", None, {"phone_number_id": n["phone_number_id"]})
    center.refresh(db, n)
    db.commit()
    return {"ok": True}


@router.post("/numbers/{number_id}/templates")
def submit(number_id: UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    try:
        n = _number(db, number_id)
        result = center.submit_templates(db, n)
        own = center.submit_wordings(db, n)
        result = {"submitted": result["submitted"] + own["submitted"], "errors": own["errors"] + result["errors"]}
    except MetaError as e:
        db.rollback()
        raise HTTPException(status_code=502, detail=str(e)) from None
    db.commit()
    return result


class TestIn(BaseModel):
    phone: str = Field(min_length=8, max_length=20)
    template: str
    lang: Literal["he", "en"] = "he"


@router.post("/numbers/{number_id}/test")
@limiter.limit("10/minute")
def test(request: Request, number_id: UUID, payload: TestIn, admin: User = Depends(require_superadmin),
         db: Session = Depends(get_db)):
    n = _number(db, number_id)
    if payload.template not in wt.TEMPLATES:
        raise HTTPException(status_code=404, detail="התבנית לא נמצאה")
    if kill_switches.is_stopped(db, "whatsapp"):
        raise HTTPException(status_code=409, detail=kill_switches.REFUSED)
    try:
        row = center.send_test(db, n, payload.template, payload.phone, payload.lang)
    except MetaError as e:
        raise HTTPException(status_code=502, detail=str(e)) from None
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from None
    return {"delivery_id": str(row["id"])}


class OnIn(BaseModel):
    on: bool


@router.put("/numbers/{number_id}/active")
def set_active(number_id: UUID, payload: OnIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    n = _number(db, number_id)
    if payload.on:
        n = center.refresh(db, n)
        db.commit()
        missing = [c["label"] for c in center.number_checks(db, n) if not c["ok"]]
        if missing:
            raise HTTPException(status_code=409, detail="עוד אי אפשר להפעיל. חסר: " + ", ".join(missing))
    elif center.green_off(db):
        raise HTTPException(status_code=409, detail="Green API כבוי, ולכן בלי המספר הזה לא יישלחו הודעות. קודם להחזיר את Green API.")
    db.execute(text("UPDATE whatsapp_numbers SET active = :a WHERE id = :i"), {"a": payload.on, "i": str(number_id)})
    _audit(db, admin, "whatsapp_number_on" if payload.on else "whatsapp_number_off",
           db.get(Studio, n["studio_id"]) if n["studio_id"] else None, {"phone_number_id": n["phone_number_id"]})
    db.commit()
    return {"active": payload.on}


@router.delete("/numbers/{number_id}")
def remove(number_id: UUID, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    n = _number(db, number_id)
    if n["active"]:
        raise HTTPException(status_code=409, detail="המספר פעיל. קודם לכבות אותו.")
    db.execute(text("DELETE FROM whatsapp_numbers WHERE id = :i"), {"i": str(number_id)})
    _audit(db, admin, "whatsapp_number_removed", None, {"phone_number_id": n["phone_number_id"]})
    db.commit()
    return {"ok": True}


@router.get("/deliveries")
def deliveries(status: Optional[Literal["accepted", "sent", "delivered", "read", "failed"]] = None,
               studio_id: Optional[UUID] = None, limit: int = Query(default=100, ge=1, le=300),
               admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT d.id, d.kind, d.template, d.phone_tail, d.is_test, d.status, d.error_text, d.created_at, d.delivered_at,
               d.read_at, d.failed_at, s.name AS studio_name
        FROM whatsapp_deliveries d LEFT JOIN studios s ON s.id = d.studio_id
        WHERE d.number_id IS NOT NULL AND (CAST(:st AS text) IS NULL OR d.status = :st)
          AND (CAST(:sid AS uuid) IS NULL OR d.studio_id = CAST(:sid AS uuid))
        ORDER BY d.created_at DESC LIMIT :n"""), {"st": status, "sid": str(studio_id) if studio_id else None, "n": limit}).mappings()
    week = db.execute(text("""
        SELECT status, COUNT(*) FROM whatsapp_deliveries WHERE number_id IS NOT NULL AND NOT is_test
        AND created_at > NOW() - INTERVAL '7 days' GROUP BY status""")).all()
    label = lambda r: wt.label(r["kind"]) if r["template"] == "own" else wt.TEMPLATES[r["template"]].label if r["template"] in wt.TEMPLATES else wt.label(r["kind"] or "other")
    return {"week": {s: c for s, c in week}, "rows": [{**dict(r), "id": str(r["id"]), "label": label(r)} for r in rows]}


class OptionsIn(BaseModel):
    by_email: Optional[list[str]] = Field(default=None, max_length=100)
    platform_serves: Optional[bool] = None


@router.put("/options")
def options(payload: OptionsIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    if payload.by_email is not None:
        center.set_cfg(db, "by_email", json.dumps(sorted(set(payload.by_email))))
    if payload.platform_serves is not None:
        if not payload.platform_serves and center.green_off(db):
            raise HTTPException(status_code=409, detail="Green API כבוי, ועסקים בלי מספר משלהם יישארו בלי WhatsApp.")
        center.set_cfg(db, "platform_serves", "1" if payload.platform_serves else None)
    _audit(db, admin, "whatsapp_options", None, payload.model_dump(exclude_none=True))
    db.commit()
    return {"ok": True}


class GreenIn(BaseModel):
    off: bool


@router.put("/green")
def green(payload: GreenIn, admin: User = Depends(require_superadmin), db: Session = Depends(get_db)):
    """Green API's details stay saved, so turning it back on is immediate."""
    if payload.off:
        missing = [c["label"] for c in center.readiness(db) if not c["ok"]]
        if missing:
            raise HTTPException(status_code=409, detail="עוד אי אפשר לכבות את Green API. חסר: " + ", ".join(missing))
    center.set_cfg(db, "green_off", "1" if payload.off else None)
    _audit(db, admin, "whatsapp_green_off" if payload.off else "whatsapp_green_on")
    db.commit()
    return {"green_off": payload.off}
