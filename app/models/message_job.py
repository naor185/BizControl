from __future__ import annotations
import uuid
from datetime import datetime
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base

class MessageJob(Base):
    __tablename__ = "message_jobs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studio_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"), nullable=False, index=True)
    # client_id is set for client-facing channels (whatsapp/email); NULL for push jobs, which target recipient_user_id instead
    client_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("clients.id", ondelete="CASCADE"), nullable=True, index=True)
    appointment_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True)
    recipient_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    # set for push jobs targeting a BizFind marketplace customer instead of a studio
    # user. No ForeignKey() — marketplace_customers has no SQLAlchemy ORM model in
    # this codebase (accessed only via raw SQL), so declaring one here breaks mapper
    # configuration with NoReferencedTableError. The real FK constraint lives in the
    # raw SQL migration in start.py; Postgres enforces it regardless.
    recipient_customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    channel: Mapped[str] = mapped_column(String(16), nullable=False)
    to_phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    subject: Mapped[str | None] = mapped_column(String(255), nullable=True)
    media_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    deep_link: Mapped[str | None] = mapped_column(Text, nullable=True)
    # reminder_type used for dedup (same_day | 1day | 3day | 7day | ...)
    reminder_type: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    # what the message is, for a WhatsApp that has no reminder_type — picks Meta's approved template
    # (services/whatsapp_templates). Never used for dedup.
    wa_kind: Mapped[str | None] = mapped_column(String(32), nullable=True)

    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending", index=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    # Set by app/services/notifications.notify: one message per event, recipient and channel — a unique
    # index (studio_id, dedup_key) makes a repeated event a no-op, even two at the same moment.
    dedup_key: Mapped[str | None] = mapped_column(String(160), nullable=True)
