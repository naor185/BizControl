"use client";
import { toast } from "@/lib/toast";

import { useEffect, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { getProducts, deleteProduct, Product, apiFetch } from "@/lib/api";
import ProductModal from "@/components/ProductModal";

import { tx, intl } from "@/lib/i18n";
import { ChartColumn, Package, Pencil, Search, X } from "lucide-react";
export default function ProductsPage() {
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const [salesHistory, setSalesHistory] = useState<any[]>([]);
    const [showHistory, setShowHistory] = useState(false);
    const [barcodeEnabled, setBarcodeEnabled] = useState(false);

    const fetchProducts = async () => {
        try {
            setLoading(true);
            const [productsData, salesData] = await Promise.all([
                getProducts(),
                apiFetch<any[]>("/api/products/sales-history")
            ]);
            setProducts(productsData);
            // Vercel and Railway may finish their builds in either order. Until the API
            // advertises the capability, do not show or send a barcode the old server would drop.
            if (productsData.some(p => Object.prototype.hasOwnProperty.call(p, "barcode"))) {
                setBarcodeEnabled(true);
            } else {
                apiFetch<{ barcode: boolean }>("/api/products/capabilities")
                    .then(c => setBarcodeEnabled(c.barcode === true))
                    .catch(() => setBarcodeEnabled(false));
            }
            setSalesHistory(salesData);
        } catch (err: any) {
            console.error(err);
            toast.error(tx("שגיאה בטעינת מוצרים:\n") + (err?.message || String(err)));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchProducts();
    }, []);

    const handleDelete = async (id: string) => {
        if (!confirm(tx("בטוח שברצונך למחוק מוצר זה מהקטלוג?"))) return;
        try {
            await deleteProduct(id);
            fetchProducts();
        } catch (err) {
            toast.error(tx("שגיאה במחיקת מוצר"));
        }
    };

    const filtered = products.filter(p => 
        p.name.toLowerCase().includes(search.toLowerCase()) || 
        p.category?.toLowerCase().includes(search.toLowerCase()) ||
        p.barcode?.toLowerCase().includes(search.trim().toLowerCase())
    );

    return (
        <RequireAuth>
            <AppShell title={tx("ניהול מוצרים ומלאי")}>
                <div className="space-y-8">
                    {/* Header Actions */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="relative flex-1 max-w-md">
                            <span className="absolute inset-y-0 start-4 flex items-center text-ink-subtle"><Search className="h-4 w-4" aria-hidden /></span>
                            <input
                                type="text"
                                placeholder={tx(barcodeEnabled ? "חפש מוצר, קטגוריה או ברקוד..." : "חפש מוצר או קטגוריה...")}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full ps-12 pe-4 py-3 bg-white border border-line rounded-card shadow-raised focus:ring-2 focus:ring-brand-text outline-none transition-all font-medium"
                            />
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setShowHistory(!showHistory)}
                                className={`px-6 py-3 rounded-card font-bold transition-all flex items-center gap-2 ${showHistory ? 'bg-line text-ink' : 'bg-white border border-line text-ink-muted shadow-raised hover:bg-surface-muted'}`}
                            >
                                <span>{showHistory ? tx("חזור לקטלוג") : tx("היסטוריית מכירות")}</span>
                                <ChartColumn className="shrink-0 h-4 w-4" aria-hidden />
                            </button>
                            <button
                                onClick={() => {
                                    setEditingProduct(null);
                                    setIsModalOpen(true);
                                }}
                                className="px-6 py-3 bg-ink text-white rounded-card font-bold shadow-lg hover:bg-ink/90 transition-all flex items-center gap-2"
                            >
                                <span>{tx("הוספת מוצר חדש")}</span>
                                <span>+</span>
                            </button>
                        </div>
                    </div>

                    {showHistory ? (
                        <div className="bg-white rounded-dialog border border-line shadow-raised overflow-hidden">
                            <div className="bg-ink p-6 text-white">
                                <h3 className="text-xl font-bold">{tx("היסטוריית מכירות מוצרים")}</h3>
                                <p className="text-ink-subtle text-sm mt-1">{tx("פירוט עסקאות ומכירת ציוד נלווה")}</p>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-start">
                                    <thead>
                                        <tr className="bg-surface-muted border-b border-line">
                                            <th className="px-6 py-4 text-xs font-black text-ink-subtle uppercase tracking-widest">{tx("תאריך")}</th>
                                            <th className="px-6 py-4 text-xs font-black text-ink-subtle uppercase tracking-widest">{tx("מוצר")}</th>
                                            <th className="px-6 py-4 text-xs font-black text-ink-subtle uppercase tracking-widest">{tx("כמות")}</th>
                                            <th className="px-6 py-4 text-xs font-black text-ink-subtle uppercase tracking-widest">{tx("נמכר ע״י")}</th>
                                            <th className="px-6 py-4 text-xs font-black text-ink-subtle uppercase tracking-widest">{tx("סה״כ")}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line">
                                        {salesHistory.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="px-6 py-12 text-center text-ink-subtle">{tx("אין עדיין היסטוריית מכירות")}</td>
                                            </tr>
                                        ) : (
                                            salesHistory.map((s) => (
                                                <tr key={s.id} className="hover:bg-surface-muted/50 transition-colors">
                                                    <td className="px-6 py-4 text-sm font-medium text-ink-muted">{new Date(s.created_at).toLocaleDateString(intl(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                                                    <td className="px-6 py-4 text-sm font-bold text-ink">{s.product_name}</td>
                                                    <td className="px-6 py-4 text-sm font-bold text-ink-muted">{s.quantity}</td>
                                                    <td className="px-6 py-4 text-sm font-medium text-brand-text">{s.sold_by_name || tx("מערכת")}</td>
                                                    <td className="px-6 py-4 text-sm font-black text-ink" dir="ltr">₪{(s.total_price_cents / 100).toLocaleString()}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : ( 
                        <>
                        {loading ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                            {[1, 2, 3, 4].map(i => <div key={i} className="h-64 bg-surface-muted animate-pulse rounded-dialog" />)}
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="text-center py-24 bg-white rounded-dialog border border-dashed border-line">
                            <Package className="mb-4 mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                            <h3 className="text-xl font-bold text-ink">{tx("הקטלוג ריק")}</h3>
                            <p className="text-ink-subtle mt-2">{tx("הוסף מוצרים כמו תכשיטים, קרמים או ציוד נלווה כדי להתחיל לנהל מלאי")}</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                            {filtered.map((p) => (
                                <div key={p.id} className="group bg-white rounded-dialog border border-line shadow-raised hover:shadow-overlay transition-all relative overflow-hidden flex flex-col">
                                    {/* Image */}
                                    <div className="relative w-full h-40 bg-surface-muted shrink-0">
                                        {p.image_url ? (
                                            <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-4xl text-ink-subtle"><Package className="h-10 w-10" aria-hidden /></div>
                                        )}
                                        <div className="absolute top-2 end-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button type="button" onClick={() => { setEditingProduct(p); setIsModalOpen(true); }} className="p-1.5 bg-white/90 text-brand-text rounded-control hover:bg-white shadow-raised text-sm" aria-label={tx("עריכה")}><Pencil className="h-4 w-4" aria-hidden /></button>
                                            <button type="button" onClick={() => handleDelete(p.id)} className="p-1.5 bg-white/90 text-danger rounded-control hover:bg-white shadow-raised text-sm" aria-label={tx("מחק")}><X className="h-4 w-4" aria-hidden /></button>
                                        </div>
                                        <span className="absolute top-2 start-2 px-2 py-0.5 bg-white/90 text-ink-muted text-[10px] font-black rounded-full">{p.category || tx("ללא קטגוריה")}</span>
                                    </div>

                                    <div className="p-4 flex flex-col flex-1">
                                        <h3 className="text-base font-bold text-ink mb-0.5">{p.name}</h3>
                                        {p.barcode && <p className="text-xs text-ink-muted mb-1 font-mono" dir="ltr">{p.barcode}</p>}
                                        <p className="text-xs text-ink-subtle line-clamp-2 mb-3 flex-1">{p.description || ""}</p>
                                        <div className="pt-3 border-t border-line flex items-center justify-between">
                                            <div className="text-xl font-black text-ink" dir="ltr">₪{p.price.toLocaleString()}</div>
                                            <div className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${p.stock_quantity > 0 ? 'text-success bg-success-soft' : 'text-danger bg-danger-soft'}`}>
                                                {p.stock_quantity > 0 ? tx("במלאי: {0}", { 0: p.stock_quantity }) : tx("אזל מהמלאי")}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                    </>
                    )}
                </div>

                <ProductModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    onSuccess={fetchProducts}
                    product={editingProduct}
                    barcodeEnabled={barcodeEnabled}
                />
            </AppShell>
        </RequireAuth>
    );
}
