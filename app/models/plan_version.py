"""A plan's price and billing terms at a point in time (the commercial plan, T01 — the owner, 2026-12-25: "a change of
price or terms must not change what existing customers committed to").

Every plan has version 1, made from its values on the day versions began; a change to a price or a billing term in the
superadmin makes the next version. A subscription keeps the version it joined on (Subscription.plan_version_id) until it
moves to another plan — what it pays is that version's price. What a plan opens (its modules and quotas) is not
versioned: it follows the plan as it is, as before (app/core/features.py)."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class PlanVersion(Base):
    __tablename__ = "plan_versions"
    __table_args__ = (UniqueConstraint("plan_id", "version", name="uq_plan_versions_plan_version"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    plan_id: Mapped[str] = mapped_column(String(32), ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False)

    price_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    price_monthly_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    price_annual_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sale_price_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sale_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    billing_period_days: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    trial_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="ILS")

    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)   # the superadmin's user id; empty: the system
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
