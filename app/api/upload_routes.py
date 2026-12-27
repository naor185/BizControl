import ipaddress
import os
import shutil
import socket
import urllib.request
import urllib.error
from urllib.parse import urlparse
from uuid import uuid4
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.utils.logger import get_logger

log = get_logger(__name__)


def _assert_public_url(url: str) -> None:
    """Reject URLs that resolve to loopback/private/link-local/reserved addresses (SSRF guard)."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="קישור לא תקין")
    try:
        addrs = {info[4][0] for info in socket.getaddrinfo(parsed.hostname, None)}
    except socket.gaierror:
        raise HTTPException(status_code=400, detail="לא ניתן לפענח את הכתובת")
    for addr in addrs:
        ip = ipaddress.ip_address(addr)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise HTTPException(status_code=400, detail="קישור לא תקין")

def _cloudinary_upload(file_bytes: bytes, folder: str, public_id: str, db=None) -> str | None:
    """Upload to Cloudinary if configured. Returns secure URL or None."""
    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    if not cloud_name:
        return None
    try:
        import cloudinary
        import cloudinary.uploader
        cloudinary.config(
            cloud_name=cloud_name,
            api_key=os.getenv("CLOUDINARY_API_KEY", ""),
            api_secret=os.getenv("CLOUDINARY_API_SECRET", ""),
        )
        import io
        result = cloudinary.uploader.upload(
            io.BytesIO(file_bytes),
            folder=folder,
            public_id=public_id,
            overwrite=True,
            resource_type="image",
        )
        return result["secure_url"]
    except Exception as e:
        import logging
        logging.getLogger(__name__).error("Cloudinary upload failed: %s", e)
        if db is not None:
            from app.services.integration_alerts import alert_integration_failure
            # force=True: ANY failure here means silent fallback to Railway's
            # ephemeral local disk — the file is at risk of being lost on the
            # next deploy regardless of why Cloudinary itself failed.
            alert_integration_failure(db, "Cloudinary (העלאת תמונות)", str(e), force=True)
        return None

from app.core.database import get_db
from app.core.deps import require_studio_ctx, AuthContext
from app.models.studio_settings import StudioSettings
from app.models.studio import Studio

router = APIRouter(prefix="/studio/upload", tags=["Uploads"])

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"}

_EXT_BY_CONTENT_TYPE = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
    "image/heic": "heic", "image/heif": "heif", "image/gif": "gif",
}


def _save_image_bytes(file_bytes: bytes, content_type: str, prefix: str, studio_id) -> str:
    # Extension is derived from the verified content-type, never from the
    # user-supplied filename — a filename like "x.html" with a spoofed
    # image/* content-type must never be saved with a .html extension,
    # since /uploads/ serves saved files statically and .html would execute.
    ext = _EXT_BY_CONTENT_TYPE.get(content_type, "jpg")
    filename = f"{prefix}_{studio_id}_{uuid4().hex[:10]}.{ext}"
    path = os.path.join(UPLOAD_DIR, filename)
    with open(path, "wb") as f:
        f.write(file_bytes)
    return filename


def _save_image(file: UploadFile, prefix: str, studio_id) -> str:
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Only image files are allowed")
    ext = _EXT_BY_CONTENT_TYPE.get(file.content_type, "jpg")
    filename = f"{prefix}_{studio_id}_{uuid4().hex[:10]}.{ext}"
    path = os.path.join(UPLOAD_DIR, filename)
    with open(path, "wb") as buf:
        shutil.copyfileobj(file.file, buf)
    return filename


def _read_studio_image(file: UploadFile, ctx: AuthContext, db: Session) -> bytes:
    from app.models.studio import Studio
    studio = db.get(Studio, ctx.studio_id)
    if studio and studio.subscription_plan == "listing_free":
        limit = 8 * 1024 * 1024
        content = file.file.read(limit + 1)
        if len(content) > limit:
            raise HTTPException(413, "ניתן להעלות תמונה עד 8MB")
        return content
    return file.file.read()


# ── Logo ──────────────────────────────────────────────────────────────────────

@router.post("/logo")
def upload_logo(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Only image files are allowed")
    file_bytes = _read_studio_image(file, ctx, db)
    cloud_url = _cloudinary_upload(file_bytes, f"bizfind/{ctx.studio_id}", "logo", db=db)
    if cloud_url:
        from app.models.studio import Studio
        studio = db.get(Studio, ctx.studio_id)
        if studio:
            studio.logo_url = cloud_url
        settings.logo_filename = cloud_url
        db.commit()
        return {"filename": cloud_url, "url": cloud_url}
    filename = _save_image_bytes(file_bytes, file.content_type, "logo", ctx.studio_id)
    settings.logo_filename = filename
    backend_url = os.getenv("API_BASE_URL", "")
    local_url = f"{backend_url}/uploads/{filename}" if backend_url else f"/uploads/{filename}"
    db.commit()
    return {"filename": filename, "url": local_url}


@router.delete("/logo")
def remove_logo(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    # DEPRECATED (2026-08-03): no known frontend caller as of the BizFind/
    # BizControl unification audit (automation.tsx's "remove logo" button
    # only clears local state, persisted via PATCH /studio/automation).
    # Logging real usage before considering removal — see
    # project_bizfind_bizcontrol_unification memory.
    log.warning("[deprecated-endpoint] DELETE /studio/upload/logo called by studio %s", ctx.studio_id)
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    studio = db.get(Studio, ctx.studio_id)
    if studio:
        studio.logo_url = None
    db.commit()
    return {"ok": True}


@router.delete("/cover")
def remove_cover(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    # DEPRECATED (2026-08-03): no known frontend caller found — see remove_logo above.
    log.warning("[deprecated-endpoint] DELETE /studio/upload/cover called by studio %s", ctx.studio_id)
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    settings = db.get(StudioSettings, ctx.studio_id)
    if settings:
        settings.marketplace_cover_url = None
    db.commit()
    return {"ok": True}


@router.post("/image")
def upload_generic_image(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    # Was local-disk-only with no Cloudinary attempt (unlike every other
    # endpoint in this file) — on Railway that disk is ephemeral, so any
    # image saved through this endpoint (e.g. product photos) vanished on
    # the next deploy. Matches /logo's Cloudinary-first-then-fallback now.
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Only image files are allowed")
    file_bytes = file.file.read()
    cloud_url = _cloudinary_upload(file_bytes, f"bizfind/{ctx.studio_id}", uuid4().hex, db=db)
    if cloud_url:
        return {"filename": cloud_url, "url": cloud_url}
    filename = _save_image_bytes(file_bytes, file.content_type, "image", ctx.studio_id)
    backend_url = os.getenv("API_BASE_URL", "")
    url = f"{backend_url}/uploads/{filename}" if backend_url else f"/uploads/{filename}"
    return {"filename": filename, "url": url}


# ── Cover photo ───────────────────────────────────────────────────────────────

@router.post("/cover")
def upload_cover(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Only image files are allowed")
    file_bytes = _read_studio_image(file, ctx, db)
    cloud_url = _cloudinary_upload(file_bytes, f"bizfind/{ctx.studio_id}", "cover", db=db)
    if cloud_url:
        url = cloud_url
    else:
        filename = _save_image_bytes(file_bytes, file.content_type, "cover", ctx.studio_id)
        url = f"/uploads/{filename}"
    settings.marketplace_cover_url = url
    db.commit()
    return {"url": url, "cover_url": url}


# ── Gallery ───────────────────────────────────────────────────────────────────

@router.get("/gallery")
def list_gallery(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    rows = db.execute(
        text("SELECT id, url, caption, sort_order, created_at FROM studio_gallery WHERE studio_id=:sid ORDER BY sort_order, created_at"),
        {"sid": str(ctx.studio_id)}
    ).fetchall()
    return [{"id": str(r[0]), "url": r[1], "caption": r[2], "sort_order": r[3], "created_at": str(r[4])} for r in rows]


@router.post("/gallery")
def upload_gallery_photo(
    file: UploadFile = File(...),
    caption: Optional[str] = Form(None),
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    count = db.execute(
        text("SELECT COUNT(*) FROM studio_gallery WHERE studio_id=:sid"),
        {"sid": str(ctx.studio_id)}
    ).scalar() or 0
    if count >= 20:
        raise HTTPException(status_code=400, detail="מקסימום 20 תמונות בגלריה")
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Only image files are allowed")
    file_bytes = _read_studio_image(file, ctx, db)
    ext = _EXT_BY_CONTENT_TYPE.get(file.content_type, "jpg")
    photo_id = uuid4().hex
    cloud_url = _cloudinary_upload(file_bytes, f"bizfind/{ctx.studio_id}/gallery", photo_id, db=db)
    if cloud_url:
        url = cloud_url
    else:
        gallery_dir = os.path.join(UPLOAD_DIR, "gallery", str(ctx.studio_id))
        os.makedirs(gallery_dir, exist_ok=True)
        filename = f"{photo_id}.{ext}"
        path = os.path.join(gallery_dir, filename)
        with open(path, "wb") as buf:
            buf.write(file_bytes)
        url = f"/uploads/gallery/{ctx.studio_id}/{filename}"
    db.execute(
        text("INSERT INTO studio_gallery (studio_id, url, caption, sort_order) VALUES (:sid, :url, :caption, :sort)"),
        {"sid": str(ctx.studio_id), "url": url, "caption": caption, "sort": int(count)}
    )
    db.commit()
    row = db.execute(
        text("SELECT id, url, caption, sort_order FROM studio_gallery WHERE studio_id=:sid AND url=:url"),
        {"sid": str(ctx.studio_id), "url": url}
    ).fetchone()
    return {"id": str(row[0]), "url": row[1], "caption": row[2], "sort_order": row[3]}


# ── Import gallery photo from URL ─────────────────────────────────────────────

class GalleryFromUrlIn(BaseModel):
    url: str
    caption: Optional[str] = None


@router.post("/gallery-from-url")
def import_gallery_from_url(
    payload: GalleryFromUrlIn,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    """Download an image from a public URL and add it to the studio gallery.

    DEPRECATED (2026-08-03): no known frontend caller as of the BizFind/
    BizControl unification audit (this was the old BizFind studio/dashboard's
    "import from Instagram" feature, which was replaced by a redirect stub).
    Logging real usage before considering removal.
    """
    log.warning("[deprecated-endpoint] POST /studio/upload/gallery-from-url called by studio %s", ctx.studio_id)
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    count = db.execute(
        text("SELECT COUNT(*) FROM studio_gallery WHERE studio_id=:sid"),
        {"sid": str(ctx.studio_id)}
    ).scalar() or 0
    if count >= 20:
        raise HTTPException(status_code=400, detail="מקסימום 20 תמונות בגלריה")

    url = payload.url.strip()
    _assert_public_url(url)

    gallery_dir = os.path.join(UPLOAD_DIR, "gallery", str(ctx.studio_id))
    os.makedirs(gallery_dir, exist_ok=True)

    # Detect extension from URL or default to jpg
    url_path = url.split("?")[0].rstrip("/")
    ext = url_path.rsplit(".", 1)[-1].lower() if "." in url_path.rsplit("/", 1)[-1] else "jpg"
    if ext not in ("jpg", "jpeg", "png", "webp", "gif"):
        ext = "jpg"

    filename = f"{uuid4().hex}.{ext}"
    dest = os.path.join(gallery_dir, filename)

    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            content_type = resp.headers.get("Content-Type", "")
            if "image" not in content_type and "octet-stream" not in content_type:
                raise HTTPException(status_code=400, detail="הקישור לא מצביע על תמונה")
            with open(dest, "wb") as f:
                f.write(resp.read(10 * 1024 * 1024))  # max 10MB
    except urllib.error.URLError as e:
        raise HTTPException(status_code=400, detail=f"לא ניתן להוריד את התמונה: {e}")

    saved_url = f"/uploads/gallery/{ctx.studio_id}/{filename}"
    db.execute(
        text("INSERT INTO studio_gallery (studio_id, url, caption, sort_order) VALUES (:sid, :url, :caption, :sort)"),
        {"sid": str(ctx.studio_id), "url": saved_url, "caption": payload.caption, "sort": int(count)}
    )
    db.commit()
    row = db.execute(
        text("SELECT id, url, caption, sort_order FROM studio_gallery WHERE studio_id=:sid AND url=:url"),
        {"sid": str(ctx.studio_id), "url": saved_url}
    ).fetchone()
    return {"id": str(row[0]), "url": row[1], "caption": row[2], "sort_order": row[3]}


@router.delete("/gallery/{photo_id}")
def delete_gallery_photo(
    photo_id: str,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    row = db.execute(
        text("SELECT url FROM studio_gallery WHERE id=:pid AND studio_id=:sid"),
        {"pid": photo_id, "sid": str(ctx.studio_id)}
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Photo not found")
    url = row[0]
    # Only delete local files — never touch remote URLs or paths outside /uploads/
    if url and not url.startswith("http"):
        file_path = os.path.normpath(url.lstrip("/"))
        uploads_root = os.path.normpath(UPLOAD_DIR)
        safe_path = os.path.join(uploads_root, os.path.basename(file_path))
        if os.path.abspath(file_path).startswith(os.path.abspath(uploads_root)):
            if os.path.exists(file_path):
                os.remove(file_path)
    db.execute(text("DELETE FROM studio_gallery WHERE id=:pid"), {"pid": photo_id})
    db.commit()
    return {"ok": True}


# ── Business type (for studio owner) ─────────────────────────────────────────

@router.get("/business-type-options")
def get_business_type_options(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    from app.services.business_types import list_business_types
    studio = db.get(Studio, ctx.studio_id)
    return {
        "current": studio.business_type if studio else "other",
        "options": [{"value": t["key"], "label": t["label"], "icon": t["icon"]} for t in list_business_types(db)],
    }


def _terms_out(db: Session, studio_id) -> dict:
    from app.data.business_types import GENERIC_TERMS, TERM_LABELS
    from app.models.module import BusinessTypeTemplate
    from app.models.studio_settings import StudioSettings
    from app.services.business_types import studio_terms
    studio = db.get(Studio, studio_id)
    t = db.get(BusinessTypeTemplate, studio.business_type) if studio else None
    field = {**GENERIC_TERMS, **{k: v for k, v in ((t.terms if t else None) or {}).items() if k in TERM_LABELS}}
    settings = db.get(StudioSettings, studio_id)
    samples = [s.get("name") for s in ((t.default_services if t else None) or []) if s.get("price")]
    return {
        "terms": studio_terms(db, studio_id),                    # what the business uses
        "field": field,                                          # its field's words
        "own": dict((settings.business_terms if settings else None) or {}),   # what the owner changed
        "labels": TERM_LABELS,
        "example_service": samples[0] if samples else None,     # for "לדוגמה: …" hints, from the field's sample services
        # the services' icons (web/src/lib/serviceIcons): the field helps pick them, and the business may hide them
        "business_type": studio.business_type if studio else "other",
        "show_service_icons": bool(settings.show_service_icons) if settings else True,
    }


@router.get("/terms")
def get_business_terms(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """The words this business uses — its field's, with the owner's own changes."""
    return _terms_out(db, ctx.studio_id)


@router.patch("/terms")
def set_business_terms(payload: dict, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """The owner's own words. An empty word, or one equal to the field's, goes back to the field's word."""
    if ctx.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Forbidden")
    from app.data.business_types import TERM_LABELS
    from app.models.studio_settings import StudioSettings
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Studio settings not found")
    field = _terms_out(db, ctx.studio_id)["field"]
    own = dict(settings.business_terms or {})
    for key, value in (payload.get("own") or {}).items():
        if key not in TERM_LABELS:
            raise HTTPException(status_code=400, detail=f"מילה לא מוכרת: {key}")
        value = (value or "").strip()
        if len(value) > 30:
            raise HTTPException(status_code=400, detail="מילה ארוכה מדי (עד 30 תווים)")
        if not value or value == field.get(key):
            own.pop(key, None)
        else:
            own[key] = value
    settings.business_terms = own
    db.commit()
    return _terms_out(db, ctx.studio_id)


@router.patch("/business-type")
def set_business_type(
    payload: dict,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db)
):
    if ctx.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Forbidden")
    from app.services.business_types import resolve_business_type
    try:
        bt = resolve_business_type(db, payload.get("business_type"), strict=True)   # only a type from the list
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    studio = db.get(Studio, ctx.studio_id)
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    studio.business_type = bt              # the new field's own modules (classes for a gym) follow from it — features._own_enabled
    db.commit()
    return {"business_type": bt}
