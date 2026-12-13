"""Card payments on the payment pages — services/card_pay (PayMe behind our own page).

POST /api/public/card/pay         — the client's card token → paid / the bank's page / declined
GET  /api/public/card/{charge_id} — after the bank's page (or while waiting): checked with PayMe
POST /api/public/card/callback    — PayMe's notice (form fields); only triggers the same check
"""
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.i18n import lang_of, say
from app.core.limiter import rate_limit
from app.services import card_pay

router = APIRouter(prefix="/public/card", tags=["CardPay"])


class PayIn(BaseModel):
    kind: Literal["deposit", "request"]
    id: UUID
    token: str = Field(max_length=120)
    meta: Optional[str] = Field(default=None, max_length=20000)    # PayMe.clientData's hash — for 3D Secure


@router.post("/pay", dependencies=[rate_limit("6/minute;30/hour")])
def pay(body: PayIn, request: Request, db: Session = Depends(get_db)):
    lang = lang_of(request.headers.get("X-Lang"))
    return _said(card_pay.start(db, body.kind, body.id, body.token, body.meta, lang), lang)


def _said(out: dict, lang: str) -> dict:
    """A decline's message in the page's language (an HTTP error's detail is translated on its own)."""
    if out.get("message"):
        out["message"] = say(out["message"], lang)
    return out


class BitIn(BaseModel):
    kind: Literal["deposit", "request"]
    id: UUID
    come_back: bool = True         # False on the till: PayMe's page sits in a frame there, nothing to come back to


@router.post("/bit", dependencies=[rate_limit("6/minute;30/hour")])
def bit(body: BitIn, request: Request, db: Session = Depends(get_db)):
    """Bit through PayMe — PayMe's page: a QR on a computer, the Bit app on a phone."""
    lang = lang_of(request.headers.get("X-Lang"))
    return _said(card_pay.start_bit(db, body.kind, body.id, lang, body.come_back), lang)


@router.post("/callback", dependencies=[rate_limit("120/minute")])      # PayMe's own pace is far below
async def payme_callback(request: Request, db: Session = Depends(get_db)):
    form = dict(await request.form())
    if card_pay.callback(db, form):
        return {"ok": True}
    return JSONResponse({"ok": False}, status_code=503)        # couldn't check with PayMe now — PayMe retries


@router.get("/{charge_id}", dependencies=[rate_limit("60/minute")])
def charge_status(charge_id: UUID, request: Request, db: Session = Depends(get_db)):
    return _said(card_pay.view(db, charge_id), lang_of(request.headers.get("X-Lang")))
