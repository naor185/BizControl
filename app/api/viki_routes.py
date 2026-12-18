"""ויקי — the business's personal assistant (services/viki). The owner's, and a manager's the owner let see the money.

GET  /api/viki                 — {suggestions: the first few not answered, more: how many else, summary: the week's or
                                  the month's (services/viki_summary) | null, week, ahead} — each line of week / summary /
                                  ahead with its key (_line_key), the ones this user answered left out;
                                  bizfind: one line about BizFind (services/viki_bizfind) | null — only when the business
                                  is visible on BizFind and something stands out
POST /api/viki/answer          — {key, kind: done|not_relevant} — it won't come back to this user (a suggestion, or a
                                  line of her analysis — the owner, 2026-12-18: "let me remove what isn't relevant")
GET  /api/viki/moments?since=  — what just happened, for her to pop in with
"""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext
from app.core.permissions import require_permission
from app.models.viki_dismissal import VikiDismissal
from app.services import viki

router = APIRouter(prefix="/viki", tags=["Viki"])


class AnswerIn(BaseModel):
    key: str = Field(..., min_length=1, max_length=80)
    kind: Literal["done", "not_relevant"]


def _lang(request: Request) -> str:
    from app.core.i18n import lang_of
    return lang_of(request.headers.get("x-lang"))


_NUMBERS = re.compile(r"[\d₪%,.]+")


def _line_key(block: str, period: str, text: str) -> str:
    """A line of her analysis — the same line through its period even as its numbers move ("₪3,300" → "₪3,600"): its
    words without the numbers, in its block and period. "עשיתי" / "לא רלוונטי" hides it until the next period, as a
    suggestion's key does (the owner, 2026-12-18). Her analysis itself (services/viki_summary) is untouched."""
    words = " ".join(_NUMBERS.sub("#", text).split())
    return f"line:{block}:{period}:{hashlib.sha1(words.encode('utf-8')).hexdigest()[:10]}"


def _sunday(now: datetime):
    """This week's Sunday, Israel time — the period of a week's line."""
    from app.services.viki_summary import IL
    today = now.astimezone(IL).date()
    return today - timedelta(days=(today.weekday() + 1) % 7)


def _bizfind_line(line: dict | None, answered: set[str], now: datetime) -> dict | None:
    """The BizFind line with its key — gone until next Sunday once this user hid it."""
    if not line:
        return None
    key = _line_key("bizfind", _sunday(now).isoformat(), line["text"])
    return None if key in answered else {**line, "key": key}


def _without_answered(week: dict | None, summary: dict | None, ahead_: dict | None, answered: set[str], now: datetime):
    """Each line with its key; the lines this user answered left out. The shapes stay as they were — keys beside them."""
    sunday = _sunday(now)
    if week:
        lines = [{**ln, "key": k} for ln in week["lines"] if (k := _line_key("week", sunday.isoformat(), ln["text"])) not in answered]
        week = {**week, "lines": lines}
    if summary:
        period = str(summary.get("period", ""))
        out = dict(summary)
        for part in ("good", "improve"):
            kept = [(t, k) for t in summary[part] if (k := _line_key("summary", period, t)) not in answered]
            out[part], out[f"{part}_keys"] = [t for t, _ in kept], [k for _, k in kept]
        focus_key = _line_key("summary", period, summary["focus"]) if summary.get("focus") else None
        out["focus"], out["focus_key"] = (summary["focus"], focus_key) if focus_key and focus_key not in answered else (None, None)
        summary = out
    if ahead_:
        nxt = (sunday + timedelta(days=7)).isoformat()
        kept = [(t, k) for t in ahead_["lines"] if (k := _line_key("ahead", nxt, t)) not in answered]
        ahead_ = {**ahead_, "lines": [t for t, _ in kept], "keys": [k for _, k in kept]}
    return week, summary, ahead_


@router.get("")
def get_suggestions(request: Request, ctx: AuthContext = Depends(require_permission("money")), db: Session = Depends(get_db)):
    from app.services.viki_summary import ahead, latest, this_week
    lang = _lang(request)
    left = viki.for_user(db, ctx.studio_id, ctx.user_id, lang)
    answered = set(db.scalars(select(VikiDismissal.key).where(VikiDismissal.user_id == ctx.user_id,
                                                              VikiDismissal.key.like("line:%"))).all())
    now = datetime.now(timezone.utc)
    week, summary, ahead_ = _without_answered(this_week(db, ctx.studio_id, lang=lang), latest(db, ctx.studio_id, lang=lang),
                                              ahead(db, ctx.studio_id, lang=lang), answered, now)
    # BizFind's line — never in the way of the rest: if it can't be read, there is just no line
    try:
        from app.services.viki_bizfind import insight as bizfind_insight
        bizfind = _bizfind_line(bizfind_insight(db, ctx.studio_id, now=now, lang=lang), answered, now)
    except Exception:  # noqa: BLE001
        db.rollback()
        bizfind = None
    return {"suggestions": left[:viki.SHOWN], "more": max(0, len(left) - viki.SHOWN),
            "week": week, "summary": summary, "ahead": ahead_, "bizfind": bizfind}


@router.post("/answer", status_code=204)
def answer(body: AnswerIn, ctx: AuthContext = Depends(require_permission("money")), db: Session = Depends(get_db)):
    row = db.scalar(select(VikiDismissal).where(VikiDismissal.user_id == ctx.user_id, VikiDismissal.key == body.key))
    if row is None:
        db.add(VikiDismissal(studio_id=ctx.studio_id, user_id=ctx.user_id, key=body.key, kind=body.kind))
    else:
        row.kind = body.kind
    db.commit()


@router.get("/moments")
def get_moments(request: Request, since: datetime = Query(...), ctx: AuthContext = Depends(require_permission("money")),
                db: Session = Depends(get_db)):
    since = since if since.tzinfo else since.replace(tzinfo=timezone.utc)
    return {"now": datetime.now(timezone.utc).isoformat(), "moments": viki.moments(db, ctx.studio_id, since, lang=_lang(request))}
