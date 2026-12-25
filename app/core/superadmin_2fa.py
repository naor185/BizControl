"""Two-step sign-in is a must for the superadmin (the commercial plan, phase 0, S04 — the owner, 2026-12-25).

A superadmin without it signs in with the password as always and reaches only the sign-in routes (/api/auth/…: who am
I, set up, turn on, sign out) — the superadmin's screens show the setup right away (web
components/admin/SuperadminTwoFactorGate), so no one is locked out. Every other request is refused until it is on
(core/auth_deps.get_current_user — one place, so the superadmin-only checks inside other routes are covered too). And
it can't be turned off for a superadmin.

On by default — in production and everywhere else. SUPERADMIN_REQUIRE_2FA=0 turns the rule off; only the automatic
tests do that (tests/conftest.py), and test_superadmin_2fa.py checks the rule itself with it on.

Lost the phone: the only way back is a one-time change on the server (start.py), with the owner's approval."""
from __future__ import annotations

import os

ALLOWED_PREFIX = "/api/auth/"
REQUIRED = "2fa_required"


def enforced() -> bool:
    return os.getenv("SUPERADMIN_REQUIRE_2FA", "1").strip() != "0"


def needs_setup(user) -> bool:
    return getattr(user, "role", None) == "superadmin" and enforced() and not getattr(user, "totp_secret", None)
