"""Meta's official WhatsApp (Cloud API) — the only place that talks to graph.facebook.com. No database and no routing
here: who sends through it, with which template, and what happened to the message is services/whatsapp_center.

An error says whether trying again is safe (`retry`): a request that never left, or a limit, may be tried again; a
refusal is final; and when Meta took the request but the answer was lost the message may be on its way — trying again
could send it twice, so it is not retried."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = "https://graph.facebook.com"
_TRY_AGAIN = {4, 80007, 130429, 131016, 131048, 131056, 133016}      # limits, or Meta's service being down

# what the superadmin reads instead of a bare number
EXPLAIN = {
    10: "למפתח אין הרשאה לפעולה הזאת", 100: "Meta לא מכירה את המזהה, או שלמפתח אין גישה אליו",
    190: "המפתח של Meta לא תקף או שפג תוקפו", 200: "למפתח אין הרשאה לפעולה הזאת",
    130429: "נשלחו יותר מדי הודעות בזמן קצר", 131026: "ההודעה לא ניתנת למסירה (אין WhatsApp במספר, או גרסה ישנה)",
    131030: "המספר לא ברשימת נמעני הבדיקה ב-Meta", 131031: "החשבון נעול על ידי Meta",
    131042: "חסר אמצעי תשלום או שיש בעיית חיוב בחשבון Meta", 131047: "עברו יותר מ-24 שעות מההודעה האחרונה של הלקוח",
    131049: "Meta בחרה לא למסור את ההודעה כדי לא להעמיס על הלקוח", 131056: "נשלחו יותר מדי הודעות לאותו לקוח",
    132000: "מספר השדות לא תואם לתבנית", 132001: "התבנית לא קיימת או עוד לא אושרה",
    132015: "התבנית מושהית בגלל איכות נמוכה", 132016: "התבנית נחסמה בגלל איכות נמוכה",
    133010: "המספר עוד לא הופעל ב-Cloud API", 133005: "קוד ה-PIN שגוי",
}


class MetaError(RuntimeError):
    def __init__(self, message: str, code: int | None = None, retry: bool = False):
        super().__init__(message)
        self.code, self.retry = code, retry

    @property
    def no_retry(self) -> bool:
        return not self.retry


def explain(code: int | None, fallback: str = "") -> str:
    text = EXPLAIN.get(code or 0) or fallback or "Meta דחתה את הבקשה"
    return f"{text} (Meta {code})" if code else text


def normalize_phone(value: str) -> str:
    """0501234567 / +972 50-123-4567 → 972501234567"""
    clean = re.sub(r"[^\d]", "", (value or "").replace("@c.us", ""))
    if clean.startswith("0"):
        clean = "972" + clean[1:]
    if not re.fullmatch(r"[1-9]\d{7,14}", clean):
        raise ValueError("מספר הטלפון לא תקין")
    return clean


def call(method: str, path: str, token: str, payload: dict | None = None, params: dict | None = None) -> dict:
    version = os.getenv("META_GRAPH_VERSION", "v27.0")
    url = f"{BASE}/{version}/{path}" + (f"?{urlencode(params)}" if params else "")
    req = Request(url, method=method, data=json.dumps(payload).encode() if payload is not None else None,
                  headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=15) as res:
            data = json.loads(res.read() or b"{}")
    except HTTPError as e:
        code, said = None, ""
        try:
            err = json.loads(e.read()).get("error", {})
            code = err.get("code") if isinstance(err.get("code"), int) else None
            said = str(err.get("error_user_msg") or (err.get("error_data") or {}).get("details") or err.get("message") or "")[:300]
        except Exception:
            pass
        raise MetaError(explain(code, said or f"HTTP {e.code}"), code, retry=code in _TRY_AGAIN or e.code == 429) from None
    except URLError:                      # the connection itself failed — nothing reached Meta
        raise MetaError("אין חיבור ל-Meta כרגע", retry=True) from None
    except (OSError, ValueError):         # sent, and the answer was lost or unreadable
        raise MetaError("Meta לא החזירה תשובה ברורה — לא ידוע אם ההודעה יצאה, ולכן היא לא נשלחת שוב לבד") from None
    return data if isinstance(data, dict) else {}


# ── sending ──────────────────────────────────────────────────────────────────

def _send(phone_number_id: str, token: str, to: str, content: dict) -> str:
    data = call("POST", f"{phone_number_id}/messages", token,
                {"messaging_product": "whatsapp", "recipient_type": "individual", "to": to, **content})
    try:
        wamid = data["messages"][0]["id"]
    except (KeyError, IndexError, TypeError):
        wamid = None
    if not isinstance(wamid, str) or not wamid:
        raise MetaError("Meta לא החזירה מספר הודעה — לא ידוע אם היא יצאה, ולכן היא לא נשלחת שוב לבד")
    return wamid


def send_template(phone_number_id: str, token: str, to: str, name: str, language: str, params: list[str],
                  code: bool = False) -> str:
    components = []
    if params:
        values = [{"type": "text", "text": p} for p in params]
        components.append({"type": "body", "parameters": values})
        if code:        # a one-time code goes in twice: in the text, and in the "copy" button
            components.append({"type": "button", "sub_type": "url", "index": "0", "parameters": values})
    template = {"name": name, "language": {"code": language}}
    if components:
        template["components"] = components
    return _send(phone_number_id, token, to, {"type": "template", "template": template})


def send_text(phone_number_id: str, token: str, to: str, body: str) -> str:
    return _send(phone_number_id, token, to, {"type": "text", "text": {"body": body[:4096], "preview_url": True}})


# ── the account ──────────────────────────────────────────────────────────────

def _pages(path: str, token: str, params: dict) -> list[dict]:
    rows, after = [], None
    for _ in range(10):
        data = call("GET", path, token, params={**params, "limit": 100, **({"after": after} if after else {})})
        rows += data.get("data") or []
        paging = data.get("paging") or {}
        after = (paging.get("cursors") or {}).get("after") if paging.get("next") else None
        if not after:
            break
    return rows


def number_state(phone_number_id: str, waba_id: str, token: str) -> dict:
    """What Meta says right now about a number and its account."""
    if phone_number_id not in {str(n.get("id")) for n in _pages(f"{waba_id}/phone_numbers", token, {"fields": "id"})}:
        raise MetaError("המספר הזה לא שייך לחשבון ה-WhatsApp שהוזן (WABA)")
    n = call("GET", phone_number_id, token, params={
        "fields": "display_phone_number,verified_name,quality_rating,status,name_status,code_verification_status"})
    out = {k: n.get(k) for k in ("display_phone_number", "verified_name", "quality_rating", "status", "name_status",
                                 "code_verification_status")}
    # details some accounts or versions don't give — their absence never hides the rest
    for key, path, field in (("limit", phone_number_id, "whatsapp_business_manager_messaging_limit"),
                             ("review", waba_id, "account_review_status"),
                             ("verification", waba_id, "business_verification_status")):
        try:
            out[key] = call("GET", path, token, params={"fields": field}).get(field)
        except MetaError:
            out[key] = None
    out["webhook"] = bool(call("GET", f"{waba_id}/subscribed_apps", token).get("data"))
    return out


def subscribe(waba_id: str, token: str) -> None:
    call("POST", f"{waba_id}/subscribed_apps", token, {})


WEBHOOK_FIELDS = ("messages", "message_template_status_update", "template_category_update")


def app_token(token: str, app_secret: str) -> tuple[str, str]:
    """(the app's id, the app's own token) — the app is the one the access token was made for."""
    app_id = str(call("GET", "app", token, params={"fields": "id"}).get("id") or "")
    if not app_id:
        raise MetaError("Meta לא החזירה את האפליקציה של המפתח")
    return app_id, f"{app_id}|{app_secret}"


def set_webhook(token: str, app_secret: str, url: str, verify_token: str) -> None:
    """Points the app's WhatsApp reports at us. Meta calls the address with the verify token before it agrees."""
    app_id, own = app_token(token, app_secret)
    call("POST", f"{app_id}/subscriptions", own, {"object": "whatsapp_business_account", "callback_url": url,
                                                  "verify_token": verify_token, "fields": ",".join(WEBHOOK_FIELDS)})
    for s in call("GET", f"{app_id}/subscriptions", own).get("data") or []:
        if s.get("object") == "whatsapp_business_account" and s.get("callback_url") == url and s.get("active"):
            if set(WEBHOOK_FIELDS) <= {f.get("name") if isinstance(f, dict) else f for f in s.get("fields") or []}:
                return
    raise MetaError("Meta לא אישרה את חיבור הדיווחים. אפשר לחבר ידנית במסך של Meta")


