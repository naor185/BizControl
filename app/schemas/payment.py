from __future__ import annotations
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field
from typing import Optional

class ClientMinimal(BaseModel):
    id: UUID
    full_name: str | None
    is_walk_in: bool

    model_config = {"from_attributes": True}

class ProductItemCreate(BaseModel):
    product_id: UUID
    quantity: int = Field(ge=1)
    price_cents: Optional[int] = None

class PaymentCreate(BaseModel):
    appointment_id: UUID
    client_id: UUID
    amount_cents: int = Field(ge=0)
    currency: str = Field(default="ILS", min_length=3, max_length=3)

    type: str = Field(pattern="^(deposit|payment|refund)$")
    status: str = Field(default="paid", pattern="^(pending|paid|void)$")
    # credit_card: what the payment screen sends for a card (the database always allowed it)
    method: str = Field(default="cash", pattern="^(cash|bit|credit|credit_card|paypal|bank|bank_transfer|paybox|installment|other)$")

    points_redeemed: int = Field(default=0, ge=0)

    external_ref: str | None = None
    notes: str | None = None
    coupon_code: str | None = None
    # the full price the coupon's percent is taken from, when the screen already took it off (a split payment's
    # first part) — then amount_cents is already net and is not reduced again
    coupon_base_cents: int | None = None

    # Optional list of products sold
    product_items: Optional[list[ProductItemCreate]] = None

    # Whether to send receipt link to client via WhatsApp/email after payment
    send_receipt: bool = True

    # no_points: the owner, 2026-12-15: a course paid by a club member — no club points on this one payment
    no_points: bool = False

class PaymentOut(BaseModel):
    id: UUID
    studio_id: UUID
    appointment_id: UUID | None           # a membership / class payment has none
    membership_id: UUID | None = None
    class_booking_id: UUID | None = None
    client_id: UUID
    amount_cents: int
    currency: str
    type: str
    status: str
    method: str
    external_ref: str | None
    notes: str | None
    created_at: datetime
    client: ClientMinimal | None = None
    receipt_id: str | None = None

    model_config = {"from_attributes": True}

class AppointmentBalanceOut(BaseModel):
    appointment_id: UUID
    currency: str
    total_paid_cents: int
    total_refund_cents: int
    net_paid_cents: int
