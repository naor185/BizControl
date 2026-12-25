"""
Module system — Phase 0 modular platform architecture.

Three tables:
  modules               — registry of all available modules
  studio_modules        — per-studio overrides (ON/OFF), overrides plan defaults
  plan_modules          — which modules each subscription plan includes by default
  business_type_templates — default module list + service templates per business type
"""
from __future__ import annotations
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, false, func, true
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Module(Base):
    __tablename__ = "modules"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)          # e.g. "crm", "ocr"
    name: Mapped[str] = mapped_column(String(128), nullable=False)          # "CRM & לקוחות"
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="core")
    # categories: core | communication | ai | marketplace | finance | advanced
    # server default as in production (start.py) — the rows start.py seeds do not name this column
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    sort_order: Mapped[int] = mapped_column(nullable=False, default=0)
    # NULL = standalone module. Set = a fine-grained "permission" nested under a
    # parent module (e.g. "mass broadcast" under "whatsapp") — resolved through
    # the exact same plan_modules/studio_modules mechanism as any module, just
    # rendered as a tree in admin UIs. Always shares its parent's `category`.
    parent_module_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("modules.id", ondelete="CASCADE"), nullable=True
    )
    # A module the business's field decides on — group classes: a pilates studio or a gym yes, a tattoo studio no.
    # On only where the plan sells it AND the field's default modules include it (app/core/features._own_enabled).
    field_bound: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudioModule(Base):
    """Explicit per-studio module override. Overrides plan defaults."""
    __tablename__ = "studio_modules"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studio_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    module_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("modules.id", ondelete="CASCADE"), nullable=False
    )
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False)
    enabled_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # Quota overrides for this studio×module. NULL everywhere = inherit the
    # plan's quota config entirely. limit_value_override replaces the plan's
    # limit_value outright; limit_value_delta ADDS to it instead (the "Basic
    # plan + 500 messages" case, without duplicating the plan's own number).
    # See app/core/features.py's effective_quota() for the resolution order.
    limit_value_override: Mapped[int | None] = mapped_column(nullable=True)
    limit_value_delta: Mapped[int | None] = mapped_column(nullable=True)
    period_type_override: Mapped[str | None] = mapped_column(String(16), nullable=True)
    on_exceed_action_override: Mapped[str | None] = mapped_column(String(16), nullable=True)
    # The Add-ons precedence policy (Generic Plans Engine step 6): when true,
    # this override is a final Super Admin decision that wins over EVERY
    # active add-on (they can't turn this module back on or add to its
    # quota). When false (default — matches all pre-step-6 behavior), an
    # active add-on can still add on top of this override. See
    # app/core/features.py's is_module_enabled()/effective_quota().
    is_locked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        __import__("sqlalchemy").UniqueConstraint("studio_id", "module_id", name="uq_studio_module"),
    )


class PlanModule(Base):
    """Defines which modules are included in each subscription plan by default,
    and (optionally) the quota that applies to that module for the plan."""
    __tablename__ = "plan_modules"

    plan: Mapped[str] = mapped_column(String(32), nullable=False, primary_key=True)
    module_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("modules.id", ondelete="CASCADE"),
        nullable=False, primary_key=True
    )
    # Quota for this plan×module. period_type='unlimited' (default) means no
    # quota dimension at all — limit_value/on_exceed_action/auto_increase_by
    # are only meaningful once period_type is set to something else.
    limit_value: Mapped[int | None] = mapped_column(nullable=True)
    period_type: Mapped[str] = mapped_column(String(16), nullable=False, default="unlimited")
    # daily | weekly | monthly | yearly | lifetime | unlimited
    on_exceed_action: Mapped[str] = mapped_column(String(16), nullable=False, default="block")
    # block | warn_only | allow_overage | paid_overage | auto_increase | custom
    auto_increase_by: Mapped[int | None] = mapped_column(nullable=True)


