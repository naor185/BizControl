"use client";
import PickerBox from "@/components/ui/picker-box";
import { toast } from "@/lib/toast";
import { toLocalDateStr, whatsappNumber } from "@/lib/format";
import { Camera, CircleCheck, FileText, Folder, Hourglass } from "lucide-react";
import dynamic from "next/dynamic";

const DocumentScanner = dynamic(() => import("@/components/DocumentScanner"), { ssr: false });

import { useState, useEffect, useCallback, useRef } from "react";
import {
    getExpenses,
    getExpenseSummary,
    createExpense,
    updateExpense,
    deleteExpense,
    bulkDeleteExpenses,
    scanInvoice,
    markExpenseSent,
    markMonthSent,
    downloadExpenseExcel,
    downloadExpensesPdf,
    uploadExpenseImage,
    getExpenseStorageUsage,
    deleteExpenseReceiptImage,
    bulkDeleteExpenseReceiptImages,
    sendExpensesToAccountant,
    apiFetch,
    checkDuplicateExpense,
    downloadExpenseReceiptsZip,
    Expense,
    ExpenseSummary,
    InvoiceScanResult,
    ExpenseCreate,
    ExpenseStorageUsage,
    getDashboardStats,
    DashboardStats,
    API_BASE,
} from "@/lib/api";
import GoalWidget from "@/components/GoalWidget";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
    Legend,
    type PieLabelRenderProps,
} from "recharts";

import { tx, intl } from "@/lib/i18n";
const CATEGORIES = [
    tx("ציוד ומשרד"),
    tx("שכר דירה"),
    tx("שיווק ופרסום"),
    tx("תוכנה ושירותים"),
    tx("חשמל ומים"),
    tx("רכב ותחבורה"),
    tx("ספקים וחומרים"),
    tx("אחר"),
];

