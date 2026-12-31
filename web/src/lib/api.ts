import { savedLocale, tx } from "@/lib/i18n";
import { mirrorTokensToSecureStorage, clearSecureStorageTokens } from "@/lib/secureTokenStorage";
import { clearNavHistory } from "@/lib/navHistory";

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE || "").replace(/^http:\/\//, "https://");

// A picture the server keeps itself comes as /uploads/… and is completed with the server's address; a cloud picture
// is already a full address. (BizFind has the same helper, customers/src/lib/api.ts.)
export function imgUrl(url?: string | null): string {
    if (!url) return "";
    return url.startsWith("http") ? url : `${API_BASE.replace(/\/$/, "")}${url}`;
}

const TOKEN_KEY = "bizcontrol_token";
const REFRESH_TOKEN_KEY = "bizcontrol_refresh_token";

export function getToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(access: string, refresh?: string) {
    localStorage.setItem(TOKEN_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
    // Best-effort, native-only mirror to Keychain/Keystore — see
    // secureTokenStorage.ts for why this exists alongside localStorage
    // rather than replacing it.
    void mirrorTokensToSecureStorage(access, refresh);
}

export function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    void clearSecureStorageTokens();
    clearNavHistory();   // the next login starts with no "back"
}

// Single in-flight refresh promise — prevents race condition where multiple
// simultaneous 401s each try to refresh and only the first succeeds.
//
// Three outcomes, not two — a dropped connection (very common on mobile,
// e.g. the native app backgrounded mid-request right after the backend had
// already rotated the refresh token server-side but before the new one
// made it into localStorage) must NOT be treated the same as the server
// explicitly rejecting the token. Only an explicit rejection means the
// session is actually dead; a network failure just means try again later —
// forcing a logout on every transient blip was exactly what made the app
// randomly drop people back to the login screen.
type RefreshOutcome = "ok" | "rejected" | "network-error";

let _refreshPromise: Promise<RefreshOutcome> | null = null;

export async function tryRefresh(): Promise<RefreshOutcome> {
    if (_refreshPromise) return _refreshPromise;
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refresh) return "rejected";
    _refreshPromise = (async (): Promise<RefreshOutcome> => {
        // RequireAuth now calls this proactively on every app boot (not just
        // reactively off a 401), so a hung connection here — fetch() has no
        // default timeout — would freeze the boot screen the same way an
        // unbounded native-plugin call did (see secureTokenStorage.ts).
        // Bounded well under what a user would tolerate staring at "בודק
        // התחברות...".
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch(`${API_BASE}/api/auth/refresh`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ refresh_token: refresh }),
                signal: controller.signal,
            });
            if (!res.ok) {
                // 401/403 = the server explicitly rejected this refresh token
                // (expired, revoked, already rotated) — genuinely dead. Any
                // other status (5xx, etc.) is the server's own problem, not
                // proof the session is invalid — treat it like a network error.
                return res.status === 401 || res.status === 403 ? "rejected" : "network-error";
            }
            const data = await res.json();
            setToken(data.access_token, data.refresh_token);
            return "ok";
        } catch {
            // fetch() threw — offline, DNS hiccup, the abort() above firing,
            // request aborted because the app was backgrounded mid-flight,
            // etc. Not a verdict on the token.
            return "network-error";
        } finally {
            clearTimeout(timeoutId);
            _refreshPromise = null;
        }
    })();
    return _refreshPromise;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
    try {
        return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    } catch {
        return null;
    }
}

export function isImpersonatedSession(): boolean {
    const token = getToken();
    return !!(token && decodeJwtPayload(token)?.impersonated_by);
}
export function getCurrentUserRole(): string | null {
    const token = getToken();
    if (!token) return null;
    const role = decodeJwtPayload(token)?.role;
    return typeof role === "string" ? role : null;
}

export function getCurrentUserId(): string | null {
    const token = getToken();
    if (!token) return null;
    const id = decodeJwtPayload(token)?.user_id;
    return typeof id === "string" ? id : null;
}

