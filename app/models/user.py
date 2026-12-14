from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Numeric,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from decimal import Decimal

from app.models.base import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("studio_id", "email", name="uq_users_studio_email"),
        CheckConstraint("role IN ('owner','admin','artist','staff','superadmin')", name="ck_users_role"),
        CheckConstraint("pay_type IN ('hourly','commission','none','global')", name="ck_users_pay_type"),
        CheckConstraint("class_pay_mode IN ('none','per_class','per_participant','both','percent')", name="ck_users_class_pay_mode"),
        CheckConstraint("class_pay_counts IN ('attended','booked')", name="ck_users_class_pay_counts"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    studio_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"), nullable=False)

    email: Mapped[str] = mapped_column(String(320), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)

    role: Mapped[str] = mapped_column(String(16), nullable=False)  # owner / admin / artist / staff
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    display_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    calendar_color: Mapped[str | None] = mapped_column(String(16), nullable=True)

    # Payroll fields
    pay_type: Mapped[str] = mapped_column(String(16), nullable=False, server_default="none") # hourly / commission / none / global
    hourly_rate: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, server_default="0.00")
    commission_rate: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, server_default="0.00")
    global_salary: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, server_default="0.00")
    # the hour the worker starts every day ("HH:MM", none: the business's opening) — without a published shift, a
    # clock-in before it counts from it (the owner, 2026-10-19 — services/nfc_clock.paid_from)
    work_start: Mapped[str | None] = mapped_column(String(5), nullable=True)
    # the system's language this user chose — he | en; None: the business's (studio_settings.default_locale)
    locale: Mapped[str | None] = mapped_column(String(5), nullable=True)
    # Pay for teaching group classes, on top of pay_type — the owner's choice (app/services/class_payroll.py):
    # a sum per class, per participant (with an optional minimum per class), both, or a percentage of the
    # class's single-entry payments; participants = marked attended, or everyone booked.
    class_pay_mode: Mapped[str] = mapped_column(String(16), nullable=False, default="none", server_default="none")
    class_pay_per_class: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0, server_default="0.00")
    class_pay_per_participant: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0, server_default="0.00")
    class_pay_minimum: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0, server_default="0.00")
    class_pay_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=0, server_default="0.00")
    class_pay_counts: Mapped[str] = mapped_column(String(12), nullable=False, default="attended", server_default="attended")

    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # the worker's own portfolio (Instagram…) — in the messages about their appointments (crud/automation._portfolio)
    portfolio_link: Mapped[str | None] = mapped_column(Text, nullable=True)
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # the last new password — the logins from before it are over (services/auth_service.password_changed)
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # what this worker may do beyond their own calendar — the owner's switches (core/permissions.WORKER_PERMISSIONS)
    worker_permissions: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Email verification — default true so existing users and all non-self-signup
    # creation paths are pre-verified; only BizFind self-registration sets it false
    # and issues a token + verification email.
    email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true", default=True)
    email_verify_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    email_verify_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # the 6-digit code in the same e-mail, typed in the app (services/email_verify) — kept hashed, with the wrong tries
    email_verify_code_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    email_verify_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # a business that signed up from 2026-12-03 on can't work until it's verified; the ones from before aren't asked
    email_verify_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    studio: Mapped["Studio"] = relationship(back_populates="users")
    work_sessions: Mapped[list["WorkSession"]] = relationship(back_populates="user", cascade="all, delete-orphan",
                                                              foreign_keys="WorkSession.user_id")
