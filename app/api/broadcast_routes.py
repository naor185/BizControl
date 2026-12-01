from __future__ import annotations
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, require_studio_ctx
from app.models.broadcast import Broadcast

router = APIRouter(prefix="/broadcasts", tags=["broadcasts"])

ALLOWED_MEDIA_TYPES = {
    "image/jpeg", "image/png", "image/webp", "image/gif",
    "video/mp4", "video/quicktime", "video/x-msvideo", "video/3gpp", "video/webm",
}
_UPLOAD_DIR = "uploads/broadcasts"


class BroadcastCreate(BaseModel):
    title: str
    body: str
    audience: str = "all"   # all | club | non_club | lapsed (no appointment 60 days — services/marketing)
    scheduled_at: datetime
    media_url: Optional[str] = None


@router.get("")
def list_broadcasts(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Broadcast)
        .where(Broadcast.studio_id == ctx.studio_id)
        .order_by(Broadcast.scheduled_at.desc())
        .limit(100)
    ).all()
    from app.services.viki_learning import result
    now = datetime.now(timezone.utc)
    out = []
    for b in rows:
        o = _out(b)
        if b.status == "sent" and b.scheduled_at and now - b.scheduled_at < timedelta(days=60):
            o["result"] = result(db, b, now)            # how many booked after it (services/viki_learning.py)
        out.append(o)
    return out