// Used at app boot to decide whether it's worth proactively refreshing
// before rendering, rather than waiting for the first API call to hit a 401
// (see RequireAuth) — the app can otherwise sit at a "1 second from
// expiring" access token while the user is already tapping around, which
// then eats one guaranteed 401-refresh-retry round trip on whatever they
// touch first. A minute of slack is deliberately generous, not exact.
export function isAccessTokenExpiringSoon(token: string, skewSeconds = 60): boolean {
    const exp = decodeJwtPayload(token)?.exp;
    if (typeof exp !== "number") return true; // can't tell — treat as expiring, harmless to refresh
    return Date.now() / 1000 >= exp - skewSeconds;
}

type ApiOptions = RequestInit & { auth?: boolean };

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
    let url = path.startsWith("http") ? path : `${API_BASE}${path}`;
    if (url.startsWith("http://")) url = "https://" + url.slice(7);

    const headers = new Headers(options.headers || {});
    headers.set("Accept", "application/json");
    headers.set("X-Lang", savedLocale());         // the server's messages in the user's language (app/core/i18n.py)

    const hasBody = typeof options.body !== "undefined" && options.body !== null;
    if (hasBody && !(options.body instanceof FormData)) {
        if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    }

    if (options.auth !== false) {
        const token = getToken();
        if (token) headers.set("Authorization", `Bearer ${token}`);
    }

    // No answer at all (no connection, or the server switching to a new version) — the browser only says "Failed
    // to fetch", in English (the owner saw it on a payment, 2026-10-27)
    let res: Response;
    try {
        res = await fetch(url, { ...options, headers });
    } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") throw e;
        throw new Error(tx("אין חיבור לשרת — נסה שוב בעוד רגע"));
    }
    const text = await res.text();
    const data = text ? safeJson(text) : null;

    if (!res.ok) {
        if (res.status === 401 && typeof window !== "undefined" && !url.includes("/api/auth/")) {
            const outcome = await tryRefresh();
            if (outcome === "ok") {
                // retry once with new token
                const newHeaders = new Headers(headers);
                newHeaders.set("Authorization", `Bearer ${getToken()}`);
                const retry = await fetch(url, { ...options, headers: newHeaders });
                if (retry.ok) {
                    const retryText = await retry.text();
                    return (retryText ? safeJson(retryText) : {}) as T;
                }
                // Retry also returned 401 — the refresh token itself was fine,
                // but this specific resource still rejects the new access
                // token (unusual). Fall through and treat it like a genuine
                // rejection below rather than silently swallowing it.
            } else if (outcome === "network-error") {
                // Could not even reach the refresh endpoint — a dropped
                // connection is not proof the session is invalid. Leave the
                // token in place (the next call will just retry the same
                // dance) instead of force-logging-out over a transient blip,
                // which is exactly what was throwing people back to /login
                // on the native app over flaky mobile networks.
                throw new Error(tx("שגיאת רשת — נסה שוב"));
            }
            // Either the refresh endpoint explicitly rejected the token, or a
            // successful refresh's retry still 401'd — the session is
            // genuinely over. Leaving the user on a broken page with a raw
            // "Session expired" error and no way back in is worse than
            // redirecting — send them to login.
            clearToken();
            // already on the sign-in screen (the gate sent them there first): keep its return address — a second
            // redirect nested it ("/login?next=/login?next=/dashboard")
            if (!window.location.pathname.startsWith("/login")) {
                const next = encodeURIComponent(window.location.pathname + window.location.search);
                window.location.href = `/login?next=${next}`;
            }
            throw new Error("Session expired");
        }

        if (res.status === 403 && data?.detail === "LISTING_ONLY" && typeof window !== "undefined") {
            window.location.href = "/suspended?reason=listing";
            throw new Error("Listing only");
        }

        if (res.status === 402 && typeof window !== "undefined") {
            const detail = data?.detail || "";
            window.location.href = detail === "STUDIO_SUSPENDED" ? "/suspended?reason=suspended"
                : detail === "STUDIO_DELETED" ? "/suspended?reason=deleted"
                : "/suspended?reason=expired";
            throw new Error("Plan expired");
        }

        throw new Error(errorText(data?.detail ?? data?.message, text || `HTTP ${res.status}`));
    }

    return (data ?? ({} as any)) as T;
}

