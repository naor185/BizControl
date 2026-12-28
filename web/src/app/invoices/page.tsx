"use client";
import { whatsappNumber } from "@/lib/format";
import PickerBox from "@/components/ui/picker-box";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch, getCurrentUserRole } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { undoneWords, type Undone } from "@/lib/creditSummary";

import { tx, intl } from "@/lib/i18n";
import { CircleCheck, FileText, Lock, MessageCircle, Printer, Smartphone, Trash2, TriangleAlert } from "lucide-react";
// ── Types ─────────────────────────────────────────────────────────────────────

interface InvoiceSettings {
    business_type: string;
    business_name?: string;
    business_number?: string;
    vat_rate: number;
    business_address?: string;
    business_city?: string;
    business_phone?: string;
    business_email?: string;
    logo_url?: string;
    signature_url?: string;
    payment_terms?: string;
    default_notes?: string;
    settings_completed: boolean;
    allowed_doc_types: string[];
    accountant_email?: string | null;
}

interface SeriesMap {
    [key: string]: { label: string; next_number: number };
}

interface InvoiceItem {
    id?: string;
    description: string;
    quantity: number;
    unit_price_cents: number;
    total_price_cents?: number;
    unit_with_vat_ils?: number;    // the line as paid — with its share of the VAT (invoice_routes.add_prices_with_vat)
    total_with_vat_ils?: number;
    product_id?: string;
    service_id?: string;
}

interface Invoice {
    id: string;
    doc_type: string;
    doc_type_label: string;
    doc_number: number;
    status: string;
    // Client
    client_name?: string;
    client_phone?: string;
    client_email?: string;
    client_address?: string;
    // Business (snapshotted at creation)
    business_name?: string;
    business_number?: string;
    business_address?: string;
    business_city?: string;
    business_phone?: string;
    business_email?: string;
    business_type?: string;
    // Financial
    total_cents: number;
    total_ils: number;
    subtotal_ils: number;
    vat_amount_ils: number;
    tip_ils: number;
    vat_rate: number;
    shows_vat?: boolean;            // what the receipt shows about its VAT (services/vat.py)
    vat_note?: string | null;
    // Payment
    payment_method?: string;
    payment_reference?: string;
    payment_date?: string;
    notes?: string;
    issued_at: string;
    credited_by_display?: string;
    credits_invoice_display?: string;
    items?: InvoiceItem[];
}

const DOC_TYPES: Record<string, string> = {
    invoice_tax: tx("חשבונית מס"),
    receipt: tx("קבלה"),
    invoice_tax_receipt: tx("חשבונית מס/קבלה"),
    credit: tx("זיכוי"),
    transaction: tx("חשבונית עסקה"),
};

const BIZ_TYPES = [
    { value: "osek_patur", label: tx("עוסק פטור") },
    { value: "osek_murshe", label: tx("עוסק מורשה") },
    { value: "chevra_baam", label: tx("חברה בע\"מ") },
];

const METHODS = [
    { value: "cash", label: tx("מזומן") },
    { value: "bit", label: "Bit" },
    { value: "paybox", label: "PayBox" },
    { value: "credit_card", label: tx("כרטיס אשראי") },
    { value: "bank_transfer", label: tx("העברה בנקאית") },
    { value: "check", label: tx("צ'ק") },
    { value: "other", label: tx("אחר") },
];

const STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
    issued:   { label: tx("הופק"),   bg: "var(--success-soft)", color: "var(--success)" },
    credited: { label: tx("זוכה"),   bg: "var(--danger-soft)", color: "var(--danger)" },
};

const TYPE_COLOR: Record<string, string> = {
    invoice_tax: "#7c3aed",
    receipt: "#0ea5e9",
    invoice_tax_receipt: "#059669",
    credit: "#dc2626",
    transaction: "#f59e0b",
};

type Tab = "documents" | "settings" | "series";

// ── Main Component ────────────────────────────────────────────────────────────

