from __future__ import annotations
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Service(Base):
    __tablename__ = "services"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studio_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    # the length changes from client to client (the owner, 2026-12-03) — clients see "משך משתנה"; an online booking
    # still keeps duration_minutes in the calendar
    duration_varies: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    color: Mapped[str] = mapped_column(String(16), nullable=False, default="#7c3aed")
    category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    requires_consultation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_bookable_online: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # The service's icon (the owner, 2026-12-18 — "Smart Icons"): auto = the system picks it from the name, the
    # category and the business's field (web/src/lib/serviceIcons, nothing stored); custom = the owner's pick, kept
    # in icon_key (a stable name from that library, never a file path); none = no icon. A rename changes an auto icon
    # only — a pick or a "none" stays.
    icon_mode: Mapped[str] = mapped_column(String(8), nullable=False, default="auto", server_default="auto")
    icon_key: Mapped[str | None] = mapped_column(String(48), nullable=True)
    # Previously lived only on studio_settings.treatment_types (a JSON blob
    # with no relation to a real Service row, matched to appointments only by
    # fuzzy title-substring comparison) — moved onto the Service itself so a
    # deposit/aftercare rule is actually tied to the specific service, not a
    # loose name string. See start.py for the one-time migration that folds
    # existing treatment_types entries into real Service rows.
    requires_deposit: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deposit_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    send_aftercare: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # This service's own care instructions (a piercing in a tattoo studio — the owner, 2026-10-27); empty = the
    # business's text (settings.aftercare_message, or the field's default).
    aftercare_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    staff: Mapped[list["ServiceStaff"]] = relationship(back_populates="service", cascade="all, delete-orphan")


class ServiceStaff(Base):
    """Which staff members can perform a service."""
    __tablename__ = "service_staff"

    service_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("services.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    service: Mapped["Service"] = relationship(back_populates="staff")
