from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
import os
import json
from google import genai
from dotenv import load_dotenv

load_dotenv()

from app.core.database import get_db
from app.core.deps import require_studio_ctx, AuthContext
from app.models.studio_settings import StudioSettings
from app.schemas.automation import AutomationSettingsOut, AutomationSettingsUpdate

router = APIRouter(prefix="/studio/automation", tags=["Automation"])

def _settings_to_out(settings, studio, db) -> AutomationSettingsOut:
    from app.services.business_types import message_default
    out = AutomationSettingsOut.model_validate(settings)
    out.studio_slug = studio.slug if studio else None
    out.studio_name = studio.name if studio else None
    if not out.aftercare_message:
        # the default of the business's own field — tattoo care only for a tattoo studio (was: for everyone)
        out.aftercare_message = message_default(db, settings.studio_id, "aftercare")
    return out

@router.get("", response_model=AutomationSettingsOut)
def get_settings(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.models.studio import Studio
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        # Auto-create missing settings row (happens for superadmin / platform studio)
        settings = StudioSettings(studio_id=ctx.studio_id)
        db.add(settings)
        db.commit()
        db.refresh(settings)
    studio = db.get(Studio, ctx.studio_id)
    out = _settings_to_out(settings, studio, db)
    from app.core.permissions import WORKERS
    if ctx.role in WORKERS:
        # a worker's calendar reads these settings — not the business's keys or its bank details (they were open to
        # any worker: the WhatsApp key, the Google refresh token, the e-mail key, the bank account)
        for secret in ("resend_api_key", "whatsapp_api_key", "whatsapp_instance_id",
                       "google_calendar_client_id", "google_calendar_client_secret", "google_calendar_refresh_token",
                       "bank_name", "bank_branch", "bank_account"):
            if hasattr(out, secret):
                setattr(out, secret, None)
    return out

@router.patch("", response_model=AutomationSettingsOut)
def patch_settings(payload: AutomationSettingsUpdate, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.core.permissions import may_do
    if not may_do(db, ctx.studio_id, ctx.role, "settings"):     # the owner, or a manager the owner allowed
        raise HTTPException(status_code=403, detail="שינוי הגדרות העסק — בעל העסק לא אפשר את זה")

    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")

    data = payload.model_dump(exclude_unset=True)
    # The club page always renders classic; retain legacy stored selections for rollback.
    data.pop("landing_page_active_template", None)
    # Email sending is centralized (app/services/email_center.py) — studios can no
    # longer configure their own Resend credentials, even via a direct API call.
    data.pop("resend_api_key", None)
    data.pop("resend_from_email", None)
    # The screen shows the field's default aftercare text when the owner has none, and an old screen (still
    # open in a browser) sends texts it filled in by itself; saved back unchanged, none of them becomes the
    # owner's own text — the field stays empty and the system's own message goes out (that is how a clinic
    # ended up with tattoo instructions, and businesses with a confirmation without the staff or the
    # cancellation policy).
    from app.data.business_types import LEGACY_SAVED_ONLY_IF_UNCHANGED
    for field, screen_texts in LEGACY_SAVED_ONLY_IF_UNCHANGED.items():
        if field not in data:
            continue
        not_owners = {t.strip() for t in screen_texts}
        if field == "aftercare_message":
            from app.services.business_types import message_default
            not_owners.add(message_default(db, ctx.studio_id, "aftercare").strip())
        submitted = (data[field] or "").strip()
        if not submitted or submitted in not_owners:
            data[field] = None
    # a birthday discount is at least 1% — turning the benefit off is its own switch (a cleared field isn't saved)
    if data.get("birthday_benefit_percent") == 0:
        data.pop("birthday_benefit_percent")
    if "messages_off" in data:      # the ids it knows, kept as a JSON list
        import json
        from app.services.service_switches import MESSAGE_IDS
        data["messages_off"] = json.dumps(sorted(set(data["messages_off"] or []) & MESSAGE_IDS))
    changed = [k for k, v in data.items() if (getattr(settings, k, None) or None) != (v or None)]
    for k, v in data.items():
        setattr(settings, k, v)

    db.commit()
    if changed:
        from app.services.activity_log import record, settings_words
        record(db, ctx, "settings", f"שינוי הגדרות: {settings_words(changed)}")
    db.refresh(settings)
    from app.models.studio import Studio
    studio = db.get(Studio, ctx.studio_id)
    return _settings_to_out(settings, studio, db)

class TriggerWelcomeIn(BaseModel):
    client_id: str

@router.post("/trigger-welcome")
def trigger_welcome(payload: TriggerWelcomeIn, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Manually trigger club welcome (points + WhatsApp) for an existing client."""
    import traceback
    from uuid import UUID
    from app.models.client import Client
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    try:
        client_uuid = UUID(payload.client_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid client_id")
    client = db.get(Client, client_uuid)
    if not client or client.studio_id != ctx.studio_id:
        raise HTTPException(status_code=404, detail="Client not found")
    try:
        from app.crud.client import _handle_new_club_member
        from app.models.studio_settings import StudioSettings
        settings = db.get(StudioSettings, ctx.studio_id)
        if not settings:
            raise HTTPException(status_code=400, detail="Studio settings not found")
        _handle_new_club_member(db, ctx.studio_id, client)
        db.commit()
        db.refresh(client)
        return {"ok": True, "points": int(client.loyalty_points or 0)}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"{type(e).__name__}: {e}\n{traceback.format_exc()}")


@router.post("/retroactive-welcome")
def retroactive_welcome(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Send welcome message + assign points to ALL active club members who have no sent welcome."""
    from sqlalchemy import select
    from app.models.client import Client
    from app.models.client_points_ledger import ClientPointsLedger
    from app.models.message_job import MessageJob
    from app.crud.client import _handle_new_club_member

    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")

    # Skip only clients whose welcome was actually SENT (status=sent)
    already_sent_subq = (
        select(MessageJob.client_id)
        .where(
            MessageJob.studio_id == ctx.studio_id,
            MessageJob.status == "sent",
            MessageJob.body.ilike("%ברוכים הבאים%"),
        )
    )

    # Skip clients who already have signup bonus points
    already_has_bonus_subq = (
        select(ClientPointsLedger.client_id)
        .where(
            ClientPointsLedger.studio_id == ctx.studio_id,
            ClientPointsLedger.reason == "Club signup bonus",
        )
    )

    # All active clients (club member or not) who have no sent welcome
    all_clients = db.scalars(
        select(Client).where(
            Client.studio_id == ctx.studio_id,
            Client.is_active.is_(True),
            Client.id.not_in(already_sent_subq),
            Client.id.not_in(already_has_bonus_subq),
        )
    ).all()

    # Make sure they're club members before sending
    for c in all_clients:
        if not c.is_club_member:
            c.is_club_member = True
    if all_clients:
        db.flush()

    processed = []
    failed = []
    for client in all_clients:
        try:
            _handle_new_club_member(db, ctx.studio_id, client)
            db.commit()
            processed.append({"id": str(client.id), "name": client.full_name})
        except Exception as e:
            db.rollback()
            failed.append({"client_id": str(client.id), "name": client.full_name, "error": str(e)})

    return {
        "processed": len(processed),
        "failed": len(failed),
        "clients": processed,
        "errors": failed,
    }


class TestWhatsappIn(BaseModel):
    phone: str

@router.post("/test-whatsapp")
def test_whatsapp(payload: TestWhatsappIn, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    from app.services.message_worker import send_whatsapp_message
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings or settings.whatsapp_provider != "green_api":
        raise HTTPException(status_code=400, detail="WhatsApp לא מוגדר — יש להגדיר ספק ופרטי חיבור")
    try:
        send_whatsapp_message(payload.phone, "✅ הודעת בדיקה ממערכת BizControl — החיבור תקין!", settings)
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class AIGenerateRequest(BaseModel):
    description: str

class AIGenerateResponse(BaseModel):
    theme_primary_color: str
    theme_secondary_color: str
    landing_page_title: str
    landing_page_description: str

@router.post("/ai-generate", response_model=AIGenerateResponse)
def generate_theme_with_ai(payload: AIGenerateRequest, ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")

    settings = db.get(StudioSettings, ctx.studio_id)
    if not settings:
        raise HTTPException(status_code=404, detail="Settings not found")

    from app.core.features import check_quota
    from app.models.studio import Studio
    studio = db.get(Studio, ctx.studio_id)
    plan = studio.subscription_plan if studio else "free"
    quota_result = check_quota(db, ctx.studio_id, plan, "ai_theme_generate")  # raises 429 on block

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY is not set in backend")

    try:
        client = genai.Client(api_key=api_key)
        
        prompt = f"""
        You are an expert web designer and copywriter for luxury boutique studios (like tattoo shops, hair salons, etc.).
        The studio owner has provided the following description of their brand vibe:
        "{payload.description}"
        
        Based on this description, generate a complete branding theme for their customer club landing page containing:
        1. A primary theme color in HEX format (e.g. #000000, #ff0000) that is aesthetically matching their vibe.
        2. A secondary theme/background color in HEX format that complements the primary color and fits their vibe.
        3. A catchy, high-converting landing page title (in Hebrew).
        4. A short, persuasive landing page description explaining why customers should join the club and what they might get (in Hebrew, typically around 2-3 sentences max).
        
        Return the response strictly as valid JSON using the exact following keys:
        {{
            "theme_primary_color": "#HEX",
            "theme_secondary_color": "#HEX",
            "landing_page_title": "string",
            "landing_page_description": "string"
        }}
        """
        
        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=prompt,
        )
        
        # Parse JSON from response
        text = response.text.strip()
        if text.startswith("```json"):
            text = text[7:]
        if text.endswith("```"):
            text = text[:-3]
            
        result = json.loads(text.strip())

        # Increment counter on success (generic Plans Engine)
        from app.core.features import increment_usage
        increment_usage(db, ctx.studio_id, "ai_theme_generate", quota_result["period_key"])
        db.commit()

        return AIGenerateResponse(**result)
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI Error: {str(e)}")


@router.post("/birthday-sweep")
def manual_birthday_sweep(ctx: AuthContext = Depends(require_studio_ctx), db: Session = Depends(get_db)):
    """Manually run today's birthday sweep for this studio — enqueues a
    personal message to each club member whose birthday is exactly 2 days
    away. Normally runs automatically every day; dedup prevents duplicates."""
    if ctx.role not in ("owner", "admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    from app.services.message_worker import sweep_birthday_messages
    count = sweep_birthday_messages(db, studio_id=ctx.studio_id)
    return {"ok": True, "messages_enqueued": count}