def find_numbers(token: str, app_secret: str) -> list[dict]:
    """The numbers this access token may use, with their account — so nobody has to copy ids."""
    info = call("GET", "debug_token", app_token(token, app_secret)[1], params={"input_token": token}).get("data") or {}
    wabas = {str(i) for g in info.get("granular_scopes") or [] if g.get("scope") == "whatsapp_business_management"
             for i in g.get("target_ids") or []}
    if not wabas:      # Meta leaves the list out when the permission covers everything
        wabas = {str(r["id"]) for r in _pages("me/assigned_whatsapp_business_accounts", token, {"fields": "id"})}
    found = []
    for waba in sorted(wabas):
        try:
            name = call("GET", waba, token, params={"fields": "name"}).get("name")
            rows = _pages(f"{waba}/phone_numbers", token, {"fields": "id,display_phone_number,verified_name"})
        except MetaError:
            continue      # an account the token can't open doesn't hide the others
        found += [{"waba_id": waba, "account": name, "phone_number_id": str(r["id"]), "phone": r.get("display_phone_number"),
                   "name": r.get("verified_name")} for r in rows]
    return found


def register(phone_number_id: str, token: str, pin: str) -> None:
    call("POST", f"{phone_number_id}/register", token, {"messaging_product": "whatsapp", "pin": pin})


def templates(waba_id: str, token: str) -> list[dict]:
    return _pages(f"{waba_id}/message_templates", token, {"fields": "name,language,status,category,rejected_reason"})


def create_template(waba_id: str, token: str, payload: dict) -> dict:
    return call("POST", f"{waba_id}/message_templates", token, payload)


def signature_ok(app_secret: str | None, body: bytes, header: str | None) -> bool:
    if not app_secret or not header or not header.startswith("sha256="):
        return False
    good = hmac.new(app_secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(good.encode(), header[7:].encode("utf-8", "replace"))