export default function InvoicesPage() {
    const isAdminView = typeof window !== "undefined" && sessionStorage.getItem("admin_return") === "true";
    const [tab, setTab] = useState<Tab>("documents");
    const [settings, setSettings] = useState<InvoiceSettings | null>(null);
    const [series, setSeries] = useState<SeriesMap>({});
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [filterType, setFilterType] = useState("");
    const [filterDate, setFilterDate] = useState("");
    const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
    const [viewLoading, setViewLoading] = useState<string | null>(null);
    const [creditFromLink, setCreditFromLink] = useState(false);
    const { toast } = useToast();

    const loadSettings = useCallback(async () => {
        const s = await apiFetch<InvoiceSettings>("/api/invoices/settings");
        setSettings(s);
    }, []);

    const loadSeries = useCallback(async () => {
        const s = await apiFetch<SeriesMap>("/api/invoices/series");
        setSeries(s);
    }, []);

    const loadInvoices = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ limit: "50" });
            if (filterType) params.set("doc_type", filterType);
            if (filterDate) {
                params.set("date_from", filterDate + "T00:00:00");
                params.set("date_to", filterDate + "T23:59:59");
            }
            const data = await apiFetch<{ items: Invoice[]; total: number }>(`/api/invoices?${params}`);
            setInvoices(data.items);
            setTotal(data.total);
        } finally {
            setLoading(false);
        }
    }, [filterType, filterDate]);

    useEffect(() => { loadSettings(); loadSeries(); }, []);
    useEffect(() => { if (tab === "documents") loadInvoices(); }, [tab, loadInvoices]);

    // from the calendar, after a cancellation in time (services/deposit_refund): ?credit=<the deposit's receipt> —
    // the receipt opens with the credit note ready; the address is cleaned so a refresh doesn't open it again
    useEffect(() => {
        const id = new URLSearchParams(window.location.search).get("credit");
        if (!id) return;
        window.history.replaceState(null, "", "/invoices");
        apiFetch<Invoice>(`/api/invoices/${id}`)
            .then(full => { setCreditFromLink(true); setViewInvoice(full); })
            .catch(() => toast(tx("הקבלה לא נמצאה"), "error"));
    }, [toast]);

    const getPdfUrl = (id: string) => `/receipt/${id}`;

    const downloadPdf = (inv: Invoice) => {
        printInvoiceHtml(inv);
    };

    const printInvoiceHtml = (inv: Invoice) => {
        const isCredit = inv.doc_type === "credit";
        const hasVat = inv.shows_vat ?? (inv.business_type !== "osek_patur" && inv.vat_amount_ils > 0); const vatNote = inv.vat_note ?? (hasVat ? null : 'עוסק פטור, אינו חייב במע"מ');
        const accentHex = isCredit ? "#c0392b" : "#1a1a2e";
        const fmt = (n: number) => `₪${Math.abs(n).toFixed(2)}`;
        const fmtDate = (s: string) => new Date(s).toLocaleDateString("he-IL", { day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit" });

        const methodLabels: Record<string, string> = {
            cash:"מזומן", bit:"Bit", paybox:"PayBox", credit_card:"כרטיס אשראי",
            bank_transfer:"העברה בנקאית", check:"צ'ק", other:"אחר",
        };

        const itemsHtml = (inv.items || []).map(it => `
            <tr>
                <td style="padding:8px 10px;text-align:right;border-bottom:1px solid #f0f0f0">${it.description}</td>
                <td style="padding:8px 10px;text-align:center;border-bottom:1px solid #f0f0f0">${it.quantity}</td>
                <td style="padding:8px 10px;text-align:center;border-bottom:1px solid #f0f0f0">${fmt(it.unit_with_vat_ils ?? it.unit_price_cents / 100)}</td>
                <td style="padding:8px 10px;text-align:left;border-bottom:1px solid #f0f0f0;font-weight:700">${fmt(it.total_with_vat_ils ?? (it.total_price_cents || 0) / 100)}</td>
            </tr>`).join("");

        const html = `<!DOCTYPE html>
<html dir="rtl" lang="he">
<head>
<meta charset="UTF-8">
<title>${inv.doc_type_label} #${inv.doc_number}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Heebo', Arial, sans-serif; direction: rtl; background: #fff; color: #1a1a2e; }
  .page { max-width: 680px; margin: 0 auto; padding: 0; }
  .header { background: ${accentHex}; color: #fff; padding: 24px 28px 20px; }
  .header-title { font-size: 22px; font-weight: 900; margin-bottom: 2px; }
  .header-sub { font-size: 12px; opacity: 0.75; }
  .header-num { font-size: 18px; font-weight: 700; float: left; }
  .biz-bar { background: #f8f9fa; padding: 14px 28px; border-bottom: 1px solid #e5e7eb; font-size: 12px; color: #444; }
  .section { padding: 20px 28px; border-bottom: 1px solid #f0f0f0; }
  .section-label { font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 8px; }
  .client-name { font-size: 16px; font-weight: 700; }
  .client-sub { font-size: 13px; color: #64748b; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  thead tr { background: ${accentHex}; color: #fff; }
  thead th { padding: 10px; font-size: 12px; font-weight: 700; }
  thead th:first-child { text-align: right; }
  thead th:last-child { text-align: left; }
  .totals { padding: 20px 28px; }
  .total-row { display: flex; justify-content: space-between; font-size: 13px; color: #64748b; margin-bottom: 6px; }
  .total-final { display: flex; justify-content: space-between; font-size: 18px; font-weight: 900; color: ${accentHex}; padding-top: 10px; border-top: 2px solid ${accentHex}; margin-top: 6px; }
  .footer { background: #f0f0f0; text-align: center; padding: 12px; font-size: 11px; color: #888; margin-top: 20px; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .no-print { display: none !important; }
  }
</style>
</head>
<body>
<div class="page">
  <!-- Header -->
  <div class="header">
    <div class="header-num">#${inv.doc_number}</div>
    <div class="header-title">${inv.business_name || "העסק שלי"}</div>
    <div class="header-sub">${inv.doc_type_label}${isCredit && inv.credits_invoice_display ? " · זיכוי עבור " + inv.credits_invoice_display : ""}</div>
  </div>

  <!-- Business info -->
  <div class="biz-bar">
    ${inv.business_number ? `<span>ח.פ/ע.מ: ${inv.business_number}</span>` : ""}
    ${inv.business_address ? ` &nbsp;|&nbsp; ${inv.business_address}${inv.business_city ? ", " + inv.business_city : ""}` : ""}
    ${inv.business_phone ? ` &nbsp;|&nbsp; טל: ${inv.business_phone}` : ""}
    &nbsp;&nbsp;&nbsp;
    <span style="float:left">תאריך: ${fmtDate(inv.issued_at)}</span>
  </div>

  ${inv.client_name ? `
  <!-- Client -->
  <div class="section">
    <div class="section-label">לכבוד</div>
    <div class="client-name">${inv.client_name}</div>
    ${inv.client_phone ? `<div class="client-sub">${inv.client_phone}</div>` : ""}
    ${inv.client_email ? `<div class="client-sub">${inv.client_email}</div>` : ""}
  </div>` : ""}

  <!-- Items -->
  ${(inv.items || []).length > 0 ? `
  <div class="section" style="padding-bottom:0">
    <div class="section-label">פירוט</div>
    <table>
      <thead>
        <tr>
          <th style="text-align:right;padding:10px">תיאור</th>
          <th style="text-align:center;padding:10px">כמות</th>
          <th style="text-align:center;padding:10px">מחיר</th>
          <th style="text-align:left;padding:10px">סה"כ</th>
        </tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>
  </div>` : ""}

  <!-- Totals -->
  <div class="totals">
    ${hasVat ? `
    <div class="total-row"><span>לפני מע"מ</span><span>${fmt(inv.subtotal_ils)}</span></div>
    <div class="total-row"><span>מע"מ ${inv.vat_rate}%</span><span>${fmt(inv.vat_amount_ils)}</span></div>` : ""}
    ${inv.tip_ils > 0 ? `<div class="total-row"><span>טיפ</span><span>${fmt(inv.tip_ils)}</span></div>` : ""}
    <div class="total-final">
      <span>סה"כ לתשלום</span>
      <span>${isCredit ? "-" : ""}${fmt(Math.abs(inv.total_ils))}</span>
    </div>
    ${vatNote ? `<div style="font-size:11px;color:#94a3b8;margin-top:6px">* ${vatNote}</div>` : ""}
    ${inv.payment_method ? `<div style="font-size:12px;color:#64748b;margin-top:12px">אמצעי תשלום: ${methodLabels[inv.payment_method] || inv.payment_method}${inv.payment_reference ? " · אסמכתה: " + inv.payment_reference : ""}</div>` : ""}
    ${inv.notes ? `<div style="font-size:12px;color:#64748b;margin-top:8px;padding:10px;background:#fffbeb;border-right:3px solid #f59e0b;border-radius:4px">${inv.notes}</div>` : ""}
  </div>

  <!-- Footer -->
  <div class="footer">הופק באמצעות מערכת BizControl | מסמך ממוחשב חתום דיגיטלית</div>

  <!-- Print button (hidden when printing) -->
  <div class="no-print" style="text-align:center;padding:20px">
    <button onclick="window.print()" style="background:#1a1a2e;color:#fff;border:none;padding:12px 32px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit">
      🖨️ הדפס / שמור כ-PDF
    </button>
  </div>
</div>
</body>
</html>`;

        const w = window.open("", "_blank");
        if (w) {
            w.document.write(html);
            w.document.close();
            setTimeout(() => w.print(), 800);
        }
    };

    const createCredit = async (id: string, paymentMethod: string, notes: string) => {
        try {
            const credit = await apiFetch<Invoice & { undone?: Undone }>(`/api/invoices/${id}/credit`, {
                method: "POST",
                body: JSON.stringify({ payment_method: paymentMethod || null, notes: notes || null }),
            });
            await loadInvoices();
            setViewInvoice(null);
            setCreditFromLink(false);
            // every money action says it's done (the owner, 2026-10-24)
            toast(tx("הזיכוי הופק — ₪{0} הוחזרו ללקוח", { 0: Math.abs(credit.total_ils).toLocaleString() })
                  + undoneWords(credit.undone), "success");
        } catch (e: unknown) { alert((e as Error).message); }
    };

    return (
        <RequireAuth><AppShell title={tx("חשבוניות ומסמכים")}>
            {/* Setup wizard — shown on first use (skip for superadmin impersonation) */}
            {settings && !settings.settings_completed && !isAdminView && (
                <InvoiceSetupWizard
                    series={series}
                    existing={settings}
                    onComplete={async () => { await loadSettings(); await loadSeries(); }}
                />
            )}

            {/* Tabs */}
            <div style={{ display: "flex", gap: "0.5rem", padding: "1rem 1rem 0", borderBottom: "1px solid var(--line)", marginBottom: "1rem" }}>
                {(["documents", "settings", "series"] as Tab[]).map(t => (
                    <button key={t} type="button" onClick={() => setTab(t)} style={{
                        padding: "0.5rem 1rem", border: "none", background: "none", cursor: "pointer",
                        fontWeight: tab === t ? 700 : 400, fontSize: "0.9rem",
                        borderBottom: tab === t ? "2px solid var(--primary)" : "2px solid transparent",
                        color: tab === t ? "var(--primary-text)" : "var(--foreground-muted)",
                    }}>
                        {{ documents: tx("מסמכים"), settings: tx("הגדרות"), series: tx("סדרות") }[t]}
                    </button>
                ))}
            </div>

            {tab === "documents" && (
                <DocumentsTab
                    invoices={invoices} total={total} loading={loading}
                    filterType={filterType} setFilterType={setFilterType}
                    filterDate={filterDate} setFilterDate={setFilterDate}
                    onFilter={loadInvoices}
                    settings={settings}
                    viewLoadingId={viewLoading}
                    onView={async (inv) => {
                        setViewLoading(inv.id);
                        try {
                            const full = await apiFetch<Invoice>(`/api/invoices/${inv.id}`);
                            setViewInvoice(full);
                        } finally {
                            setViewLoading(null);
                        }
                    }}
                    onPdf={(id) => window.open(`/receipt/${id}`, "_blank")}
                    onDelete={isAdminView ? async (id) => {
                        if (!confirm(
                            tx("מחיקה מלאה לצמיתות — כאילו לא קרה כלום?\n\n") +
                            tx("יימחק הכל:\n") +
                            tx("• המסמך (קבלה / חשבונית)\n") +
                            tx("• רשומת התשלום\n") +
                            tx("• נקודות מועדון שנצברו\n") +
                            tx("• זיכויים מקושרים\n\n") +
                            tx("פעולה בלתי הפיכה לחלוטין!")
                        )) return;
                        try {
                            // Use original superadmin token (not impersonation token)
                            const adminToken = sessionStorage.getItem("admin_token") || "";
                            const res = await fetch(`/api/admin/invoices/${id}`, {
                                method: "DELETE",
                                headers: { "Authorization": `Bearer ${adminToken}` },
                            });
                            if (!res.ok) {
                                const err = await res.json().catch(() => ({}));
                                throw new Error(err.detail || tx("שגיאה {0}", { 0: res.status }));
                            }
                            loadInvoices();
                        } catch (e: any) {
                            alert(e?.message || tx("שגיאה במחיקה"));
                        }
                    } : undefined}
                />
            )}
            {tab === "settings" && settings && (
                <SettingsTab settings={settings} />
            )}
            {tab === "series" && (
                <SeriesTab series={series} locked={settings?.settings_completed ?? false} onSaved={loadSeries} />
            )}
            {viewInvoice && (
                <InvoiceDetailModal
                    invoice={viewInvoice}
                    startWithCredit={creditFromLink}
                    onClose={() => { setViewInvoice(null); setCreditFromLink(false); }}
                    onDownload={() => downloadPdf(viewInvoice)}
                    getPdfUrl={() => getPdfUrl(viewInvoice.id)}
                    onCredit={(method, notes) => createCredit(viewInvoice.id, method, notes)}
                />
            )}
        </AppShell></RequireAuth>
    );
}

// ── Documents Tab ─────────────────────────────────────────────────────────────

function DocumentsTab({ invoices, total, loading, settings, filterType, setFilterType, filterDate, setFilterDate, onFilter, onView, onPdf, onDelete, viewLoadingId }: {
    invoices: Invoice[]; total: number; loading: boolean; settings: InvoiceSettings | null;
    filterType: string; setFilterType: (v: string) => void;
    filterDate: string; setFilterDate: (v: string) => void;
    onFilter: () => void;
    onView: (inv: Invoice) => void; onPdf: (id: string) => void;
    onDelete?: (id: string) => void;
    viewLoadingId?: string | null;
}) {
    const [backfilling, setBackfilling] = useState(false);
    const [backfillResult, setBackfillResult] = useState<{ created: number; failed: number } | null>(null);

    const handleBackfill = async () => {
        if (!confirm(tx("יצור קבלות לכל התשלומים שלא קיבלו קבלה. להמשיך?"))) return;
        setBackfilling(true);
        setBackfillResult(null);
        try {
            const res = await apiFetch<{ created: number; failed: number; details_failed: { payment_id: string; reason: string }[] }>("/api/invoices/backfill-missing", { method: "POST" });
            setBackfillResult({ created: res.created, failed: res.failed });
            if (res.created > 0) onFilter();
        } catch (e: any) {
            alert(e?.message || tx("שגיאה ביצירת קבלות"));
        } finally {
            setBackfilling(false);
        }
    };

    return (
        <div style={{ padding: "0 1rem" }}>
            {/* Toolbar */}
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem", flexWrap: "wrap", alignItems: "center" }}>
                <select value={filterType} onChange={e => { setFilterType(e.target.value); setTimeout(onFilter, 0); }}
                    style={{ padding: "0.5rem 0.75rem", borderRadius: 8, border: "1px solid var(--line)", fontSize: "0.85rem" }}>
                    <option value="">{tx("כל הסוגים")}</option>
                    {(settings?.allowed_doc_types || Object.keys(DOC_TYPES)).map(t => (
                        <option key={t} value={t}>{DOC_TYPES[t]}</option>
                    ))}
                </select>

                <PickerBox type="date" label={tx("סינון לפי תאריך")} value={filterDate} onChange={v => { setFilterDate(v); setTimeout(onFilter, 0); }} className="text-start" style={{ padding: "0.5rem 0.75rem", borderRadius: 8, border: "1px solid var(--line)", fontSize: "0.85rem" }} />

                <span style={{ color: "var(--foreground-subtle)", fontSize: "0.82rem", marginInlineStart: "auto" }}>{total}{tx(" מסמכים")}</span>

                <button
                    type="button"
                    onClick={handleBackfill}
                    disabled={backfilling}
                    style={{ padding: "0.45rem 0.9rem", borderRadius: 8, border: "1px solid color-mix(in srgb, var(--primary) 25%, var(--surface))", background: backfilling ? "var(--primary-soft)" : "var(--primary-soft)", color: "var(--primary-text)", fontSize: "0.8rem", fontWeight: 600, cursor: backfilling ? "not-allowed" : "pointer" }}
                    title={tx("צור קבלות לכל התשלומים שלא קיבלו קבלה")}
                >
                    {backfilling ? tx("מייצר...") : tx("השלם קבלות חסרות")}
                </button>
                {backfillResult && (
                    <span style={{ fontSize: "0.78rem", color: backfillResult.failed > 0 ? "var(--danger)" : "var(--success)", fontWeight: 600 }}>
                        <CircleCheck className="inline h-3.5 w-3.5 me-1 align-[-2px]" aria-hidden />{backfillResult.created}{tx(" נוצרו")}{backfillResult.failed > 0 ? tx(" · {0} נכשלו", { 0: backfillResult.failed }) : ""}
                    </span>
                )}
            </div>

            {loading ? (
                <div style={{ textAlign: "center", padding: "3rem", color: "var(--foreground-subtle)" }}>{tx("טוען...")}</div>
            ) : invoices.length === 0 ? (
                <div style={{ textAlign: "center", padding: "3rem", color: "var(--foreground-subtle)" }}>
                    <FileText className="mx-auto mb-2 h-10 w-10" aria-hidden />
                    <div>{tx("אין מסמכים עדיין")}</div>
                </div>
            ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    {invoices.map(inv => <InvoiceRow key={inv.id} inv={inv} onView={onView} onPdf={onPdf} onDelete={onDelete} isLoading={viewLoadingId === inv.id} />)}
                </div>
            )}
        </div>
    );
}

function InvoiceRow({ inv, onView, onPdf, onDelete, isLoading }: { inv: Invoice; onView: (i: Invoice) => void; onPdf: (id: string) => void; onDelete?: (id: string) => void; isLoading?: boolean }) {
    const st = STATUS_BADGE[inv.status] || STATUS_BADGE.issued;
    const typeColor = TYPE_COLOR[inv.doc_type] || "#64748b";

    const sendWA = (e: React.MouseEvent) => {
        e.stopPropagation();
        const receiptUrl = `${window.location.origin}/receipt/${inv.id}`;
        const text = tx("🧾 {0} #{1}\nסכום: ₪{2}\nלצפייה בקבלה:\n{3}", { 0: inv.doc_type_label, 1: inv.doc_number, 2: Math.abs(inv.total_ils).toFixed(2), 3: receiptUrl });
        const phone = inv.client_phone ? whatsappNumber(inv.client_phone) : "";   // 050… and +972… alike (lib/format)
        const url = phone
            ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
            : `https://wa.me/?text=${encodeURIComponent(text)}`;
        window.open(url, "_blank");
    };

    return (
        <div style={{ background: isLoading ? "var(--primary-soft)" : "var(--surface)", border: `1px solid ${isLoading ? "color-mix(in srgb, var(--primary) 25%, var(--surface))" : "var(--line)"}`, borderRadius: 12, padding: "0.9rem 1rem", display: "flex", alignItems: "center", gap: "0.75rem", cursor: isLoading ? "wait" : "pointer", opacity: isLoading ? 0.75 : 1, transition: "all 0.15s" }}
            onClick={() => !isLoading && onView(inv)}>
            <div style={{ width: 4, height: 44, borderRadius: 4, background: typeColor, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.25rem" }}>
                    <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>{inv.doc_type_label} #{inv.doc_number}</span>
                    <span style={{ background: st.bg, color: st.color, fontSize: "0.7rem", fontWeight: 700, padding: "0.15rem 0.5rem", borderRadius: 6 }}>{st.label}</span>
                </div>
                <div style={{ color: "var(--foreground-muted)", fontSize: "0.8rem" }}>
                    {isLoading ? tx("טוען...") : `${inv.client_name || "—"} · ${new Date(inv.issued_at).toLocaleDateString(intl())}`}
                </div>
            </div>
            <div style={{ textAlign: "end", flexShrink: 0, display: "flex", flexDirection: "column", gap: "0.25rem", alignItems: "flex-end" }}>
                <div style={{ fontWeight: 800, fontSize: "1rem", color: inv.doc_type === "credit" ? "var(--danger)" : "var(--foreground)" }}>
                    {inv.doc_type === "credit" ? "-" : ""}₪{Math.abs(inv.total_ils).toFixed(2)}
                </div>
                <div style={{ display: "flex", gap: "0.25rem" }}>
                    <button type="button" onClick={sendWA}
                        style={{ background: "none", border: "1px solid color-mix(in srgb, var(--success) 25%, var(--surface))", borderRadius: 6, padding: "0.2rem 0.5rem", fontSize: "0.72rem", cursor: "pointer", color: "var(--success)" }}
                        title={tx("שלח קבלה בוואטסאפ")}>
                        <MessageCircle className="inline h-3.5 w-3.5 me-1 align-[-2px]" aria-hidden />WA
                    </button>
                    <button type="button" onClick={e => { e.stopPropagation(); onPdf(inv.id); }}
                        style={{ background: "none", border: "1px solid var(--line)", borderRadius: 6, padding: "0.2rem 0.5rem", fontSize: "0.72rem", cursor: "pointer", color: "var(--foreground-muted)" }}>
                        <Printer className="inline h-3.5 w-3.5 me-1 align-[-2px]" aria-hidden />PDF
                    </button>
                    {onDelete && (
                        <button type="button" onClick={e => { e.stopPropagation(); onDelete(inv.id); }}
                            style={{ background: "none", border: "1px solid color-mix(in srgb, var(--danger) 25%, var(--surface))", borderRadius: 6, padding: "0.2rem 0.5rem", fontSize: "0.72rem", cursor: "pointer", color: "var(--danger)" }}
                            title={tx("מחק לצמיתות (סופר-אדמין)")}>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

// ── Invoice Detail Modal ──────────────────────────────────────────────────────

const METHOD_LABELS_FE: Record<string, string> = {
    cash: tx("מזומן"), bit: "Bit", paybox: "PayBox",
    credit_card: tx("כרטיס אשראי"), bank_transfer: tx("העברה בנקאית"),
    check: tx("צ'ק"), other: tx("אחר"),
};

function InvoiceDetailModal({ invoice, onClose, onDownload, getPdfUrl, onCredit, startWithCredit = false }: {
    invoice: Invoice;
    onClose: () => void;
    onDownload: () => void;
    getPdfUrl: () => string;
    onCredit: (method: string, notes: string) => void;
    startWithCredit?: boolean;      // from the calendar: a deposit to give back after a cancellation in time
}) {
    const [showActions, setShowActions] = useState(false);
    const [showCreditForm, setShowCreditForm] = useState(startWithCredit);
    // the deposit goes back the way it came, unless the owner picks otherwise
    const [creditMethod, setCreditMethod] = useState(startWithCredit && invoice.payment_method ? invoice.payment_method : "cash");
    const [creditNotes, setCreditNotes] = useState(startWithCredit ? tx("החזר מקדמה — התור בוטל בזמן") : "");
    const [creditLoading, setCreditLoading] = useState(false);
    const isCredit = invoice.doc_type === "credit";
    // a credit note gives money back — the owner's decision (2026-09-26): management only (the server checks too)
    const canCredit = invoice.status === "issued" && !isCredit && ["owner", "admin", "superadmin"].includes(getCurrentUserRole() ?? "");
    const accentColor = isCredit ? "#dc2626" : "#1a1a2e";

    const submitCredit = async () => {
        setCreditLoading(true);
        try {
            await onCredit(creditMethod, creditNotes);
        } finally {
            setCreditLoading(false);
            setShowCreditForm(false);
        }
    };

    const shareWhatsApp = () => {
        const receiptUrl = `${window.location.origin}/receipt/${invoice.id}`;
        const waText = [
            `🧾 ${invoice.doc_type_label} #${invoice.doc_number}`,
            invoice.business_name ? tx("מאת: {0}", { 0: invoice.business_name }) : "",
            tx("סכום: ₪{0}", { 0: Math.abs(invoice.total_ils).toFixed(2) }),
            invoice.client_name ? tx("ללקוח: {0}", { 0: invoice.client_name }) : "",
            new Date(invoice.issued_at).toLocaleDateString(intl()),
            tx("\nלצפייה בקבלה:\n{0}", { 0: receiptUrl }),
        ].filter(Boolean).join("\n");
        const phone = invoice.client_phone ? whatsappNumber(invoice.client_phone) : "";
        const url = phone
            ? `https://wa.me/${phone}?text=${encodeURIComponent(waText)}`
            : `https://wa.me/?text=${encodeURIComponent(waText)}`;
        window.open(url, "_blank");
    };

    const shareSMS = () => {
        const smsText = `${invoice.doc_type_label} #${invoice.doc_number} | ₪${Math.abs(invoice.total_ils).toFixed(2)} | ${invoice.business_name || ""}`;
        const phone = invoice.client_phone?.replace(/\D/g, "");
        window.location.href = phone
            ? `sms:+972${phone.replace(/^0/, "")}?body=${encodeURIComponent(smsText)}`
            : `sms:?body=${encodeURIComponent(smsText)}`;
    };

    const printDoc = () => {
        onDownload();
    };

    return (
        <>
            {/* Overlay */}
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 9000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
                onClick={showActions ? () => setShowActions(false) : onClose}>

                {/* Main sheet */}
                <div style={{ background: "var(--surface)", borderRadius: "20px 20px 0 0", width: "100%", maxWidth: 580, maxHeight: "92dvh", overflow: "auto", display: "flex", flexDirection: "column" }}
                    onClick={e => e.stopPropagation()}>

                    {/* Close bar */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "1rem 1.25rem 0.75rem", borderBottom: "1px solid var(--line)" }}>
                        <button type="button" onClick={onClose} style={{ background: "none", border: "none", fontSize: "1.4rem", cursor: "pointer", color: "var(--foreground-subtle)", lineHeight: 1 }}>×</button>
                        <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--foreground-muted)" }}>{tx("תצוגה מקדימה")}</span>
                        <div style={{ width: 28 }} />
                    </div>

                    <div style={{ overflowY: "auto", flex: 1 }}>{/* the tax document — Hebrew, right to left, in either language */}
                        {/* ── Business header ── */}
                        <div style={{ background: accentColor, padding: "1.25rem 1.25rem 1rem", textAlign: "center", color: "#fff" }}>
                            <div style={{ fontWeight: 900, fontSize: "1.2rem", marginBottom: "0.2rem" }}>
                                {invoice.business_name || "העסק שלי"}
                            </div>
                            {invoice.business_number && (
                                <div style={{ fontSize: "0.78rem", opacity: 0.8 }}>ח.פ / ע.מ: {invoice.business_number}</div>
                            )}
                            {(invoice.business_address || invoice.business_city) && (
                                <div style={{ fontSize: "0.78rem", opacity: 0.75, marginTop: "0.15rem" }}>
                                    {[invoice.business_address, invoice.business_city].filter(Boolean).join(", ")}
                                </div>
                            )}
                            {invoice.business_phone && (
                                <div style={{ fontSize: "0.78rem", opacity: 0.75 }}>טל: {invoice.business_phone}</div>
                            )}
                        </div>

                        {/* ── Doc meta ── */}
                        <div style={{ background: "var(--surface-muted)", padding: "0.85rem 1.25rem", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                            <div>
                                <div style={{ fontWeight: 800, fontSize: "1rem", color: accentColor }}>
                                    {invoice.doc_type_label} #{invoice.doc_number}
                                </div>
                                {invoice.credits_invoice_display && (
                                    <div style={{ fontSize: "0.75rem", color: "var(--danger)", marginTop: "0.15rem" }}>זיכוי עבור: {invoice.credits_invoice_display}</div>
                                )}
                                {invoice.credited_by_display && (
                                    <div style={{ fontSize: "0.75rem", color: "var(--danger)", marginTop: "0.15rem" }}>זוכה על ידי: {invoice.credited_by_display}</div>
                                )}
                            </div>
                            <div style={{ textAlign: "left", fontSize: "0.8rem", color: "var(--foreground-muted)" }}>
                                {new Date(invoice.issued_at).toLocaleDateString(intl(), { day: "2-digit", month: "2-digit", year: "numeric" })}
                                <br />
                                {new Date(invoice.issued_at).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" })}
                            </div>
                        </div>

                        <div style={{ padding: "1rem 1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
                            {/* ── Client ── */}
                            {(invoice.client_name || invoice.client_phone) && (
                                <div>
                                    <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--foreground-subtle)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>לכבוד</div>
                                    <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--foreground)" }}>{invoice.client_name}</div>
                                    {invoice.client_phone && <div style={{ fontSize: "0.82rem", color: "var(--foreground-muted)" }}>{invoice.client_phone}</div>}
                                    {invoice.client_email && <div style={{ fontSize: "0.82rem", color: "var(--foreground-muted)" }}>{invoice.client_email}</div>}
                                    {invoice.client_address && <div style={{ fontSize: "0.82rem", color: "var(--foreground-muted)" }}>{invoice.client_address}</div>}
                                </div>
                            )}

                            {/* ── Items table ── */}
                            {invoice.items && invoice.items.length > 0 && (
                                <div style={{ overflowX: "auto" }}>
                                    <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--foreground-subtle)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>פירוט</div>
                                    <table style={{ minWidth: 480, width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
                                        <thead>
                                            <tr style={{ background: accentColor, color: "#fff" }}>
                                                <th style={{ padding: "0.5rem 0.6rem", textAlign: "right", fontWeight: 700, borderRadius: "6px 0 0 0" }}>{"תיאור"}</th>
                                                <th style={{ padding: "0.5rem 0.6rem", textAlign: "center", fontWeight: 700, width: 50 }}>{"כמות"}</th>
                                                <th style={{ padding: "0.5rem 0.6rem", textAlign: "center", fontWeight: 700, width: 70 }}>{"מחיר"}</th>
                                                <th style={{ padding: "0.5rem 0.6rem", textAlign: "left", fontWeight: 700, width: 80, borderRadius: "0 6px 0 0" }}>{"סה\"כ"}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {invoice.items.map((item, i) => (
                                                <tr key={i} style={{ background: i % 2 === 0 ? "var(--surface)" : "var(--surface-muted)" }}>
                                                    <td style={{ padding: "0.5rem 0.6rem", textAlign: "right" }}>{item.description}</td>
                                                    <td style={{ padding: "0.5rem 0.6rem", textAlign: "center", color: "var(--foreground-muted)" }}>{item.quantity}</td>
                                                    <td style={{ padding: "0.5rem 0.6rem", textAlign: "center", color: "var(--foreground-muted)" }}>₪{(item.unit_with_vat_ils ?? item.unit_price_cents / 100).toFixed(2)}</td>
                                                    <td style={{ padding: "0.5rem 0.6rem", textAlign: "left", fontWeight: 700 }}>₪{(item.total_with_vat_ils ?? (item.total_price_cents || 0) / 100).toFixed(2)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {/* ── Totals ── */}
                            <div style={{ background: "var(--surface-muted)", borderRadius: 10, padding: "0.75rem 1rem" }}>
                                {(invoice.shows_vat ?? invoice.vat_amount_ils > 0) && (
                                    <>
                                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.3rem", color: "var(--foreground-muted)" }}>
                                            <span>{"לפני מע\"מ"}</span><span>₪{invoice.subtotal_ils.toFixed(2)}</span>
                                        </div>
                                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.3rem", color: "var(--foreground-muted)" }}>
                                            <span>{"מע\"מ "}{invoice.vat_rate}%</span><span>₪{invoice.vat_amount_ils.toFixed(2)}</span>
                                        </div>
                                    </>
                                )}
                                {invoice.tip_ils > 0 && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.3rem", color: "var(--foreground-muted)" }}>
                                        <span>טיפ</span><span>₪{invoice.tip_ils.toFixed(2)}</span>
                                    </div>
                                )}
                                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 900, fontSize: "1.05rem", paddingTop: "0.4rem", borderTop: "1px solid var(--line)", color: accentColor }}>
                                    <span>{"סה\"כ לתשלום"}</span>
                                    <span>{isCredit ? "-" : ""}₪{Math.abs(invoice.total_ils).toFixed(2)}</span>
                                </div>
                                {(invoice.vat_note ?? (invoice.business_type === "osek_patur" ? 'עוסק פטור, אינו חייב במע"מ' : null)) && (
                                    <div style={{ fontSize: "0.72rem", color: "var(--foreground-subtle)", marginTop: "0.3rem", textAlign: "right" }}>* {invoice.vat_note ?? 'עוסק פטור, אינו חייב במע"מ'}</div>
                                )}
                            </div>

                            {/* ── Payment method ── */}
                            {invoice.payment_method && (
                                <div style={{ fontSize: "0.85rem", color: "var(--foreground)" }}>
                                    <span style={{ fontWeight: 700 }}>אמצעי תשלום: </span>
                                    {METHOD_LABELS_FE[invoice.payment_method] || invoice.payment_method}
                                    {invoice.payment_reference && <span style={{ color: "var(--foreground-subtle)" }}> · אסמכתה: {invoice.payment_reference}</span>}
                                </div>
                            )}

                            {/* ── Notes ── */}
                            {invoice.notes && (
                                <div style={{ fontSize: "0.82rem", color: "var(--foreground-muted)", background: "var(--warning-soft)", borderRadius: 8, padding: "0.6rem 0.8rem", borderRight: "3px solid var(--warning)" }}>
                                    {invoice.notes}
                                </div>
                            )}

                            {/* ── BizControl footer ── */}
                            <div style={{ textAlign: "center", fontSize: "0.72rem", color: "var(--foreground-subtle)", paddingTop: "0.25rem" }}>
                                הופק באמצעות מערכת BizControl | מסמך ממוחשב חתום דיגיטלית
                            </div>
                        </div>
                    </div>

                    {/* ── Bottom action buttons ── */}
                    <div style={{ padding: "0.85rem 1.25rem 1.25rem", borderTop: "1px solid var(--line)", display: "flex", gap: "0.5rem", background: "var(--surface)" }}>
                        {canCredit && (
                            <button type="button" onClick={() => setShowCreditForm(true)} style={{ background: "var(--danger-soft)", color: "var(--danger)", border: "1px solid color-mix(in srgb, var(--danger) 25%, var(--surface))", borderRadius: 12, padding: "0.75rem 1rem", fontWeight: 700, cursor: "pointer", fontSize: "0.88rem" }}>
                                {tx("זיכוי")}
                            </button>
                        )}
                        <button type="button" onClick={() => setShowActions(true)} style={{ flex: 1, background: accentColor, color: "#fff", border: "none", borderRadius: 12, padding: "0.75rem", fontWeight: 800, cursor: "pointer", fontSize: "0.95rem", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem" }}>
                            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                            </svg>
                            {tx(": פעולות")}
                        </button>
                    </div>
                </div>
            </div>

            {/* ── Credit Note Form ── */}
            {showCreditForm && (
                <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 9200, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
                    onClick={() => setShowCreditForm(false)}>
                    <div style={{ background: "var(--surface)", borderRadius: "20px 20px 0 0", width: "100%", maxWidth: 580, padding: "1.5rem" }}
                        onClick={e => e.stopPropagation()}>
                        <div style={{ width: 40, height: 4, background: "var(--line)", borderRadius: 2, margin: "0 auto 1.25rem" }} />
                        <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--danger)", marginBottom: "0.3rem" }}>{tx("יצירת זיכוי")}</div>
                        <div style={{ fontSize: "0.82rem", color: "var(--foreground-muted)", marginBottom: "1.25rem" }}>
                            {tx("זיכוי עבור")} {invoice.doc_type_label} #{invoice.doc_number} · ₪{Math.abs(invoice.total_ils).toFixed(2)}
                        </div>

                        <div style={{ marginBottom: "1rem" }}>
                            <label style={labelStyle}>{tx("כיצד יוחזר הכסף ללקוח? *")}</label>
                            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                                {[
                                    { value: "cash", label: tx("מזומן") },
                                    { value: "bit", label: "Bit" },
                                    { value: "paybox", label: "PayBox" },
                                    { value: "bank_transfer", label: tx("העברה") },
                                    { value: "credit_card", label: tx("כרטיס") },
                                    { value: "check", label: tx("צ'ק") },
                                ].map(m => (
                                    <button key={m.value} type="button" onClick={() => setCreditMethod(m.value)} style={{
                                        padding: "0.45rem 0.9rem", borderRadius: 10,
                                        border: `2px solid ${creditMethod === m.value ? "var(--danger)" : "var(--line)"}`,
                                        background: creditMethod === m.value ? "var(--danger-soft)" : "var(--surface)",
                                        color: creditMethod === m.value ? "var(--danger)" : "var(--foreground)",
                                        fontWeight: 700, cursor: "pointer", fontSize: "0.82rem",
                                    }}>{m.label}</button>
                                ))}
                            </div>
                        </div>

                        <div style={{ marginBottom: "1.25rem" }}>
                            <label style={labelStyle}>{tx("הערה (אופציונלי)")}</label>
                            <input value={creditNotes} onChange={e => setCreditNotes(e.target.value)}
                                style={inputStyle} placeholder={tx("סיבת הזיכוי...")} />
                        </div>

                        <div style={{ display: "flex", gap: "0.6rem" }}>
                            <button type="button" onClick={() => setShowCreditForm(false)} style={{
                                flex: 1, background: "var(--surface-muted)", color: "var(--foreground-muted)", border: "1px solid var(--line)",
                                borderRadius: 12, padding: "0.85rem", fontWeight: 700, cursor: "pointer",
                            }}>{tx("ביטול")}</button>
                            <button type="button" onClick={submitCredit} disabled={creditLoading} style={{
                                flex: 2, background: "var(--danger)", color: "#ffffff", border: "none",
                                borderRadius: 12, padding: "0.85rem", fontWeight: 800, cursor: "pointer",
                                opacity: creditLoading ? 0.7 : 1,
                            }}>
                                {creditLoading ? tx("מייצר זיכוי...") : tx("✓ צור זיכוי")}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Action Sheet ── */}
            {showActions && (
                <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 9100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
                    onClick={() => setShowActions(false)}>
                    <div style={{ background: "var(--surface)", borderRadius: "20px 20px 0 0", width: "100%", maxWidth: 580, padding: "0.5rem 1rem 2rem" }}
                        onClick={e => e.stopPropagation()}>
                        <div style={{ width: 40, height: 4, background: "var(--line)", borderRadius: 2, margin: "0.75rem auto 1rem" }} />

                        {[
                            { label: tx("הדפסה"), icon: Printer, action: () => { setShowActions(false); printDoc(); } },
                            { label: tx("וואטסאפ"), icon: MessageCircle, action: () => { setShowActions(false); shareWhatsApp(); } },
                            { label: "SMS", icon: Smartphone, action: () => { setShowActions(false); shareSMS(); } },
                            { label: tx("קובץ PDF"), icon: FileText, action: () => { setShowActions(false); onDownload(); } },
                        ].map(({ label, icon, action }) => (
                            <button key={label} type="button" onClick={action} style={{
                                width: "100%", background: "none", border: "none", borderBottom: "1px solid var(--line)",
                                padding: "0.95rem 0.5rem", display: "flex", alignItems: "center", gap: "0.9rem",
                                fontSize: "1rem", fontWeight: 600, cursor: "pointer", color: "var(--foreground)", textAlign: "start",
                            }}>
                                {(() => { const I = icon; return <I className="h-5 w-5 text-ink-subtle" aria-hidden />; })()}
                                {label}
                            </button>
                        ))}

                        <button type="button" onClick={() => setShowActions(false)} style={{
                            width: "100%", background: "none", border: "none",
                            padding: "0.95rem 0.5rem", display: "flex", alignItems: "center", gap: "0.9rem",
                            fontSize: "1rem", fontWeight: 600, cursor: "pointer", color: "var(--foreground-subtle)", textAlign: "start",
                        }}>
                            <span style={{ fontSize: "1.3rem" }}>✕</span>
                            {tx("סגירה")}
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}

// ── Create Modal ──────────────────────────────────────────────────────────────

// ── Invoice Setup Wizard (first-time) ────────────────────────────────────────

const WIZARD_DOC_TYPES = ["invoice_tax_receipt", "invoice_tax", "receipt", "credit", "transaction"] as const;

function InvoiceSetupWizard({ series, existing, onComplete }: { series: SeriesMap; existing: InvoiceSettings; onComplete: () => void }) {
    const [step, setStep] = useState(1);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    // Step 1 — business details (pre-filled from saved settings if exist)
    const [bizType, setBizType] = useState(existing.business_type || "osek_murshe");
    // registered in Eilat — its deals there are VAT-free: tax invoice/receipts at 0% (services/vat.py)
    const [eilat, setEilat] = useState(existing.vat_rate === 0);
    const [bizName, setBizName] = useState(existing.business_name || "");
    const [bizNum, setBizNum] = useState(existing.business_number || "");
    const [addr, setAddr] = useState(existing.business_address || "");
    const [city, setCity] = useState(existing.business_city || "");
    const [phone, setPhone] = useState(existing.business_phone || "");
    const [email, setEmail] = useState(existing.business_email || "");

    // Step 2 — series starting numbers
    const [nums, setNums] = useState<Record<string, number>>(() => {
        const init: Record<string, number> = {};
        WIZARD_DOC_TYPES.forEach(dt => { init[dt] = series[dt]?.next_number ?? 1000; });
        return init;
    });

    const goNext = () => {
        if (!bizName.trim()) { setErr(tx("יש להזין שם עסק")); return; }
        if (!bizNum.trim()) { setErr(tx("יש להזין מספר עוסק / ח.פ")); return; }
        setErr(null);
        setStep(2);
    };

    const finish = async () => {
        setSaving(true); setErr(null);
        try {
            await apiFetch("/api/invoices/settings/complete", {
                method: "POST",
                body: JSON.stringify({
                    business_type: bizType,
                    business_name: bizName.trim(),
                    business_number: bizNum.trim(),
                    business_address: addr.trim() || null,
                    business_city: city.trim() || null,
                    business_phone: phone.trim() || null,
                    business_email: email.trim() || null,
                    series: nums,
                    eilat: bizType !== "osek_patur" && eilat,
                }),
            });
            await onComplete();
        } catch (e: unknown) {
            setErr((e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    const DOC_LABELS: Record<string, string> = {
        invoice_tax_receipt: tx("חשבונית מס/קבלה"),
        invoice_tax: tx("חשבונית מס"),
        receipt: tx("קבלה"),
        credit: tx("זיכוי"),
        transaction: tx("חשבונית עסקה"),
    };

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", zIndex: 9900, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}>
            <div style={{ background: "var(--surface)", borderRadius: 20, width: "100%", maxWidth: 500, maxHeight: "92dvh", overflow: "auto", boxShadow: "0 25px 60px rgba(0,0,0,.25)" }}>

                {/* Title */}
                <div style={{ padding: "1.5rem 1.5rem 0", textAlign: "center" }}>
                    <div style={{ fontWeight: 900, fontSize: "1.3rem", color: "var(--foreground)" }}>{tx("הגדרת חשבוניות")}</div>
                    <div style={{ fontSize: "0.82rem", color: "var(--foreground-subtle)", marginTop: "0.25rem" }}>{tx("הגדרה חד-פעמית · לא ניתן לשינוי ללא תמיכה")}</div>
                </div>

                {/* Step tabs */}
                <div style={{ display: "flex", margin: "1.25rem 1.5rem 0", border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden" }}>
                    {[
                        { num: 1, label: tx("פרטי העסק") },
                        { num: 2, label: tx("מספר מסמכים") },
                    ].map(s => (
                        <div key={s.num} style={{
                            flex: 1, padding: "0.7rem", textAlign: "center", fontSize: "0.85rem", fontWeight: 700,
                            background: step === s.num ? "var(--foreground)" : "var(--surface-muted)",
                            color: step === s.num ? "var(--on-primary)" : "var(--foreground-muted)",
                            cursor: s.num < step ? "pointer" : "default",
                        }} onClick={() => s.num < step && setStep(s.num)}>
                            {s.num}. {s.label}
                        </div>
                    ))}
                </div>

                <div style={{ padding: "1.25rem 1.5rem" }}>
                    {step === 1 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                            <div>
                                <label style={labelStyle}>{tx("סוג עסק *")}</label>
                                <div style={{ display: "flex", gap: "0.4rem" }}>
                                    {BIZ_TYPES.map(b => (
                                        <button key={b.value} type="button" onClick={() => setBizType(b.value)} style={{
                                            flex: 1, padding: "0.5rem 0.4rem", border: `2px solid ${bizType === b.value ? "var(--foreground-subtle)" : "var(--line)"}`,
                                            borderRadius: 10, background: bizType === b.value ? "var(--foreground)" : "var(--surface)",
                                            color: bizType === b.value ? "#fff" : "var(--foreground)",
                                            fontWeight: 700, cursor: "pointer", fontSize: "0.78rem",
                                        }}>{b.label}</button>
                                    ))}
                                </div>
                                {bizType !== "osek_patur" && (
                                    <label style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", marginTop: "0.7rem", fontSize: "0.82rem", color: "var(--foreground)", cursor: "pointer" }}>
                                        <input type="checkbox" checked={eilat} onChange={e => setEilat(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2, flexShrink: 0 }} />
                                        <span>
                                            <b>{tx("העסק רשום באילת")}</b> {tx("— עסקאות באילת פטורות ממע\"מ: החשבוניות יצאו עם מע\"מ 0%.")}
                                            <span style={{ display: "block", color: "var(--foreground-subtle)", fontSize: "0.75rem", marginTop: 2 }}>{tx("יש תנאים וחריגים בחוק — כדאי לוודא עם רואה החשבון.")}</span>
                                        </span>
                                    </label>
                                )}
                            </div>
                            <div>
                                <label style={labelStyle}>{tx("שם העסק על המסמכים *")}</label>
                                <input value={bizName} onChange={e => setBizName(e.target.value)} style={inputStyle} placeholder={tx("שם עסק רשמי")} />
                            </div>
                            <div>
                                <label style={labelStyle}>{tx("ח.פ / ע.מ *")}</label>
                                <input value={bizNum} onChange={e => setBizNum(e.target.value)} style={inputStyle} placeholder={tx("מספר עוסק / ח.פ")} dir="ltr" />
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                                <div><label style={labelStyle}>{tx("כתובת")}</label>
                                    <input value={addr} onChange={e => setAddr(e.target.value)} style={inputStyle} placeholder={tx("רחוב ומספר")} /></div>
                                <div><label style={labelStyle}>{tx("עיר")}</label>
                                    <input value={city} onChange={e => setCity(e.target.value)} style={inputStyle} placeholder={tx("עיר")} /></div>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                                <div><label style={labelStyle}>{tx("טלפון")}</label>
                                    <input value={phone} onChange={e => setPhone(e.target.value)} style={inputStyle} type="tel" placeholder="050..." /></div>
                                <div><label style={labelStyle}>{tx("אימייל")}</label>
                                    <input value={email} onChange={e => setEmail(e.target.value)} style={inputStyle} type="email" placeholder="email@..." /></div>
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div>
                            <div style={{ background: "var(--surface-muted)", borderRadius: 10, padding: "0.85rem 1rem", marginBottom: "1rem", fontSize: "0.82rem", color: "var(--foreground)", lineHeight: 1.6 }}>
                                {tx("המספר שתגדיר יהיה מספר המסמך הראשון שיצא.")}<br />
                                <strong>{tx("לדוגמה:")}</strong> {tx("אם החשבונית האחרונה הייתה 6001, כתוב/י 6002.")}
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                                {WIZARD_DOC_TYPES.filter(dt => {
                                    if (bizType === "osek_patur") return ["receipt", "transaction", "credit"].includes(dt);
                                    return true;
                                }).map(dt => (
                                    <div key={dt} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.75rem 1rem", background: "var(--surface-muted)", borderRadius: 10 }}>
                                        <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{DOC_LABELS[dt]}</div>
                                        <input
                                            type="number" min="1" value={nums[dt] ?? 1000}
                                            aria-label={tx("מספר התחלתי עבור {0}", { 0: DOC_LABELS[dt] })}
                                            title={tx("מספר התחלתי עבור {0}", { 0: DOC_LABELS[dt] })}
                                            onChange={e => setNums(p => ({ ...p, [dt]: parseInt(e.target.value) || 1 }))}
                                            style={{ width: 90, padding: "0.4rem 0.6rem", border: "1px solid var(--line)", borderRadius: 8, textAlign: "center", fontWeight: 700, fontSize: "1rem" }}
                                            dir="ltr"
                                        />
                                    </div>
                                ))}
                            </div>
                            <div style={{ background: "var(--warning-soft)", border: "1px solid color-mix(in srgb, var(--warning) 25%, var(--surface))", borderRadius: 10, padding: "0.75rem 1rem", marginTop: "1rem", fontSize: "0.8rem", color: "var(--warning)" }}>
                                {tx("אם אין כוונה לנהל מלאי או לא ניהלת בעבר, תוכל/י להשאיר את השדות כמו שהם. ניתן לפנות לתמיכה במידה ויבצעו שינויים.")}
                            </div>
                        </div>
                    )}

                    {err && <div style={{ background: "var(--danger-soft)", color: "var(--danger)", borderRadius: 8, padding: "0.6rem 0.8rem", fontSize: "0.82rem", marginTop: "0.75rem" }}>{err}</div>}
                </div>

                {/* Buttons */}
                <div style={{ padding: "0 1.5rem 1.5rem", display: "flex", gap: "0.75rem" }}>
                    {step === 2 && (
                        <button type="button" onClick={() => setStep(1)} style={{
                            flex: 1, background: "var(--surface)", color: "var(--foreground)", border: "1.5px solid var(--line)",
                            borderRadius: 14, padding: "0.9rem", fontWeight: 700, cursor: "pointer", fontSize: "0.95rem",
                        }}>
                            {tx("הקודם")}
                        </button>
                    )}
                    <button type="button" onClick={step === 1 ? goNext : finish} disabled={saving} style={{
                        flex: 2, background: "var(--foreground)", color: "#fff", border: "none",
                        borderRadius: 14, padding: "0.9rem", fontWeight: 800, cursor: "pointer", fontSize: "0.95rem",
                        opacity: saving ? 0.7 : 1,
                    }}>
                        {saving ? tx("שומר...") : step === 1 ? tx("המשך") : tx("סיים והנעל הגדרות")}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Settings Tab ──────────────────────────────────────────────────────────────

function SettingsTab({ settings }: { settings: InvoiceSettings }) {
    const locked = settings.settings_completed;

    return (
        <div style={{ padding: "0 1rem 2rem", maxWidth: 540 }}>
            {locked && (
                <div style={{ background: "var(--warning-soft)", border: "1px solid color-mix(in srgb, var(--warning) 25%, var(--surface))", borderRadius: 12, padding: "0.85rem 1rem", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.6rem", fontSize: "0.85rem", color: "var(--warning)" }}>
                    <Lock className="h-4 w-4 shrink-0" aria-hidden /><span>{tx("הגדרות החשבונית נעולות. לשינוי פנה לתמיכה של BizControl.")}</span>
                </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                <div>
                    <label style={labelStyle}>{tx("סוג עסק")}</label>
                    <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>
                        {BIZ_TYPES.find(b => b.value === settings.business_type)?.label || settings.business_type}
                    </div>
                </div>
                <div>
                    <label style={labelStyle}>{tx("שם העסק על המסמכים")}</label>
                    <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>{settings.business_name || "—"}</div>
                </div>
                <div>
                    <label style={labelStyle}>{tx("ח.פ / ע.מ")}</label>
                    <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>{settings.business_number || "—"}</div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <div>
                        <label style={labelStyle}>{tx("כתובת")}</label>
                        <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>{settings.business_address || "—"}</div>
                    </div>
                    <div>
                        <label style={labelStyle}>{tx("עיר")}</label>
                        <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>{settings.business_city || "—"}</div>
                    </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <div>
                        <label style={labelStyle}>{tx("טלפון")}</label>
                        <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>{settings.business_phone || "—"}</div>
                    </div>
                    <div>
                        <label style={labelStyle}>{tx("אימייל")}</label>
                        <div style={{ ...inputStyle, background: "var(--surface-muted)", color: "var(--foreground)" }}>{settings.business_email || "—"}</div>
                    </div>
                </div>
                {!locked && (
                    <p style={{ color: "var(--foreground-subtle)", fontSize: "0.8rem" }}>{tx("השלם את אשף ההגדרה הראשוני כדי לנעול את הפרטים.")}</p>
                )}

                <div style={{ marginTop: "1rem", padding: "0.9rem 1rem", background: "var(--surface-muted)", border: "1px solid var(--line)", borderRadius: 12, fontSize: "0.82rem", color: "var(--foreground-muted)" }}>
                    {tx("הגדרות מייל רואה חשבון ושליחת מסמכים עברו לעמוד")}{" "}
                    <Link href="/automation?tab=finance" style={{ color: "var(--success)", fontWeight: 700 }}>{tx("אוטומציות ← ניהול פיננסי ומיסוי")}</Link>.
                </div>
            </div>
        </div>
    );
}

// ── Series Tab ────────────────────────────────────────────────────────────────

function SeriesTab({ series, locked, onSaved }: { series: SeriesMap; locked: boolean; onSaved: () => void }) {
    return (
        <div style={{ padding: "0 1rem 2rem", maxWidth: 400 }}>
            {locked && (
                <div style={{ background: "var(--warning-soft)", border: "1px solid color-mix(in srgb, var(--warning) 25%, var(--surface))", borderRadius: 12, padding: "0.85rem 1rem", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.6rem", fontSize: "0.85rem", color: "var(--warning)" }}>
                    <Lock className="h-4 w-4 shrink-0" aria-hidden /><span>{tx("סדרות המסמכים נעולות. לשינוי פנה לתמיכה.")}</span>
                </div>
            )}
            <p style={{ color: "var(--foreground-muted)", fontSize: "0.85rem", marginBottom: "1rem" }}>
                {tx("המספר הנוכחי בכל סדרת מסמכים. לאחר הפקת מסמך, המספר עולה אוטומטית.")}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                {Object.entries(series).map(([key, val]) => (
                    <div key={key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.75rem 1rem", background: "var(--surface-muted)", borderRadius: 10 }}>
                        <div>
                            <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{val.label}</div>
                            <div style={{ fontSize: "0.72rem", color: "var(--foreground-subtle)" }}>{key}</div>
                        </div>
                        <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--foreground)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, padding: "0.4rem 0.9rem", minWidth: 70, textAlign: "center" }}>
                            {val.next_number}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ── Reports Tab ───────────────────────────────────────────────────────────────

function ReportsTab() {
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState<string | null>(null);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setErr(null);
        try {
            const params = new URLSearchParams();
            if (dateFrom) params.set("date_from", dateFrom + "T00:00:00");
            if (dateTo) params.set("date_to", dateTo + "T23:59:59");
            const r = await apiFetch<any>(`/api/invoices/report-summary?${params}`);
            setData(r);
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בטעינת הדוח"));
        } finally { setLoading(false); }
    }, [dateFrom, dateTo]);

    useEffect(() => { load(); }, [load]);

    return (
        <div style={{ padding: "0 1rem 2rem" }}>
            {/* Explanation */}
            <div style={{ background: "var(--surface-muted)", border: "1px solid var(--line)", borderRadius: 10, padding: "0.75rem 1rem", marginBottom: "1rem", fontSize: "0.82rem", color: "var(--foreground)" }}>
                {tx("דוח כספי מסכם לפי תקופה — הכנסות כולל מע\"מ, פילוח לפי סוג מסמך, אמצעי תשלום, שירות ועובד.")}
            </div>

            {/* Date filter */}
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem", flexWrap: "wrap" }}>
                <PickerBox type="date" label={tx("מתאריך")} value={dateFrom} onChange={v => setDateFrom(v)} className="text-start" style={{ padding: "0.5rem 0.75rem", borderRadius: 8, border: "1px solid var(--line)", fontSize: "0.85rem" }} />
                <span style={{ alignSelf: "center", color: "var(--foreground-subtle)" }}>{tx("עד")}</span>
                <PickerBox type="date" label={tx("עד תאריך")} value={dateTo} onChange={v => setDateTo(v)} className="text-start" style={{ padding: "0.5rem 0.75rem", borderRadius: 8, border: "1px solid var(--line)", fontSize: "0.85rem" }} />
                <button type="button" onClick={load} style={{ background: "var(--primary)", color: "var(--on-primary)", border: "none", borderRadius: 8, padding: "0.5rem 1rem", cursor: "pointer", fontSize: "0.85rem" }}>{tx("סנן")}</button>
            </div>

            {loading && <div style={{ textAlign: "center", padding: "2rem", color: "var(--foreground-subtle)" }}>{tx("טוען...")}</div>}
            {err && <div style={{ textAlign: "center", padding: "1.5rem", color: "var(--danger)", background: "var(--danger-soft)", borderRadius: 10 }}><TriangleAlert className="inline h-4 w-4 me-1.5 align-[-3px]" aria-hidden />{err}</div>}

            {!loading && !err && data && (<>
            {/* KPIs */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", marginBottom: "1.5rem" }}>
                <KpiCard title={tx("הכנסות")} value={`₪${data.total_ils.toFixed(2)}`} color="var(--primary-text)" />
                <KpiCard title={tx("מע\"מ שנגבה")} value={`₪${data.vat_ils.toFixed(2)}`} color="var(--primary-text)" />
                <KpiCard title={tx("מסמכים")} value={String(data.count)} color="var(--primary-text)" />
                <KpiCard title={tx("ממוצע עסקה")} value={`₪${data.avg_ils.toFixed(2)}`} color="var(--primary-text)" />
            </div>

            {/* By doc type */}
            <ReportSection title={tx("לפי סוג מסמך")} rows={data.by_doc_type} />
            <ReportSection title={tx("לפי אמצעי תשלום")} rows={data.by_method} />
            <ReportSection title={tx("הכנסות לפי שירות")} rows={data.by_service} />
            <ReportSection title={tx("הכנסות לפי מוצר")} rows={data.by_product} />
            <ReportSection title={tx("הכנסות לפי עובד")} rows={data.by_employee} />
            {data.count === 0 && (
                <div style={{ textAlign: "center", padding: "2rem", color: "var(--foreground-subtle)", fontSize: "0.9rem" }}>
                    {tx("אין מסמכים בתקופה שנבחרה")}
                </div>
            )}
            </>)}
        </div>
    );
}

function KpiCard({ title, value, color }: { title: string; value: string; color: string }) {
    return (
        <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: "1rem", borderTop: `3px solid ${color}` }}>
            <div style={{ color: "var(--foreground-muted)", fontSize: "0.78rem", marginBottom: "0.4rem" }}>{title}</div>
            <div style={{ fontWeight: 900, fontSize: "1.25rem", color }}>{value}</div>
        </div>
    );
}

function ReportSection({ title, rows }: { title: string; rows: { label: string; count: number; total_ils: number }[] }) {
    if (!rows || rows.length === 0) return null;
    return (
        <div style={{ marginBottom: "1.5rem" }}>
            <div style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: "0.5rem", color: "var(--foreground)" }}>{title}</div>
            {rows.map((r, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "0.5rem 0.75rem", background: i % 2 === 0 ? "var(--surface-muted)" : "var(--surface)", borderRadius: 8, fontSize: "0.85rem" }}>
                    <span>{r.label}</span>
                    <div style={{ display: "flex", gap: "1rem" }}>
                        <span style={{ color: "var(--foreground-muted)" }}>{r.count}{tx(" מסמכים")}</span>
                        <span style={{ fontWeight: 700 }}>₪{r.total_ils.toFixed(2)}</span>
                    </div>
                </div>
            ))}
        </div>
    );
}

// ── Shared Styles ─────────────────────────────────────────────────────────────

const labelStyle: React.CSSProperties = {
    display: "block", fontSize: "0.8rem", fontWeight: 600,
    color: "var(--foreground-muted)", marginBottom: "0.3rem",
};

const inputStyle: React.CSSProperties = {
    width: "100%", padding: "0.6rem 0.75rem",
    border: "1px solid var(--line)", borderRadius: 8,
    fontSize: "0.9rem", outline: "none", boxSizing: "border-box",
};
