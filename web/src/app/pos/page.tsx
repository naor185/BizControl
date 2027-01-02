"use client";

import { usePlan } from "@/lib/usePlan";
import { Switch } from "@/components/ui/switch";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { isWorker } from "@/lib/workerPerms";
import { apiFetch, getCurrentUserId } from "@/lib/api";
import { toast } from "@/lib/toast";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import PinModal from "@/components/PinModal";
import ClientCouponOffer from "@/components/ClientCouponOffer";
import { Tag, Gift, X, Banknote, CreditCard, Smartphone, Landmark, CircleCheck, Package, Crown, ShoppingCart, Star, ChevronDown, Search, Barcode } from "lucide-react";

import { tx, intl } from "@/lib/i18n";
import { Modal, ModalTrigger, ModalContent, ModalClose } from "@/components/ui/modal";
import InstallmentsPicker from "@/components/pay/InstallmentsPicker";
import NewClientForm from "@/components/NewClientForm";
import NoPointsSwitch from "@/components/pay/NoPointsSwitch";
import CardPay, { type CardSetup } from "@/components/pay/CardPay";
type PosService = { id: string; name: string; price_cents: number; category?: string | null; };
type Product = { id: string; name: string; price: number; category: string | null; stock_quantity: number; image_url: string | null; barcode?: string | null; };
type CartItem = { key: string; product_id: string | null; description: string; quantity: number; unit_price_cents: number; };
type ClientResult = { id: string; full_name: string; name?: string; phone: string | null; is_club_member?: boolean; loyalty_points?: number; };
type TransactionOut = {
    id: string; client_name: string | null; total_cents: number; discount_cents: number; method: string;
    items: { description: string; quantity: number; unit_price_cents: number; total_price_cents: number }[];
    points_earned: number; created_at: string; receipt_message_job_id?: string | null;
};

const PAYMENT_METHODS = [
    { key: "cash",          label: tx("מזומן"),   icon: Banknote },
    { key: "credit",        label: tx("אשראי"),   icon: CreditCard },
    { key: "bit",           label: "Bit",     icon: Smartphone },
    { key: "paybox",        label: "PayBox",  icon: Smartphone },
    { key: "bank_transfer", label: tx("העברה"),   icon: Landmark },
];
const METHOD_LABELS: Record<string, string> = { cash:tx("מזומן"), credit:tx("אשראי"), bit:"Bit", paybox:"PayBox", bank_transfer:tx("העברה בנקאית"), credit_card:tx("אשראי"), other:tx("אחר") };

