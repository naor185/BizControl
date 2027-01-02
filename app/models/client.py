from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import String, Boolean, Date, DateTime, Integer, ForeignKey, Text, LargeBinary, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

class Client(Base):
    __tablename__ = "clients"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    studio_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"), index=True, nullable=False)

    full_name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True, index=True)

    # One studio-scoped, privately served profile photo, never a treatment image.
    # Keep its bytes deferred so lists / calendars fetch only the small version metadata.
    profile_avatar: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, deferred=True)
    profile_avatar_present: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    profile_avatar_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def profile_avatar_version(self) -> datetime | None:
        return self.profile_avatar_changed_at if self.profile_avatar_present else None

    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    loyalty_points: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    marketing_consent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    is_club_member: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")

    cancellation_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    no_show_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    is_walk_in: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    whatsapp_opted_out: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # when and how marketing was stopped: 'link' / 'whatsapp' (the client asked) or 'owner' (the client card switch)
    marketing_opted_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    marketing_opted_out_via: Mapped[str | None] = mapped_column(String(16), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    @property
    def receives_marketing(self) -> bool:
        """The single "מקבל/ת הודעות שיווקיות" switch — defined in app/services/marketing.py."""
        from app.services.marketing import receives_marketing
        return receives_marketing(self)
