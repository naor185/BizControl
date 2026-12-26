"use client";

import { toast } from "@/lib/toast";
import { useState, useEffect, useRef } from "react";
import { Product, createProduct, updateProduct, apiFetch } from "@/lib/api";
import { useBackButtonClose } from "@/lib/backButtonStack";

import { tx } from "@/lib/i18n";
import { Camera } from "lucide-react";
interface ProductModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    product?: Product | null;
    barcodeEnabled?: boolean;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

export default function ProductModal({ isOpen, onClose, onSuccess, product, barcodeEnabled = false }: ProductModalProps) {
    const [name, setName] = useState("");
    const [barcode, setBarcode] = useState("");
    const [price, setPrice] = useState("");
    const [category, setCategory] = useState("");
    const [description, setDescription] = useState("");
    const [stockQuantity, setStockQuantity] = useState("0");
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);
    const [loading, setLoading] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (product) {
            setName(product.name);
            setBarcode(product.barcode || "");
            setPrice(product.price.toString());
            setCategory(product.category || "");
            setDescription(product.description || "");
            setStockQuantity(product.stock_quantity?.toString() || "0");
            setImageUrl(product.image_url || null);
        } else {
            setName(""); setBarcode(""); setPrice(""); setCategory("");
            setDescription(""); setStockQuantity("0"); setImageUrl(null);
        }
    }, [product, isOpen]);

    useBackButtonClose(isOpen, onClose);

    if (!isOpen) return null;

    const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        try {
            const token = localStorage.getItem("bizcontrol_token") || "";
            const form = new FormData();
            form.append("file", file);
            const res = await fetch(`${API_BASE}/api/studio/upload/image`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                body: form,
            });
            if (!res.ok) throw new Error(tx("שגיאה בהעלאת תמונה"));
            const data = await res.json();
            const url = data.url || `${API_BASE}/uploads/${data.filename}`;
            setImageUrl(url);
        } catch (err: any) {
            toast.error(err?.message || tx("שגיאה בהעלאת תמונה"));
        } finally {
            setUploading(false);
            if (fileRef.current) fileRef.current.value = "";
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data: Partial<Product> = {
                name,
                ...(barcodeEnabled ? { barcode: barcode.trim() || null } : {}),
                price: parseFloat(price),
                category,
                description,
                stock_quantity: parseInt(stockQuantity) || 0,
                image_url: imageUrl || undefined,
            };
            if (product) await updateProduct(product.id, data);
            else await createProduct(data);
            onSuccess();
            onClose();
        } catch (err: any) {
            toast.error(tx("שגיאה בשמירת מוצר:\n") + (err?.message || String(err)));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-ink/40 backdrop-blur-sm">
            <div className="bg-white rounded-dialog w-full max-w-md shadow-overlay overflow-hidden max-h-[90dvh] flex flex-col">
                <div className="p-6 border-b border-line flex items-center justify-between bg-surface-muted/50 shrink-0">
                    <h2 className="text-xl font-bold text-ink">{product ? tx("עריכת מוצר") : tx("הוספת מוצר חדש")}</h2>
                    <button type="button" onClick={onClose} className="p-2 hover:bg-line rounded-full transition-colors text-ink-subtle">✕</button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">

                    {/* Image upload */}
                    <div>
                        <label className="block text-xs font-bold text-ink-subtle uppercase tracking-widest mb-2">{tx("תמונת מוצר")}</label>
                        <div
                            className="relative w-full h-36 rounded-card border-2 border-dashed border-line overflow-hidden cursor-pointer hover:border-brand-text transition-colors flex items-center justify-center bg-surface-muted"
                            onClick={() => fileRef.current?.click()}
                        >
                            {imageUrl ? (
                                <>
                                    <img src={imageUrl} alt={tx("תמונת מוצר")} className="w-full h-full object-cover" />
                                    <div className="absolute inset-0 bg-ink/30 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center">
                                        <span className="text-white text-sm font-bold">{tx("החלף תמונה")}</span>
                                    </div>
                                </>
                            ) : uploading ? (
                                <div className="text-ink-subtle text-sm flex flex-col items-center gap-2">
                                    <div className="w-6 h-6 border-2 border-brand-text border-t-transparent rounded-full animate-spin" />
                                    <span>{tx("מעלה...")}</span>
                                </div>
                            ) : (
                                <div className="text-ink-subtle text-sm flex flex-col items-center gap-2">
                                    <Camera className="text-ink-subtle shrink-0 h-8 w-8" aria-hidden />
                                    <span>{tx("לחץ להעלאת תמונה")}</span>
                                    <span className="text-xs text-ink-subtle">JPG, PNG, WebP</span>
                                </div>
                            )}
                        </div>
                        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImagePick} />
                        {imageUrl && (
                            <button type="button" onClick={() => setImageUrl(null)} className="mt-1 text-xs text-danger hover:text-danger">
                                {tx("הסר תמונה")}
                            </button>
                        )}
                    </div>

                    {/* Name */}
                    <div>
                        <label className="block text-xs font-bold text-ink-subtle uppercase tracking-widest mb-2">{tx("שם המוצר")}</label>
                        <input required value={name} onChange={e => setName(e.target.value)}
                            className="w-full px-4 py-3 bg-surface-muted rounded-card outline-none focus:ring-2 focus:ring-brand-text"
                            placeholder={tx("למשל: קנואה, בוסם ארמף...")} />
                    </div>

                    {barcodeEnabled && <div>
                        <label htmlFor="inventory-barcode" className="block text-xs font-bold text-ink-subtle mb-2">{tx("ברקוד (אופציונלי)")}</label>
                        <input id="inventory-barcode" value={barcode} onChange={e => setBarcode(e.target.value)} maxLength={128}
                            autoComplete="off" autoCorrect="off" spellCheck={false} dir="ltr"
                            onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
                            className="w-full px-4 py-3 bg-surface-muted rounded-card outline-none focus:ring-2 focus:ring-brand-text"
                            placeholder={tx("הקלד או סרוק ברקוד")} />
                    </div>}

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-ink-subtle uppercase tracking-widest mb-2">{tx("מחיר (₪)")}</label>
                            <input required type="number" step="0.01" value={price} onChange={e => setPrice(e.target.value)}
                                className="w-full px-4 py-3 bg-surface-muted rounded-card outline-none focus:ring-2 focus:ring-brand-text text-left" dir="ltr" />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-ink-subtle uppercase tracking-widest mb-2">{tx("קטגוריה")}</label>
                            <input value={category} onChange={e => setCategory(e.target.value)}
                                className="w-full px-4 py-3 bg-surface-muted rounded-card outline-none focus:ring-2 focus:ring-brand-text"
                                placeholder={tx("אופציונלי")} />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-ink-subtle uppercase tracking-widest mb-2">{tx("כמות במלאי")}</label>
                        <input required type="number" value={stockQuantity} onChange={e => setStockQuantity(e.target.value)}
                            className="w-full px-4 py-3 bg-surface-muted rounded-card outline-none focus:ring-2 focus:ring-brand-text text-left" dir="ltr" />
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-ink-subtle uppercase tracking-widest mb-2">{tx("תיאור")}</label>
                        <textarea value={description} onChange={e => setDescription(e.target.value)}
                            className="w-full px-4 py-3 bg-surface-muted rounded-card outline-none focus:ring-2 focus:ring-brand-text h-20 resize-none"
                            placeholder={tx("תיאור קצר...")} />
                    </div>

                    <div className="flex gap-3 pt-2">
                        <button type="button" onClick={onClose}
                            className="flex-1 px-6 py-3 bg-surface-muted text-ink-muted font-bold rounded-card hover:bg-line transition-all">
                            {tx("ביטול")}
                        </button>
                        <button type="submit" disabled={loading || uploading}
                            className="flex-[2] px-6 py-3 bg-brand text-on-brand font-bold rounded-card hover:bg-brand-hover transition-all shadow-lg disabled:opacity-50">
                            {loading ? tx("שומר...") : product ? tx("עדכן מוצר") : tx("הוסף לקטלוג")}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
