from __future__ import annotations

import uuid
from datetime import datetime, date

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, SmallInteger, String, func, Integer, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class StudioSettings(Base):
    __tablename__ = "studio_settings"

    studio_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("studios.id", ondelete="CASCADE"), primary_key=True)

    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="Asia/Jerusalem")
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="ILS")
    language: Mapped[str] = mapped_column(String(8), nullable=False, default="he")

    default_deposit_percent: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False, default=20.00)

    aftercare_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    review_link_google: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_link_instagram: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_link_facebook: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_link_whatsapp: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Payment Links for Automation
    bit_link: Mapped[str | None] = mapped_column(Text, nullable=True)
    paybox_link: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Message Templates
    welcome_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    welcome_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    
    confirm_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    confirm_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    
    reminder_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    reminder_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    reminder_3day_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    reminder_7day_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    post_payment_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    post_payment_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    reschedule_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    reschedule_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    cancel_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancel_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    birthday_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    broadcast_templates: Mapped[str | None] = mapped_column(Text, nullable=True)   # [{id, name, body}] — the business's saved broadcast texts
    birthday_email_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    birthday_benefit_percent: Mapped[int] = mapped_column(Integer, nullable=False, default=10, server_default="10")
    birthday_automation_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    # 'month_start' — on the 1st of the birthday month; 'two_days' — 2 days before (crud/birthday_coupon.birthday_send_window)
    birthday_send_timing: Mapped[str] = mapped_column(String(16), nullable=False, default="month_start", server_default="month_start")

    # Gift card purchase bonus — e.g. "orders over ₪500 get 10% extra value"
    gift_card_bonus_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    gift_card_bonus_threshold_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=50000, server_default="50000")
    gift_card_bonus_percent: Mapped[int] = mapped_column(Integer, nullable=False, default=10, server_default="10")

    # Gift card purchase amount limits — 0 = no maximum
    gift_card_min_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=100, server_default="100")
    gift_card_max_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    # Gift card voucher appearance — platform (default) or an explicitly chosen legacy design
    gift_voucher_theme: Mapped[str] = mapped_column(String(30), nullable=False, default="platform", server_default="'platform'")

    # How many months a purchased gift card stays valid for (public purchase flow)
    gift_card_validity_months: Mapped[int] = mapped_column(Integer, nullable=False, default=12, server_default="12")

    # Customizable wording on the public opt-out landing page — supports {studio_name}
    optout_page_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Confetti celebration card sent to a client who redeems a lot of loyalty points at once
    points_celebration_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    # the services' icons shown next to them (web/src/lib/serviceIcons) — off hides them everywhere; each service keeps
    # its own auto / custom / none (the owner, 2026-12-18)
    show_service_icons: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    points_celebration_threshold_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=30000, server_default="30000")

    block_shabbat_messages: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")

    aftercare_delay_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30, server_default="30")
    points_per_done_appointment: Mapped[int] = mapped_column(Integer, nullable=False, default=10, server_default="10")
    points_on_signup: Mapped[int] = mapped_column(Integer, nullable=False, default=50, server_default="50")
    # the secret key in the business's check-in QR code (app/services/class_checkin.py) — replaced to cancel old prints
    class_checkin_token: Mapped[str | None] = mapped_column(String(64), nullable=True)
    points_percent_per_payment: Mapped[int] = mapped_column(Integer, nullable=False, default=5, server_default="5")

    # Treatment type templates (JSON array stored as text, e.g. ["קעקוע","פירסינג","ייעוץ"])
    treatment_types: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)

    # Financial & Tax Settings
    vat_percent: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False, default=18.00, server_default="18.00")
    income_tax_percent: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False, default=10.00, server_default="10.00")
    social_security_percent: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False, default=5.00, server_default="5.00")

    # Email Settings (Resend API)
    resend_api_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    resend_from_email: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # WhatsApp / SMS Settings
    whatsapp_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    whatsapp_api_key: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Branding & Themes
    theme_primary_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#000000", server_default="#000000")
    theme_secondary_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#ffffff", server_default="#ffffff")
    logo_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Global platform design system — only meaningful on the PLATFORM_STUDIO_ID
    # row (see app/api/superadmin_routes.py's platform-settings endpoints).
    # Every regular studio's own theme_primary_color/theme_secondary_color
    # above are left untouched in the DB but no longer read for rendering —
    # the platform row's full palette (these 5 + primary/secondary/the two
    # landing_page_*_font columns above, repurposed as heading/body font)
    # is what actually renders everywhere now.
    theme_background_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#f8fafc", server_default="#f8fafc")
    theme_surface_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#ffffff", server_default="#ffffff")
    theme_text_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#0f172a", server_default="#0f172a")
    theme_text_muted_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#64748b", server_default="#64748b")
    theme_accent_color: Mapped[str] = mapped_column(String(32), nullable=False, default="#f59e0b", server_default="#f59e0b")

    # Landing Pages
    landing_page_active_template: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    landing_page_brand_color: Mapped[str | None] = mapped_column(String(7), nullable=True)
    # The owner's own words for their business, over their field's (app/services/business_types.studio_terms)
    business_terms: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    landing_page_title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    landing_page_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    
    landing_page_bg_image: Mapped[str | None] = mapped_column(String(255), nullable=True)
    landing_page_title_font: Mapped[str | None] = mapped_column(String(128), nullable=True, default="Heebo", server_default="Heebo")
    landing_page_desc_font: Mapped[str | None] = mapped_column(String(128), nullable=True, default="Assistant", server_default="Assistant")
    landing_page_image_1: Mapped[str | None] = mapped_column(String(255), nullable=True)
    landing_page_image_2: Mapped[str | None] = mapped_column(String(255), nullable=True)
    landing_page_image_3: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # AI Generation Limits
    ai_generations_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    ai_generations_reset_date: Mapped[date | None] = mapped_column(DateTime(timezone=False), nullable=True)

    # Google Calendar OAuth
    google_calendar_client_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    google_calendar_client_secret: Mapped[str | None] = mapped_column(String(255), nullable=True)
    google_calendar_refresh_token: Mapped[str | None] = mapped_column(String(255), nullable=True)

    calendar_start_hour: Mapped[str] = mapped_column(String(16), nullable=False, default="08:00", server_default="08:00")
    calendar_end_hour: Mapped[str] = mapped_column(String(16), nullable=False, default="23:00", server_default="23:00")
    # 0 = Sunday … 6 = Saturday — the monthly goal counts only these days
    work_days: Mapped[list[int]] = mapped_column(ARRAY(SmallInteger), nullable=False, default=lambda: [0, 1, 2, 3, 4, 5], server_default="{0,1,2,3,4,5}")

    # Studio Info & Policy
    studio_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    studio_map_link: Mapped[str | None] = mapped_column(Text, nullable=True)
    studio_portfolio_link: Mapped[str | None] = mapped_column(Text, nullable=True)
    bank_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    bank_branch: Mapped[str | None] = mapped_column(String(32), nullable=True)
    bank_account: Mapped[str | None] = mapped_column(String(32), nullable=True)
    cancellation_free_days: Mapped[int] = mapped_column(Integer, nullable=False, default=7, server_default="7")
    deposit_lock_days: Mapped[int] = mapped_column(Integer, nullable=False, default=7, server_default="7")

    # New Message Templates
    deposit_request_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    deposit_approved_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    points_redeem_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    non_member_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    club_invite_enabled: Mapped[bool] = mapped_column(default=True)
    # the owner's on/off for each service (app/services/service_switches.py) — all start on
    aftercare_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    club_join_gift_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    cashback_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    gift_card_sales_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    gift_voucher_design_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    club_invite_delay_minutes: Mapped[int] = mapped_column(default=30)
    points_balance_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    # BizFind & Receipt message templates
    booking_confirm_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    booking_request_approved_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    booking_request_rejected_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    waitlist_notify_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    waitlist_joined_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    receipt_link_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    pos_receipt_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    deposit_reminder_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Green API (WhatsApp via linked device)
    whatsapp_instance_id: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Deposit defaults
    deposit_fixed_amount_ils: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    deposit_min_duration_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Self-Booking (public /book/[slug] page)
    self_booking_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    self_booking_slot_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60, server_default="60")

    # Setup-progress checklist — item ids the studio deliberately dismissed
    # (JSON array of strings), so a "recommended" item they don't want
    # (e.g. self-booking) stops counting against their completion percent.
    dismissed_setup_items: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)

    # Reminder toggles — כל סטודיו שולט בנפרד
    # what a manager (admin) may do — the owner's switches (core/permissions.MANAGER_PERMISSIONS); JSON
    manager_permissions: Mapped[str | None] = mapped_column(Text, nullable=True)
    # the invitation to the BizFind app (services/app_invite.py) — on, a day after the first visit, the system's text
    app_invite_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    app_invite_delay_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=1440, server_default="1440")
    app_invite_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    # the platform's row only: BizFind in the stores — the app link (find.biz-control.com/app) leads there once set
    bizfind_ios_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    bizfind_android_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # the platform's row only: BizFind's own look, apart from BizControl's (services/bizfind_theme.py) — JSON
    bizfind_theme: Mapped[str | None] = mapped_column(Text, nullable=True)
    # the NFC attendance clock's code — on when set; only the superadmin issues it (services/nfc_clock.py)
    nfc_clock_code: Mapped[str | None] = mapped_column(Text, nullable=True)
    # a clock-in before the opening hour (calendar_start_hour) counts from it — the owner, 2026-10-19 (nfc_clock.paid_from)
    clock_from_opening: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    # the month's hours and pay to the accountant on the 1st, by itself; the month last sent so (services/payroll_report.py)
    payroll_to_accountant_auto: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    payroll_sent_month: Mapped[str | None] = mapped_column(String(7), nullable=True)
    # pay by percent also on what a client paid with club points (staff_repository) — off: only on money that came in
    # (the owner, 2026-12-31)
    commission_on_points: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # the shift schedule (services/schedule.py): the ready shifts (JSON — none: morning and evening), and until when the
    # workers send constraints for a coming week (the day, 0 = Sunday, and the hour, in the week before)
    shift_templates: Mapped[str | None] = mapped_column(Text, nullable=True)
    constraints_deadline_day: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    constraints_deadline_hour: Mapped[str | None] = mapped_column(String(5), nullable=True)
    # reports and alerts (services/attendance_report.py): late after how many minutes (none: 10), the owner's bell and the
    # worker's push when late, and a day's hours over which are overtime (none: 9)
    late_after_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    late_alert: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    overtime_after_hours: Mapped[float | None] = mapped_column(Numeric(4, 2), nullable=True)
    # the messages turned off on the message templates page — a JSON list of their ids (services/service_switches.py)
    messages_off: Mapped[str | None] = mapped_column(Text, nullable=True)
    # the morning-of reminder's hour, Israel time (the owner picks 7–10; was always 8) and a reminder about two hours
    # before — off until the owner turns it on (owner, 2026-10-12)
    same_day_reminder_hour: Mapped[int] = mapped_column(Integer, nullable=False, default=8, server_default="8")
    # the business's language — the owner's choice; a user without their own follows it (core/i18n.py)
    default_locale: Mapped[str] = mapped_column(String(5), nullable=False, default="he", server_default="he")
    reminder_2_hours_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    reminder_2h_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)
    same_day_reminder_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    reminder_1_day_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    reminder_3_days_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    reminder_7_days_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    deposit_warning_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")

    # Template לתזכורת ביום התור
    same_day_reminder_wa_template: Mapped[str | None] = mapped_column(Text, nullable=True)

    # ── Marketplace (Phase 4) ─────────────────────────────────────────────────
    marketplace_admin_hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    marketplace_visible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    marketplace_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    marketplace_city: Mapped[str | None] = mapped_column(String(64), nullable=True)
    marketplace_cover_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    marketplace_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    notification_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    marketplace_instagram: Mapped[str | None] = mapped_column(String(255), nullable=True)
    marketplace_whatsapp: Mapped[str | None] = mapped_column(String(32), nullable=True)
    marketplace_hours: Mapped[str | None] = mapped_column(Text, nullable=True)
    marketplace_facebook: Mapped[str | None] = mapped_column(String(255), nullable=True)
    marketplace_tiktok: Mapped[str | None] = mapped_column(String(255), nullable=True)
    marketplace_website: Mapped[str | None] = mapped_column(String(255), nullable=True)
    marketplace_youtube: Mapped[str | None] = mapped_column(String(255), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    studio: Mapped["Studio"] = relationship(back_populates="settings")