function fmt(n: number) {
    return n.toLocaleString(intl(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function receiptImgUrl(url: string | undefined): string | null {
    if (!url) return null;
    if (url.startsWith("http")) return url;
    return `${API_BASE}${url}`;
}

// ── Modal: Upload / AI Scan ───────────────────────────────────────────────────
function InvoiceUploadModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
    const [file, setFile] = useState<File | null>(null);
    const [scanResult, setScanResult] = useState<InvoiceScanResult | null>(null);
    const [scanning, setScanning] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [showScanner, setShowScanner] = useState(false);

    // Editable fields after AI scan
    const [title, setTitle] = useState("");
    const [amount, setAmount] = useState("");
    const [vat, setVat] = useState("");
    const [pretax, setPretax] = useState("");
    const [invoiceDate, setInvoiceDate] = useState("");
    const [invoiceNum, setInvoiceNum] = useState("");
    const [category, setCategory] = useState("");
    const [categoryOther, setCategoryOther] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("");

    const resetForNextScan = () => {
        setFile(null);
        setScanResult(null);
        setError("");
        setTitle("");
        setAmount("");
        setVat("");
        setPretax("");
        setInvoiceDate("");
        setInvoiceNum("");
        setCategory("");
        setCategoryOther("");
        setPaymentMethod("");
    };

    const handleScan = async () => {
        if (!file) return;
        setScanning(true);
        setError("");
        try {
            const res = await scanInvoice(file);
            setScanResult(res);
            setTitle(res.business_name || "");
            setAmount(res.total_amount != null ? String(res.total_amount) : "");
            setVat(res.vat_amount != null ? String(res.vat_amount) : "");
            setPretax((res as any).pretax_amount != null ? String((res as any).pretax_amount) : "");
            setInvoiceDate(res.invoice_date || "");
            setInvoiceNum(res.invoice_number || "");
            setPaymentMethod((res as any).payment_method || "");
        } catch (e: any) {
            setError(e.message || tx("שגיאה בסריקה"));
        } finally {
            setScanning(false);
        }
    };

    const handleSave = async () => {
        if (!title || !amount || !invoiceDate) {
            setError(tx("יש למלא: שם עסק/ספק, סכום, תאריך"));
            return;
        }
        let existingId: string | null = null;
        try {
            const dup = await checkDuplicateExpense(title, invoiceDate, parseFloat(amount));
            if (dup.is_duplicate) existingId = dup.existing_id;
        } catch { /* duplicate check is advisory — never block saving if it fails */ }

        if (existingId) {
            const attachToExisting = confirm(
                tx("קבלה עם אותו ספק, תאריך וסכום כבר קיימת במערכת.\nאישור = לצרף את התמונה שסרקת להוצאה הקיימת (מומלץ). ביטול = לבחור אפשרות אחרת.")
            );
            if (attachToExisting) {
                if (!file) { setError(tx("לא נמצאה תמונה לצירוף")); return; }
                setSaving(true);
                try {
                    // Matching on supplier+date+amount only guarantees THOSE three
                    // fields already agree — invoice number, VAT breakdown, payment
                    // method and category from this fresh scan were previously
                    // discarded on "attach to existing", silently keeping whatever
                    // (possibly blank/wrong) values the existing record already had.
                    // Sync them in along with the image.
                    await updateExpense(existingId, {
                        title,
                        supplier_name: title,
                        invoice_number: invoiceNum || undefined,
                        category: category === "אחר" && categoryOther ? tx("אחר: {0}", { 0: categoryOther }) : category || undefined,
                        vat_amount: vat ? parseFloat(vat) : undefined,
                        pretax_amount: pretax ? parseFloat(pretax) : undefined,
                        payment_method: paymentMethod || undefined,
                    });
                    await uploadExpenseImage(existingId, file);
                    toast.success(tx("התמונה והפרטים עודכנו בהוצאה הקיימת"));
                    onSaved();
                    resetForNextScan();
                } catch (e: any) {
                    setError(e.message || tx("שגיאה בצירוף התמונה"));
                } finally {
                    setSaving(false);
                }
                return;
            }
            if (!confirm(tx("ליצור הוצאה חדשה ונפרדת בכל זאת? (יגרום לכפילות בדוחות)"))) {
                return;
            }
        }
        setSaving(true);
        try {
            await createExpense({
                title,
                supplier_name: title,
                invoice_number: invoiceNum || undefined,
                category: category === "אחר" && categoryOther ? tx("אחר: {0}", { 0: categoryOther }) : category || undefined,
                amount: parseFloat(amount),
                vat_amount: vat ? parseFloat(vat) : undefined,
                pretax_amount: pretax ? parseFloat(pretax) : undefined,
                payment_method: paymentMethod || undefined,
                expense_date: invoiceDate,
                receipt_url: scanResult?.receipt_url || undefined,
                file_size_bytes: scanResult?.receipt_size_bytes || undefined,
                is_ai_parsed: !!scanResult,
            });
            toast.success(tx("ההוצאה נשמרה"));
            onSaved();
            resetForNextScan();
        } catch (e: any) {
            setError(e.message || tx("שגיאה בשמירה"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div>
        {showScanner && (
            <DocumentScanner
                onCapture={(f) => { setFile(f); setShowScanner(false); }}
                onClose={() => setShowScanner(false)}
            />
        )}
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-panel" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{tx("סריקת חשבונית AI")}</h2>
                    <button className="close-btn" onClick={onClose}>✕</button>
                </div>

                {!scanResult ? (
                    <div className="upload-area">
                        {/* Hidden inputs */}
                        <input
                            id="invoice-file-input"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic"
                            style={{ display: "none" }}
                            onChange={e => setFile(e.target.files?.[0] || null)}
                        />
                        <input
                            id="invoice-camera-input"
                            type="file"
                            accept="image/*"
                            capture="environment"
                            style={{ display: "none" }}
                            onChange={e => setFile(e.target.files?.[0] || null)}
                        />

                        {!file ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                                <button
                                    onClick={() => setShowScanner(true)}
                                    style={{ border: "2px dashed color-mix(in srgb, var(--primary) 50%, transparent)", borderRadius: 14, padding: "2rem", textAlign: "center", background: "color-mix(in srgb, var(--primary) 5%, transparent)", cursor: "pointer" }}
                                >
                                    <Camera className="mx-auto mb-2 h-10 w-10" aria-hidden />
                                    <div style={{ color: "var(--primary-text)", fontWeight: 700, fontSize: "1rem" }}>{tx("סריקת מסמך חכמה")}</div>
                                    <div style={{ color: "var(--foreground-subtle)", fontSize: ".8rem", marginTop: ".3rem" }}>{tx("מצלמה עם שיפור תמונה אוטומטי")}</div>
                                </button>

                                <button
                                    onClick={() => document.getElementById("invoice-file-input")?.click()}
                                    style={{ border: "2px dashed color-mix(in srgb, var(--primary) 40%, transparent)", borderRadius: 14, padding: "2rem", textAlign: "center", background: "color-mix(in srgb, var(--primary) 4%, transparent)", cursor: "pointer" }}
                                >
                                    <Folder className="mx-auto mb-2 h-10 w-10" aria-hidden />
                                    <div style={{ color: "var(--primary-text)", fontWeight: 700, fontSize: "1rem" }}>{tx("העלאה מהגלריה / קבצים")}</div>
                                    <div style={{ color: "var(--foreground-subtle)", fontSize: ".8rem", marginTop: ".3rem" }}>JPG, PNG, WEBP</div>
                                </button>
                            </div>
                        ) : (
                            <div>
                                <div style={{ border: "2px dashed color-mix(in srgb, var(--success) 40%, transparent)", borderRadius: 14, padding: "1.2rem", textAlign: "center", marginBottom: "1rem", background: "color-mix(in srgb, var(--success) 4%, transparent)" }}>
                                    <CircleCheck className="h-7 w-7 text-success" aria-hidden />
                                    <div style={{ color: "var(--success)", fontWeight: 600, marginTop: ".3rem" }}>{file.name}</div>
                                    <button onClick={() => setFile(null)} style={{ marginTop: ".5rem", background: "none", border: "none", color: "var(--foreground-subtle)", cursor: "pointer", fontSize: ".8rem" }}>{tx("החלף ✕")}</button>
                                </div>
                                <button className="btn-primary" onClick={handleScan} disabled={scanning} style={{ width: "100%" }}>
                                    {scanning ? tx("מנתח עם AI...") : tx("נתח עם AI")}
                                </button>
                            </div>
                        )}
                        {error && <p className="error-msg">{error}</p>}
                    </div>
                ) : (
                    <div className="scan-result">
                        <p className="scan-success">{tx("AI הצליח לחלץ נתונים – אנא אשר / ערוך:")}</p>
                        {scanResult?.ai_provider && (
                            <p style={{ color: "var(--foreground-muted)", fontSize: "0.72rem", marginTop: "-0.6rem", marginBottom: "0.8rem" }}>
                                {tx("מקור זיהוי:")} {scanResult.ai_provider}
                            </p>
                        )}
                        <div className="form-grid">
                            <label>{tx("שם עסק / ספק")}
                                <input value={title} onChange={e => setTitle(e.target.value)} />
                            </label>
                            <label>{tx("מספר חשבונית")}
                                <input value={invoiceNum} onChange={e => setInvoiceNum(e.target.value)} />
                            </label>
                            <label>{tx("סכום כולל מע\"מ (₪)")}
                                <input type="number" value={amount} onChange={e => setAmount(e.target.value)} />
                            </label>
                            <label>{tx("לפני מע\"מ (₪)")}
                                <input type="number" value={pretax} onChange={e => setPretax(e.target.value)} readOnly style={{ opacity: 0.7 }} />
                            </label>
                            <label>{tx("מע\"מ (₪)")}
                                <input type="number" value={vat} onChange={e => setVat(e.target.value)} />
                            </label>
                            <label>{tx("תאריך חשבונית")}
                                <PickerBox type="date" label={tx("תאריך החשבונית")} value={invoiceDate} onChange={v => setInvoiceDate(v)} className="w-full text-start rounded-[10px] border border-white/15 bg-white/[.08] px-[.9rem] py-[.65rem] text-[.9rem] text-white" />
                            </label>
                            <label>{tx("אמצעי תשלום")}
                                <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                                    <option value="">{tx("-- לא צוין --")}</option>
                                    <option value={tx("אשראי")}>{tx("כרטיס אשראי")}</option>
                                    <option value={tx("מזומן")}>{tx("מזומן")}</option>
                                    <option value={tx("ביט/פייבוקס")}>Bit / PayBox</option>
                                    <option value={tx("העברה בנקאית")}>{tx("העברה בנקאית")}</option>
                                    <option value={tx("צ'ק")}>{tx("צ'ק")}</option>
                                    <option value={tx("אחר")}>{tx("אחר")}</option>
                                </select>
                            </label>
                            <label>{tx("קטגוריה")}
                                <select value={category} onChange={e => setCategory(e.target.value)}>
                                    <option value="">{tx("-- בחר קטגוריה --")}</option>
                                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </label>
                            {category === "אחר" && (
                                <label>{tx("פירוט קטגוריה")}
                                    <input
                                        value={categoryOther}
                                        onChange={e => setCategoryOther(e.target.value)}
                                        placeholder={tx("לדוגמה: דלק, ציוד משרדי, חניה...")}
                                    />
                                </label>
                            )}
                        </div>
                        {error && <p className="error-msg">{error}</p>}
                        <div className="modal-actions">
                            <button className="btn-secondary" onClick={() => setScanResult(null)}>{tx("חזור")}</button>
                            <button className="btn-primary" onClick={handleSave} disabled={saving}>
                                {saving ? tx("שומר...") : tx("שמור הוצאה")}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
        </div>
    );
}

// ── Modal: Manual Entry ────────────────────────────────────────────────────────
function ManualExpenseModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
    const [form, setForm] = useState<ExpenseCreate>({
        title: "",
        amount: 0,
        vat_amount: 0,
        expense_date: toLocalDateStr(new Date()),
    });
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const set = (k: keyof ExpenseCreate, v: any) => setForm(f => ({ ...f, [k]: v }));

    const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        setImageFile(f);
        setImagePreview(URL.createObjectURL(f));
    };

    const handleSave = async () => {
        if (!form.title || !form.amount || !form.expense_date) {
            setError(tx("שם/ספק, סכום ותאריך הם שדות חובה"));
            return;
        }
        let existingId: string | null = null;
        try {
            const dup = await checkDuplicateExpense(form.supplier_name || form.title, form.expense_date, form.amount);
            if (dup.is_duplicate) existingId = dup.existing_id;
        } catch { /* duplicate check is advisory — never block saving if it fails */ }

        if (existingId) {
            const attachToExisting = confirm(
                tx("קבלה עם אותו ספק, תאריך וסכום כבר קיימת במערכת.\nאישור = לצרף את התמונה להוצאה הקיימת (מומלץ). ביטול = לבחור אפשרות אחרת.")
            );
            if (attachToExisting) {
                if (!imageFile) { setError(tx("לא נבחרה תמונה לצירוף")); return; }
                setSaving(true);
                try {
                    // See scan-modal handleSave for why this sync matters — matching
                    // only guarantees supplier+date+amount already agree, everything
                    // else in this form was previously discarded on "attach to existing".
                    const { title, supplier_name, invoice_number, category, vat_amount, pretax_amount, payment_method } = form;
                    await updateExpense(existingId, { title, supplier_name, invoice_number, category, vat_amount, pretax_amount, payment_method });
                    await uploadExpenseImage(existingId, imageFile);
                    onSaved();
                    onClose();
                } catch (e: any) {
                    setError(e.message || tx("שגיאה בצירוף התמונה"));
                } finally {
                    setSaving(false);
                }
                return;
            }
            if (!confirm(tx("ליצור הוצאה חדשה ונפרדת בכל זאת? (יגרום לכפילות בדוחות)"))) {
                return;
            }
        }
        setSaving(true);
        try {
            const saved = await createExpense(form);
            if (imageFile && (saved as any)?.id) {
                try {
                    await uploadExpenseImage((saved as any).id, imageFile);
                } catch { /* image upload failure doesn't block the save */ }
            }
            onSaved();
            onClose();
        } catch (e: any) {
            setError(e.message || tx("שגיאה"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-panel" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{tx("הזנת הוצאה ידנית")}</h2>
                    <button className="close-btn" onClick={onClose}>✕</button>
                </div>
                <div className="form-grid">
                    <label>{tx("שם עסק / ספק *")}
                        <input value={form.title} onChange={e => set("title", e.target.value)} placeholder={tx("לדוגמה: חנות ציוד")} />
                    </label>
                    <label>{tx("מספר חשבונית")}
                        <input value={form.invoice_number || ""} onChange={e => set("invoice_number", e.target.value)} />
                    </label>
                    <label>{tx("סכום כולל מע\"מ (₪) *")}
                        <input type="number" step="0.01" min="0" value={form.amount || ""} onChange={e => set("amount", parseFloat(e.target.value))} />
                    </label>
                    <label>{tx("מע\"מ (₪)")}
                        <input type="number" step="0.01" min="0" value={form.vat_amount || ""} onChange={e => set("vat_amount", parseFloat(e.target.value))} />
                    </label>
                    <label>{tx("תאריך *")}
                        <PickerBox type="date" label={tx("תאריך ההוצאה")} value={form.expense_date} onChange={v => set("expense_date", v)} className="w-full text-start rounded-[10px] border border-white/15 bg-white/[.08] px-[.9rem] py-[.65rem] text-[.9rem] text-white" />
                    </label>
                    <label>{tx("קטגוריה")}
                        <select value={form.category || ""} onChange={e => set("category", e.target.value)}>
                            <option value="">{tx("-- בחר קטגוריה --")}</option>
                            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </label>
                    <label>{tx("אמצעי תשלום")}
                        <select value={form.payment_method || ""} onChange={e => set("payment_method", e.target.value)}>
                            <option value="">{tx("-- לא צוין --")}</option>
                            <option value={tx("אשראי")}>{tx("כרטיס אשראי")}</option>
                            <option value={tx("מזומן")}>{tx("מזומן")}</option>
                            <option value={tx("ביט/פייבוקס")}>Bit / PayBox</option>
                            <option value={tx("העברה בנקאית")}>{tx("העברה בנקאית")}</option>
                            <option value={tx("צ'ק")}>{tx("צ'ק")}</option>
                            <option value={tx("אחר")}>{tx("אחר")}</option>
                        </select>
                    </label>
                    <label>{tx("צרף תמונת קבלה")}
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic"
                            capture="environment"
                            onChange={handleImagePick}
                            style={{ fontSize: ".82rem", padding: ".4rem 0" }}
                        />
                    </label>
                </div>
                {imagePreview && (
                    <div style={{ marginTop: ".75rem", textAlign: "center" }}>
                        <img src={imagePreview} alt="preview" style={{ maxHeight: 140, borderRadius: 10, border: "1px solid var(--line)" }} />
                        <button type="button" onClick={() => { setImageFile(null); setImagePreview(null); }}
                            style={{ display: "block", margin: ".3rem auto 0", background: "none", border: "none", color: "var(--foreground-subtle)", cursor: "pointer", fontSize: ".78rem" }}>
                            {tx("הסר תמונה ✕")}
                        </button>
                    </div>
                )}
                {error && <p className="error-msg">{error}</p>}
                <div className="modal-actions">
                    <button className="btn-secondary" onClick={onClose}>{tx("ביטול")}</button>
                    <button className="btn-primary" onClick={handleSave} disabled={saving}>
                        {saving ? tx("שומר...") : tx("שמור")}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Storage Usage Modal ────────────────────────────────────────────────────────
function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function StorageUsageModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
    const [usage, setUsage] = useState<ExpenseStorageUsage | null>(null);
    const [receipts, setReceipts] = useState<Expense[]>([]);
    const [loading, setLoading] = useState(true);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkDeleting, setBulkDeleting] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [u, all] = await Promise.all([
                getExpenseStorageUsage(),
                getExpenses({ limit: 500 }),
            ]);
            setUsage(u);
            setReceipts(
                all
                    .filter(e => e.receipt_url)
                    .sort((a, b) => a.expense_date.localeCompare(b.expense_date))
            );
        } catch { } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const toggleSelected = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const toggleSelectAll = () => {
        setSelectedIds(prev =>
            prev.size === receipts.length ? new Set() : new Set(receipts.map(e => e.id))
        );
    };

    const handleDeleteImage = async (id: string) => {
        if (!confirm(tx("למחוק את תמונת הקבלה? רשומת ההוצאה עצמה תישאר."))) return;
        setDeletingId(id);
        try {
            await deleteExpenseReceiptImage(id);
            setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n; });
            await load();
            onChanged();
        } catch (e: any) {
            toast.error(e.message || tx("שגיאה במחיקת התמונה"));
        } finally {
            setDeletingId(null);
        }
    };

    const handleBulkDelete = async () => {
        if (selectedIds.size === 0) return;
        if (!confirm(tx("למחוק {0} תמונות קבלה נבחרות? רשומות ההוצאה עצמן יישארו.", { 0: selectedIds.size }))) return;
        setBulkDeleting(true);
        try {
            await bulkDeleteExpenseReceiptImages(Array.from(selectedIds));
            setSelectedIds(new Set());
            await load();
            onChanged();
        } catch (e: any) {
            toast.error(e.message || tx("שגיאה במחיקת התמונות"));
        } finally {
            setBulkDeleting(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-panel" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
                <div className="modal-header">
                    <h2>{tx("ניהול אחסון")}</h2>
                    <button className="close-btn" onClick={onClose}>✕</button>
                </div>

                {loading ? (
                    <p style={{ color: "var(--foreground-subtle)" }}>{tx("טוען...")}</p>
                ) : (
                    <>
                        <div style={{ background: "color-mix(in srgb, var(--primary) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--primary) 25%, transparent)", borderRadius: 12, padding: "1rem 1.25rem", marginBottom: "1.25rem" }}>
                            <div style={{ color: "var(--primary-text)", fontSize: "1.4rem", fontWeight: 700 }}>
                                {usage ? formatBytes(usage.total_bytes) : "—"}
                            </div>
                            <div style={{ color: "var(--foreground-subtle)", fontSize: "0.8rem", marginTop: ".2rem" }}>
                                {tx("בשימוש על ידי")} {usage?.count ?? 0} {tx("תמונות קבלה")}
                                {usage && usage.unknown_count > 0 ? tx(" (מחשב נפח עבור {0} קבצים ישנים...)", { 0: usage.unknown_count }) : ""}
                            </div>
                        </div>

                        <div style={{ background: "color-mix(in srgb, var(--success) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 25%, transparent)", borderRadius: 12, padding: "1rem 1.25rem", marginBottom: "1.25rem" }}>
                            <div style={{ color: "var(--success)", fontSize: "1.1rem", fontWeight: 700 }}>
                                {usage && usage.scan_quota > 0
                                    ? tx("נותרו {0} מתוך {1} סריקות החודש", { 0: usage.scan_remaining ?? 0, 1: usage.scan_quota })
                                    : tx("סריקות AI ללא הגבלה החודש")}
                            </div>
                        </div>

                        {receipts.length === 0 ? (
                            <p style={{ color: "var(--foreground-subtle)", fontSize: "0.9rem" }}>{tx("אין תמונות קבלה שמורות.")}</p>
                        ) : (
                            <>
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.6rem" }}>
                                    <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--foreground-subtle)", fontSize: "0.8rem", cursor: "pointer" }}>
                                        <input
                                            type="checkbox"
                                            checked={selectedIds.size > 0 && selectedIds.size === receipts.length}
                                            onChange={toggleSelectAll}
                                        />
                                        {tx("בחר הכל (")}{receipts.length})
                                    </label>
                                    {selectedIds.size > 0 && (
                                        <button
                                            onClick={handleBulkDelete}
                                            disabled={bulkDeleting}
                                            style={{ background: "color-mix(in srgb, var(--danger) 15%, transparent)", color: "var(--danger)", border: "1px solid color-mix(in srgb, var(--danger) 35%, transparent)", borderRadius: 8, padding: "0.4rem 0.8rem", fontSize: "0.8rem", cursor: "pointer", fontWeight: 700 }}
                                        >
                                            {bulkDeleting ? tx("מוחק...") : tx("מחק {0} נבחרות", { 0: selectedIds.size })}
                                        </button>
                                    )}
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", maxHeight: "50dvh", overflowY: "auto" }}>
                                    {receipts.map(e => (
                                        <div key={e.id} style={{ display: "flex", alignItems: "center", gap: "0.75rem", background: selectedIds.has(e.id) ? "color-mix(in srgb, var(--primary) 12%, transparent)" : "var(--surface-muted)", border: selectedIds.has(e.id) ? "1px solid color-mix(in srgb, var(--primary) 40%, transparent)" : "1px solid var(--line)", borderRadius: 10, padding: "0.6rem 0.75rem" }}>
                                            <input
                                                type="checkbox"
                                                checked={selectedIds.has(e.id)}
                                                onChange={() => toggleSelected(e.id)}
                                                aria-label={tx("בחר קבלה: {0}", { 0: e.supplier_name || e.title })}
                                                style={{ flexShrink: 0 }}
                                            />
                                            {receiptImgUrl(e.receipt_url) && (
                                                <img src={receiptImgUrl(e.receipt_url)!} alt="receipt" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 6, flexShrink: 0 }} />
                                            )}
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ color: "var(--foreground)", fontSize: "0.85rem", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                                    {e.supplier_name || e.title}
                                                </div>
                                                <div style={{ color: "var(--foreground-subtle)", fontSize: "0.75rem" }}>
                                                    {new Date(e.expense_date).toLocaleDateString(intl())}
                                                    {e.file_size_bytes ? ` · ${formatBytes(e.file_size_bytes)}` : ""}
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => handleDeleteImage(e.id)}
                                                disabled={deletingId === e.id}
                                                style={{ background: "color-mix(in srgb, var(--danger) 10%, transparent)", color: "var(--danger)", border: "none", borderRadius: 8, padding: "0.4rem 0.7rem", fontSize: "0.75rem", cursor: "pointer", fontWeight: 600, flexShrink: 0 }}
                                            >
                                                {deletingId === e.id ? tx("מוחק...") : tx("מחק תמונה")}
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}

                <div className="modal-actions">
                    <button className="btn-secondary" onClick={onClose}>{tx("סגור")}</button>
                </div>
            </div>
        </div>
    );
}

// ── Send to Accountant (date-range email) Modal ────────────────────────────────
function SendToAccountantModal({
    onClose, onSent, defaultMonth, defaultYear,
}: { onClose: () => void; onSent: () => void; defaultMonth: number; defaultYear: number }) {
    const firstOfMonth = `${defaultYear}-${String(defaultMonth).padStart(2, "0")}-01`;
    const lastOfMonth = toLocalDateStr(new Date(defaultYear, defaultMonth, 0));
    const [dateFrom, setDateFrom] = useState(firstOfMonth);
    const [dateTo, setDateTo] = useState(lastOfMonth);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    // The accountant's email, shown and changeable right here (the owner, 2026-11-23) — the same one the invoices and
    // the pay report go to (invoice_settings.accountant_email). Without the receipts permission it can't be read here,
    // so the window falls back to saying where it is set.
    const [email, setEmail] = useState("");
    const [savedEmail, setSavedEmail] = useState("");
    const [emailHere, setEmailHere] = useState(true);
    useEffect(() => {
        apiFetch<{ accountant_email?: string | null }>("/api/invoices/settings")
            .then(s => { setEmail(s.accountant_email || ""); setSavedEmail(s.accountant_email || ""); })
            .catch(() => setEmailHere(false));
    }, []);

    const handleSend = async () => {
        if (!dateFrom || !dateTo) { setError(tx("יש לבחור טווח תאריכים")); return; }
        if (dateFrom > dateTo) { setError(tx("תאריך ההתחלה אחרי תאריך הסיום")); return; }
        const to = email.trim();
        if (emailHere && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setError(tx("יש להזין מייל תקין של רואה החשבון")); return; }
        const question = emailHere
            ? tx("לשלוח את כל ההוצאות בין {0} ל-{1} אל {2}?", { 0: dateFrom, 1: dateTo, 2: to })
            : tx("לשלוח את כל ההוצאות בין {0} ל-{1} במייל לרואה החשבון?", { 0: dateFrom, 1: dateTo });
        if (!confirm(question)) return;
        setSending(true);
        setError("");
        try {
            if (emailHere && to !== savedEmail) {
                await apiFetch("/api/invoices/settings/accountant-email", { method: "PATCH", body: JSON.stringify({ accountant_email: to }) });
                setSavedEmail(to);
            }
            const res = await sendExpensesToAccountant(dateFrom, dateTo);
            toast.success(tx("נשלחו {0} הוצאות לרו\"ח במייל", { 0: res.sent_count }));
            onSent();
            onClose();
        } catch (e: any) {
            setError(e.message || tx("שגיאה בשליחת המייל"));
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-panel" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{tx("שלח לרו\"ח במייל")}</h2>
                    <button className="close-btn" onClick={onClose}>✕</button>
                </div>
                <div className="form-grid">
                    <label>{tx("מתאריך")}
                        <PickerBox type="date" label={tx("מתאריך")} value={dateFrom} onChange={v => setDateFrom(v)} className="w-full text-start rounded-[10px] border border-white/15 bg-white/[.08] px-[.9rem] py-[.65rem] text-[.9rem] text-white" />
                    </label>
                    <label>{tx("עד תאריך")}
                        <PickerBox type="date" label={tx("עד תאריך")} value={dateTo} onChange={v => setDateTo(v)} className="w-full text-start rounded-[10px] border border-white/15 bg-white/[.08] px-[.9rem] py-[.65rem] text-[.9rem] text-white" />
                    </label>
                </div>
                {emailHere ? (
                    <>
                        <div className="form-grid" style={{ gridTemplateColumns: "1fr", marginTop: "1rem" }}>
                            <label>{tx("נשלח אל — המייל של רואה החשבון")}
                                <input type="email" dir="ltr" inputMode="email" autoComplete="email" value={email}
                                       onChange={e => setEmail(e.target.value)} placeholder="accountant@example.com" style={{ textAlign: "start" }} />
                            </label>
                        </div>
                        <p style={{ color: "var(--foreground-subtle)", fontSize: ".8rem", marginTop: ".75rem" }}>
                            {tx("כל ההוצאות בטווח התאריכים יישלחו במייל אחד, עם קישור לתמונת קבלה לכל הוצאה. מייל ששונה כאן נשמר — אליו נשלחים גם החשבוניות ודוח השכר.")}
                        </p>
                    </>
                ) : (
                    <p style={{ color: "var(--foreground-subtle)", fontSize: ".8rem", marginTop: "1rem" }}>
                        {tx("כל ההוצאות בטווח התאריכים יישלחו במייל אחד לרואה החשבון (לפי המייל שמוגדר בעמוד החשבוניות → הגדרות), עם קישור לתמונת קבלה לכל הוצאה.")}
                    </p>
                )}
                {error && <p className="error-msg">{error}</p>}
                <div className="modal-actions">
                    <button className="btn-secondary" onClick={onClose}>{tx("ביטול")}</button>
                    <button className="btn-primary" onClick={handleSend} disabled={sending}>
                        {sending ? tx("שולח...") : tx("שלח")}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Document Viewer Modal ─────────────────────────────────────────────────────
function ExpenseViewerModal({ expense, onClose, onUpdated }: { expense: Expense; onClose: () => void; onUpdated: () => void }) {
    const [sending, setSending] = useState(false);
    const imgUrl = receiptImgUrl(expense.receipt_url);

    const toggleSent = async () => {
        setSending(true);
        try {
            await markExpenseSent(expense.id, !expense.sent_to_accountant);
            onUpdated();
            onClose();
        } catch (e: any) { toast.error(e.message); }
        finally { setSending(false); }
    };

    const shareWhatsApp = (phone?: string) => {
        const text = [
            tx("קבלה/חשבונית — {0}", { 0: expense.supplier_name || expense.title }),
            tx("תאריך: {0}", { 0: new Date(expense.expense_date).toLocaleDateString(intl()) }),
            tx("סכום: ₪{0}", { 0: fmt(expense.amount) }),
            expense.payment_method ? tx("אמצעי תשלום: {0}", { 0: expense.payment_method }) : "",
            imgUrl ? tx("\nתמונת קבלה:\n{0}", { 0: imgUrl }) : "",
        ].filter(Boolean).join("\n");
        const url = phone
            ? `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`
            : `https://wa.me/?text=${encodeURIComponent(text)}`;
        window.open(url, "_blank");
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-panel" style={{ maxWidth: 700 }} onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2 className="flex items-center gap-2"><FileText className="h-5 w-5 shrink-0 text-ink-subtle" aria-hidden />{expense.supplier_name || expense.title}</h2>
                    <button className="close-btn" onClick={onClose}>✕</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: imgUrl ? "1fr 1fr" : "1fr", gap: "1.5rem" }}>
                    {/* Receipt image */}
                    {imgUrl && (
                        <div>
                            <div style={{ color: "var(--foreground-subtle)", fontSize: ".8rem", marginBottom: ".5rem" }}>{tx("תמונת קבלה מקורית")}</div>
                            <img src={imgUrl} alt="receipt" style={{ width: "100%", borderRadius: 12, border: "1px solid var(--line)" }} />
                            <a href={imgUrl} target="_blank" rel="noopener" style={{ display: "block", textAlign: "center", marginTop: ".5rem", color: "var(--primary-text)", fontSize: ".8rem" }}>
                                {tx("פתח בגודל מלא")}
                            </a>
                        </div>
                    )}
                    {/* Data */}
                    <div style={{ display: "flex", flexDirection: "column", gap: ".75rem" }}>
                        {[
                            [tx("תאריך"), new Date(expense.expense_date).toLocaleDateString(intl())],
                            [tx("ספק"), expense.supplier_name || expense.title],
                            [tx("מספר מסמך"), expense.invoice_number || "—"],
                            [tx("קטגוריה"), expense.category || "—"],
                            [tx("אמצעי תשלום"), expense.payment_method || "—"],
                            [tx("לפני מע\"מ"), expense.pretax_amount ? `₪${fmt(expense.pretax_amount)}` : "—"],
                            [tx("מע\"מ"), `₪${fmt(expense.vat_amount)}`],
                            [tx("סה\"כ כולל"), `₪${fmt(expense.amount)}`],
                            [tx("הערות"), expense.notes || "—"],
                        ].map(([label, val]) => (
                            <div key={label} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: ".5rem" }}>
                                <span style={{ color: "var(--foreground-subtle)", fontSize: ".85rem" }}>{label}</span>
                                <span style={{ color: "var(--foreground-subtle)", fontWeight: 600, fontSize: ".9rem" }}>{val}</span>
                            </div>
                        ))}
                        <div style={{ marginTop: ".5rem" }}>
                            {expense.sent_to_accountant ? (
                                <div style={{ background: "color-mix(in srgb, var(--success) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 30%, transparent)", borderRadius: 10, padding: ".75rem", textAlign: "center" }}>
                                    <div style={{ color: "var(--success)", fontWeight: 700 }}>{tx("נשלח לרו\"ח")}</div>
                                    {expense.sent_to_accountant_at && (
                                        <div style={{ color: "var(--foreground-muted)", fontSize: ".75rem" }}>{new Date(expense.sent_to_accountant_at).toLocaleDateString(intl())}</div>
                                    )}
                                </div>
                            ) : (
                                <div style={{ background: "color-mix(in srgb, var(--warning) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--warning) 30%, transparent)", borderRadius: 10, padding: ".75rem", textAlign: "center" }}>
                                    <div style={{ color: "var(--warning)", fontWeight: 700 }}>{tx("טרם נשלח לרו\"ח")}</div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "1rem" }}>
                    {imgUrl && (
                        <>
                            <button
                                type="button"
                                onClick={() => shareWhatsApp()}
                                style={{ background: "color-mix(in srgb, var(--success) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 40%, transparent)", color: "var(--success)", borderRadius: 10, padding: ".6rem 1rem", cursor: "pointer", fontWeight: 600, fontSize: ".85rem" }}
                            >
                                {tx("שלח בוואטסאפ")}
                            </button>
                            <a
                                href={imgUrl}
                                download
                                style={{ background: "color-mix(in srgb, var(--primary) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--primary) 30%, transparent)", color: "var(--primary-text)", borderRadius: 10, padding: ".6rem 1rem", cursor: "pointer", fontWeight: 600, fontSize: ".85rem", textDecoration: "none" }}
                            >
                                {tx("הורד תמונה")}
                            </a>
                        </>
                    )}
                    <button onClick={toggleSent} disabled={sending} style={{
                        background: expense.sent_to_accountant ? "color-mix(in srgb, var(--warning) 15%, transparent)" : "color-mix(in srgb, var(--success) 15%, transparent)",
                        border: `1px solid ${expense.sent_to_accountant ? "color-mix(in srgb, var(--warning) 30%, transparent)" : "color-mix(in srgb, var(--success) 30%, transparent)"}`,
                        color: expense.sent_to_accountant ? "var(--warning)" : "var(--success)",
                        borderRadius: 10, padding: ".6rem 1.2rem", cursor: "pointer", fontWeight: 600,
                    }}>
                        {sending ? "..." : expense.sent_to_accountant ? tx("בטל שליחה") : tx("סמן נשלח לרו\"ח")}
                    </button>
                    <button className="btn-secondary" onClick={onClose}>{tx("סגור")}</button>
                </div>
            </div>
        </div>
    );
}

// ── Chart helpers ─────────────────────────────────────────────────────────────
const RADIAN = Math.PI / 180;
const PIE_COLORS = ["var(--primary)", "#3b82f6", "#8b5cf6", "#f59e0b", "#ef4444", "#10b981", "#06b6d4", "#64748b"];

function renderCustomizedLabel({
    cx, cy, midAngle, innerRadius, outerRadius, percent,
}: PieLabelRenderProps) {
    if (typeof percent !== "number" || percent < 0.05 || typeof midAngle !== "number"
        || typeof innerRadius !== "number" || typeof outerRadius !== "number"
        || typeof cx !== "number" || typeof cy !== "number") return null;
    const radius = innerRadius + (outerRadius - innerRadius) * 0.6;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    return (
        <text x={x} y={y} fill="#fff" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700}>
            {`${(percent * 100).toFixed(0)}%`}
        </text>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function ExpensesPage() {
    const now = new Date();
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());
    const [search, setSearch] = useState("");
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [summary, setSummary] = useState<ExpenseSummary | null>(null);
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState<"scan" | "manual" | "storage" | "send-accountant" | null>(null);
    const [viewExpense, setViewExpense] = useState<Expense | null>(null);
    const [downloadingZip, setDownloadingZip] = useState(false);
    const [downloadingPdf, setDownloadingPdf] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            // While searching, pull matches across ALL dates (backend ignores
            // month/year when q is set) — a receipt filed under an unexpected
            // month/year (e.g. an AI-misread invoice date) is otherwise invisible
            // with no way to find it short of paging through every month by hand.
            // The summary/stats cards stay scoped to the selected month regardless.
            const [exp, sum, st] = await Promise.all([
                getExpenses(search.trim() ? { q: search.trim(), limit: 200 } : { month, year }),
                getExpenseSummary(month, year),
                getDashboardStats(month, year),
            ]);
            setExpenses(exp);
            setSummary(sum);
            setStats(st);
        } catch { } finally {
            setLoading(false);
        }
    }, [month, year, search]);

    useEffect(() => { load(); }, [load]);
    useEffect(() => { setSelectedIds(new Set()); }, [month, year]);

    const handleDelete = async (id: string) => {
        if (!confirm(tx("למחוק הוצאה זו?"))) return;
        await deleteExpense(id);
        load();
    };

    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkDeleting, setBulkDeleting] = useState(false);

    const toggleSelected = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const toggleSelectAll = () => {
        setSelectedIds(prev =>
            prev.size === expenses.length ? new Set() : new Set(expenses.map(e => e.id))
        );
    };

    const handleBulkDelete = async () => {
        if (selectedIds.size === 0) return;
        if (!confirm(tx("למחוק {0} הוצאות נבחרות? הפעולה תמחק גם את הקבלות המצורפות אליהן ולא ניתנת לביטול.", { 0: selectedIds.size }))) return;
        setBulkDeleting(true);
        try {
            await bulkDeleteExpenses(Array.from(selectedIds));
            setSelectedIds(new Set());
            await load();
        } catch (e: any) {
            toast.error(e.message || tx("שגיאה במחיקת ההוצאות"));
        } finally {
            setBulkDeleting(false);
        }
    };

    const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
    const [uploadingId, setUploadingId] = useState<string | null>(null);
    const inlineUploadRef = useRef<HTMLInputElement>(null);

    const handleInlineCameraClick = (expenseId: string, ev: React.MouseEvent) => {
        ev.stopPropagation();
        setUploadTargetId(expenseId);
        inlineUploadRef.current?.click();
    };

    const handleInlineFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f || !uploadTargetId) return;
        setUploadingId(uploadTargetId);
        try {
            await uploadExpenseImage(uploadTargetId, f);
            load();
        } catch (err: any) {
            toast.error(err.message || tx("שגיאה בהעלאת תמונה"));
        } finally {
            setUploadingId(null);
            setUploadTargetId(null);
            e.target.value = "";
        }
    };

    const MONTHS = [tx("ינואר"),tx("פברואר"),tx("מרץ"),tx("אפריל"),tx("מאי"),tx("יוני"),tx("יולי"),tx("אוגוסט"),tx("ספטמבר"),tx("אוקטובר"),tx("נובמבר"),tx("דצמבר")];

    // Derived chart data
    const grossIncome = stats ? stats.financials.gross_income_cents / 100 : 0;
    const totalExpenses = summary ? summary.total_expenses : 0;
    const netIncome = stats ? stats.financials.net_income_cents / 100 : 0;

    const barData = [
        { name: tx("הכנסות"), value: grossIncome },
        { name: tx("הוצאות"), value: totalExpenses },
        { name: tx("רווח נקי"), value: netIncome },
    ];

    // Group expenses by category for pie chart
    const categoryMap: Record<string, number> = {};
    expenses.forEach(e => {
        const cat = e.category || tx("אחר");
        categoryMap[cat] = (categoryMap[cat] || 0) + e.amount;
    });
    const pieData = Object.entries(categoryMap).map(([name, value]) => ({ name, value }));

    return (
        <RequireAuth>
            <AppShell title={tx("הוצאות")}>
                <div style={{ minHeight: "100vh", background: "var(--surface-muted)", fontFamily: "'Segoe UI', Arial, sans-serif" }}>

                    {/* Modal CSS */}
                    <style>{`
                        /* BizControl 2.0 — the design system's tokens: a light dialog, the brand's button (it was a dark violet modal) */
                        .btn-primary { background: var(--primary); color: var(--on-primary); border:none; padding:0.7rem 1.4rem; border-radius:10px; font-size:0.9rem; font-weight:600; cursor:pointer; transition:all .15s; }
                        .btn-primary:hover { background: var(--primary-hover); }
                        .btn-primary:disabled { opacity:.5; cursor:default; }
                        .btn-secondary { background: var(--surface); color: var(--foreground); border:1px solid var(--line-strong); padding:0.7rem 1.4rem; border-radius:10px; font-size:0.9rem; cursor:pointer; transition:all .15s; }
                        .btn-secondary:hover { background: var(--surface-muted); }
                        .modal-overlay { position:fixed; inset:0; background: color-mix(in srgb, var(--foreground) 35%, transparent); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; z-index:55; padding:1rem; }
                        .modal-panel { background: var(--surface); color: var(--foreground); border:1px solid var(--line); box-shadow: var(--elevation-overlay); border-radius:16px; width:100%; max-width:560px; padding:2rem; max-height:90dvh; overflow-y:auto; }
                        .modal-header { display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; }
                        .modal-header h2 { font-size:1.3rem; font-weight:700; color: var(--foreground); }
                        .close-btn { background: var(--surface-muted); border:none; color: var(--foreground-muted); width:32px; height:32px; border-radius:8px; cursor:pointer; font-size:1rem; }
                        .upload-area .btn-primary { width:100%; }
                        .scan-success { color: var(--success); margin-bottom:1rem; font-size:.9rem; font-weight:600; }
                        .form-grid { display:grid; grid-template-columns:1fr 1fr; gap:1rem; }
                        .form-grid label { display:flex; flex-direction:column; gap:.4rem; font-size:.85rem; color: var(--foreground-muted); font-weight:600; }
                        .form-grid input, .form-grid select { background: var(--surface); border:1px solid var(--line-strong); border-radius:10px; padding:.65rem .9rem; color: var(--foreground); font-size:.9rem; }
                        .form-grid input:focus, .form-grid select:focus { outline:none; border-color: var(--primary); }
                        .form-grid select option { background: var(--surface); }
                        .modal-actions { display:flex; gap:1rem; justify-content:flex-end; margin-top:1.5rem; }
                        .error-msg { color: var(--danger); font-size:.85rem; margin-top:.8rem; background: var(--danger-soft); padding:.6rem 1rem; border-radius:8px; }
                        @media(max-width:640px) { .form-grid { grid-template-columns:1fr; } }
                    `}</style>

                    {/* ── Top Bar ── */}
                    <div style={{
                        background: "var(--surface)",
                        borderBottom: "1px solid var(--line)",
                        padding: "1rem 2rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "1rem",
                        position: "sticky",
                        top: 0,
                        zIndex: 10,
                    }}>
                        {/* Title block */}
                        <div style={{ textAlign: "start" }}>
                            <h1 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 700, color: "var(--foreground)" }}>{tx("ניהול עסק")}</h1>
                            <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--foreground-muted)" }}>{tx("מעקב הוצאות ומיסים")}</p>
                        </div>

                        {/* Period selectors + actions */}
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                            <input
                                type="text"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder={tx("חיפוש לפי ספק/שם — בכל התאריכים")}
                                style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "8px", padding: "0.45rem 0.9rem", fontSize: "0.875rem", color: "var(--foreground)", minWidth: "220px" }}
                            />
                            <select
                                value={month}
                                onChange={e => setMonth(Number(e.target.value))}
                                disabled={!!search.trim()}
                                style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "8px", padding: "0.45rem 0.9rem", fontSize: "0.875rem", color: "var(--foreground)", cursor: "pointer", fontWeight: 500, opacity: search.trim() ? 0.5 : 1 }}
                            >
                                {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                            </select>
                            <select
                                value={year}
                                onChange={e => setYear(Number(e.target.value))}
                                disabled={!!search.trim()}
                                style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "8px", padding: "0.45rem 0.9rem", fontSize: "0.875rem", color: "var(--foreground)", cursor: "pointer", fontWeight: 500, opacity: search.trim() ? 0.5 : 1 }}
                            >
                                {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                            </select>

                            {/* Action buttons */}
                            <button
                                onClick={() => downloadExpenseExcel(month, year)}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {tx("Excel לרו\"ח")}
                            </button>
                            <button
                                disabled={downloadingPdf}
                                onClick={async () => {
                                    setDownloadingPdf(true);
                                    try {
                                        await downloadExpensesPdf(month, year);
                                    } catch (e: any) {
                                        toast.error(e.message || tx("שגיאה בהפקת ה-PDF"));
                                    } finally {
                                        setDownloadingPdf(false);
                                    }
                                }}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {downloadingPdf ? tx("מפיק...") : tx("PDF מסודר לרו\"ח")}
                            </button>
                            <button
                                onClick={() => setModal("send-accountant")}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {tx("שלח לרו\"ח במייל")}
                            </button>
                            <button
                                disabled={downloadingZip}
                                onClick={async () => {
                                    setDownloadingZip(true);
                                    try {
                                        await downloadExpenseReceiptsZip(month, year);
                                    } catch (e: any) {
                                        toast.error(e.message || tx("שגיאה בהורדת הקבלות"));
                                    } finally {
                                        setDownloadingZip(false);
                                    }
                                }}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {downloadingZip ? tx("מוריד...") : tx("הורד קבלות כ-ZIP")}
                            </button>
                            <button
                                onClick={async () => {
                                    if (!confirm(tx("לסמן את כל הוצאות {0}/{1} כ\"נשלחו לרו\"ח\"?", { 0: month, 1: year }))) return;
                                    await markMonthSent(month, year);
                                    load();
                                    toast.success(tx("כל ההוצאות סומנו כנשלחו!"));
                                }}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {tx("סמן חודש נשלח")}
                            </button>
                            <button
                                onClick={() => setModal("storage")}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {tx("ניהול אחסון")}
                            </button>
                            <button
                                onClick={() => setModal("manual")}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--surface)", border: "1px solid var(--line)", color: "var(--foreground)", padding: "0.45rem 1rem", borderRadius: "8px", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {tx("הזנה ידנית")}
                            </button>
                            <button
                                onClick={() => setModal("scan")}
                                style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: "var(--success)", border: "none", color: "#ffffff", padding: "0.45rem 1.1rem", borderRadius: "8px", fontWeight: 600, fontSize: "0.875rem", cursor: "pointer" }}
                            >
                                {tx("סריקת חשבונית AI")}
                            </button>
                        </div>
                    </div>

                    {/* ── Page Body ── */}
                    <div style={{ padding: "1.75rem 2rem", maxWidth: 1320, margin: "0 auto" }}>

                        {/* ── Goal Widget ── */}
                        <div style={{ background: "var(--surface)", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.08)", border: "1px solid var(--line)", padding: "1.5rem", marginBottom: "1.5rem" }}>
                            <GoalWidget month={month} year={year} />
                        </div>

                        {/* ── KPI Row ── */}
                        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
                            {[
                                { label: tx("הכנסות ברוטו"), sub: tx("עסקאות שנסגרו"), color: "var(--success)", value: stats ? (stats.financials.gross_income_cents / 100).toLocaleString() : "—" },
                                { label: tx("רווח נקי"), sub: tx("אחרי כל הניכויים"), color: "var(--primary)", value: stats ? (stats.financials.net_income_cents / 100).toLocaleString() : "—" },
                                { label: tx("מיסים"), sub: tx("מע\"מ + מס הכנסה + ביטוח"), color: "var(--warning)", value: stats ? ((stats.financials.vat_amount_cents + stats.financials.income_tax_cents + stats.financials.social_security_cents) / 100).toLocaleString() : "—" },
                                { label: tx("סך הוצאות"), sub: summary ? tx("{0} חשבוניות", { 0: summary.invoice_count }) : tx("החודש"), color: "var(--danger)", value: summary ? fmt(summary.total_expenses) : "—" },
                            ].map(c => (
                                <div key={c.label} style={{ background: "var(--surface)", borderRadius: 10, boxShadow: "0 1px 3px rgba(0,0,0,0.07)", border: "1px solid var(--line)", borderInlineStart: `3px solid ${c.color}`, padding: "0.85rem 1rem" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.4rem" }}>
                                        <div style={{ width: 7, height: 7, borderRadius: "50%", background: c.color, flexShrink: 0 }} />
                                        <span style={{ color: "var(--foreground-muted)", fontSize: "0.7rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>{c.label}</span>
                                    </div>
                                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--foreground)", lineHeight: 1.2 }}>₪{c.value}</div>
                                    <div style={{ color: "var(--foreground-subtle)", fontSize: "0.7rem", marginTop: "0.25rem" }}>{c.sub}</div>
                                </div>
                            ))}
                        </div>

                        {/* ── Charts Row ── */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">

                            {/* Bar Chart — Income vs Expenses */}
                            <div style={{ background: "var(--surface)", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.08)", border: "1px solid var(--line)", padding: "1.5rem" }}>
                                <div style={{ marginBottom: "1.25rem" }}>
                                    <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--foreground)" }}>{tx("הכנסות מול הוצאות")}</div>
                                    <div style={{ fontSize: "0.75rem", color: "var(--foreground-muted)", marginTop: "0.2rem" }}>{MONTHS[month - 1]} {year}</div>
                                </div>
                                <ResponsiveContainer width="100%" height={230}>
                                    <BarChart data={barData} margin={{ top: 5, right: 10, left: 5, bottom: 5 }}>
                                        <CartesianGrid strokeDasharray="0" stroke="var(--line)" vertical={false} />
                                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: "var(--foreground-muted)" }} axisLine={false} tickLine={false} />
                                        <YAxis tick={{ fontSize: 11, fill: "var(--foreground-muted)" }} tickFormatter={(v: number) => `₪${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
                                        <Tooltip
                                            formatter={(value) => [value == null ? "—" : `₪${Number(value).toLocaleString()}`, ""]}
                                            contentStyle={{ borderRadius: 8, border: "1px solid var(--line)", fontSize: 13, boxShadow: "0 2px 8px rgba(0,0,0,0.08)" }}
                                            cursor={{ fill: "var(--surface-muted)" }}
                                        />
                                        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                                            {barData.map((entry, index) => (
                                                <Cell
                                                    key={`bar-${index}`}
                                                    fill={index === 0 ? "var(--primary)" : index === 1 ? "var(--foreground-subtle)" : "var(--success)"}
                                                />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>

                            {/* Pie Chart — Expenses by category */}
                            <div style={{ background: "var(--surface)", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.08)", border: "1px solid var(--line)", padding: "1.5rem" }}>
                                <div style={{ marginBottom: "1.25rem" }}>
                                    <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--foreground)" }}>{tx("הוצאות לפי קטגוריה")}</div>
                                    <div style={{ fontSize: "0.75rem", color: "var(--foreground-muted)", marginTop: "0.2rem" }}>{tx("פילוח חודשי")}</div>
                                </div>
                                {pieData.length === 0 ? (
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 230, color: "var(--foreground-muted)", fontSize: "0.875rem" }}>
                                        {tx("אין נתונים לתצוגה")}
                                    </div>
                                ) : (
                                    <ResponsiveContainer width="100%" height={230}>
                                        <PieChart>
                                            <Pie
                                                data={pieData}
                                                cx="50%"
                                                cy="45%"
                                                innerRadius={60}
                                                outerRadius={90}
                                                dataKey="value"
                                                labelLine={false}
                                                label={renderCustomizedLabel}
                                            >
                                                {pieData.map((_, index) => (
                                                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                                                ))}
                                            </Pie>
                                            <Tooltip
                                                formatter={(value) => [value == null ? "—" : `₪${Number(value).toLocaleString()}`, ""]}
                                                contentStyle={{ borderRadius: 8, border: "1px solid var(--line)", fontSize: 13, boxShadow: "0 2px 8px rgba(0,0,0,0.08)" }}
                                            />
                                            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--foreground-muted)" }} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                )}
                            </div>
                        </div>

                        {/* ── Expense Table ── */}
                        <div style={{ background: "var(--surface)", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.08)", border: "1px solid var(--line)", overflow: "hidden" }}>

                            {/* Table header */}
                            <div style={{ padding: "1.25rem 1.5rem", borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--foreground)" }}>{tx("רשימת הוצאות")}</span>
                                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                                    {selectedIds.size > 0 && (
                                        <button
                                            onClick={handleBulkDelete}
                                            disabled={bulkDeleting}
                                            style={{ background: "color-mix(in srgb, var(--danger) 10%, transparent)", color: "var(--danger)", border: "1px solid color-mix(in srgb, var(--danger) 30%, transparent)", borderRadius: "20px", padding: "0.3rem 0.9rem", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
                                        >
                                            {bulkDeleting ? tx("מוחק...") : tx("מחק {0} נבחרות", { 0: selectedIds.size })}
                                        </button>
                                    )}
                                    {summary && (
                                        <span style={{ background: "var(--surface-muted)", border: "1px solid var(--line)", color: "var(--foreground-muted)", borderRadius: "20px", padding: "0.2rem 0.8rem", fontSize: "0.75rem", fontWeight: 600 }}>
                                            {summary.invoice_count} {tx("רשומות")}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {loading ? (
                                <div style={{ textAlign: "center", padding: "4rem 1rem", color: "var(--foreground-muted)" }}>
                                    <p style={{ fontWeight: 600 }}>{tx("טוען נתונים...")}</p>
                                </div>
                            ) : expenses.length === 0 ? (
                                <div style={{ textAlign: "center", padding: "4rem 1rem" }}>
                                    <p style={{ fontWeight: 600, color: "var(--foreground)", margin: "0 0 0.4rem" }}>{tx("אין הוצאות לתקופה זו")}</p>
                                    <p style={{ fontSize: "0.85rem", color: "var(--foreground-muted)", margin: 0 }}>{tx("העלה חשבונית עם AI או הזן ידנית")}</p>
                                </div>
                            ) : (
                                <div style={{ overflowX: "auto" }}>
                                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                        <thead>
                                            <tr style={{ background: "var(--surface-muted)" }}>
                                                <th style={{ padding: "0.75rem 0 0.75rem 0.5rem", textAlign: "center", borderBottom: "1px solid var(--line)", width: 36 }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedIds.size > 0 && selectedIds.size === expenses.length}
                                                        onChange={toggleSelectAll}
                                                        aria-label={tx("בחר הכל")}
                                                    />
                                                </th>
                                                {[tx("קבלה"), tx("ספק / שם"), tx("קטגוריה"), tx("אמצעי תשלום"), tx("תאריך"), tx("סכום"), tx("מע\"מ"), tx("סטטוס"), ""].map(h => (
                                                    <th key={h} style={{ padding: "0.75rem 1.25rem", textAlign: "start", fontSize: "0.72rem", color: "var(--foreground-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" }}>
                                                        {h}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {expenses.map((e, idx) => (
                                                <tr
                                                    key={e.id}
                                                    onClick={() => setViewExpense(e)}
                                                    style={{ cursor: "pointer", background: "var(--surface)", borderBottom: "1px solid var(--line)", transition: "background 0.1s" }}
                                                    onMouseEnter={ev => (ev.currentTarget.style.background = "var(--surface-muted)")}
                                                    onMouseLeave={ev => (ev.currentTarget.style.background = "var(--surface)")}
                                                >
                                                    <td style={{ padding: "0.5rem 0 0.5rem 0.5rem", textAlign: "center" }} onClick={ev => ev.stopPropagation()}>
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedIds.has(e.id)}
                                                            onChange={() => toggleSelected(e.id)}
                                                            aria-label={tx("בחר הוצאה: {0}", { 0: e.supplier_name || e.title })}
                                                        />
                                                    </td>
                                                    {/* Thumbnail / attach-image column */}
                                                    <td style={{ padding: "0.5rem 0.75rem 0.5rem 1.25rem", width: 60 }} onClick={ev => ev.stopPropagation()}>
                                                        {receiptImgUrl(e.receipt_url) ? (
                                                            <img
                                                                src={receiptImgUrl(e.receipt_url)!}
                                                                alt="receipt"
                                                                onClick={() => setViewExpense(e)}
                                                                style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)", cursor: "pointer", display: "block" }}
                                                            />
                                                        ) : uploadingId === e.id ? (
                                                            <div style={{ width: 48, height: 48, borderRadius: 8, background: "var(--surface-muted)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.1rem" }}><Hourglass className="h-5 w-5 text-ink-subtle" aria-hidden /></div>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={ev => handleInlineCameraClick(e.id, ev)}
                                                                title={tx("צרף תמונת קבלה")}
                                                                style={{ width: 48, height: 48, borderRadius: 8, background: "var(--surface-muted)", border: "1.5px dashed var(--line-strong)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.2rem", color: "var(--foreground-subtle)" }}
                                                            >
                                                                <Camera className="h-5 w-5" aria-hidden />
                                                            </button>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem", fontWeight: 600, color: "var(--foreground)", fontSize: "0.875rem" }}>
                                                        {e.supplier_name || e.title}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem" }}>
                                                        {e.category ? (
                                                            <span style={{ display: "inline-block", padding: "0.2rem 0.65rem", borderRadius: "20px", fontSize: "0.72rem", fontWeight: 600, background: "color-mix(in srgb, var(--success) 8%, transparent)", color: "var(--success)", border: "1px solid color-mix(in srgb, var(--success) 20%, transparent)" }}>
                                                                {e.category}
                                                            </span>
                                                        ) : (
                                                            <span style={{ color: "var(--foreground-subtle)" }}>—</span>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem", color: "var(--foreground-muted)", fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                                                        {e.payment_method || <span style={{ color: "var(--foreground-subtle)" }}>—</span>}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem", color: "var(--foreground-muted)", fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                                                        {new Date(e.expense_date).toLocaleDateString(intl())}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem", fontWeight: 700, color: "var(--foreground)", fontSize: "0.9rem", whiteSpace: "nowrap" }}>
                                                        ₪{fmt(e.amount)}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem", color: "var(--foreground-muted)", fontSize: "0.85rem", whiteSpace: "nowrap" }}>
                                                        ₪{fmt(e.vat_amount)}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem" }}>
                                                        {e.sent_to_accountant ? (
                                                            <span style={{ display: "inline-block", padding: "0.2rem 0.65rem", borderRadius: "20px", fontSize: "0.72rem", fontWeight: 600, background: "color-mix(in srgb, var(--success) 8%, transparent)", color: "var(--success)", border: "1px solid color-mix(in srgb, var(--success) 20%, transparent)" }}>
                                                                {tx("נשלח")}
                                                            </span>
                                                        ) : (
                                                            <span style={{ display: "inline-block", padding: "0.2rem 0.65rem", borderRadius: "20px", fontSize: "0.72rem", fontWeight: 600, background: "color-mix(in srgb, var(--warning) 8%, transparent)", color: "var(--warning)", border: "1px solid color-mix(in srgb, var(--warning) 20%, transparent)" }}>
                                                                {tx("ממתין")}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: "0.9rem 1.25rem" }} onClick={ev => ev.stopPropagation()}>
                                                        <button
                                                            onClick={() => handleDelete(e.id)}
                                                            style={{ background: "none", color: "var(--danger)", border: "none", padding: "0.3rem 0.6rem", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer", fontWeight: 600, transition: "background 0.15s" }}
                                                            onMouseEnter={ev => { ev.currentTarget.style.background = "color-mix(in srgb, var(--danger) 8%, transparent)"; }}
                                                            onMouseLeave={ev => { ev.currentTarget.style.background = "none"; }}
                                                        >
                                                            {tx("מחק")}
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Hidden input for inline row image upload */}
                    <input
                        ref={inlineUploadRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/heic"
                        aria-label={tx("העלאת תמונת קבלה")}
                        style={{ display: "none" }}
                        onChange={handleInlineFileChange}
                    />

                    {/* Modals */}
                    {modal === "scan" && <InvoiceUploadModal onClose={() => setModal(null)} onSaved={load} />}
                    {modal === "manual" && <ManualExpenseModal onClose={() => setModal(null)} onSaved={load} />}
                    {modal === "storage" && <StorageUsageModal onClose={() => setModal(null)} onChanged={load} />}
                    {modal === "send-accountant" && <SendToAccountantModal onClose={() => setModal(null)} onSent={load} defaultMonth={month} defaultYear={year} />}
                    {viewExpense && (
                        <ExpenseViewerModal
                            expense={viewExpense}
                            onClose={() => setViewExpense(null)}
                            onUpdated={() => { setViewExpense(null); load(); }}
                        />
                    )}
                </div>
            </AppShell>
        </RequireAuth>
    );
}