function safeJson(text: string) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

// ─── Expense API Helpers ──────────────────────────────────────────────────────

export interface Expense {
    id: string;
    studio_id: string;
    title: string;
    supplier_name?: string;
    category?: string;
    invoice_number?: string;
    notes?: string;
    payment_method?: string;
    amount: number;
    vat_amount: number;
    pretax_amount?: number;
    expense_date: string;
    receipt_url?: string;
    file_size_bytes?: number;
    is_ai_parsed: boolean;
    sent_to_accountant: boolean;
    sent_to_accountant_at?: string;
    created_at: string;
    updated_at: string;
}

export interface ExpenseSummary {
    total_expenses: number;
    total_vat: number;
    invoice_count: number;
    unsent_count?: number;
}

export interface ExpenseCreate {
    title: string;
    supplier_name?: string;
    category?: string;
    invoice_number?: string;
    notes?: string;
    payment_method?: string;
    amount: number;
    vat_amount?: number;
    pretax_amount?: number;
    expense_date: string;
    receipt_url?: string;
    file_size_bytes?: number;
    is_ai_parsed?: boolean;
}

export interface InvoiceScanResult {
    business_name?: string;
    invoice_number?: string;
    total_amount?: number;
    vat_amount?: number;
    pretax_amount?: number;
    invoice_date?: string;
    payment_method?: string;
    receipt_url?: string;
    receipt_size_bytes?: number;
    ai_provider?: string;
}

export interface ExpenseStorageUsage {
    total_bytes: number;
    count: number;
    unknown_count: number;
    scan_quota: number;
    scan_used: number;
    scan_remaining: number | null;
    scan_reset_month: string | null;
}

export function markExpenseSent(id: string, sent: boolean): Promise<Expense> {
    return apiFetch<Expense>(`/api/expenses/${id}/${sent ? "mark-sent" : "unmark-sent"}`, { method: "POST" });
}

export function markMonthSent(month: number, year: number): Promise<void> {
    return apiFetch<void>(`/api/expenses/mark-month-sent?month=${month}&year=${year}`, { method: "POST" });
}

export function sendExpensesToAccountant(dateFrom: string, dateTo: string): Promise<{ ok: boolean; sent_count: number }> {
    return apiFetch<{ ok: boolean; sent_count: number }>("/api/expenses/send-to-accountant", {
        method: "POST",
        body: JSON.stringify({ date_from: dateFrom, date_to: dateTo }),
    });
}

export function checkDuplicateExpense(supplier: string, date: string, amount: number, invoiceNumber?: string): Promise<{ is_duplicate: boolean; existing_id: string | null }> {
    const params = new URLSearchParams({ supplier, date, amount: String(amount) });
    if (invoiceNumber?.trim()) params.set("invoice_number", invoiceNumber.trim());
    return apiFetch<{ is_duplicate: boolean; existing_id: string | null }>(`/api/expenses/check-duplicate?${params.toString()}`);
}

export function downloadExpenseExcel(month: number, year: number): void {
    const token = typeof window !== "undefined" ? localStorage.getItem("bizcontrol_token") : null;
    const url = `${API_BASE}/api/expenses/export/excel?month=${month}&year=${year}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses_${year}_${String(month).padStart(2, "0")}.xlsx`;
    // Add auth header via fetch+blob for Railway
    fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then(r => r.blob())
        .then(blob => {
            a.href = URL.createObjectURL(blob);
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        });
}

