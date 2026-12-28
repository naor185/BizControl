"""The dashboard VAT estimate must honor an explicitly configured zero rate."""
import pytest
from sqlalchemy import select

from app.models.studio import Studio
from app.models.studio_settings import StudioSettings
from app.models.pos_transaction import PosTransaction
from app.services import vat
from tests.conftest import register_and_login


@pytest.mark.parametrize("rate", [0, vat.DEFAULT_RATE])
def test_financial_dashboard_honors_studio_configured_vat_rate(client, db_session, rate):
    h = register_and_login(client, "vat-dashboard", "owner-vat@example.com")
    studio = db_session.scalar(select(Studio).where(Studio.slug == "vat-dashboard"))
    settings = db_session.get(StudioSettings, studio.id)
    settings.vat_percent = rate
    db_session.add(PosTransaction(studio_id=studio.id, total_cents=118000, method="cash", status="paid"))
    db_session.commit()
    r = client.get("/api/dashboard/stats", headers=h)
    assert r.status_code == 200, r.text
    financials = r.json()["financials"]
    assert financials["gross_income_cents"] == 118000
    assert financials["vat_rate"] == pytest.approx(rate)
    expected = int(118000 * ((rate / 100) / (1 + rate / 100)))
    assert financials["vat_amount_cents"] == expected