class Plan(Base):
    """A real, admin-editable subscription plan — the entity that used to only
    exist as free-text strings scattered across BIZFIND_PLANS
    (marketplace_routes.py), PRICE_IDS/PLAN_NAMES (billing_routes.py), and
    PLAN_MODULES (start.py). Those three haven't been retired yet (see
    project_bizfind_bizcontrol_unification memory / Generic Plans Engine
    plan) — this table is the first step: a single source of truth for
    "which plans exist," starting with admin/packages reading its plan list
    from here instead of a hardcoded array.
    """
    __tablename__ = "plans"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)  # e.g. "pro"
    display_name: Mapped[str] = mapped_column(String(128), nullable=False)
    # what the plan sells (the commercial plan, T01 — 2026-12-25): "management" — the business's plan (BizControl,
    # and the free "listing only" plan for a business on BizFind without the system), one per business, the one
    # subscriptions/access/archive read; "advertising" — a BizFind exposure plan, sold apart, never one of those.
    kind: Mapped[str] = mapped_column(String(16), nullable=False, default="management", server_default="management")
    price_cents: Mapped[int] = mapped_column(nullable=False, default=0)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="ILS")
    billing_period_days: Mapped[int] = mapped_column(nullable=False, default=30)
    trial_days: Mapped[int] = mapped_column(nullable=False, default=0)
    stripe_price_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    scope_bizcontrol: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_purchasable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sort_order: Mapped[int] = mapped_column(nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Shown in any listing (admin or public) vs tucked away — covers both
    # "hide"/"unhide" and "publish"/"unpublish" from the Plan Management
    # Center spec (same underlying toggle, described with two verb pairs).
    is_visible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Advanced pricing options — editable and displayed from day one, but NOT
    # yet wired into billing_routes.py's checkout flow (that still reads
    # price_cents/billing_period_days). Wiring monthly/annual/sale selection
    # into checkout is a future extension of Step 4, not part of Step 5.
    price_monthly_cents: Mapped[int | None] = mapped_column(nullable=True)
    price_annual_cents: Mapped[int | None] = mapped_column(nullable=True)
    sale_price_cents: Mapped[int | None] = mapped_column(nullable=True)
    sale_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudioUsageCounter(Base):
    """
    How much a studio has used a given quota_key (= a module/permission id)
    within a given period. Old rows are never overwritten on reset — a new
    period_key just gets a new row — so this table doubles as usage history
    (see get_usage_dashboard() in app/core/features.py). Generalizes the two
    ad-hoc counters this replaces: Studio.invoice_scan_used/reset_month and
    StudioSettings.ai_generations_count/reset_date (both left in place,
    unused, per the deprecate-before-delete pattern).
    """
    __tablename__ = "studio_usage_counters"

    studio_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"),
        nullable=False, primary_key=True
    )
    quota_key: Mapped[str] = mapped_column(String(64), nullable=False, primary_key=True)
    # period_key format depends on period_type: "YYYY-MM-DD" (daily),
    # "YYYY-Www" (weekly), "YYYY-MM" (monthly), "YYYY" (yearly), "lifetime"
    # (constant — used for both 'lifetime' and 'unlimited' period types).
    period_key: Mapped[str] = mapped_column(String(16), nullable=False, primary_key=True)
    used_count: Mapped[int] = mapped_column(nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BusinessTypeTemplate(Base):
    """A business type (תחום עסק) — the one list every screen reads (app/services/business_types.py).
    Seeded from app/data/business_types.py; the superadmin edits it."""
    __tablename__ = "business_type_templates"

    business_type: Mapped[str] = mapped_column(String(64), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(128), nullable=False)
    default_modules: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    default_services: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    # default_services: [{name, duration_minutes, price, color}]
    icon: Mapped[str | None] = mapped_column(String(48), nullable=True)          # Lucide icon name
    color: Mapped[str | None] = mapped_column(String(16), nullable=True)
    sort_order: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_directory_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    aliases: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    osm_tag: Mapped[str | None] = mapped_column(String(64), nullable=True)
    terms: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")   # the field's words
    message_defaults: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")   # the field's default texts