export async function downloadExpenseReceiptsZip(month: number, year: number): Promise<void> {
    const token = typeof window !== "undefined" ? localStorage.getItem("bizcontrol_token") : null;
    const url = `${API_BASE}/api/expenses/export/receipts-zip?month=${month}&year=${year}`;
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.detail || tx("שגיאה בהורדת הקבלות"));
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `receipts_${year}_${String(month).padStart(2, "0")}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

export async function downloadExpensesPdf(month: number, year: number): Promise<void> {
    const token = typeof window !== "undefined" ? localStorage.getItem("bizcontrol_token") : null;
    const url = `${API_BASE}/api/expenses/export/pdf?month=${month}&year=${year}`;
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.detail || tx("שגיאה בהפקת ה-PDF"));
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `expenses_${year}_${String(month).padStart(2, "0")}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

export function getExpenses(params?: { month?: number; year?: number; limit?: number; q?: string }): Promise<Expense[]> {
    const query = params
        ? "?" + new URLSearchParams(
            Object.entries(params)
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)])
          ).toString()
        : "";
    return apiFetch<Expense[]>(`/api/expenses${query}`);
}

export function getExpenseSummary(month: number, year: number): Promise<ExpenseSummary> {
    return apiFetch<ExpenseSummary>(`/api/expenses/summary?month=${month}&year=${year}`);
}

