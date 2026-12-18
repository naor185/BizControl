"""ויקי's BizFind line (services/viki_bizfind, api/viki_routes "bizfind") — the owner, 2026-12-18: "insights about BizFind
too — not overdone, and only when BizFind is live". One line at most, from BizFind's own numbers; nothing when the
business is hidden on BizFind or nothing stands out; hidden by this user until next Sunday."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytz
from sqlalchemy import select, text

from app.models.studio import Studio
from app.models.studio_review import StudioReview
from app.models.studio_settings import StudioSettings
from app.services import viki_bizfind
from tests.conftest import register_and_login

IL = pytz.timezone("Asia/Jerusalem")


def _studio(client, db_session, slug: str, visible: bool = True):
    h = register_and_login(client, slug, f"owner@{slug}.com")
    studio = db_session.scalar(select(Studio).where(Studio.slug == slug))
    studio.subscription_plan = "pro"
    settings = db_session.get(StudioSettings, studio.id)
    if settings is None:
        settings = StudioSettings(studio_id=studio.id)
        db_session.add(settings)
    settings.marketplace_visible = visible
    db_session.commit()
    return h, studio


def _views(db_session, studio, this7: int, prev7: int):
    today = datetime.now(timezone.utc).astimezone(IL).date()
    for day, n in ((today - timedelta(days=1), this7), (today - timedelta(days=8), prev7)):
        if n:
            db_session.execute(text("INSERT INTO marketplace_page_views (studio_id, view_date, count) VALUES (:s, :d, :n) "
                                    "ON CONFLICT (studio_id, view_date) DO UPDATE SET count = marketplace_page_views.count + EXCLUDED.count"),
                               {"s": str(studio.id), "d": day, "n": n})
    db_session.commit()


def test_nothing_when_the_business_is_hidden_on_bizfind(client, db_session):
    _, studio = _studio(client, db_session, "bf-hidden", visible=False)
    _views(db_session, studio, 40, 10)
    assert viki_bizfind.insight(db_session, studio.id) is None


def test_nothing_when_nothing_stands_out(client, db_session):
    _, studio = _studio(client, db_session, "bf-quiet")
    assert viki_bizfind.insight(db_session, studio.id) is None                  # no views at all
    _views(db_session, studio, 11, 10)                                           # +10% — not worth a line
    assert viki_bizfind.insight(db_session, studio.id) is None


def test_views_up_or_down_against_the_week_before(client, db_session):
    _, studio = _studio(client, db_session, "bf-views")
    _views(db_session, studio, 30, 20)
    line = viki_bizfind.insight(db_session, studio.id)
    assert line == {"tone": "good", "text": "30 צפיות בפרופיל ב-7 ימים — 50% יותר מהשבוע שלפני"}
    en = viki_bizfind.insight(db_session, studio.id, lang="en")
    assert en["text"] == "30 profile views in the last 7 days — 50% more than the week before"

    _, other = _studio(client, db_session, "bf-down")
    _views(db_session, other, 5, 20)
    down = viki_bizfind.insight(db_session, other.id)
    assert down == {"tone": "info", "text": "5 צפיות בפרופיל ב-7 ימים, לעומת 20 בשבוע שלפני"}


def test_a_new_review_comes_first_and_one_line_only(client, db_session):
    _, studio = _studio(client, db_session, "bf-review")
    _views(db_session, studio, 30, 20)
    db_session.add(StudioReview(studio_id=studio.id, client_name="דנה", rating=5, is_approved=True))
    db_session.add(StudioReview(studio_id=studio.id, client_name="לא מאושרת", rating=1, is_approved=False))  # not on the profile
    db_session.commit()
    line = viki_bizfind.insight(db_session, studio.id)
    assert line == {"tone": "good", "text": "ביקורת חדשה ב-7 ימים — 5 כוכבים"}

    _, low = _studio(client, db_session, "bf-low")
    db_session.add(StudioReview(studio_id=low.id, client_name="רון", rating=2, is_approved=True))
    db_session.commit()
    assert viki_bizfind.insight(db_session, low.id)["tone"] == "warn"


def test_people_who_saved_the_business(client, db_session):
    _, studio = _studio(client, db_session, "bf-saved")
    for phone in ("0501111111", "0502222222"):
        cid = db_session.execute(text("INSERT INTO marketplace_customers (phone) VALUES (:p) RETURNING id"), {"p": phone}).scalar()
        db_session.execute(text("INSERT INTO marketplace_favorites (customer_id, studio_slug) VALUES (:c, 'bf-saved')"), {"c": cid})
    db_session.commit()
    assert viki_bizfind.insight(db_session, studio.id) == {
        "tone": "good", "text": "2 אנשים שמרו את העסק במועדפים ב-7 ימים"}


def test_in_her_answer_with_a_key_and_hidden_until_next_sunday(client, db_session):
    h, studio = _studio(client, db_session, "bf-api")
    _views(db_session, studio, 30, 20)
    bf = client.get("/api/viki", headers=h).json()["bizfind"]
    assert bf["tone"] == "good" and bf["key"].startswith("line:bizfind:") and "צפיות" in bf["text"]
    assert client.post("/api/viki/answer", headers=h, json={"key": bf["key"], "kind": "not_relevant"}).status_code == 204
    _views(db_session, studio, 10, 0)                                            # the numbers move — the same line
    assert client.get("/api/viki", headers=h).json()["bizfind"] is None

    h2, hidden = _studio(client, db_session, "bf-api-hidden", visible=False)
    _views(db_session, hidden, 30, 20)
    assert client.get("/api/viki", headers=h2).json()["bizfind"] is None
