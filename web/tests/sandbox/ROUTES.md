# רשימת מעקב — כל הנתיבים

נוצר אוטומטית מריצת סביבת הבדיקה המבודדת (2026-12-25T02-20-05-801Z). 104 נתיבים (81 ב-BizControl, 23 ב-BizFind) ועוד תצוגות לפי תפקיד.

**סימנים:** ✅ צולם, נתוני דמה מלאים · ⚠️ צולם, חלק מהנתונים חסרים (המסך ביקש משהו שאין לו נתוני דמה) · ❌ שגיאה בדף או ניסיון פנייה החוצה · ↪ הפניה (נבדק לאן היא מובילה) · — לא נבדק בריצה הזו.

**עמודות לשדרוג (ימולאו בשלבים הבאים):** מעטפת · ערכי עיצוב · רכיבים משותפים · טלפון · מחשב · נגישות.

| # | אתר | נתיב | סוג | משתמש | מחשב | טלפון | הערות | עיצוב חדש |
|---|---|---|---|---|---|---|---|---|
| 1 | BizControl | `/` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/calendar (צפוי /calendar) | — |
| 2 | BizControl | `/dashboard` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/dashboard/setup-progress, /api/marketplace/my/analytics | — |
| 3 | BizControl | `/calendar` | מסך | בעלים | ✅ | ✅ |  | — |
| 4 | BizControl | `/pos` | מסך | בעלים | ✅ | ✅ |  | — |
| 5 | BizControl | `/clients` | מסך | בעלים | ✅ | ✅ |  | — |
| 6 | BizControl | `/clients/[id]` | רשומה | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/clients/00000000-0000-4000-8000-000000000100/profile | — |
| 7 | BizControl | `/clients/analytics` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/clients/analytics, /api/dashboard/consultation-conversion | — |
| 8 | BizControl | `/clients/club` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/clients?tab=club (צפוי /clients?tab=club) | — |
| 9 | BizControl | `/clients/lucky` | מסך | בעלים | ✅ | ✅ |  | — |
| 10 | BizControl | `/clients/lucky/[id]` | רשומה | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/lucky-club/draws/00000000-0000-4000-8000-00000000d000 | — |
| 11 | BizControl | `/clients/lucky/[id]/show` | רשומה | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/lucky-club/draws/00000000-0000-4000-8000-00000000d000 | — |
| 12 | BizControl | `/clients/marketing-optouts` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/clients/marketing-optouts | — |
| 13 | BizControl | `/team` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/staff/today | — |
| 14 | BizControl | `/team/payroll` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/team?tab=pay (צפוי /team?tab=pay) · חסרים נתוני דמה: /api/staff/payroll | — |
| 15 | BizControl | `/business` | מסך | בעלים | ✅ | ✅ |  | — |
| 16 | BizControl | `/services` | מסך | בעלים | ✅ | ✅ |  | — |
| 17 | BizControl | `/products` | מסך | בעלים | ✅ | ✅ |  | — |
| 18 | BizControl | `/payments` | מסך | בעלים | ✅ | ✅ |  | — |
| 19 | BizControl | `/invoices` | מסך | בעלים | ✅ | ✅ |  | — |
| 20 | BizControl | `/expenses` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/expenses/summary, /api/dashboard/stats, /api/goals/progress | — |
| 21 | BizControl | `/obligations` | מסך | בעלים | ✅ | ✅ |  | — |
| 22 | BizControl | `/gift-cards` | מסך | בעלים | ✅ | ✅ |  | — |
| 23 | BizControl | `/wallet` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/wallet-design, /api/studio/automation/settings, /api/wallet-design/status | — |
| 24 | BizControl | `/wait-list` | מסך | בעלים | ✅ | ✅ |  | — |
| 25 | BizControl | `/classes` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/classes/rooms, /api/classes/settings | — |
| 26 | BizControl | `/classes/settings` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/classes/settings, /api/classes/notifications · חסרים נתוני דמה: /api/classes/notifications, /api/classes/settings | — |
| 27 | BizControl | `/broadcasts` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/broadcasts/templates | — |
| 28 | BizControl | `/message-templates` | מסך | בעלים | ✅ | ✅ |  | — |
| 29 | BizControl | `/calls` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/calls | — |
| 30 | BizControl | `/analytics/business` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/dashboard/advanced, /api/dashboard/analytics | — |
| 31 | BizControl | `/activity` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/activity | — |
| 32 | BizControl | `/automation` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/security/pin/status | — |
| 33 | BizControl | `/billing` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/billing/status, /api/billing/plans | — |
| 34 | BizControl | `/export` | מסך | בעלים | ✅ | ✅ |  | — |
| 35 | BizControl | `/migration` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/migrations/connectors, /api/migrations | — |
| 36 | BizControl | `/help` | מסך | בעלים | ✅ | ✅ |  | — |
| 37 | BizControl | `/settings/email` | מסך | בעלים | ✅ | ✅ |  | — |
| 38 | BizControl | `/settings/health-form` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/health-form | — |
| 39 | BizControl | `/health-declarations/[id]` | רשומה | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/health-declarations/00000000-0000-4000-8000-00000000d000 | — |
| 40 | BizControl | `/integrations/google-calendar` | מסך | בעלים | ✅ | ✅ |  | — |
| 41 | BizControl | `/onboarding` | מסך | בעלים | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/marketplace/studio/onboarding | — |
| 42 | BizControl | `/suspended` | מסך | בעלים | ✅ | ✅ |  | — |
| 43 | BizControl | `/booking-requests` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/dashboard (צפוי /dashboard) · חסרים נתוני דמה: /api/dashboard/setup-progress, /api/marketplace/my/analytics | — |
| 44 | BizControl | `/leads` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/dashboard (צפוי /dashboard) · חסרים נתוני דמה: /api/dashboard/setup-progress, /api/marketplace/my/analytics | — |
| 45 | BizControl | `/setup` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/dashboard (צפוי /dashboard) · חסרים נתוני דמה: /api/dashboard/setup-progress, /api/marketplace/my/analytics | — |
| 46 | BizControl | `/overview` | הפניה | בעלים | ↪ | ↪ | הגיע ל-/dashboard (צפוי /dashboard) · חסרים נתוני דמה: /api/dashboard/setup-progress, /api/marketplace/my/analytics | — |
| 47 | BizControl | `/my-shifts` | מסך | עובד (אמן) | ✅ | ✅ |  | — |
| 48 | BizControl | `/admin` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/stats, /api/admin/charts | — |
| 49 | BizControl | `/admin/studios/[id]` | רשומה | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/studios/00000000-0000-4000-8000-000000000001/detail, /api/admin/studios/00000000-0000-4000-8000-000000000001/notes, /api/admin/studios/00000000-0000-4000-8000-000000000001/settings (+2) | — |
| 50 | BizControl | `/admin/crm` | מסך | סופר אדמין | ✅ | ✅ |  | — |
| 51 | BizControl | `/admin/plans` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/plans, /api/admin/plans/dashboard, /api/admin/addons/dashboard | — |
| 52 | BizControl | `/admin/packages` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/packages | — |
| 53 | BizControl | `/admin/modules` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/modules, /api/admin/plan-modules, /api/admin/addons | — |
| 54 | BizControl | `/admin/business-types` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/business-types/other-notes, /api/admin/business-types/word-changes | — |
| 55 | BizControl | `/admin/business-import` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/businesses | — |
| 56 | BizControl | `/admin/email-center` | מסך | סופר אדמין | ✅ | ✅ |  | — |
| 57 | BizControl | `/admin/messages` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/messages | — |
| 58 | BizControl | `/admin/leads` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/leads-inbox | — |
| 59 | BizControl | `/admin/invoice-scans` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/invoice-scans/stats | — |
| 60 | BizControl | `/admin/migrations` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/migrations/overview | — |
| 61 | BizControl | `/admin/platform-analytics` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/platform-analytics | — |
| 62 | BizControl | `/admin/review-reports` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/review-reports | — |
| 63 | BizControl | `/admin/wallet` | מסך | סופר אדמין | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/admin/wallet-system | — |
| 64 | BizControl | `/admin/hero-slides` | הפניה | סופר אדמין | ↪ | ↪ | הגיע ל-/admin?tab=bizfind (צפוי /admin?tab=bizfind) · חסרים נתוני דמה: /api/admin/stats, /api/admin/charts, /api/admin/platform-green-api (+4) | — |
| 65 | BizControl | `/login` | כניסה | לא מחובר | ✅ | ✅ |  | — |
| 66 | BizControl | `/forgot-password` | כניסה | לא מחובר | ✅ | ✅ |  | — |
| 67 | BizControl | `/set-password` | כניסה | לא מחובר | ✅ | ✅ |  | — |
| 68 | BizControl | `/auto-login` | קישור אישי | לא מחובר | ✅ | ✅ |  | — |
| 69 | BizControl | `/accessibility` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 70 | BizControl | `/explore` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 71 | BizControl | `/profile/[slug]` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 72 | BizControl | `/book/[slug]` | רשומה | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/book/demo-studio/info | — |
| 73 | BizControl | `/s/[slug]` | רשומה | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/landing/demo-studio | — |
| 74 | BizControl | `/gift/[studioId]` | רשומה | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/gift-cards/shop/00000000-0000-4000-8000-000000000001 | — |
| 75 | BizControl | `/join/[studioId]` | רשומה | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/studio/00000000-0000-4000-8000-000000000001 | — |
| 76 | BizControl | `/pay/[appointmentId]` | קישור אישי | לא מחובר | ✅ | ✅ | פנייה לכתובת ייצור קבועה בקוד — נענתה מקומית | — |
| 77 | BizControl | `/pay/r/[id]` | קישור אישי | לא מחובר | ✅ | ✅ |  | — |
| 78 | BizControl | `/receipt/[id]` | קישור אישי | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/receipts/00000000-0000-4000-8000-00000000d000 | — |
| 79 | BizControl | `/health/[token]` | קישור אישי | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/health/SANDBOX-TOKEN | — |
| 80 | BizControl | `/optout/[token]` | קישור אישי | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/invite/SANDBOX-TOKEN/info | — |
| 81 | BizControl | `/clock/[code]` | קישור אישי | לא מחובר | ✅ | ✅ |  | — |
| 82 | BizFind | `/` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 83 | BizFind | `/explore` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 84 | BizFind | `/c/[type]` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 85 | BizFind | `/c/[type]/[city]` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 86 | BizFind | `/b/[slug]` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 87 | BizFind | `/b/[slug]/book` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 88 | BizFind | `/b/[slug]/classes` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 89 | BizFind | `/b/[slug]/checkin` | רשומה | לא מחובר | ✅ | ✅ |  | — |
| 90 | BizFind | `/booking/[token]` | קישור אישי | לא מחובר | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/public/booking/SANDBOX-TOKEN | — |
| 91 | BizFind | `/me` | מסך | לקוח | ✅ | ✅ |  | — |
| 92 | BizFind | `/me/bookings` | מסך | לקוח | ✅ | ✅ |  | — |
| 93 | BizFind | `/me/business/[slug]` | רשומה | לקוח | ✅ | ✅ |  | — |
| 94 | BizFind | `/verify-email` | קישור אישי | לא מחובר | ✅ | ✅ |  | — |
| 95 | BizFind | `/for-business` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 96 | BizFind | `/for-business/pricing` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 97 | BizFind | `/for-business/register` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 98 | BizFind | `/studio/login` | כניסה | לא מחובר | ✅ | ✅ |  | — |
| 99 | BizFind | `/studio/dashboard` | הפניה | לא מחובר | ↪ | ↪ | הגיע ל-/studio/login (צפוי /studio/login) | — |
| 100 | BizFind | `/app` | הפניה | לא מחובר | ↪ | ↪ | הגיע ל-/ (צפוי (the phone's app store)) | — |
| 101 | BizFind | `/privacy` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 102 | BizFind | `/terms` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 103 | BizFind | `/billing-terms` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 104 | BizFind | `/support` | מסך | לא מחובר | ✅ | ✅ |  | — |
| 105 | BizControl | `/calendar` (עובד (אמן)) | מסך | עובד (אמן) | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/workers/me | — |
| 106 | BizControl | `/dashboard` (מנהל) | מסך | מנהל | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/dashboard/setup-progress, /api/marketplace/my/analytics | — |
| 107 | BizControl | `/calendar` (עובד (צוות)) | מסך | עובד (צוות) | ⚠️ | ⚠️ | חסרים נתוני דמה: /api/workers/me | — |

## סיכום הריצה

- צילומים: 102 מלאים, 92 עם נתונים חלקיים, 0 עם שגיאה; 20 בדיקות הפניה; 214 בדיקות מסך בסך הכול.
- בידוד: 56 תהליכי שרת רצו עם השומר; 0 ניסיונות פנייה החוצה (חייב להיות 0); 209 פניות לכתובת ייצור שקבועה בקוד נענו מקומית ולא יצאו מהמחשב.
- נחסמו גם פניות של כלי הפיתוח עצמם (לא האתר, לא נתונים): `registry.npmjs.org/-/npm/v1/security/advisories/bulk`
- כתובות ייצור קבועות בקוד שנתפסו: `web-production-68695.up.railway.app/api/public/platform-theme`, `api.biz-control.com/api/public/payment/00000000-0000-4000-8000-000000000308`, `api.biz-control.com/api/public/receipts/00000000-0000-4000-8000-00000000d000`

## בקשות בלי נתוני דמה (להשלמה לפני השלב שנוגע במסך)

- `/api/dashboard/setup-progress` — 12 פעמים
- `/api/marketplace/my/analytics` — 12 פעמים
- `/api/lucky-club/draws/00000000-0000-4000-8000-00000000d000` — 4 פעמים
- `/api/classes/settings` — 4 פעמים
- `/api/admin/stats` — 4 פעמים
- `/api/admin/charts` — 4 פעמים
- `/api/workers/me` — 4 פעמים
- `/api/clients/00000000-0000-4000-8000-000000000100/profile` — 2 פעמים
- `/api/clients/analytics` — 2 פעמים
- `/api/dashboard/consultation-conversion` — 2 פעמים
- `/api/clients/marketing-optouts` — 2 פעמים
- `/api/staff/today` — 2 פעמים
- `/api/staff/payroll` — 2 פעמים
- `/api/expenses/summary` — 2 פעמים
- `/api/dashboard/stats` — 2 פעמים
- `/api/goals/progress` — 2 פעמים
- `/api/wallet-design` — 2 פעמים
- `/api/studio/automation/settings` — 2 פעמים
- `/api/wallet-design/status` — 2 פעמים
- `/api/classes/rooms` — 2 פעמים
- `/api/classes/notifications` — 2 פעמים
- `/api/broadcasts/templates` — 2 פעמים
- `/api/calls` — 2 פעמים
- `/api/dashboard/advanced` — 2 פעמים
- `/api/dashboard/analytics` — 2 פעמים
- `/api/activity` — 2 פעמים
- `/api/security/pin/status` — 2 פעמים
- `/api/billing/status` — 2 פעמים
- `/api/billing/plans` — 2 פעמים
- `/api/migrations/connectors` — 2 פעמים
- `/api/migrations` — 2 פעמים
- `/api/health-form` — 2 פעמים
- `/api/health-declarations/00000000-0000-4000-8000-00000000d000` — 2 פעמים
- `/api/marketplace/studio/onboarding` — 2 פעמים
- `/api/admin/studios/00000000-0000-4000-8000-000000000001/detail` — 2 פעמים
- `/api/admin/studios/00000000-0000-4000-8000-000000000001/notes` — 2 פעמים
- `/api/admin/studios/00000000-0000-4000-8000-000000000001/settings` — 2 פעמים
- `/api/admin/studios/00000000-0000-4000-8000-000000000001/lead-analytics` — 2 פעמים
- `/api/superadmin/features/00000000-0000-4000-8000-000000000001` — 2 פעמים
- `/api/admin/plans` — 2 פעמים
- `/api/admin/plans/dashboard` — 2 פעמים
- `/api/admin/addons/dashboard` — 2 פעמים
- `/api/admin/packages` — 2 פעמים
- `/api/admin/modules` — 2 פעמים
- `/api/admin/plan-modules` — 2 פעמים
- `/api/admin/addons` — 2 פעמים
- `/api/admin/business-types/other-notes` — 2 פעמים
- `/api/admin/business-types/word-changes` — 2 פעמים
- `/api/admin/businesses` — 2 פעמים
- `/api/admin/messages` — 2 פעמים
- `/api/admin/leads-inbox` — 2 פעמים
- `/api/admin/invoice-scans/stats` — 2 פעמים
- `/api/admin/migrations/overview` — 2 פעמים
- `/api/admin/platform-analytics` — 2 פעמים
- `/api/admin/review-reports` — 2 פעמים
- `/api/admin/wallet-system` — 2 פעמים
- `/api/admin/platform-green-api` — 2 פעמים
- `/api/admin/hero-slides` — 2 פעמים
- `/api/admin/bizfind-settings` — 2 פעמים
- `/api/admin/system-whatsapp` — 2 פעמים
- `/api/admin/bizfind-settings/studios` — 2 פעמים
- `/api/book/demo-studio/info` — 2 פעמים
- `/api/public/landing/demo-studio` — 2 פעמים
- `/api/public/gift-cards/shop/00000000-0000-4000-8000-000000000001` — 2 פעמים
- `/api/public/studio/00000000-0000-4000-8000-000000000001` — 2 פעמים
- `/api/public/receipts/00000000-0000-4000-8000-00000000d000` — 2 פעמים
- `/api/public/health/SANDBOX-TOKEN` — 2 פעמים
- `/api/public/invite/SANDBOX-TOKEN/info` — 2 פעמים
- `/api/public/booking/SANDBOX-TOKEN` — 2 פעמים