// ── Receipt Modal ─────────────────────────────────────────────────────────────
function ReceiptModal({ txn, clientId, onClose, onBack }: { txn: TransactionOut; clientId: string | null; onClose: () => void; onBack: () => void }) {
    const [invoiceId, setInvoiceId] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [receiptCanceled, setReceiptCanceled] = useState(false);
    const [cancelingReceipt, setCancelingReceipt] = useState(false);

    const cancelReceiptSend = async () => {
        if (!txn.receipt_message_job_id) return;
        setCancelingReceipt(true);
        try {
            const res = await apiFetch<{ ok: boolean; already_sent: boolean }>(
                `/api/pos/cancel-receipt/${txn.receipt_message_job_id}`,
                { method: "POST" }
            );
            if (res.already_sent) {
                toast.error(tx("הקבלה כבר נשלחה — לא ניתן לבטל"));
            } else {
                setReceiptCanceled(true);
                toast.success(tx("שליחת הקבלה בוואטסאפ בוטלה"));
            }
        } catch (e: unknown) {
            toast.error((e as Error).message || tx("שגיאה בביטול השליחה"));
        } finally {
            setCancelingReceipt(false);
        }
    };

    const createInvoice = async () => {
        setCreating(true);
        try {
            const inv = await apiFetch<{ id: string }>("/api/invoices", {
                method: "POST",
                body: JSON.stringify({
                    doc_type: "invoice_tax_receipt",   // the business's own: a VAT-exempt one gets a receipt
                    client_id: clientId || undefined,
                    client_name: txn.client_name || undefined,
                    payment_method: txn.method,
                    source: "pos",
                    source_id: txn.id,
                    items: [
                        ...txn.items.map(i => ({
                            description: i.description,
                            quantity: i.quantity,
                            unit_price_cents: i.unit_price_cents,
                        })),
                        // the receipt is what was paid — the discount too
                        ...(txn.discount_cents > 0 ? [{ description: tx("הנחה"), quantity: 1, unit_price_cents: -txn.discount_cents }] : []),
                    ],
                }),
            });
            setInvoiceId(inv.id);
        } catch (e: unknown) {
            toast.error((e as Error).message || tx("שגיאה בהפקת חשבונית"));
        } finally { setCreating(false); }
    };

    const downloadPdf = async () => {
        if (!invoiceId) return;
        try {
            const inv = await apiFetch<any>(`/api/invoices/${invoiceId}`);
            const isCredit = inv.doc_type === "credit";
            const hasVat = inv.shows_vat ?? (inv.business_type !== "osek_patur" && (inv.vat_amount_ils || 0) > 0); const vatNote = inv.vat_note ?? (hasVat ? null : 'עוסק פטור, אינו חייב במע"מ');
            const acc = isCredit ? "#c0392b" : "#1a1a2e";
            const fmtN = (n: number) => `₪${Math.abs(n || 0).toFixed(2)}`;
            const fmtD = (s: string) => new Date(s).toLocaleString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
            const mLabels: Record<string, string> = { cash: "מזומן", bit: "Bit", paybox: "PayBox", credit_card: "כרטיס אשראי", bank_transfer: "העברה בנקאית", check: "צ'ק", other: "אחר", credit: "אשראי" };
            const rows = (inv.items || []).map((it: any) => `<tr><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #f0f0f0">${it.description}</td><td style="padding:8px 10px;text-align:center;border-bottom:1px solid #f0f0f0">${it.quantity}</td><td style="padding:8px 10px;text-align:center;border-bottom:1px solid #f0f0f0">${fmtN(it.unit_with_vat_ils ?? (it.unit_price_cents || 0) / 100)}</td><td style="padding:8px 10px;text-align:left;border-bottom:1px solid #f0f0f0;font-weight:700">${fmtN(it.total_with_vat_ils ?? (it.total_price_cents || 0) / 100)}</td></tr>`).join("");
            const w = window.open("", "_blank");
            if (!w) return;
            w.document.write(`<!DOCTYPE html><html dir="rtl" lang="he"><head><meta charset="UTF-8"><title>${inv.doc_type_label || "קבלה"} #${inv.doc_number}</title><style>@import url('https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;900&display=swap');*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Heebo',Arial,sans-serif;direction:rtl;background:#fff;color:#1a1a2e}.page{max-width:680px;margin:0 auto}.header{background:${acc};color:#fff;padding:24px 28px 20px}.biz-bar{background:#f8f9fa;padding:14px 28px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#444}.section{padding:20px 28px;border-bottom:1px solid #f0f0f0}table{width:100%;border-collapse:collapse}thead tr{background:${acc};color:#fff}thead th{padding:10px;font-size:12px;font-weight:700}.totals{padding:20px 28px}.total-row{display:flex;justify-content:space-between;font-size:13px;color:#64748b;margin-bottom:6px}.total-final{display:flex;justify-content:space-between;font-size:18px;font-weight:900;color:${acc};padding-top:10px;border-top:2px solid ${acc};margin-top:6px}.footer{background:#f0f0f0;text-align:center;padding:12px;font-size:11px;color:#888;margin-top:20px}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><div class="page"><div class="header"><div style="font-size:18px;font-weight:700;float:left">#${inv.doc_number}</div><div style="font-size:22px;font-weight:900">${inv.business_name || "העסק שלי"}</div><div style="font-size:12px;opacity:.75">${inv.doc_type_label || "קבלה"}</div></div><div class="biz-bar">${inv.business_number ? "ח.פ/ע.מ: " + inv.business_number : ""}${inv.business_address ? " &nbsp;|&nbsp; " + inv.business_address + (inv.business_city ? ", " + inv.business_city : "") : ""}${inv.business_phone ? " &nbsp;|&nbsp; טל: " + inv.business_phone : ""}<span style="float:left">תאריך: ${fmtD(inv.issued_at || new Date().toISOString())}</span></div>${inv.client_name ? '<div class="section"><div style="font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin-bottom:8px">לכבוד</div><div style="font-size:16px;font-weight:700">' + inv.client_name + "</div>" + (inv.client_phone ? '<div style="font-size:13px;color:#64748b">' + inv.client_phone + "</div>" : "") + "</div>" : ""}<div class="section" style="padding-bottom:0"><table><thead><tr><th style="text-align:right;padding:10px">תיאור</th><th style="text-align:center;padding:10px">כמות</th><th style="text-align:center;padding:10px">מחיר</th><th style="text-align:left;padding:10px">סה"כ</th></tr></thead><tbody>${rows}</tbody></table></div><div class="totals">${hasVat ? '<div class="total-row"><span>לפני מע"מ</span><span>' + fmtN(inv.subtotal_ils || 0) + '</span></div><div class="total-row"><span>מע"מ ' + (inv.vat_rate ?? 18) + '%</span><span>' + fmtN(inv.vat_amount_ils || 0) + "</span></div>" : ""}<div class="total-final"><span>סה"כ לתשלום</span><span>${fmtN(Math.abs(inv.total_ils || 0))}</span></div>${vatNote ? '<div style="font-size:11px;color:#94a3b8;margin-top:6px">* ' + vatNote + '</div>' : ""}${inv.payment_method ? '<div style="font-size:12px;color:#64748b;margin-top:12px">אמצעי תשלום: ' + (mLabels[inv.payment_method] || inv.payment_method) + "</div>" : ""}</div><div class="footer">הופק באמצעות מערכת BizControl | מסמך ממוחשב חתום דיגיטלית</div></div><script>window.onload=()=>{window.print()}<\/script></body></html>`);
            w.document.close();
        } catch { toast.error("שגיאה בטעינת הקבלה"); }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" onClick={onClose}>
            <div className="bg-white rounded-card shadow-overlay w-full max-w-xs overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="bg-success text-white px-5 py-4 text-center">
                    <CircleCheck className="mx-auto mb-1 h-7 w-7" aria-hidden />
                    <div className="text-lg font-bold">{tx("תשלום בוצע!")}</div>
                    {txn.client_name && <div className="text-white/80 text-xs mt-0.5">{txn.client_name}</div>}
                </div>
                <div className="p-4 space-y-2">
                    <div className="space-y-1">
                        {txn.items.map((item, i) => (
                            <div key={i} className="flex justify-between text-sm">
                                <span className="text-ink-muted">{item.description} ×{item.quantity}</span>
                                <span className="font-semibold">₪{(item.total_price_cents/100).toFixed(2)}</span>
                            </div>
                        ))}
                    </div>
                    <div className="border-t pt-2">
                        {txn.discount_cents > 0 && (
                            <div className="flex justify-between text-sm text-danger">
                                <span>{tx("הנחה")}</span><span>-₪{(txn.discount_cents/100).toFixed(2)}</span>
                            </div>
                        )}
                        <div className="flex justify-between font-bold text-base">
                            <span>{tx("סה״כ")}</span>
                            <span className="text-success">₪{(txn.total_cents/100).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-xs text-ink-subtle mt-0.5">
                            <span>{tx("אמצעי תשלום")}</span><span>{METHOD_LABELS[txn.method] || txn.method}</span>
                        </div>
                    </div>
                    {txn.points_earned > 0 && (
                        <div className="bg-warning-soft border border-warning/25 rounded-control px-3 py-1.5 text-center text-xs text-warning font-bold">
                            +{txn.points_earned} {tx("נקודות נוספו")}
                        </div>
                    )}
                    {txn.receipt_message_job_id && !receiptCanceled && (
                        <div className="flex items-center justify-between bg-brand-soft border border-brand/25 rounded-control px-3 py-1.5 text-xs">
                            <span className="text-brand-text font-semibold">{tx("קבלה נשלחת בוואטסאפ ללקוח...")}</span>
                            <button type="button" onClick={cancelReceiptSend} disabled={cancelingReceipt}
                                className="text-danger font-bold underline disabled:opacity-50 shrink-0 ms-2">
                                {cancelingReceipt ? tx("מבטל...") : tx("בטל שליחה")}
                            </button>
                        </div>
                    )}
                    {receiptCanceled && (
                        <div className="bg-surface-muted border border-line rounded-control px-3 py-1.5 text-center text-xs text-ink-muted font-semibold">
                            {tx("שליחת הקבלה בוואטסאפ בוטלה")}
                        </div>
                    )}
                </div>
                <div className="px-4 pb-4 space-y-2">
                    {/* the documents are the management's (a worker at the till: the sale's receipt goes out by itself) */}
                    {isWorker() ? null : !invoiceId ? (
                        <button type="button" onClick={createInvoice} disabled={creating}
                            className="w-full bg-brand hover:bg-brand-hover disabled:opacity-60 text-on-brand font-bold py-2.5 rounded-control text-sm transition-colors">
                            {creating ? tx("מפיק...") : tx("הפק קבלה")}
                        </button>
                    ) : (
                        <button type="button" onClick={downloadPdf}
                            className="w-full bg-brand hover:bg-brand-hover text-on-brand font-bold py-2.5 rounded-control text-sm transition-colors">
                            {tx("הורד PDF")}
                        </button>
                    )}
                    <button onClick={onClose} className="w-full bg-success hover:bg-success/90 text-white font-bold py-2.5 rounded-control text-sm transition-colors">
                        {tx("מכירה חדשה")}
                    </button>
                    {/* back to where the till was opened from — the calendar, לוח בקרה (the owner, 2026-10-27) */}
                    <button type="button" onClick={onBack} className="w-full border border-line hover:bg-surface-muted text-ink-muted font-bold py-2.5 rounded-control text-sm transition-colors">
                        {tx("חזרה")}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Main Component ─────────────────────────────────────────────────────────────
export default function PosPage() {
    const router = useRouter();
    const plan = usePlan();            // paying with points, the club's and the gift card's links follow the plan
    const [products, setProducts] = useState<Product[]>([]);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [method, setMethod] = useState("cash");
    // Whose sale it is — asked before every charge when the team is more than one (the owner, 2026-10-29: "ask me who
    // to attribute it to, don't approve it straight away"); it counts in that person's sales. Work done through an
    // appointment is the appointment's artist's.
    const [team, setTeam] = useState<{ id: string; display_name: string | null; email: string }[]>([]);
    const [performerId, setPerformerId] = useState<string>("");
    const [askWho, setAskWho] = useState<null | "charge" | "link" | "card" | "bizfind">(null);
    const [client, setClient] = useState<ClientResult | null>(null);
    const [clientSearch, setClientSearch] = useState("");
    const [clientResults, setClientResults] = useState<ClientResult[]>([]);
    const [searchLoading, setSearchLoading] = useState(false);
    const [loading, setLoading] = useState(false);
    const [receipt, setReceipt] = useState<TransactionOut | null>(null);
    // Identifies this specific cart+checkout attempt so a stalled/lost response
    // followed by a resubmit reuses the server's existing transaction instead
    // of creating a duplicate sale. Regenerated whenever the cart is cleared.
    const checkoutKeyRef = useRef<string>(crypto.randomUUID());
    const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
    const [productWindowOpen, setProductWindowOpen] = useState(false);
    const [productQuery, setProductQuery] = useState("");
    const productSearchRef = useRef<HTMLInputElement>(null);
    const [calcDisplay, setCalcDisplay] = useState("0");
    const [itemDesc, setItemDesc] = useState("");
    // The business's treatments, ready under the description — a tap writes it (several join: "א + ב"), so nothing has to
    // be typed (the owner, 2026-10-12). Their prices fill the calculator only while no amount was typed by hand.
    const [services, setServices] = useState<PosService[]>([]);
    const [autoPrice, setAutoPrice] = useState<string | null>(null);
    const [discountPct, setDiscountPct] = useState(0);
    const [showDiscountPicker, setShowDiscountPicker] = useState(false);
    // A discount needs the business owner's PIN, whoever is at the till; it stays open until the sale is done
    // (the owner, 2026-10-12)
    const [discountUnlocked, setDiscountUnlocked] = useState(false);
    const [askOwnerPin, setAskOwnerPin] = useState(false);
    const [couponCode, setCouponCode] = useState("");
    const [couponDiscount, setCouponDiscount] = useState(0);
    const [couponLoading, setCouponLoading] = useState(false);
    const [couponError, setCouponError] = useState("");
    const [showAddClient, setShowAddClient] = useState(false);
    const [pointsRedeemed, setPointsRedeemed] = useState(0);
    const [usePoints, setUsePoints] = useState(false);
    const [giftCardCode, setGiftCardCode] = useState("");
    const [giftCardInfo, setGiftCardInfo] = useState<{ balance_ils: number; recipient_name: string } | null>(null);
    const [giftCardDiscount, setGiftCardDiscount] = useState(0);
    const [giftCardLoading, setGiftCardLoading] = useState(false);
    const [giftCardError, setGiftCardError] = useState("");
    // Send WhatsApp receipt toggle
    const [sendReceipt, setSendReceipt] = useState(true);
    // no club points on this sale — a club member paying for a course (the owner, 2026-12-15); only for a member
    const [noPointsPicked, setNoPoints] = useState(false);
    const noPoints = !!client?.is_club_member && noPointsPicked;

    const [isMobile, setIsMobile] = useState(false);
    const [openServiceGroup, setOpenServiceGroup] = useState<string | null>(null);
    useEffect(() => {
        const query = window.matchMedia("(max-width: 767px)");
        const update = () => setIsMobile(query.matches);
        update();
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);

    const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        apiFetch<Product[]>("/api/products/?is_active=true").then(setProducts).catch(() => {});
        apiFetch<PosService[]>("/api/services").then(setServices).catch(() => {});
        apiFetch<{ id: string; display_name: string | null; email: string }[]>("/api/users/artists")
            .then(list => { setTeam(list); setPerformerId(p => p || getCurrentUserId() || list[0]?.id || ""); })
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (searchTimer.current) clearTimeout(searchTimer.current);
        if (!clientSearch.trim()) { setClientResults([]); return; }
        setSearchLoading(true);
        searchTimer.current = setTimeout(async () => {
            try { const r = await apiFetch<ClientResult[]>(`/api/clients?q=${encodeURIComponent(clientSearch)}&limit=5`); setClientResults(r); } catch {}
            setSearchLoading(false);
        }, 300);
    }, [clientSearch]);

    const categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))) as string[];
    // The new backend always returns the optional barcode key. Older APIs still support name search.
    const productBarcodeSupported = products.some(p => Object.prototype.hasOwnProperty.call(p, "barcode"));
    const productSearchLabel = tx(productBarcodeSupported ? "חיפוש מוצר או ברקוד" : "חיפוש מוצר");
    const normalizedQuery = productQuery.trim().toLocaleLowerCase();
    const queryIsCode = normalizedQuery.length > 0 && products.some(p => p.barcode?.trim().toLocaleLowerCase() === normalizedQuery);
    const filteredProducts = products.filter(p =>
        (queryIsCode || !categoryFilter || p.category === categoryFilter) &&
        (!normalizedQuery || (queryIsCode ? p.barcode?.trim().toLocaleLowerCase() === normalizedQuery
            : p.name.toLocaleLowerCase().includes(normalizedQuery) || p.barcode?.toLocaleLowerCase().includes(normalizedQuery)))
    );
    const changeProductWindow = (open: boolean) => {
        setProductWindowOpen(open);
        if (open) { setProductQuery(""); setCategoryFilter(null); }
    };
    useEffect(() => {
        if (!productWindowOpen) return;
        const id = window.setTimeout(() => productSearchRef.current?.focus(), 100);
        return () => window.clearTimeout(id);
    }, [productWindowOpen]);

    const handleNumKey = useCallback((k: string) => {
        setCalcDisplay(prev => {
            if (k === "⌫") return prev.length <= 1 ? "0" : prev.slice(0, -1);
            if (k === "." && prev.includes(".")) return prev;
            if (k === "." && prev === "0") return "0.";
            if (prev === "0" && k !== ".") return k;
            return prev + k;
        });
    }, []);

    const pickedNames = itemDesc.split(" + ").map(n => n.trim()).filter(Boolean);
    const grouped = new Map<string, PosService[]>();
    services.forEach(s => {
        const key = s.category?.trim() || "";
        grouped.set(key, [...(grouped.get(key) || []), s]);
    });
    const serviceGroups = [...grouped.entries()]
        .map(([key, items]) => ({ key, name: key || tx("כללי"), items }))
        .sort((a, b) => Number(!a.key) - Number(!b.key));
    const applyServiceNames = (names: string[]) => {
        setItemDesc(names.join(" + "));
        if (calcDisplay === "0" || calcDisplay === autoPrice) {
            const sum = names.reduce((t, n) => t + (services.find(s => s.name === n)?.price_cents || 0), 0) / 100;
            const shown = sum > 0 ? String(sum) : "0";
            setCalcDisplay(shown);
            setAutoPrice(sum > 0 ? shown : null);
        }
    };

    const toggleService = (name: string) => {
        applyServiceNames(pickedNames.includes(name) ? pickedNames.filter(n => n !== name) : [...pickedNames, name]);
    };

    const handleAddItem = useCallback(() => {
        const price = parseFloat(calcDisplay);
        if (isNaN(price) || price <= 0) { toast.error(tx("הכנס מחיר")); return; }
        setCart(prev => [...prev, { key: `m-${Date.now()}`, product_id: null, description: itemDesc.trim() || tx("פריט"), quantity: 1, unit_price_cents: Math.round(price * 100) }]);
        setCalcDisplay("0"); setItemDesc(""); setAutoPrice(null); setOpenServiceGroup(null);
    }, [calcDisplay, itemDesc]);

    const addProduct = (product: Product) => {
        const currentQty = cart.find(i => i.product_id === product.id)?.quantity ?? 0;
        if (product.stock_quantity > 0 && currentQty >= product.stock_quantity) {
            toast.error(tx("נגמר המלאי — נותרו {0} יחידות בלבד", { 0: product.stock_quantity }));
            return;
        }
        setCart(prev => {
            const ex = prev.find(i => i.product_id === product.id);
            if (ex) return prev.map(i => i.product_id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
            return [...prev, { key: product.id, product_id: product.id, description: product.name, quantity: 1, unit_price_cents: Math.round(Number(product.price) * 100) }];
        });
    };

    const updateQty = (key: string, delta: number) => {
        if (delta > 0) {
            const item = cart.find(i => i.key === key);
            if (item?.product_id) {
                const product = products.find(p => p.id === item.product_id);
                if (product && product.stock_quantity > 0 && item.quantity >= product.stock_quantity) {
                    toast.error(tx("נגמר המלאי — נותרו {0} יחידות בלבד", { 0: product.stock_quantity }));
                    return;
                }
            }
        }
        setCart(prev => prev.map(i => i.key === key ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter(i => i.quantity > 0));
    };
    const removeItem = (key: string) => setCart(prev => prev.filter(i => i.key !== key));

    const validateGiftCard = async () => {
        const code = giftCardCode.trim().toUpperCase();
        if (!code) return;
        setGiftCardLoading(true); setGiftCardError(""); setGiftCardInfo(null);
        try {
            const r = await apiFetch<{ balance_ils: number; recipient_name: string; status: string }>(
                `/api/public/gift-cards/${encodeURIComponent(code)}`
            );
            if (r.status !== "active") { setGiftCardError(tx("כרטיס לא פעיל")); return; }
            setGiftCardInfo(r);
            setGiftCardDiscount(Math.floor(r.balance_ils));
        } catch { setGiftCardError(tx("קוד לא תקין")); }
        finally { setGiftCardLoading(false); }
    };

    const validateCoupon = async (given?: string) => {
        const code = (given ?? couponCode).trim().toUpperCase();
        if (!code) return;
        if (given) setCouponCode(code);                  // picked from "ללקוח יש קופון"
        setCouponLoading(true); setCouponError("");
        try {
            const who = client?.id ? `&client_id=${client.id}` : "";
            const r = await apiFetch<{ discount_percent: number; min_amount_cents?: number | null }>(`/api/coupons/validate?code=${encodeURIComponent(code)}${who}`);
            const cartSum = cart.reduce((sum, i) => sum + i.unit_price_cents * i.quantity, 0);
            if (r.min_amount_cents && cartSum < r.min_amount_cents) {      // a coupon with a lowest price (2026-12-01)
                setCouponDiscount(0);
                setCouponError(tx("הקופון חל מ-{0} ₪ ומעלה — בעגלה {1} ₪", { 0: (r.min_amount_cents / 100).toLocaleString(intl()), 1: (cartSum / 100).toLocaleString(intl()) }));
                return;
            }
            setCouponDiscount(r.discount_percent);
            toast.success(tx("קופון תקין — {0}% הנחה", { 0: r.discount_percent }));
        } catch (e: unknown) { setCouponError((e as { message?: string })?.message || tx("קוד לא תקין")); setCouponDiscount(0); }
        finally { setCouponLoading(false); }
    };

    const subtotal = cart.reduce((s, i) => s + i.unit_price_cents * i.quantity, 0);
    const discountCents = Math.round(subtotal * (discountPct + couponDiscount) / 100);
    const availablePoints = client?.loyalty_points ?? 0;
    const maxRedeemPoints = Math.min(availablePoints, Math.floor(Math.max(0, (subtotal - discountCents) / 100)));
    const pointsDiscount = usePoints ? Math.min(pointsRedeemed, maxRedeemPoints) : 0;
    const pointsDiscountCents = pointsDiscount * 100;
    const giftCardDiscountCents = giftCardInfo ? Math.min(giftCardDiscount * 100, Math.max(0, subtotal - discountCents - pointsDiscountCents)) : 0;
    const total = Math.max(0, subtotal - discountCents - pointsDiscountCents - giftCardDiscountCents);
    const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

    // The card terminal isn't connected — send the client a link to pay instead (services/payment_requests): Bit /
    // PayBox / a bank transfer and "שילמתי"; the business approves it on לוח בקרה and the sale is recorded then, with
    // its receipt and who sold the items. Not with club points, a gift card or a coupon — those are taken here.
    const [sendingLink, setSendingLink] = useState(false);
    const [bizfindDelivery, setBizfindDelivery] = useState<{clientId:string; available:boolean} | null>(null);
    const bizfindRequestKey = useRef<string>(crypto.randomUUID());
    const canSendBizfind = !!client && bizfindDelivery?.clientId === client.id && bizfindDelivery.available;
    useEffect(() => {
        let active = true;
        setBizfindDelivery(null);
        if (client?.id && client.phone) {
            const id = client.id;
            apiFetch<{bizfind:boolean}>(`/api/payment-requests/delivery/${id}`)
                .then(v=>{if(active)setBizfindDelivery({clientId:id,available:v.bizfind});})
                .catch(()=>{if(active)setBizfindDelivery({clientId:id,available:false});});
        }
        return ()=>{active=false;};
    }, [client?.id, client?.phone]);
    // A different cart is a different request; a retry of the same cart keeps the key.
    useEffect(()=>{bizfindRequestKey.current=crypto.randomUUID();},[client?.id, cart, discountCents, pointsDiscount, couponCode]);
    const [showCodes, setShowCodes] = useState(false);          // the coupon / gift card fields, open on demand
    const codesOpen = showCodes || !!couponCode || !!giftCardCode;
    const [installments, setInstallments] = useState(1);        // card payments for the link (PayMe) — the business's
    // a link or a card charge carries the club points and the coupon (they come off when it's paid — the owner,
    // 2026-12-21); a gift card is taken at the till itself
    const linkBlocked = !!giftCardInfo;
    const linkCodes = () => ({
        points_redeemed: pointsDiscount,
        coupon_code: couponDiscount > 0 && couponCode.trim() ? couponCode.trim().toUpperCase() : null,
    });
    const sendPayLink = async (performer: string | null, delivery: "whatsapp" | "bizfind" = "whatsapp") => {
        if (!client?.phone || cart.length === 0) return;
        setSendingLink(true);
        try {
            const r = await apiFetch<{ amount_cents: number }>("/api/payment-requests", {
                method: "POST",
                body: JSON.stringify({
                    client_id: client.id,
                    delivery, request_key: delivery === "bizfind" ? bizfindRequestKey.current : undefined,
                    items: cart.map(i => ({ product_id: i.product_id, description: i.description, quantity: i.quantity, unit_price_cents: i.unit_price_cents })),
                    discount_cents: discountCents,
                    performer_id: performer,
                    installments,
                    no_points: noPoints,
                    ...linkCodes(),
                }),
            });
            toast.success(delivery === "bizfind"
                ? tx("בקשת התשלום נשלחה לאזור האישי של {0} ב־BizFind. הלקוח יוכל לשלם משם.", {0:client.full_name})
                : tx("קישור לתשלום על {0} נשלח ל-{1} בוואטסאפ — כשישלם, יופיע לאישור בלוח הבקרה",
                    { 0: `₪${(r.amount_cents / 100).toLocaleString(intl())}`, 1: client.full_name }));
            setCart([]); setCalcDisplay("0"); setItemDesc(""); setClient(null); setClientSearch(""); setDiscountUnlocked(false);
            setDiscountPct(0); setInstallments(1);
        } catch (e) {
            toast.error((e as Error)?.message || tx("השליחה נכשלה"));
        } finally {
            setSendingLink(false);
        }
    };

    // Card and Bit through PayMe on the till's own screen (the owner, 2026-12-13: "the installments in the credit itself;
    // Bit through PayMe with a QR instead of the Bit button"). The sale is made a till charge (payment_requests,
    // channel "till" — no WhatsApp) and recorded with its receipt once PayMe confirms (services/card_pay).
    type Payme = { card: boolean; bit: boolean; min_cents: number; setup: Omit<CardSetup, "installments" | "payer"> | null };
    const [payme, setPayme] = useState<Payme | null>(null);
    useEffect(() => { apiFetch<Payme>("/api/payment-requests/card").then(setPayme).catch(() => setPayme(null)); }, []);
    const [tillCharge, setTillCharge] = useState<{ id: string; amount: number; installments: number } | null>(null);
    const cardAtTill = method === "credit" && !!payme?.card && total >= (payme?.min_cents ?? 500);

    const openTillCharge = async (performer: string | null) => {
        setLoading(true);
        try {
            const r = await apiFetch<{ id: string; amount_cents: number }>("/api/payment-requests", {
                method: "POST",
                body: JSON.stringify({
                    channel: "till", client_id: client?.id || null, performer_id: performer, installments,
                    items: cart.map(i => ({ product_id: i.product_id, description: i.description, quantity: i.quantity, unit_price_cents: i.unit_price_cents })),
                    discount_cents: discountCents, send_receipt: client?.phone ? sendReceipt : false,
                    no_points: noPoints,
                    ...linkCodes(),
                }),
            });
            setTillCharge({ id: r.id, amount: r.amount_cents, installments });
        } catch (e) {
            toast.error((e as Error)?.message || tx("שגיאה בתשלום"));
        } finally {
            setLoading(false);
        }
    };
    const closeTillCharge = async () => {
        if (!tillCharge || !confirm(tx("לבטל את החיוב? אם הלקוח כבר אישר את התשלום — אל תבטלו."))) return;
        const id = tillCharge.id;
        setTillCharge(null);
        try { await apiFetch(`/api/payment-requests/${id}/till-cancel`, { method: "POST" }); } catch { /* it stays unpaid */ }
    };
    const tillPaid = async () => {
        const id = tillCharge?.id;
        setTillCharge(null);
        if (!id) return;
        try {
            const st = await apiFetch<{ status: string; pos_transaction_id: string | null }>(`/api/payment-requests/${id}/till`);
            if (st.pos_transaction_id) setReceipt(await apiFetch<TransactionOut>(`/api/pos/history/${st.pos_transaction_id}`));
            else toast.success(tx("התשלום התקבל"));
        } catch {
            toast.success(tx("התשלום התקבל"));
        }
        resetSale();
    };

    // A team of one — it's theirs, nothing to ask
    const startSale = (then: "charge" | "link" | "card" | "bizfind") => {
        if (cart.length === 0) { toast.error(tx("העגלה ריקה")); return; }
        if (team.length > 1) { setAskWho(then); return; }
        const only = team[0]?.id || getCurrentUserId() || null;
        if (then === "bizfind") sendPayLink(only,"bizfind"); else if (then === "link") sendPayLink(only); else if (then === "card") openTillCharge(only); else handleCheckout(only);
    };
    const pickWho = (id: string) => {
        const then = askWho;
        setAskWho(null);
        setPerformerId(id);                 // offered first next time
        if (then === "bizfind") sendPayLink(id,"bizfind"); else if (then === "link") sendPayLink(id); else if (then === "card") openTillCharge(id); else handleCheckout(id);
    };

    const resetSale = () => {
        setCart([]); setCalcDisplay("0"); setItemDesc(""); setClient(null); setClientSearch(""); setDiscountUnlocked(false);
        setDiscountPct(0); setCouponCode(""); setCouponDiscount(0); setCouponError("");
        setUsePoints(false); setPointsRedeemed(0);
        setGiftCardCode(""); setGiftCardInfo(null); setGiftCardDiscount(0); setGiftCardError("");
        setInstallments(1); setShowCodes(false); setNoPoints(false);
        setOpenServiceGroup(null);
    };

    const handleCheckout = async (performer: string | null) => {
        if (cart.length === 0) { toast.error(tx("העגלה ריקה")); return; }
        setLoading(true);
        try {
            const txn = await apiFetch<TransactionOut>("/api/pos/checkout", {
                method: "POST",
                body: JSON.stringify({
                    items: cart.map(i => ({ product_id: i.product_id, description: i.description, quantity: i.quantity, unit_price_cents: i.unit_price_cents })),
                    method,
                    client_id: client?.id || null,
                    discount_cents: discountCents + pointsDiscountCents + giftCardDiscountCents,
                    points_redeemed: pointsDiscount,
                    coupon_code: couponDiscount > 0 ? couponCode.trim().toUpperCase() : null,
                    send_receipt: client?.phone ? sendReceipt : false,
                    idempotency_key: checkoutKeyRef.current,
                    performer_id: performer,
                    no_points: noPoints,
                }),
            });
            checkoutKeyRef.current = crypto.randomUUID();
            setReceipt(txn);
            // Redeem gift card if used
            if (giftCardInfo && giftCardDiscountCents > 0) {
                try {
                    await apiFetch("/api/gift-cards/redeem", {
                        method: "POST",
                        body: JSON.stringify({
                            code: giftCardCode.trim().toUpperCase(),
                            amount_cents: giftCardDiscountCents,
                            client_id: client?.id || null,
                        }),
                    });
                } catch { /* silent — sale already processed */ }
            }
            resetSale();
        } catch (err) { toast.error(err instanceof Error ? err.message : tx("שגיאה בתשלום")); }
        finally { setLoading(false); }
    };

    const AmountPanel = (
            <div className="bg-ink text-white px-4 py-2 shrink-0 md:mx-4 md:mt-3 md:rounded-control">
                <div className="text-xs text-ink-subtle h-4 truncate">{itemDesc || tx("סכום")}</div>
                <div data-pos-amount className="text-2xl font-mono font-bold text-start">
                    ₪{parseFloat(calcDisplay || "0").toLocaleString(intl(), { minimumFractionDigits: calcDisplay.includes(".") ? calcDisplay.split(".")[1]?.length || 0 : 0 })}
                </div>
            </div>
    );
    const DescriptionPanel = (
            <div data-pos-description className="px-4 pt-2 shrink-0">
                {!isMobile && <label htmlFor="pos-description" className="block mb-1.5 text-xs font-semibold text-ink-muted">{tx("תיאור")}</label>}
                <input id="pos-description" value={itemDesc} onChange={e => setItemDesc(e.target.value)} placeholder={tx("תיאור...")}
                    className="w-full border border-line rounded-control px-3 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-success"
                    onKeyDown={e => e.key === "Enter" && handleAddItem()} />
            </div>
    );
    const KeypadPanel = (
            <div data-tour="pos-pad" dir="ltr" className="grid grid-cols-3 gap-1.5 px-4 pt-2 shrink-0">
                {[["7","8","9"],["4","5","6"],["1","2","3"],[".", "0","⌫"]].flat().map(k => (
                    <button key={k} type="button" onClick={() => handleNumKey(k)}
                        className={`h-11 md:h-12 rounded-control font-bold text-lg transition-all active:scale-95 ${k === "⌫" ? "bg-danger-soft text-danger border border-danger/25 hover:bg-danger/15" : "bg-surface-muted border border-line text-ink hover:bg-brand-soft hover:border-brand/25"}`}>
                        {k}
                    </button>
                ))}
            </div>
    );
    const AddPanel = (
            <div className="px-4 pt-2 pb-2 md:pb-4 shrink-0 border-b md:border-b-0 border-line">
                <button type="button" data-tour="pos-add" onClick={handleAddItem} disabled={calcDisplay === "0" || parseFloat(calcDisplay) <= 0}
                    className="w-full bg-brand hover:bg-brand-hover disabled:opacity-40 text-on-brand font-bold min-h-11 rounded-control text-sm transition-all active:scale-95 shadow-raised">
                    {tx("+ הוסף לעגלה")}
                </button>
            </div>
    );
    const GroupedServices = services.length > 0 && (
        <div data-tour="pos-services" className="px-4 pt-3 pb-1">
            <div className="text-xs font-bold text-ink-muted mb-2">{tx("טיפולים")}</div>
            <div className="grid grid-cols-2 gap-2" aria-label={tx("קטגוריות טיפולים")} role="group">
                {serviceGroups.map(group => {
                    const active = openServiceGroup === group.key;
                    const picked = group.items.some(s => pickedNames.includes(s.name));
                    return <button key={group.key} type="button"
                        aria-expanded={group.items.length > 1 ? active : undefined}
                        aria-pressed={group.items.length === 1 ? picked : undefined}
                        onClick={() => {
                            if (group.items.length === 1) { setOpenServiceGroup(null); toggleService(group.items[0].name); return; }
                            setOpenServiceGroup(active ? null : group.key);
                        }}
                        className={"min-h-11 rounded-control border px-3 text-start text-sm font-semibold flex items-center justify-between gap-2 " + (active || picked ? "border-brand bg-brand-soft text-brand-text" : "border-line bg-white text-ink")}>
                        <span>{group.items.length === 1 ? group.items[0].name : group.name}</span>{group.items.length > 1 && <ChevronDown className={"w-4 h-4 shrink-0 transition-transform " + (active ? "rotate-180" : "")} aria-hidden />}
                    </button>;
                })}
            </div>
            {serviceGroups.filter(g => g.key === openServiceGroup && g.items.length > 1).map(group => (
                <div key={group.key} className="mt-2 border border-line rounded-control p-2 bg-surface-muted flex flex-wrap gap-1.5" role="group" aria-label={group.name}>
                    {group.items.map(svc => {
                        const on = pickedNames.includes(svc.name);
                        return <button key={svc.id} type="button" aria-pressed={on}
                            onClick={() => {
                                const general = group.items.find(s => s.name.trim() === group.key);
                                if (on || !general) { toggleService(svc.name); return; }
                                const names = svc.id === general.id
                                    ? pickedNames.filter(n => !group.items.some(s => s.name === n))
                                    : pickedNames.filter(n => n !== general.name);
                                applyServiceNames([...names, svc.name]);
                            }}
                            className={"min-h-10 px-3 rounded-control text-sm font-semibold border " + (on ? "bg-brand text-on-brand border-brand" : "bg-white text-ink border-line")}>
                            {svc.name}
                        </button>;
                    })}
                </div>
            ))}
        </div>
    );
    const ProductLauncher = (
        <div className="px-4 py-3 md:pt-0">
            <ModalTrigger asChild>
                <button type="button" data-pos-products-toggle className="w-full flex items-center gap-3 min-h-12 rounded-control border border-line bg-white hover:bg-surface-muted px-3 py-2 text-start transition-colors">
                    <Package className="h-5 w-5 text-brand-text shrink-0" aria-hidden />
                    <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-ink">{tx("מוצרים")}</span>
                        <span className="block text-xs text-ink-muted">{productSearchLabel}</span>
                    </span>
                    <span className="text-xs font-semibold text-ink-muted">{products.length}</span>
                    <ChevronDown className="h-4 w-4 text-ink-muted shrink-0" aria-hidden />
                </button>
            </ModalTrigger>
        </div>
    );
    const ProductsPanel = (
        <>
                <div className="relative px-4">
                    <Search className="absolute start-7 top-3.5 h-5 w-5 text-ink-muted" aria-hidden />
                    <input ref={productSearchRef} data-pos-product-search type="search" value={productQuery}
                        onChange={e => { setProductQuery(e.target.value); setCategoryFilter(null); }}
                        aria-label={productSearchLabel} placeholder={productSearchLabel}
                        autoComplete="off" autoCorrect="off" spellCheck={false}
                        className="w-full min-h-12 rounded-control border border-line bg-white ps-11 pe-11 text-base focus:outline-none focus:ring-2 focus:ring-success" />
                    {productBarcodeSupported && <><Barcode className="absolute end-7 top-3.5 h-5 w-5 text-ink-muted pointer-events-none" aria-hidden />
                    <p className="mt-1.5 text-xs text-ink-muted">{tx("הקלידו שם מוצר או סרקו ברקוד בשדה החיפוש")}</p></>}
                </div>
                <div className="flex gap-1 md:gap-2 px-4 pt-3 overflow-x-auto">
                    {[null, ...categories].map(cat => (
                        <button key={cat ?? "all"} type="button" onClick={() => setCategoryFilter(cat)}
                            className={`shrink-0 px-2 py-1 md:px-3 md:py-2 rounded-control text-xs font-medium transition-colors ${categoryFilter === cat ? "bg-ink text-white" : "bg-surface-muted text-ink-muted hover:bg-line"}`}>
                            {cat ?? tx("הכל")}
                        </button>
                    ))}
                </div>
                {/* Products */}
                <div className="px-4 py-2 md:pt-3">
                    {filteredProducts.length === 0 ? (
                        <div className="text-center text-ink-subtle mt-4 text-xs">
                            <Package className="mx-auto mb-1 h-6 w-6" aria-hidden />{tx(products.length ? "לא נמצאו מוצרים" : "אין מוצרים")}
                            {!products.length && <a href="/products" className="block text-brand-text hover:underline mt-1">{tx("הוסף מוצרים")}</a>}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3">
                            {filteredProducts.map(p => (
                                <button key={p.id} type="button" onClick={() => addProduct(p)} disabled={p.stock_quantity === 0}
                                    className={`bg-white rounded-control border p-2 text-start min-w-0 transition-all active:scale-95 ${p.stock_quantity === 0 ? "opacity-40 cursor-not-allowed border-line" : "border-line hover:border-success hover:shadow-raised"}`}>
                                    {p.image_url
                                        ? <img src={p.image_url} alt={p.name} className="w-full aspect-[4/3] object-contain bg-surface-muted rounded-control mb-1" />
                                        : <div className="w-full aspect-[4/3] bg-surface-muted rounded-control mb-1 flex items-center justify-center"><Package className="h-5 w-5 text-ink-subtle" aria-hidden /></div>}
                                    <div className="font-semibold text-ink text-sm break-words leading-tight">{p.name}</div>
                                    {p.barcode && <div className="text-[10px] text-ink-muted truncate" dir="ltr">{p.barcode}</div>}
                                    <div className="text-success font-bold text-xs md:text-sm">₪{Number(p.price).toFixed(2)}</div>
                                    <div className={`text-[9px] md:text-[11px] ${p.stock_quantity <= 3 ? "text-danger" : "text-ink-subtle"}`}>
                                        {p.stock_quantity === 0 ? tx("אזל") : tx("{0} במלאי", { 0: p.stock_quantity })}
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
        </>
    );
    const ClientPanel = (
            <div data-pos-client className="bg-white border-b border-line px-4 py-3 shrink-0">
                <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-bold text-ink">{tx("לקוח")}</span>
                    <button type="button" onClick={() => setShowAddClient(true)} className="text-sm text-brand-text font-bold hover:text-brand-text">{tx("+ לקוח חדש")}</button>
                </div>
                {client ? (
                    <div className="flex items-center gap-2 bg-brand-soft border-2 border-brand/25 rounded-control px-4 py-2.5">
                        <div className="flex-1 min-w-0">
                            <div className="text-base font-bold text-success truncate flex items-center gap-1.5">
                                {client.full_name || client.name}
                                {client.is_club_member && <span className="text-xs bg-warning-soft text-warning px-1.5 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5"><Crown className="h-3 w-3" aria-hidden />VIP</span>}
                            </div>
                        </div>
                        <button type="button" onClick={() => { setClient(null); setClientSearch(""); }} className="text-success/60 hover:text-danger text-xl leading-none">×</button>
                    </div>
                ) : (
                    <div className="relative">
                        <input value={clientSearch} onChange={e => setClientSearch(e.target.value)} placeholder={tx("חפש שם או טלפון...")}
                            className="w-full border-2 border-line rounded-control px-4 py-2.5 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-success focus:border-success" />
                        {searchLoading && <div className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-line-strong border-t-success rounded-full animate-spin" />}
                        {clientResults.length > 0 && (
                            <div className="absolute top-full mt-1 w-full bg-white border border-line rounded-control shadow-lg overflow-hidden z-30">
                                {clientResults.map(c => (
                                    <button key={c.id} type="button" onClick={() => { setClient({ ...c, name: c.full_name }); setClientSearch(""); setClientResults([]); }}
                                        className="w-full text-start px-4 py-2.5 hover:bg-brand-soft transition-colors border-b border-line last:border-0">
                                        <div className="text-sm font-semibold text-ink flex items-center gap-1.5">
                                            {c.full_name}
                                            {c.is_club_member && <span className="inline-flex items-center bg-warning-soft text-warning px-1.5 py-0.5 rounded-full" role="img" aria-label={tx("מועדון")}><Crown className="h-3 w-3" aria-hidden /></span>}
                                        </div>
                                        {c.phone && <div className="text-xs text-ink-subtle">{c.phone}</div>}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
    );
    const CartPanel = (
            <div className="xl:flex-1 min-h-0 xl:overflow-y-auto px-3 py-2 space-y-2">
                {cart.length === 0 ? (
                    <div className="flex flex-col items-center justify-center xl:h-full text-ink-subtle py-4 md:py-12">
                        <ShoppingCart className="mb-2 h-7 w-7 md:mb-3 md:h-12 md:w-12" aria-hidden />
                        <div className="text-sm font-medium">{tx("העגלה ריקה")}</div>
                    </div>
                ) : cart.map(item => (
                    <div key={item.key} className="flex items-center gap-1.5 md:gap-2 bg-white rounded-control border border-line px-2 md:px-3 py-3 shadow-raised">
                        <div className="flex-1 min-w-0">
                            <div className="text-sm font-semibold text-ink break-words">{item.description}</div>
                            <div className="text-xs text-ink-subtle mt-0.5">₪{(item.unit_price_cents/100).toFixed(2)}</div>
                        </div>
                        <div className="flex items-center gap-1 md:gap-1.5">
                            <button type="button" onClick={() => updateQty(item.key, -1)} className="w-8 h-8 rounded-control bg-surface-muted hover:bg-line flex items-center justify-center text-ink-muted text-base font-bold">−</button>
                            <span className="w-6 text-center text-sm font-bold">{item.quantity}</span>
                            <button type="button" onClick={() => updateQty(item.key, 1)} className="w-8 h-8 rounded-control bg-surface-muted hover:bg-line flex items-center justify-center text-ink-muted text-base font-bold">+</button>
                        </div>
                        <div className="text-sm font-bold text-ink min-w-[4rem] text-left" dir="ltr">₪{((item.unit_price_cents*item.quantity)/100).toFixed(2)}</div>
                        <button type="button" onClick={() => removeItem(item.key)} className="text-ink-subtle hover:text-danger text-lg leading-none">×</button>
                    </div>
                ))}
            </div>
    );
    const CheckoutPanel = (
            <div className="bg-white border-t border-line px-3 py-2 space-y-2 shrink-0 xl:max-h-[75%] xl:overflow-y-auto">
                {/* Discount + Coupon — same row */}
                <div className="flex gap-2 items-center">
                    {/* Discount toggle */}
                    <div className="relative">
                        <button type="button" onClick={() => discountUnlocked ? setShowDiscountPicker(s => !s) : setAskOwnerPin(true)}
                            className={`flex items-center gap-1.5 text-sm font-bold px-3 min-h-11 rounded-control border transition-all ${discountPct > 0 ? "bg-danger-soft border-danger/25 text-danger" : "bg-surface-muted border-line text-ink-muted"}`}>
                            <Tag className="w-4 h-4" aria-hidden /> {discountPct > 0 ? `${discountPct}%` : tx("הנחה")}
                            {discountPct > 0 && <span role="button" aria-label={tx("בטל הנחה")} onClick={e => { e.stopPropagation(); setDiscountPct(0); }} className="ms-0.5 hover:text-danger"><X className="w-4 h-4" aria-hidden /></span>}
                        </button>
                        {showDiscountPicker && (
                            <div className="absolute bottom-full mb-1 start-0 z-40 bg-white border border-line rounded-control shadow-overlay p-2 w-64">
                                <div className="grid grid-cols-3 gap-1.5 mb-2">
                                    {[5,10,15,20,25,30].map(pct => (
                                        <button key={pct} type="button" onClick={() => { setDiscountPct(pct); setShowDiscountPicker(false); }}
                                            className={`min-h-10 rounded-control text-sm font-bold border transition-all ${discountPct === pct ? "bg-danger text-white border-danger" : "bg-white border-line text-ink hover:border-danger/25"}`}>
                                            {pct}%
                                        </button>
                                    ))}
                                </div>
                                <div className="flex gap-1">
                                    <input type="number" inputMode="decimal" min="0" max="100" placeholder={tx("אחוז אחר")} className="flex-1 min-w-0 min-h-10 border border-line rounded-control px-2 text-base focus:outline-none focus:ring-1 focus:ring-danger"
                                        onKeyDown={e => { if (e.key === "Enter") { setDiscountPct(parseFloat((e.target as HTMLInputElement).value) || 0); setShowDiscountPicker(false); } }} />
                                    <button type="button" onClick={() => setShowDiscountPicker(false)} aria-label={tx("סגור")} className="w-10 min-h-10 flex items-center justify-center text-ink-subtle"><X className="w-4 h-4" aria-hidden /></button>
                                </div>
                            </div>
                        )}
                    </div>
                    {/* a coupon or a gift card — folded until asked for (the owner, 2026-12-13: "the till is complicated") */}
                    {!codesOpen && (
                        <button type="button" onClick={() => setShowCodes(true)}
                            className="flex items-center gap-1.5 text-sm font-bold px-3 min-h-11 rounded-control border bg-surface-muted border-line text-ink-muted">
                            <Gift className="w-4 h-4" aria-hidden /> {tx("קופון / גיפט קארד")}
                        </button>
                    )}
                    {/* Coupon */}
                    {codesOpen && <div className="flex-1 flex gap-1 items-center">
                        <input value={couponCode} onChange={e => { setCouponCode(e.target.value.toUpperCase()); setCouponDiscount(0); setCouponError(""); }}
                            placeholder={tx("קוד קופון...")}
                            className={`flex-1 min-w-0 min-h-11 border rounded-control px-3 text-base font-mono focus:outline-none focus:ring-1 ${couponDiscount > 0 ? "border-success bg-success-soft" : couponError ? "border-danger" : "border-line"}`}
                            onKeyDown={e => e.key === "Enter" && validateCoupon()} />
                        <button type="button" onClick={() => validateCoupon()} disabled={!couponCode.trim() || couponLoading}
                            className="shrink-0 bg-ink text-white px-4 min-h-11 rounded-control text-sm font-bold disabled:opacity-40">
                            {couponLoading ? "..." : tx("אמת")}
                        </button>
                    </div>}
                </div>
                {(couponError || couponDiscount > 0) && (
                    <div className={`text-xs -mt-1 ${couponDiscount > 0 ? "text-success" : "text-danger"}`}>
                        {couponDiscount > 0 ? tx("קופון {0}% הופעל", { 0: couponDiscount }) : couponError}
                    </div>
                )}
                {couponDiscount === 0 && (
                    <ClientCouponOffer clientId={client?.id} amountCents={subtotal} activeCode={couponCode} onUse={code => validateCoupon(code)} />
                )}

                {/* Gift card redemption */}
                {codesOpen && <div className="flex-1 flex gap-2 items-center">
                    <Gift className="w-5 h-5 shrink-0 text-brand-text" aria-hidden />
                    <input value={giftCardCode}
                        onChange={e => { setGiftCardCode(e.target.value.toUpperCase()); setGiftCardInfo(null); setGiftCardDiscount(0); setGiftCardError(""); }}
                        placeholder={tx("קוד גיפט קארד...")}
                        className={`flex-1 min-w-0 min-h-11 border rounded-control px-3 text-base font-mono focus:outline-none focus:ring-1 ${giftCardInfo ? "border-brand-text bg-brand-soft" : giftCardError ? "border-danger" : "border-line"}`}
                        onKeyDown={e => e.key === "Enter" && validateGiftCard()} />
                    <button type="button" onClick={validateGiftCard} disabled={!giftCardCode.trim() || giftCardLoading}
                        className="shrink-0 bg-brand hover:bg-brand-hover text-on-brand px-4 min-h-11 rounded-control text-sm font-bold disabled:opacity-40">
                        {giftCardLoading ? "..." : tx("אמת")}
                    </button>
                </div>}
                {(giftCardError || giftCardInfo) && (
                    <div className={`text-xs -mt-1 ${giftCardInfo ? "text-brand-text" : "text-danger"}`}>
                        {giftCardInfo
                            ? tx("כרטיס של {0} · יתרה ₪{1} · ינוכה ₪{2}", { 0: giftCardInfo.recipient_name, 1: giftCardInfo.balance_ils, 2: (giftCardDiscountCents / 100).toFixed(0) })
                            : giftCardError}
                    </div>
                )}

                {/* Points redemption — only when club member with points */}
                {client && availablePoints > 0 && plan.has("customer_club") && (
                    <div className={`rounded-control border-2 transition-all px-3 py-2 ${usePoints ? "border-warning bg-warning-soft" : "border-line bg-surface-muted"}`}>
                        <div className="flex items-center justify-between">
                            <Switch size="sm" checked={usePoints} onColor="bg-warning"
                                title={usePoints ? tx("בטל ניצול נקודות") : tx("נצל נקודות")}
                                onChange={() => { setUsePoints(v => !v); if (!usePoints) setPointsRedeemed(maxRedeemPoints || availablePoints); else setPointsRedeemed(0); }} />
                            <div className="text-start">
                                <span className="text-xs font-bold text-ink">{tx("ניצול נקודות")}</span>
                                <span className="text-[10px] text-ink-subtle ms-1">({availablePoints}{tx(" זמינות)")}</span>
                            </div>
                        </div>
                        {usePoints && (
                            <div className="flex items-center gap-2 mt-2">
                                <input type="range" min={0} max={availablePoints} value={pointsRedeemed}
                                    title={tx("כמות נקודות לניצול")}
                                    onChange={e => setPointsRedeemed(parseInt(e.target.value))}
                                    className="flex-1 accent-warning" />
                                <span className="text-xs font-bold text-warning shrink-0 min-w-14 text-left" dir="ltr">
                                    <span className="inline-flex items-center gap-0.5">{pointsRedeemed}<Star className="h-3 w-3" aria-hidden /> = ₪{pointsDiscount}</span>
                                </span>
                            </div>
                        )}
                    </div>
                )}

                {/* Totals — compact */}
                <div className="bg-surface-muted rounded-control px-3 py-2 border border-line">
                    <div className="flex justify-between text-xs text-ink-muted">
                        <span>{tx("סכום ביניים")}</span><span>₪{(subtotal/100).toFixed(2)}</span>
                    </div>
                    {discountCents > 0 && (
                        <div className="flex justify-between text-xs text-danger">
                            <span>{tx("הנחה (")}{discountPct + couponDiscount}%)</span><span>-₪{(discountCents/100).toFixed(2)}</span>
                        </div>
                    )}
                    {pointsDiscount > 0 && (
                        <div className="flex justify-between text-xs text-warning font-bold">
                            <span>-₪{pointsDiscount.toFixed(2)}</span>
                            <span>{tx("ניצול ")}{pointsDiscount}{tx(" נקודות")}</span>
                        </div>
                    )}
                    {giftCardDiscountCents > 0 && (
                        <div className="flex justify-between text-xs text-brand-text font-bold">
                            <span>-₪{(giftCardDiscountCents / 100).toFixed(2)}</span>
                            <span>{tx("גיפט קארד")}</span>
                        </div>
                    )}
                    <div className="flex justify-between font-bold text-sm text-ink border-t border-line pt-1.5 mt-1">
                        <span>{tx("סה״כ לתשלום")}</span>
                        <span className="text-success">₪{(total/100).toFixed(2)}</span>
                    </div>
                </div>

                {/* Payment methods — big buttons. With PayMe's Bit on, Bit is inside "אשראי" (a QR), not a button of its own */}
                <div className={`grid gap-1.5 ${payme?.bit ? "grid-cols-4" : "grid-cols-5"}`}>
                    {PAYMENT_METHODS.filter(pm => !(pm.key === "bit" && payme?.bit)).map(pm => (
                        <button key={pm.key} type="button" onClick={() => setMethod(pm.key)}
                            className={`rounded-card py-3 text-center transition-all border-2 active:scale-95 ${method === pm.key ? "bg-brand text-on-brand border-brand shadow-md" : "bg-white text-ink-muted border-line hover:border-brand hover:bg-brand-soft"}`}>
                            <pm.icon className="mx-auto h-5 w-5" aria-hidden />
                            <div className="text-[10px] font-bold mt-1 leading-tight">{pm.label}</div>
                        </button>
                    ))}
                </div>

                {method === "credit" && payme !== null && !payme.card && (
                    <div data-clearing-locked role="status" className="rounded-control border border-line bg-surface-muted px-3 py-2 space-y-1">
                        <p className="text-xs font-bold text-ink">{tx("סליקת אשראי במערכת אינה מחוברת")}</p>
                        <p className="text-xs text-ink-muted">{tx("לחיבור סליקה דרך PayMe פנו לנציג. הקופה פתוחה גם ללא סליקה, וניתן לתעד תשלום שבוצע במסוף חיצוני.")}</p>
                    </div>
                )}

                {/* credit through PayMe: the installments here, the card or Bit on the screen once "חיוב" is tapped */}
                {method === "credit" && payme?.card && cart.length > 0 && (linkBlocked
                    ? <p className="rounded-control bg-warning-soft border border-warning/25 px-3 py-2 text-xs font-semibold text-warning">
                        {tx("חיוב באשראי דרך PayMe — בלי נקודות, גיפט קארד או קופון. אפשר לרשום תשלום ממסוף אחר.")}
                      </p>
                    : <InstallmentsPicker value={installments} onChange={setInstallments} amountCents={total} />)}

                {client?.is_club_member && plan.has("customer_club") && <NoPointsSwitch value={noPointsPicked} onChange={setNoPoints} />}

                {/* Send receipt toggle — only when client has phone */}
                {client?.phone && (
                    <div className={`flex items-center justify-between rounded-control px-3 py-2 border transition-all ${sendReceipt ? "bg-brand-soft border-brand/25" : "bg-surface-muted border-line"}`}>
                        <span className="text-xs font-semibold text-ink">{tx("שלח קבלה בוואטסאפ")}</span>
                        <Switch size="sm" checked={sendReceipt} onChange={setSendReceipt} onColor="bg-brand"
                            title={sendReceipt ? tx("בטל שליחת קבלה") : tx("שלח קבלה")} />
                    </div>
                )}

                {/* Checkout */}
                {cardAtTill && !linkBlocked ? (
                    <>
                        <button type="button" data-tour="pos-checkout" onClick={() => startSale("card")} disabled={loading || cart.length === 0}
                            className="w-full bg-brand hover:bg-brand-hover disabled:opacity-50 text-on-brand font-bold py-3 rounded-card text-sm transition-all shadow-md active:scale-95">
                            {loading ? tx("מעבד...") : payme?.bit ? tx("חיוב באשראי / ביט ₪{0}", { 0: (total/100).toFixed(2) }) : tx("חיוב באשראי ₪{0}", { 0: (total/100).toFixed(2) })}
                        </button>
                        <button type="button" onClick={() => startSale("charge")} disabled={loading}
                            className="w-full text-xs font-semibold text-ink-muted underline py-1">
                            {tx("נגבה במסוף אחר — רישום בלבד")}
                        </button>
                    </>
                ) : (
                    <button type="button" data-tour="pos-checkout" onClick={() => startSale("charge")} disabled={loading || cart.length === 0}
                        className="w-full bg-brand hover:bg-brand-hover disabled:opacity-50 text-on-brand font-bold py-3 rounded-card text-sm transition-all shadow-md active:scale-95">
                        {loading ? tx("מעבד...") : tx("רישום תשלום שהתקבל ₪{0}", { 0: (total/100).toFixed(2) })}
                    </button>
                )}
                {client?.phone && cart.length > 0 && !linkBlocked && payme?.card && method !== "credit" && (
                    <InstallmentsPicker value={installments} onChange={setInstallments} amountCents={total} />
                )}
                {client?.phone && cart.length > 0 && canSendBizfind && (
                    <div className="rounded-control border border-brand/30 bg-brand-soft px-3 py-2 space-y-2" data-bizfind-payment-option>
                        <p className="text-xs font-semibold text-brand-text">{tx("ללקוח יש חשבון BizFind מאומת")}</p>
                        <button type="button" onClick={()=>startSale("bizfind")} disabled={sendingLink || linkBlocked}
                            className="w-full bg-brand text-on-brand disabled:opacity-50 font-bold py-2.5 rounded-control text-sm">
                            {sendingLink ? tx("שולח...") : tx("שליחת בקשת תשלום לאזור האישי ב־BizFind")}
                        </button>
                    </div>
                )}
                {client?.phone && cart.length > 0 && (
                    <button type="button" onClick={() => startSale("link")} disabled={sendingLink || linkBlocked}
                        title={linkBlocked ? tx("קישור לתשלום — בלי גיפט קארד") : undefined}
                        className="w-full bg-white border-2 border-brand-text text-brand-text hover:bg-brand-soft disabled:opacity-50 font-bold py-2.5 rounded-card text-sm transition-all">
                        {sendingLink ? tx("שולח...") : tx("שליחת קישור לתשלום בוואטסאפ")}
                    </button>
                )}
            </div>
    );

    return (
        <RequireAuth>
        <AppShell title={tx("קופה")} fullBleed>
        <Modal open={productWindowOpen} onOpenChange={changeProductWindow}>
        <div className="h-full overflow-hidden bg-surface-muted">

            {isMobile ? (
                <div data-pos-mobile className="md:hidden h-full overflow-y-auto overscroll-contain bg-surface-muted">
                    {ClientPanel}
                    <section className="bg-white border-b border-line">
                        {DescriptionPanel}{GroupedServices}{KeypadPanel}{AmountPanel}{AddPanel}{ProductLauncher}
                    </section>
                    <section data-pos-cart className="border-b border-line">
                        <div className="flex items-center justify-between px-4 pt-3 pb-1 text-sm font-bold text-ink">
                            <span>{tx("עגלה")}</span><span className="text-xs text-ink-muted">{cartCount}</span>
                        </div>
                        {CartPanel}{CheckoutPanel}
                    </section>
                </div>
            ) : (
                <div data-pos-desktop className="hidden md:grid h-full min-h-0 overflow-y-auto gap-3 p-3 auto-rows-max content-start lg:grid-cols-2 lg:grid-rows-[max-content] xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] xl:grid-rows-[minmax(0,1fr)] xl:content-stretch xl:overflow-hidden">
                    <section data-pos-entry className="min-w-0 min-h-0 rounded-card bg-white border border-line xl:overflow-y-auto lg:col-start-1 lg:row-start-1">
                        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
                            <h2 className="text-sm font-bold text-ink">{tx("פרטי העסקה")}</h2>
                            <span className="text-xs font-medium text-ink-muted">{tx("טיפול / שירות")}</span>
                        </div>
                        {ClientPanel}{DescriptionPanel}{GroupedServices}{KeypadPanel}{AmountPanel}{AddPanel}{ProductLauncher}
                    </section>
                    <section data-pos-cart className="min-w-0 min-h-0 flex flex-col rounded-card bg-white border border-line lg:col-start-2 lg:row-start-1 xl:overflow-hidden">
                        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line">
                            <h2 className="text-sm font-bold text-ink flex items-center gap-2"><ShoppingCart className="h-4 w-4" aria-hidden />{tx("עגלה")}</h2>
                            <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-semibold text-ink-muted">{cartCount}</span>
                        </div>
                        {CartPanel}{CheckoutPanel}
                    </section>
                </div>
            )}

        </div>

        <ModalContent title={tx("מוצרים")} description={tx("בחרו מוצרים להוספה לעגלה")} size="lg"
            footer={<><span className="flex-1 text-sm font-semibold text-ink">{tx("עגלה")} · {cartCount} · ₪{(total / 100).toFixed(2)}</span>
                <ModalClose asChild><button type="button" className="bg-brand text-on-brand rounded-control min-h-11 px-5 font-bold text-sm">{tx("חזרה לקופה")}</button></ModalClose></>}>
            <div data-pos-products>{ProductsPanel}</div>
        </ModalContent>
        </Modal>
        {/* Modals */}
        {askWho && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" onClick={() => setAskWho(null)}>
                <div role="dialog" aria-modal="true" aria-labelledby="pos-who-title" data-tour="pos-assign" className="bg-white rounded-card shadow-overlay w-full max-w-xs p-5" onClick={e => e.stopPropagation()}>
                    <div id="pos-who-title" className="text-base font-bold text-ink">{tx("למי לשייך את העסקה?")}</div>
                    <p className="mt-1 text-xs text-ink-muted">
                        {tx("₪{0} — נספר במכירות של מי שתבחר", { 0: (total / 100).toFixed(2) })}
                    </p>
                    <div className="mt-4 grid gap-2">
                        {team.map(m => (
                            <button key={m.id} type="button" onClick={() => pickWho(m.id)} disabled={loading || sendingLink}
                                className={`min-h-12 rounded-control border-2 px-4 text-start text-sm font-bold transition-colors disabled:opacity-50 ${m.id === performerId ? "border-brand bg-brand-soft text-brand-text" : "border-line text-ink hover:border-brand hover:bg-brand-soft"}`}>
                                {m.display_name || m.email}
                            </button>
                        ))}
                    </div>
                    <button type="button" onClick={() => setAskWho(null)}
                        className="mt-3 w-full min-h-10 rounded-control text-sm font-semibold text-ink-muted hover:bg-surface-muted">
                        {tx("ביטול")}
                    </button>
                </div>
            </div>
        )}
        {receipt && <ReceiptModal txn={receipt} clientId={client?.id ?? null} onClose={() => setReceipt(null)}
            onBack={() => { setReceipt(null); if (window.history.length > 1) router.back(); else router.push("/dashboard"); }} />}
        {tillCharge && payme?.setup && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4">
                <div role="dialog" aria-modal="true" aria-label={tx("חיוב באשראי")}
                    className="bg-white rounded-card shadow-overlay w-full max-w-md max-h-[92dvh] overflow-y-auto p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="font-black text-ink">
                            {tx("חיוב ₪{0}", { 0: (tillCharge.amount / 100).toFixed(2) })}
                            {tillCharge.installments > 1 && <span className="font-semibold text-ink-muted"> · {tx("{0} תשלומים", { 0: tillCharge.installments })}</span>}
                        </div>
                        <button type="button" onClick={closeTillCharge} aria-label={tx("סגור")}
                            className="w-10 h-10 flex items-center justify-center rounded-control text-ink-muted hover:bg-line/70">
                            <X className="w-5 h-5" aria-hidden />
                        </button>
                    </div>
                    <CardPay embedded kind="request" id={tillCharge.id} amountCents={tillCharge.amount}
                        card={{ ...payme.setup, installments: tillCharge.installments, payer: { full_name: client?.full_name || client?.name || "", phone: client?.phone || "" } }}
                        label={cart[0]?.description || tx("קופה")} onPaid={tillPaid} />
                </div>
            </div>
        )}
        {showAddClient && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" onClick={() => setShowAddClient(false)}>
                <div className="bg-white rounded-card shadow-overlay w-full max-w-sm p-5 max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                    <div className="text-sm font-bold text-ink mb-3">{tx("הוסף לקוח חדש")}</div>
                    {/* one form for every place a client is added (components/NewClientForm) — e-mail, birthday and the club too */}
                    <NewClientForm onCancel={() => setShowAddClient(false)}
                        onCreated={c => { setClient({ ...c, name: c.full_name }); setShowAddClient(false); }} />
                </div>
            </div>
        )}
        {askOwnerPin && (
            <PinModal mode="verify" heading={tx("אישור הנחה")} hint={tx("הזן את ה-PIN של בעל העסק כדי לתת הנחה")}
                onSuccess={() => { setAskOwnerPin(false); setDiscountUnlocked(true); setShowDiscountPicker(true); }}
                onClose={() => setAskOwnerPin(false)} />
        )}
        </AppShell>
        </RequireAuth>
    );
}
