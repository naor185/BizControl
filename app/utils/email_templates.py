"""Shared branded HTML email templates for all platform emails."""
import re
from html import escape

_HTML_TAG = re.compile(r"<\s*/?\s*(p|div|br|h[1-6]|table|tr|td|a|strong|b|i|em|span|ul|ol|li|html|body|img|hr)\b", re.I)
_URL = re.compile(r"https?://[^\s<]+")


def text_as_email_html(text: str) -> str:
    """A text written as plain lines — an owner's own message, a class notice — as an e-mail body: its line
    breaks kept and its links clickable (sent as it is, e-mail programs run it into one line). A body that is
    already HTML is returned unchanged."""
    if not text or _HTML_TAG.search(text):
        return text
    body = _URL.sub(lambda m: f'<a href="{m.group(0)}">{m.group(0)}</a>', escape(text)).replace("\n", "<br>")
    return f'<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#111;">{body}</div>'


def _email_base(title: str, body_html: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="he">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <!-- Every color here is chosen deliberately (the dark header IS supposed
       to be dark) — without these, Gmail/Outlook's automatic dark-mode
       re-coloring of HTML email can invert or blend inline colors into
       their background (e.g. white text disappearing on a navy header it
       decided to lighten), making the message look blank even though the
       markup and content are intact. This opts every email in the product
       out of that auto-recoloring instead of fighting it per-color. -->
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <style>:root {{ color-scheme: light; supported-color-schemes: light; }}</style>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;direction:rtl;text-align:right;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:40px 16px;direction:rtl;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;direction:rtl;">

        <!-- Header -->
        <tr><td style="background:#0f172a;border-radius:16px 16px 0 0;padding:28px 32px;text-align:center;">
          <div style="font-size:28px;font-weight:900;color:#ffffff;letter-spacing:-1px;">BizControl</div>
          <div style="font-size:13px;color:#94a3b8;margin-top:4px;">ניהול העסק שלך, בפשטות</div>
        </td></tr>

        <!-- Body -->
        <tr><td style="background:#ffffff;padding:36px 32px;border-right:1px solid #e2e8f0;border-left:1px solid #e2e8f0;direction:rtl;text-align:right;">
          <h2 style="margin:0 0 8px;font-size:22px;color:#0f172a;text-align:right;">{title}</h2>
          {body_html}
        </td></tr>

        <!-- Footer -->
        <tr><td style="background:#f8fafc;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:20px 32px;text-align:center;">
          <p style="margin:0;font-size:12px;color:#94a3b8;">הודעה זו נשלחה אוטומטית ממערכת BizControl.<br>אם לא ביקשת הודעה זו, ניתן להתעלם ממנה.</p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>"""


def welcome_email_html(name: str, studio_name: str, slug: str, email: str,
                       tmp_password: str, set_pw_link: str, frontend_url: str) -> str:
    body = f"""
      <p style="color:#475569;font-size:15px;margin:0 0 20px;">שלום <strong>{name}</strong>,</p>
      <p style="color:#475569;font-size:15px;margin:0 0 24px;">
        הסטודיו <strong style="color:#0f172a;">{studio_name}</strong> נוצר בהצלחה במערכת BizControl.
        להלן פרטי הגישה שלך:
      </p>

      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:28px;">
        <tr><td style="padding:24px 28px;">
          <table width="100%" cellpadding="6" cellspacing="0">
            <tr>
              <td style="font-size:13px;color:#64748b;width:45%;padding:8px 0;border-bottom:1px solid #e2e8f0;">🌐 כתובת האתר</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;"><a href="{frontend_url}" style="color:#3b82f6;text-decoration:none;">{frontend_url}</a></td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">🏠 מזהה סטודיו</td>
              <td style="font-size:14px;color:#0f172a;font-weight:bold;font-family:monospace;border-bottom:1px solid #e2e8f0;">{slug}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">📧 אימייל</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{email}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;">🔑 סיסמה זמנית</td>
              <td style="font-size:14px;color:#dc2626;font-weight:bold;font-family:monospace;">{tmp_password}</td>
            </tr>
          </table>
        </td></tr>
      </table>

      <p style="color:#475569;font-size:14px;margin:0 0 20px;">
        ⚠️ <strong>מומלץ בחום</strong> להגדיר סיסמה אישית מיד לאחר הכניסה הראשונה:
      </p>

      <div style="text-align:center;margin:24px 0;">
        <a href="{set_pw_link}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:15px;letter-spacing:0.3px;">
          🔐 הגדר סיסמה אישית
        </a>
      </div>

      <p style="font-size:12px;color:#94a3b8;margin:16px 0 0;text-align:center;">
        הקישור תקף ל-72 שעות. לאחר מכן ניתן לבקש קישור חדש דרך "שכחתי סיסמה".
      </p>
    """
    return _email_base("ברוך הבא ל-BizControl! 🎉", body)


def reset_password_email_html(name: str, reset_link: str) -> str:
    body = f"""
      <p style="color:#475569;font-size:15px;margin:0 0 20px;">שלום <strong>{name}</strong>,</p>
      <p style="color:#475569;font-size:15px;margin:0 0 24px;">
        קיבלנו בקשה לאיפוס הסיסמה שלך ב-BizControl.<br>
        לחץ על הכפתור כדי להגדיר סיסמה חדשה:
      </p>

      <div style="text-align:center;margin:28px 0;">
        <a href="{reset_link}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:15px;">
          🔐 הגדר סיסמה חדשה
        </a>
      </div>

      <p style="font-size:13px;color:#64748b;text-align:center;margin:16px 0;">
        הקישור תקף ל-72 שעות.
      </p>
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:0;">
        אם לא ביקשת איפוס סיסמה — התעלם מהודעה זו. הסיסמה לא תשתנה.
      </p>
    """
    return _email_base("איפוס סיסמה — BizControl", body)


def new_club_member_email_html(studio_name: str, member_name: str, phone: str, email: str, points: int, joined_at: str) -> str:
    email_row = f'<tr><td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">📧 אימייל</td><td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{email}</td></tr>' if email else ""
    body = f"""
      <p style="color:#475569;font-size:15px;margin:0 0 20px;">חבר/ה חדש/ה הצטרפ/ה למועדון הלקוחות של <strong style="color:#0f172a;">{studio_name}</strong>!</p>

      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:24px;">
        <tr><td style="padding:20px 24px;">
          <table width="100%" cellpadding="6" cellspacing="0">
            <tr>
              <td style="font-size:13px;color:#64748b;width:40%;padding:8px 0;border-bottom:1px solid #e2e8f0;">👤 שם מלא</td>
              <td style="font-size:14px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{member_name}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">📱 טלפון</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{phone or "—"}</td>
            </tr>
            {email_row}
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">⭐ נקודות התחלה</td>
              <td style="font-size:13px;color:#10b981;font-weight:bold;border-bottom:1px solid #e2e8f0;">{points} נקודות</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;">🕐 זמן הצטרפות</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;">{joined_at}</td>
            </tr>
          </table>
        </td></tr>
      </table>

      <p style="font-size:13px;color:#94a3b8;margin:0;text-align:center;">
        ניתן לצפות בפרטי הלקוח בפאנל הניהול של BizControl.
      </p>
    """
    return _email_base(f"🎉 חבר/ה חדש/ה הצטרפ/ה למועדון — {studio_name}", body)


def invite_user_email_html(name: str, studio_name: str, role_he: str, set_pw_link: str) -> str:
    body = f"""
      <p style="color:#475569;font-size:15px;margin:0 0 20px;">שלום <strong>{name}</strong>,</p>
      <p style="color:#475569;font-size:15px;margin:0 0 24px;">
        הוזמנת להצטרף לסטודיו <strong style="color:#0f172a;">{studio_name}</strong> ב-BizControl
        בתפקיד <strong>{role_he}</strong>.
      </p>

      <div style="text-align:center;margin:28px 0;">
        <a href="{set_pw_link}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:15px;">
          ✅ הגדר סיסמה והתחבר למערכת
        </a>
      </div>

      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:16px 0 0;">
        הקישור תקף ל-72 שעות.
      </p>
    """
    return _email_base(f"הוזמנת ל-{studio_name}! 🎉", body)


def verify_email_html(name: str, verify_link: str, code: str | None = None) -> str:
    # the code too — typed in BizControl when the phone's mail app doesn't open the link (the owner, 2026-12-03)
    code_html = f"""
      <p style="font-size:14px;color:#475569;text-align:center;margin:24px 0 8px;">או הקלידו ב-BizControl את הקוד:</p>
      <div style="text-align:center;margin:0 0 8px;">
        <span dir="ltr" style="display:inline-block;font-family:'Courier New',monospace;font-size:32px;font-weight:bold;letter-spacing:8px;color:#0f172a;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:12px;padding:12px 22px;">{code}</span>
      </div>""" if code else ""
    body = f"""
      <p style="color:#475569;font-size:15px;margin:0 0 20px;">שלום <strong>{name}</strong>,</p>
      <p style="color:#475569;font-size:15px;margin:0 0 24px;">
        תודה שנרשמת ל-BizControl! 🎉<br>
        כדי להשלים את ההרשמה ולוודא שנוכל לשלוח לך עדכונים, נא לאמת את כתובת המייל שלך:
      </p>

      <div style="text-align:center;margin:28px 0;">
        <a href="{verify_link}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:15px;">
          ✅ אמת את כתובת המייל
        </a>
      </div>
{code_html}
      <p style="font-size:13px;color:#64748b;text-align:center;margin:16px 0;">
        {"הקישור והקוד תקפים ל-7 ימים." if code else "הקישור תקף ל-7 ימים."}
      </p>
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:0;">
        אם לא נרשמת ל-BizControl — ניתן להתעלם מהודעה זו.
      </p>
    """
    return _email_base("אימות כתובת המייל — BizControl", body)


def new_business_admin_email_html(business_name: str, owner_name: str, email: str,
                                  phone: str, plan_label: str, city: str) -> str:
    body = f"""
      <p style="color:#475569;font-size:15px;margin:0 0 24px;">נרשם עסק חדש למערכת דרך BizFind: 🎉</p>

      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:24px;">
        <tr><td style="padding:20px 24px;">
          <table width="100%" cellpadding="6" cellspacing="0">
            <tr>
              <td style="font-size:13px;color:#64748b;width:40%;padding:8px 0;border-bottom:1px solid #e2e8f0;">🏢 שם העסק</td>
              <td style="font-size:14px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{business_name}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">👤 בעל העסק</td>
              <td style="font-size:14px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{owner_name}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">📧 מייל</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{email}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">📱 טלפון</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;" dir="ltr">{phone}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;border-bottom:1px solid #e2e8f0;">📍 עיר</td>
              <td style="font-size:13px;color:#0f172a;font-weight:bold;border-bottom:1px solid #e2e8f0;">{city}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:#64748b;padding:8px 0;">💼 תכנית</td>
              <td style="font-size:14px;color:#0f172a;font-weight:bold;">{plan_label}</td>
            </tr>
          </table>
        </td></tr>
      </table>
    """
    return _email_base("עסק חדש נרשם למערכת 🚀", body)
