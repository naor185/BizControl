"""BizFind in ויקי's card (the owner, 2026-12-18: "insights about BizFind too — not overdone, and only when BizFind is
live"). At most ONE line, from BizFind's own numbers only (a request for an appointment may come from the business's own
page as well, so requests are not counted here): a new review, people who saved the business, or a real change in the
profile's views — the last 7 days against the 7 before. Nothing when the business isn't visible on BizFind, or when
nothing stands out. Her suggestions (services/viki), their order and her summaries (services/viki_summary) are
untouched — this is one line beside them (api/viki_routes: "bizfind")."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select, text
from sqlalchemy.orm import Session

VIEWS_MIN = 10        # a week of views worth talking about
UP_BY = 1.25          # 25% more than the week before, or more
DOWN_TO = 0.6         # 40% less than the week before, or more


def _stars(n: float, en: bool) -> str:
    s = f"{n:.1f}".rstrip("0").rstrip(".")
    if s == "1":
        return "1 star" if en else "כוכב אחד"
    return f"{s} stars" if en else f"{s} כוכבים"


def _views(n: int, en: bool) -> str:
    if en:
        return "1 profile view" if n == 1 else f"{n:,} profile views"
    return "צפייה אחת בפרופיל" if n == 1 else f"{n:,} צפיות בפרופיל"


def insight(db: Session, studio_id, now: datetime | None = None, lang: str = "he") -> dict | None:
    """{tone: good|warn|info, text} or None."""
    from app.models.studio import Studio
    from app.models.studio_review import StudioReview
    from app.models.studio_settings import StudioSettings
    from app.services.viki_summary import IL
    now = now or datetime.now(timezone.utc)
    en = lang == "en"
    settings = db.get(StudioSettings, studio_id)
    if not settings or not settings.marketplace_visible:
        return None
    week_ago = now - timedelta(days=7)

    # a new review — the ones shown on the profile
    ratings = db.scalars(select(StudioReview.rating).where(StudioReview.studio_id == studio_id,
                                                           StudioReview.is_approved.is_(True),
                                                           StudioReview.created_at >= week_ago)).all()
    # the line sits under "BizFind" (its label in the card, its title in the full analysis) — short, so it reads whole
    if ratings:
        n, avg = len(ratings), sum(ratings) / len(ratings)
        tone = "good" if avg >= 4 else "warn"
        if n == 1:
            line = (f"A new review in the last 7 days — {_stars(ratings[0], True)}" if en
                    else f"ביקורת חדשה ב-7 ימים — {_stars(ratings[0], False)}")
        else:
            line = (f"{n} new reviews in the last 7 days, {_stars(avg, True)} on average" if en
                    else f"{n} ביקורות חדשות ב-7 ימים, בממוצע {_stars(avg, False)}")
        return {"tone": tone, "text": line}

    # people who saved the business
    slug = db.scalar(select(Studio.slug).where(Studio.id == studio_id))
    saved = 0
    if slug:
        saved = db.execute(text("SELECT COUNT(*) FROM marketplace_favorites WHERE studio_slug = :slug AND created_at >= :since"),
                           {"slug": slug, "since": week_ago}).scalar() or 0
    if saved:
        if saved == 1:
            line = ("Someone saved your business to their favourites in the last 7 days" if en
                    else "מישהו שמר את העסק במועדפים ב-7 ימים")
        else:
            line = (f"{saved} people saved your business to their favourites in the last 7 days" if en
                    else f"{saved} אנשים שמרו את העסק במועדפים ב-7 ימים")
        return {"tone": "good", "text": line}

    # the profile's views — the last 7 days against the 7 before
    today = now.astimezone(IL).date()
    start = today - timedelta(days=6)
    this7, prev7 = db.execute(text("""
        SELECT COALESCE(SUM(count) FILTER (WHERE view_date >= :start), 0),
               COALESCE(SUM(count) FILTER (WHERE view_date < :start), 0)
        FROM marketplace_page_views
        WHERE studio_id = :sid AND view_date >= :before AND view_date <= :today
    """), {"sid": str(studio_id), "start": start, "before": start - timedelta(days=7), "today": today}).one()
    this7, prev7 = int(this7), int(prev7)
    if this7 >= VIEWS_MIN and (prev7 == 0 or this7 >= prev7 * UP_BY):
        if prev7 == 0:
            line = f"{_views(this7, True)} in the last 7 days" if en else f"{_views(this7, False)} ב-7 ימים"
        else:
            pct = round((this7 - prev7) / prev7 * 100)
            line = (f"{_views(this7, True)} in the last 7 days — {pct}% more than the week before" if en
                    else f"{_views(this7, False)} ב-7 ימים — {pct}% יותר מהשבוע שלפני")
        return {"tone": "good", "text": line}
    if prev7 >= VIEWS_MIN and this7 <= prev7 * DOWN_TO:
        if this7 == 0:
            line = (f"No profile views in the last 7 days, against {prev7:,} the week before" if en
                    else f"אין צפיות בפרופיל ב-7 ימים, לעומת {prev7:,} בשבוע שלפני")
        else:
            line = (f"{_views(this7, True)} in the last 7 days, against {prev7:,} the week before" if en
                    else f"{_views(this7, False)} ב-7 ימים, לעומת {prev7:,} בשבוע שלפני")
        return {"tone": "info", "text": line}
    return None