export function createExpense(data: ExpenseCreate): Promise<Expense> {
    return apiFetch<Expense>("/api/expenses", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export function updateExpense(id: string, data: Partial<ExpenseCreate>): Promise<Expense> {
    return apiFetch<Expense>(`/api/expenses/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
    });
}

export function deleteExpense(id: string): Promise<void> {
    return apiFetch<void>(`/api/expenses/${id}`, { method: "DELETE" });
}

export function bulkDeleteExpenses(expenseIds: string[]): Promise<{ deleted: number }> {
    return apiFetch<{ deleted: number }>("/api/expenses/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ expense_ids: expenseIds }),
    });
}

export async function scanInvoice(file: File): Promise<InvoiceScanResult> {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<InvoiceScanResult>("/api/expenses/scan", {
        method: "POST",
        body: formData,
    });
}

export async function uploadExpenseImage(expenseId: string, file: File): Promise<{ receipt_url: string }> {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<{ receipt_url: string }>(`/api/expenses/${expenseId}/upload-image`, {
        method: "POST",
        body: formData,
    });
}

export function getExpenseStorageUsage(): Promise<ExpenseStorageUsage> {
    return apiFetch<ExpenseStorageUsage>("/api/expenses/storage/usage");
}

export function deleteExpenseReceiptImage(id: string): Promise<void> {
    return apiFetch<void>(`/api/expenses/${id}/receipt-image`, { method: "DELETE" });
}

export function bulkDeleteExpenseReceiptImages(expenseIds: string[]): Promise<{ deleted: number }> {
    return apiFetch<{ deleted: number }>("/api/expenses/receipts/bulk-delete-images", {
        method: "POST",
        body: JSON.stringify({ expense_ids: expenseIds }),
    });
}

// ─── Staff & Payroll API Helpers ─────────────────────────────────────────────

export interface WorkSession {
    id: string;
    user_id: string;
    start_time: string;
    end_time?: string;
    session_pay: number;
}

export interface ClockStatus {
    is_clocked_in: boolean;
    active_session?: WorkSession;
    pay_type: "hourly" | "commission" | "none" | "global";
}

export interface PayrollItem {
    user_id: string;
    display_name: string;
    pay_type: "hourly" | "commission" | "global" | "none";
    hourly_rate: number;
    commission_rate: number;
    global_salary: number;
    total_hours: number;
    hourly_pay: number;
    commission_pay: number;
    class_pay_mode: "none" | "per_class" | "per_participant" | "both" | "percent";   // teaching group classes
    class_count: number;
    class_participants: number;
    class_pay: number;
    total_pay: number;
}

export interface PayrollSummary {
    items: PayrollItem[];
    grand_total: number;
    period_start: string;
    period_end: string;
    commission_on_points: boolean;   // pay by percent also on what was paid with club points
}

export function getClockStatus(): Promise<ClockStatus> {
    return apiFetch<ClockStatus>("/api/staff/clock-status");
}

export function clockIn(): Promise<WorkSession> {
    return apiFetch<WorkSession>("/api/staff/clock-in", { method: "POST" });
}

export function clockOut(): Promise<WorkSession> {
    return apiFetch<WorkSession>("/api/staff/clock-out", { method: "POST" });
}

export function getPayroll(startDate: string, endDate: string): Promise<PayrollSummary> {
    return apiFetch<PayrollSummary>(`/api/staff/payroll?start_date=${startDate}&end_date=${endDate}`);
}

// ─── Monthly Goals API Helpers ────────────────────────────────────────────────

export interface GoalProgress {
    year: number;
    month: number;
    target_amount: number;
    current_revenue: number;
    remaining_amount: number;
    progress_percentage: number;
    days_in_month: number;
    days_elapsed: number;
    days_remaining: number;
    work_days: number[];
    daily_revenue: { day: number; amount: number }[];
    required_daily_avg: number;
    current_daily_avg: number;
}

export function getGoalProgress(month?: number, year?: number): Promise<GoalProgress> {
    const params = new URLSearchParams();
    if (month) params.append("month", String(month));
    if (year) params.append("year", String(year));
    const query = params.toString() ? "?" + params.toString() : "";
    return apiFetch<GoalProgress>(`/api/goals/progress${query}`);
}

export function setMonthlyGoal(target: number, month: number, year: number): Promise<any> {
    return apiFetch(`/api/goals/?month=${month}&year=${year}`, {
        method: "POST",
        body: JSON.stringify({ target_amount: target }),
    });
}

// ─── Product Catalog API Helpers ──────────────────────────────────────────────

export interface Product {
    id: string;
    name: string;
    description?: string;
    barcode?: string | null;
    price: number;
    category?: string;
    image_url?: string;
    stock_quantity: number;
    is_active: boolean;
    created_at: string;
}

export interface ProductSale {
    id: string;
    product_id: string;
    payment_id: string;
    user_id?: string;
    quantity: number;
    unit_price_cents: number;
    total_price_cents: number;
    created_at: string;
    product_name?: string;
    sold_by_name?: string;
}

export function getProducts(category?: string): Promise<Product[]> {
    const query = category ? `?category=${category}` : "";
    // Trailing slash matters here: the backend route is registered as
    // "/" under the /products prefix, so a request without it 307-redirects
    // to add it — and WebKit's fetch() (Safari, and the native iOS app's
    // WKWebView) drops the Authorization header when auto-following that
    // redirect. The result is a real, valid session getting a false 401
    // (on both the original request AND its post-refresh retry, since the
    // retry redirects the exact same way), which apiFetch then correctly
    // — but wrongly, in this case — treats as a genuinely dead session and
    // force-logs-out. Every other /api/products/... call below already has
    // the trailing slash; this was the one that didn't.
    return apiFetch<Product[]>(`/api/products/${query}`);
}

export function createProduct(data: Partial<Product>): Promise<Product> {
    return apiFetch<Product>("/api/products/", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export function updateProduct(id: string, data: Partial<Product>): Promise<Product> {
    return apiFetch<Product>(`/api/products/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
    });
}

export function deleteProduct(id: string): Promise<void> {
    return apiFetch<void>(`/api/products/${id}`, { method: "DELETE" });
}

export function updateProductStock(id: string, quantity: number): Promise<Product> {
    return apiFetch<Product>(`/api/products/${id}/stock?quantity=${quantity}`, {
        method: "PATCH",
    });
}

export function recordProductSale(productId: string, data: { quantity: number; unit_price_cents: number; total_price_cents: number; payment_id?: string; user_id?: string }): Promise<ProductSale> {
    return apiFetch<ProductSale>(`/api/products/${productId}/sell`, {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export function getSalesHistory(): Promise<ProductSale[]> {
    return apiFetch<ProductSale[]>("/api/products/sales-history");
}

// ─── Export API Helpers ───────────────────────────────────────────────────────

export async function downloadAccountingExcel(startDate: string, endDate: string) {
    const token = getToken();
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const res = await fetch(`${API_BASE}/api/exports/accounting?start_date=${startDate}&end_date=${endDate}`, {
        headers,
    });

    if (!res.ok) throw new Error("Export failed");

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Accounting_${startDate}_${endDate}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
}
async function _downloadFile(url: string, filename: string) {
    const token = getToken();
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error("Download failed");
    const blob = await res.blob();
    const link = document.createElement("a");
    link.href = window.URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

export function downloadReceipt(paymentId: string) {
    return _downloadFile(`${API_BASE}/api/payments/${paymentId}/receipt`, `receipt_${paymentId.slice(0, 8).toUpperCase()}.pdf`);
}

export function downloadPosReceipt(txnId: string) {
    return _downloadFile(`${API_BASE}/api/pos/${txnId}/receipt`, `receipt_${txnId.slice(0, 8).toUpperCase()}.pdf`);
}

export function voidPosTransaction(txnId: string): Promise<{ ok: boolean }> {
    return apiFetch<{ ok: boolean }>(`/api/pos/void/${txnId}`, { method: "POST" });
}

export function downloadInvoice(paymentId: string) {
    return _downloadFile(`${API_BASE}/api/payments/${paymentId}/invoice`, `invoice_${paymentId.slice(0, 8).toUpperCase()}.pdf`);
}

// one worker's pay summary for the period — every shift, how the sum was made (not an official payslip)
export function downloadStaffPaySummaryPdf(userId: string, name: string, startDate: string, endDate: string) {
    return _downloadFile(
        `${API_BASE}/api/staff/payroll/${userId}/pdf?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
        tx("סיכום שכר {0} {1}.pdf", { 0: name, 1: startDate.slice(0, 7) })
    );
}

export function downloadPayrollPdf(startDate: string, endDate: string) {
    return _downloadFile(
        `${API_BASE}/api/staff/payroll/pdf?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
        `payroll_${startDate.slice(0, 10)}_${endDate.slice(0, 10)}.pdf`
    );
}

// ─── Dashboard & Financials API Helpers ─────────────────────────────────────

export interface DashboardStats {
    appointments_today: number;
    total_clients: number;
    total_revenue_cents: number;
    pending_messages: number;
    pending_payment_verifications: number;
    financials: {
        vat_amount_cents: number;
        income_tax_cents: number;
        social_security_cents: number;
        net_income_cents: number;
        gross_income_cents: number;
        vat_rate?: number;
    };
}

export interface SetupProgressItem {
    id: string;
    label: string;
    tier: "required" | "recommended";
    done: boolean;
    href: string;
}

export interface DismissedSetupItem {
    id: string;
    label: string;
    href: string;
}

export interface SetupProgress {
    owner_first_name: string | null;
    studio_name: string | null;
    items: SetupProgressItem[];
    dismissed_items: DismissedSetupItem[];
    completed_count: number;
    total_count: number;
    percent: number;
}

export function dismissSetupItem(itemId: string): Promise<SetupProgress> {
    return apiFetch<SetupProgress>(`/api/dashboard/setup-progress/${itemId}/dismiss`, { method: "POST" });
}

export function restoreSetupItem(itemId: string): Promise<SetupProgress> {
    return apiFetch<SetupProgress>(`/api/dashboard/setup-progress/${itemId}/restore`, { method: "POST" });
}

export function getDashboardStats(month?: number, year?: number): Promise<DashboardStats> {
    const params = new URLSearchParams();
    if (month) params.append("month", String(month));
    if (year) params.append("year", String(year));
    const query = params.toString() ? "?" + params.toString() : "";
    return apiFetch<DashboardStats>(`/api/dashboard/stats${query}`);
}

// A server error's words. A validation error (422) comes as a list — its messages, without pydantic's
// "Value error, " (e.g. "מספר טלפון לא תקין — …" from app/utils/phone.py), instead of the raw JSON.
export function errorText(detail: unknown, fallback: string): string {
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail)) {
        const words = detail.map(d => String((d as { msg?: string })?.msg ?? "").replace(/^Value error, /, "")).filter(Boolean);
        if (words.length) return Array.from(new Set(words)).join(" · ");
    }
    return fallback;
}
