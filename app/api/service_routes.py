"""Service catalog CRUD — per-studio service management."""
from __future__ import annotations
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import require_studio_ctx, AuthContext
from app.db.deps import get_db
from app.models.service import Service, ServiceStaff

router = APIRouter(prefix="/services", tags=["Services"])

# a service's icon (web/src/lib/serviceIcons): its mode, and the stable name of an icon the owner picked
IconMode = Literal["auto", "custom", "none"]
ICON_KEY = r"^[a-z0-9][a-z0-9-]{0,47}$"


# ── Schemas ───────────────────────────────────────────────────────────────────

class ServiceCreate(BaseModel):
    name: str = Field(..., max_length=128)
    description: Optional[str] = None
    duration_minutes: int = Field(60, ge=5, le=480)
    duration_varies: bool = False
    price_cents: int = Field(0, ge=0)
    color: str = Field("#7c3aed", max_length=16)
    category: Optional[str] = Field(None, max_length=64)
    is_active: bool = True
    requires_consultation: bool = False
    is_bookable_online: bool = False
    sort_order: int = 0
    requires_deposit: bool = False
    deposit_amount_cents: int = Field(0, ge=0)
    send_aftercare: bool = False
    aftercare_message: Optional[str] = Field(None, max_length=4000)
    staff_ids: list[str] = []
    icon_mode: IconMode = "auto"
    icon_key: Optional[str] = Field(None, pattern=ICON_KEY)


class ServiceUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=128)
    description: Optional[str] = None
    duration_minutes: Optional[int] = Field(None, ge=5, le=480)
    duration_varies: Optional[bool] = None
    price_cents: Optional[int] = Field(None, ge=0)
    color: Optional[str] = Field(None, max_length=16)
    category: Optional[str] = Field(None, max_length=64)
    is_active: Optional[bool] = None
    requires_consultation: Optional[bool] = None
    is_bookable_online: Optional[bool] = None
    sort_order: Optional[int] = None
    requires_deposit: Optional[bool] = None
    deposit_amount_cents: Optional[int] = Field(None, ge=0)
    send_aftercare: Optional[bool] = None
    aftercare_message: Optional[str] = Field(None, max_length=4000)
    staff_ids: Optional[list[str]] = None
    icon_mode: Optional[IconMode] = None
    icon_key: Optional[str] = Field(None, pattern=ICON_KEY)


class ServiceResponse(BaseModel):
    id: str
    studio_id: str
    name: str
    description: Optional[str]
    duration_minutes: int
    duration_varies: bool = False
    price_cents: int
    price_ils: float
    color: str
    category: Optional[str]
    is_active: bool
    requires_consultation: bool
    is_bookable_online: bool
    sort_order: int
    requires_deposit: bool
    deposit_amount_cents: int
    deposit_amount_ils: float
    send_aftercare: bool
    aftercare_message: Optional[str]
    staff_ids: list[str]
    icon_mode: str = "auto"
    icon_key: Optional[str] = None

    model_config = {"from_attributes": True}


def _icon(mode: str, key: Optional[str]) -> tuple[str, Optional[str]]:
    """A service's icon as kept: custom needs the icon picked; auto and none keep no key (auto is worked out from the
    name every time it's shown — a rename changes it; a pick or a "none" is never overwritten)."""
    if mode == "custom":
        if not key:
            raise HTTPException(status_code=422, detail="נבחר אייקון ידני בלי אייקון")
        return mode, key
    return mode, None


def _to_response(s: Service) -> dict:
    return {
        "id": str(s.id),
        "studio_id": str(s.studio_id),
        "name": s.name,
        "description": s.description,
        "duration_minutes": s.duration_minutes,
        "duration_varies": bool(s.duration_varies),
        "price_cents": s.price_cents,
        "price_ils": s.price_cents / 100,
        "color": s.color,
        "category": s.category,
        "is_active": s.is_active,
        "requires_consultation": s.requires_consultation,
        "is_bookable_online": s.is_bookable_online,
        "sort_order": s.sort_order,
        "requires_deposit": s.requires_deposit,
        "deposit_amount_cents": s.deposit_amount_cents,
        "deposit_amount_ils": s.deposit_amount_cents / 100,
        "send_aftercare": s.send_aftercare,
        "aftercare_message": s.aftercare_message,
        "staff_ids": [str(ss.user_id) for ss in s.staff],
        "icon_mode": s.icon_mode or "auto",
        "icon_key": s.icon_key,
    }


