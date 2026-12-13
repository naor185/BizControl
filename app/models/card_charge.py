"""One card payment through PayMe — a deposit (/pay/<appointment>) or a link to pay (/pay/r/<id>). services/card_pay.

started → (challenge: the bank asked the client to confirm, 3D Secure) → paid | failed. "paid" is written only after
PayMe was asked again (get-sales) and said completed, for exactly this amount — and the deposit / the request was
approved the usual way (the payment, its receipt, the client's message)."""
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class CardCharge(Base):
    __tablename__ = "card_charges"
    __table_args__ = (
        CheckConstraint("kind IN ('deposit','request')", name="ck_card_charges_kind"),
        CheckConstraint("status IN ('started','challenge','paid','failed')", name="ck_card_charges_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studio_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    target_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)   # appointment / request (indexed in start.py)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    installments: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    payme_sale_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="started", server_default="'started'")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    card_mask: Mapped[str | None] = mapped_column(String(32), nullable=True)
    method: Mapped[str] = mapped_column(String(10), nullable=False, default="card", server_default="'card'")   # card | bit
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
