"""The messages Meta approves in advance. A business may write to a client first only with an approved template — free
text goes only within 24 hours of the client's own message. So each kind of message in the queue has a template here
with its fields; a kind without one is listed in the WhatsApp center and never goes out as something else.

Text rules of Meta kept here: a field never opens or closes the text, and a field's value has no line breaks."""
from __future__ import annotations

import re
from dataclasses import dataclass

EXAMPLE = {"client": {"he": "נועה", "en": "Noa"}, "business": {"he": "סטודיו לדוגמה", "en": "Example Studio"},
           "date": {"he": "15/03/2027", "en": "15/03/2027"}, "time": {"he": "14:30", "en": "14:30"},
           "link": {"he": "https://www.biz-control.com/pay/example", "en": "https://www.biz-control.com/pay/example"},
           "code": {"he": "123456", "en": "123456"}}


@dataclass(frozen=True)
class Template:
    key: str
    label: str
    name: str
    params: tuple[str, ...]
    he: str
    en: str
    category: str = "UTILITY"

    def text(self, lang: str) -> str:
        return self.en if lang == "en" else self.he


CODE = Template("code", "קוד אימות", "bc_login_code_v1", ("code",), "", "", "AUTHENTICATION")

_ALL = (
    CODE,
    Template("connection_test", "בדיקת חיבור", "bizcontrol_whatsapp_connection_test", (),
             "זוהי הודעת בדיקה של חיבור WhatsApp למערכת BizControl. אין צורך להשיב.",
             "This is a test message for the WhatsApp connection to BizControl. No reply is needed."),
    Template("appt_confirmed", "אישור תור", "bc_appt_confirmed_v1", ("client", "business", "date", "time"),
             "היי {client}, התור שלך ב{business} נקבע בהצלחה לתאריך {date} בשעה {time}. נתראה!",
             "Hi {client}, your appointment at {business} is booked for {date} at {time}. See you then!"),
    Template("appt_moved", "שינוי מועד", "bc_appt_moved_v1", ("client", "business", "date", "time"),
             "היי {client}, התור שלך ב{business} עבר למועד חדש: {date} בשעה {time}. נתראה!",
             "Hi {client}, your appointment at {business} has moved to {date} at {time}. See you then!"),
    Template("appt_canceled", "ביטול תור", "bc_appt_canceled_v1", ("client", "business", "date", "time"),
             "היי {client}, התור שלך ב{business} בתאריך {date} בשעה {time} בוטל. לקביעת מועד חדש אפשר לפנות לעסק.",
             "Hi {client}, your appointment at {business} on {date} at {time} was canceled. Contact the business to rebook."),
    Template("appt_reminder", "תזכורת לתור", "bc_appt_reminder_v1", ("client", "business", "date", "time"),
             "היי {client}, תזכורת לתור שלך ב{business} בתאריך {date} בשעה {time}. נתראה!",
             "Hi {client}, a reminder of your appointment at {business} on {date} at {time}. See you then!"),
    Template("deposit_request", "בקשת מקדמה", "bc_deposit_request_v1", ("client", "business", "date", "time", "link"),
             "היי {client}, התור שלך ב{business} בתאריך {date} בשעה {time} ממתין למקדמה. לתשלום ולאישור התור: {link} תודה!",
             "Hi {client}, your appointment at {business} on {date} at {time} is waiting for a deposit. Pay and confirm here: {link} Thank you!"),
    Template("deposit_approved", "המקדמה אושרה", "bc_deposit_approved_v1", ("client", "business", "date", "time"),
             "היי {client}, המקדמה התקבלה והתור שלך ב{business} מאושר: {date} בשעה {time}. נתראה!",
             "Hi {client}, your deposit was received and your appointment at {business} is confirmed: {date} at {time}. See you then!"),
    Template("payment_request", "בקשת תשלום", "bc_payment_request_v1", ("client", "business", "link"),
             "היי {client}, הנה הקישור לתשלום על הרכישה שלך ב{business}: {link} תודה!",
             "Hi {client}, here is the payment link for your purchase at {business}: {link} Thank you!"),
    Template("receipt", "קבלה", "bc_receipt_v1", ("client", "business", "link"),
             "היי {client}, הקבלה על התשלום שלך ב{business} מוכנה לצפייה: {link} תודה!",
             "Hi {client}, the receipt for your payment at {business} is ready: {link} Thank you!"),
    Template("payment_received", "התשלום התקבל", "bc_payment_received_v1", ("client", "business"),
             "היי {client}, התשלום שלך ב{business} התקבל. תודה!",
             "Hi {client}, your payment at {business} was received. Thank you!"),
    Template("health_form", "הצהרת בריאות", "bc_health_form_v1", ("client", "business", "link"),
             "היי {client}, לפני הטיפול ב{business} צריך למלא הצהרת בריאות קצרה: {link} תודה!",
             "Hi {client}, before your treatment at {business} please fill in a short health form: {link} Thank you!"),
    Template("waitlist_joined", "הצטרפות לרשימת המתנה", "bc_waitlist_joined_v1", ("business",),
             "היי, נרשמת לרשימת ההמתנה של {business}. נעדכן אותך כשיתפנה מקום.",
             "Hi, you are on the waiting list of {business}. We will let you know when a place opens."),
    Template("waitlist_open", "התפנה מקום", "bc_waitlist_open_v1", ("client", "business"),
             "היי {client}, התפנה מקום ב{business} בהמשך להרשמה שלך לרשימת ההמתנה. לקביעת התור אפשר לפנות לעסק.",
             "Hi {client}, a place opened at {business}, following your waiting list request. Contact the business to book."),
    Template("request_approved", "בקשת תור אושרה", "bc_request_approved_v1", ("business",),
             "היי, הבקשה שלך לתור ב{business} אושרה. לכל שאלה אפשר לפנות לעסק.",
             "Hi, your appointment request at {business} was approved. For any question, contact the business."),
    Template("request_declined", "בקשת תור לא אושרה", "bc_request_declined_v1", ("business",),
             "היי, הבקשה שלך לתור ב{business} לא אושרה הפעם. לתיאום מועד אחר אפשר לפנות לעסק.",
             "Hi, your appointment request at {business} was not approved this time. Contact the business for another time."),
    Template("team_update", "עדכון לצוות העסק", "bc_team_update_v1", ("business",),
             "עדכון מ-BizControl: יש פעילות חדשה בעסק {business}. הפרטים מחכים לך במערכת.",
             "An update from BizControl: there is new activity at {business}. The details are waiting in the system."),
)
TEMPLATES = {t.key: t for t in _ALL}

