"""A link to pay, sent to a client on WhatsApp (the owner, 2026-10-24: "the card terminal isn't connected — send the
client a link"): from the till (the cart's items) or from an appointment (what is left to pay). The client opens
/pay/r/<id>, pays with the business's Bit / PayBox / bank transfer and taps "שילמתי" (with a picture if they like); the
business approves and the sale is recorded — in the till, or as the appointment's payment — with its receipt.
services/payment_requests."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class PaymentRequest(Base):
    __tablename__ = "payment_requests"
    __table_args__ = (
        CheckConstraint("status IN ('waiting','reported','paid','canceled')", name="ck_payment_requests_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studio_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"), nullable=False, index=True)
    client_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("clients.id", ondelete="SET NULL"), nullable=True)
    # from an appointment: what is left to pay for it; from the till: the cart's items
    appointment_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True)
    items: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    # card payments the business set for it (PayMe; 1 = one payment) — the client doesn't choose (the owner, 2026-12-13)
    installments: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    # "link": sent to the client on WhatsApp; "till": charged on the business's own screen at the till (PayMe) — no
    # message, not among the waiting links (services/payment_requests, services/card_pay)
    channel: Mapped[str] = mapped_column(String(10), nullable=False, default="link", server_default="'link'")
    # Only account-directed requests have a recipient. The legacy link channel remains unchanged.
    marketplace_customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    request_key: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    send_receipt: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    no_points: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")   # no club points when paid
    # club points and a coupon on the link (the owner, 2026-12-21): amount_cents is what is left after them; the points
    # come off and the coupon's use is recorded only when it's paid — as the link promised (services/payment_requests).
    # base_cents: the price before them (an appointment's — the till's is its items); the coupon's percent and discount
    # as they were when the link was sent. On a till link discount_cents includes the coupon's discount (as the till's).
    points_redeemed: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    coupon_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    coupon_percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    coupon_discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    base_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    performer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    status: Mapped[str] = mapped_column(String(10), nullable=False, default="waiting", server_default="'waiting'")
    reported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    client_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    proof_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_method: Mapped[str | None] = mapped_column(String(20), nullable=True)
    pos_transaction_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    payment_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