@router.post("/upload-media")
def upload_broadcast_media(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """Cloudinary first (permanent, reliably fetchable by Green API), local
    disk only as a fallback. Railway's local disk is ephemeral — it's wiped
    on every deploy, so a broadcast saved locally and sent even a few
    deploys later would point Green API at a 404 and silently never
    deliver the media (this exact pattern already bit receipts/logos/
    vouchers earlier — same fix applies here)."""
    if file.content_type not in ALLOWED_MEDIA_TYPES:
        raise HTTPException(400, "סוג קובץ לא נתמך. מותרים: תמונות ווידאו בלבד")
    raw_ext = (file.filename or "file").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "jpg"
    # Whitelist only — the client-supplied filename must never reach a
    # filesystem path unsanitized (path traversal via a crafted extension).
    ext = raw_ext if re.fullmatch(r"[a-z0-9]{1,5}", raw_ext) else "jpg"
    file_bytes = file.file.read()

    try:
        from app.api.upload_routes import _cloudinary_upload
        public_id = f"broadcast_{uuid4().hex[:10]}"
        cloud_url = _cloudinary_upload(file_bytes, folder=f"broadcasts/{ctx.studio_id}", public_id=public_id, db=db)
        if cloud_url:
            return {"url": cloud_url, "filename": public_id, "local_path": None}
    except Exception:
        pass

    os.makedirs(_UPLOAD_DIR, exist_ok=True)
    filename = f"broadcast_{ctx.studio_id}_{uuid4().hex[:10]}.{ext}"
    dest = os.path.join(_UPLOAD_DIR, filename)
    with open(dest, "wb") as buf:
        buf.write(file_bytes)
    backend_url = (
        os.getenv("API_BASE_URL") or
        (f"https://{os.getenv('RAILWAY_PUBLIC_DOMAIN')}" if os.getenv("RAILWAY_PUBLIC_DOMAIN") else "") or
        ""
    ).rstrip("/")
    local_path = dest  # e.g. uploads/broadcasts/filename.jpg
    url = f"{backend_url}/uploads/broadcasts/{filename}" if backend_url else f"/uploads/broadcasts/{filename}"
    return {"url": url, "filename": filename, "local_path": local_path}


@router.post("", status_code=201)
def create_broadcast(
    payload: BroadcastCreate,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    if payload.audience not in ("all", "club", "non_club", "lapsed"):
        raise HTTPException(400, "audience חייב להיות all / club / non_club / lapsed")

    # The same query the scheduler sends to (main.tick_broadcasts): only clients who may receive marketing.
    from app.services.marketing import broadcast_recipients_query
    count = len(db.scalars(broadcast_recipients_query(ctx.studio_id, payload.audience)).all())

    # The plan's month (app/services/message_quota.py): עסק קטן sends 10 broadcasts, and a broadcast is one
    # WhatsApp per recipient — it goes out only when there are messages left for all of them.
    from app.services import message_quota
    if message_quota.broadcasts_left(db, ctx.studio_id) == 0:
        raise HTTPException(400, "נשלחו כל התפוצות של החודש במסלול. אפשר לשלוח שוב בחודש הבא.")
    left = message_quota.balance(db, ctx.studio_id)["remaining"]
    if left is not None and count > left:
        raise HTTPException(400, f"התפוצה היא ל-{count} לקוחות, ונשארו במסלול {left} הודעות WhatsApp החודש.")

    b = Broadcast(
        studio_id=ctx.studio_id,
        created_by=ctx.user_id,
        title=payload.title.strip(),
        body=payload.body.strip(),
        audience=payload.audience,
        scheduled_at=payload.scheduled_at,
        status="scheduled",
        recipient_count=count,
        media_url=payload.media_url or None,
    )
    db.add(b)
    message_quota.count_broadcast(db, ctx.studio_id)
    db.commit()
    db.refresh(b)
    return _out(b)


@router.delete("/{broadcast_id}", status_code=204)
def cancel_broadcast(
    broadcast_id: UUID,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    b = db.scalar(
        select(Broadcast).where(
            Broadcast.id == broadcast_id,
            Broadcast.studio_id == ctx.studio_id,
        )
    )
    if not b:
        raise HTTPException(404, "תפוצה לא נמצאה")
    if b.status != "scheduled":
        raise HTTPException(400, "ניתן לבטל רק תפוצות שעדיין לא נשלחו")
    b.status = "canceled"
    from app.services import message_quota
    message_quota.count_broadcast(db, ctx.studio_id, b.created_at, by=-1)     # it never went out
    db.commit()
    return None


class BroadcastTestIn(BaseModel):
    body: str
    phone: str
    media_url: Optional[str] = None


@router.post("/test")
def send_test(
    payload: BroadcastTestIn,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """שלח הודעת טסט למספר טלפון ספציפי לפני שמפעילים תפוצה."""
    from app.models.studio_settings import StudioSettings
    from app.services.message_worker import send_whatsapp_message

    if not payload.phone.strip():
        raise HTTPException(400, "יש להזין מספר טלפון")
    if not payload.body.strip():
        raise HTTPException(400, "יש להזין תוכן הודעה")

    preview_body = payload.body.strip()

    client = None
    if "{client_name}" in preview_body or "{optout_link}" in preview_body or "{points_balance}" in preview_body:
        # If the test number belongs to a real client, use their real name/
        # link so the test is a true end-to-end check of what recipients see.
        from app.models.client import Client
        client = db.scalar(
            select(Client).where(Client.studio_id == ctx.studio_id, Client.phone == payload.phone.strip())
        )

    from app.services.marketing import fill_broadcast
    preview_body = fill_broadcast(preview_body, client)              # {client_name}, {points_balance}

    if "{optout_link}" in preview_body:
        if client:
            from app.services.marketing import unsubscribe_link
            real_link = unsubscribe_link(db, ctx.studio_id, client.id)
            preview_body = preview_body.replace("{optout_link}", f"להסרה מרשימת התפוצה: {real_link}")
        else:
            preview_body = preview_body.replace(
                "{optout_link}",
                "להסרה מרשימת התפוצה: [קישור הסרה אישי יופיע כאן — הוסף/י את המספר הזה כלקוח כדי לראות קישור אמיתי בבדיקה]",
            )

    settings = db.get(StudioSettings, ctx.studio_id)
    try:
        send_whatsapp_message(
            payload.phone.strip(),
            preview_body,
            settings,
            db,
            media_url=payload.media_url or None,
        )
    except ValueError as e:
        raise HTTPException(503, str(e))
    except Exception as e:
        raise HTTPException(502, f"שגיאה בשליחה: {e}")

    return {"ok": True, "sent_to": payload.phone.strip()}


# ── the business's saved broadcast texts (owner, 2026-12-01: "have it ready in the system") ──
# studio_settings.broadcast_templates — a JSON list of {id, name, body}; {client_name} and {points_balance} are filled
# per client when it is sent, a coupon code written in it is offered to them at the till (services/coupons).

MAX_TEMPLATES = 30


class TemplateIn(BaseModel):
    id: Optional[str] = Field(None, max_length=40)
    name: str = Field(min_length=1, max_length=80)
    body: str = Field(min_length=1, max_length=4000)


def _templates(db: Session, studio_id) -> tuple[list[dict], object]:
    import json
    from app.models.studio_settings import StudioSettings
    settings = db.get(StudioSettings, studio_id)
    try:
        saved = json.loads(settings.broadcast_templates or "[]") if settings else []
    except (TypeError, ValueError):
        saved = []
    return [t for t in saved if isinstance(t, dict) and t.get("id") and t.get("body")], settings


@router.get("/templates")
def list_templates(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    return {"templates": _templates(db, ctx.studio_id)[0]}


@router.post("/templates")
def save_template(payload: TemplateIn, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """A new text (no id) or a saved one changed (its id)."""
    import json
    saved, settings = _templates(db, ctx.studio_id)
    if settings is None:
        raise HTTPException(404, "הגדרות העסק לא נמצאו")
    item = {"id": payload.id or uuid4().hex[:12], "name": payload.name.strip(), "body": payload.body.strip()}
    if any(t["id"] == item["id"] for t in saved):
        saved = [item if t["id"] == item["id"] else t for t in saved]
    elif len(saved) >= MAX_TEMPLATES:
        raise HTTPException(400, f"אפשר לשמור עד {MAX_TEMPLATES} תבניות — מחקו אחת קודם")
    else:
        saved = [item, *saved]
    settings.broadcast_templates = json.dumps(saved, ensure_ascii=False)
    db.commit()
    return {"templates": saved, "saved": item}


@router.delete("/templates/{template_id}")
def delete_template(template_id: str, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    import json
    saved, settings = _templates(db, ctx.studio_id)
    left = [t for t in saved if t["id"] != template_id]
    if settings is not None and len(left) != len(saved):
        settings.broadcast_templates = json.dumps(left, ensure_ascii=False)
        db.commit()
    return {"templates": left}


def _out(b: Broadcast) -> dict:
    return {
        "id": str(b.id),
        "title": b.title,
        "body": b.body,
        "audience": b.audience,
        "scheduled_at": b.scheduled_at.isoformat() if b.scheduled_at else None,
        "status": b.status,
        "recipient_count": b.recipient_count or 0,
        "sent_count": b.sent_count or 0,
        "media_url": b.media_url,
        "created_at": b.created_at.isoformat() if b.created_at else None,
    }