def _own_text(text: Optional[str]) -> Optional[str]:
    """A service's own care instructions — blank means none (the business's text goes)."""
    return (text or "").strip() or None


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("", response_model=list[ServiceResponse])
def list_services(
    active_only: bool = True,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    q = select(Service).where(Service.studio_id == ctx.studio_id)
    if active_only:
        q = q.where(Service.is_active == True)  # noqa
    q = q.order_by(Service.sort_order, Service.name)
    return [_to_response(s) for s in db.scalars(q).all()]


@router.get("/aftercare-templates")
def aftercare_templates(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Ready care instructions (piercing, tattoo) to load into a service's own text — in the business's language."""
    from app.core.i18n import studio_locale
    from app.data.business_types import AFTERCARE_TEMPLATES
    from app.services.client_language import speak
    lang = studio_locale(db, ctx.studio_id)
    return [{"key": t["key"], "label": t["label"], "text": speak(t["text"], lang)} for t in AFTERCARE_TEMPLATES]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_service(
    payload: ServiceCreate,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    svc = Service(
        studio_id=ctx.studio_id,
        name=payload.name,
        description=payload.description,
        duration_minutes=payload.duration_minutes,
        duration_varies=payload.duration_varies,
        price_cents=payload.price_cents,
        color=payload.color,
        category=payload.category,
        is_active=payload.is_active,
        requires_consultation=payload.requires_consultation,
        is_bookable_online=payload.is_bookable_online,
        sort_order=payload.sort_order,
        requires_deposit=payload.requires_deposit,
        deposit_amount_cents=payload.deposit_amount_cents,
        send_aftercare=payload.send_aftercare,
        aftercare_message=_own_text(payload.aftercare_message),
    )
    svc.icon_mode, svc.icon_key = _icon(payload.icon_mode, payload.icon_key)
    db.add(svc)
    db.flush()
    for uid in payload.staff_ids:
        db.add(ServiceStaff(service_id=svc.id, user_id=uuid.UUID(uid)))
    db.commit()
    db.refresh(svc)
    return _to_response(svc)


@router.put("/{service_id}")
def update_service(
    service_id: uuid.UUID,
    payload: ServiceUpdate,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    svc = db.scalar(select(Service).where(
        Service.id == service_id, Service.studio_id == ctx.studio_id
    ))
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")
    sent = payload.model_dump(exclude_unset=True, exclude={"staff_ids"})
    if "icon_mode" in sent or "icon_key" in sent:   # the two together — one without the other keeps the saved one
        mode = sent.pop("icon_mode", None) or svc.icon_mode or "auto"
        key = sent.pop("icon_key") if "icon_key" in sent else svc.icon_key
        svc.icon_mode, svc.icon_key = _icon(mode, key)
    for field, val in sent.items():
        setattr(svc, field, _own_text(val) if field == "aftercare_message" else val)
    if payload.staff_ids is not None:
        db.query(ServiceStaff).filter_by(service_id=service_id).delete()
        for uid in payload.staff_ids:
            db.add(ServiceStaff(service_id=svc.id, user_id=uuid.UUID(uid)))
    db.commit()
    db.refresh(svc)
    return _to_response(svc)


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(
    service_id: uuid.UUID,
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    svc = db.scalar(select(Service).where(
        Service.id == service_id, Service.studio_id == ctx.studio_id
    ))
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")
    db.delete(svc)
    db.commit()


@router.post("/seed-from-template")
def seed_from_business_type_template(
    ctx: AuthContext = Depends(require_studio_ctx),
    db: Session = Depends(get_db),
):
    """Populate services from the studio's business_type template."""
    from app.models.studio import Studio
    from app.models.module import BusinessTypeTemplate
    studio = db.get(Studio, ctx.studio_id)
    if not studio:
        raise HTTPException(status_code=404, detail="Studio not found")
    tmpl = db.get(BusinessTypeTemplate, studio.business_type or "other")
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    created = []
    for i, svc_data in enumerate(tmpl.default_services or []):
        svc = Service(
            studio_id=ctx.studio_id,
            name=svc_data.get("name", "שירות"),
            duration_minutes=svc_data.get("duration_minutes", 60),
            price_cents=int(svc_data.get("price", 0) * 100),
            color=svc_data.get("color", "#7c3aed"),
            sort_order=i,
        )
        db.add(svc)
        created.append(svc.name)
    db.commit()
    return {"created": created}