# the queue's kinds → the template (in order: the first whose fields are all known)
KINDS: dict[str, tuple[str, ...]] = {
    "appt_confirmed": ("appt_confirmed",), "new_appointment": ("appt_confirmed",),
    "appt_moved": ("appt_moved",), "reschedule": ("appt_moved",),
    "appt_canceled": ("appt_canceled",), "appointment_cancelled": ("appt_canceled",),
    **{k: ("appt_reminder",) for k in ("1day", "3day", "7day", "same_day", "2hours")},
    "deposit_request": ("deposit_request",), "deposit_24h": ("deposit_request",), "deposit_approved": ("deposit_approved",),
    "payment_request": ("payment_request",), "receipt_link": ("receipt",), "gift_card_receipt_link": ("receipt",),
    "pos_receipt": ("payment_received",), "post_payment": ("payment_received",),
    "health_form": ("health_form",), "waitlist_joined": ("waitlist_joined",), "waitlist_join": ("waitlist_joined",),
    "waitlist_notify": ("waitlist_open",), "request_approved": ("request_approved",),
    "request_declined": ("request_declined",),
    **{k: ("team_update",) for k in ("booking_new_notification", "booking_request_new", "task_assigned", "task_overdue",
                                      "task_done", "schedule_published", "swap_request", "swap_answer", "request_decided",
                                      "late_nudge", "deposit_reported", "payment_request_reported", "card_payment", "new_lead")},
}
KIND_LABELS = {
    "aftercare": "הוראות טיפול אחרי התור", "points_balance": "יתרת נקודות", "points_celebration": "צבירת נקודות",
    "club_welcome": "ברוכים הבאים למועדון", "gift_card_voucher": "שובר מתנה", "gift_card_buyer_thanks": "תודה לקונה שובר",
    "lucky_win": "זכייה במועדון המזל", "manual": "הודעה ידנית מכרטיס הלקוח", "crm": "הודעה מ-BizControl לבעל העסק",
    "broadcast": "תפוצה", "club_invite": "הזמנה למועדון", "app_invite": "הזמנה לאפליקציה", "birthday": "יום הולדת",
    "notify": "שיעורים ומנויים", "other": "הודעה בלי סוג", "no_show": "אי הגעה",
    "1day": "תזכורת יום לפני", "3day": "תזכורת 3 ימים לפני", "7day": "תזכורת שבוע לפני", "same_day": "תזכורת ביום התור",
    "2hours": "תזכורת שעתיים לפני", "deposit_24h": "תזכורת מקדמה", "pos_receipt": "תודה על רכישה בקופה",
}


def group(kind: str | None) -> str:
    """The kind as the center counts it: every birthday together, every class notice together."""
    if not kind:
        return "other"
    return "birthday" if kind.startswith("birthday") else "notify" if kind.startswith("notify-") else kind


def label(kind: str) -> str:
    if kind in KIND_LABELS:
        return KIND_LABELS[kind]
    return TEMPLATES[KINDS[kind][0]].label if kind in KINDS else kind


def clean(value) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:500]


def creation_payload(t: Template, lang: str) -> dict:
    """What Meta gets to approve one template in one language."""
    base = {"name": t.name, "language": lang, "category": t.category}
    if t is CODE:
        return {**base, "components": [
            {"type": "BODY", "add_security_recommendation": True},
            {"type": "FOOTER", "code_expiration_minutes": 10},
            {"type": "BUTTONS", "buttons": [{"type": "OTP", "otp_type": "COPY_CODE"}]}]}
    body = t.text(lang)
    for i, p in enumerate(t.params, 1):
        body = body.replace("{%s}" % p, "{{%d}}" % i)
    component = {"type": "BODY", "text": body}
    if t.params:
        component["example"] = {"body_text": [[EXAMPLE[p][lang] for p in t.params]]}
    return {**base, "components": [component]}
