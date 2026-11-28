import React, { useMemo, useState } from 'react';
import { ArrowRight, FileText, Minus, PackagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import { CartLine, InvoiceMethod } from '../types';
import {
  METHOD_LABELS,
  formatCompactMoney,
  formatMoney,
  formatSlashDate,
  generateId,
  getCurrencyWord,
  getTodayKey,
} from '../utils/format';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

interface PurchasesViewProps {
  onBackHome?: () => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({ onBackHome }) => {
  const { state, metrics, createPurchase, upsertProduct, showToast } =
    useLedger();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [entryMode, setEntryMode] = useState<'inventory' | 'manual'>('inventory');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [method, setMethod] = useState<InvoiceMethod>('cash');
  const [dateKey, setDateKey] = useState(() => getTodayKey());
  const [submitting, setSubmitting] = useState(false);
  const [pdfData, setPdfData] = useState<PdfReportData | null>(null);

  // Manual item entry fields
  const [manualName, setManualName] = useState('');
  const [manualUnit, setManualUnit] = useState('حبة');
  const [manualQty, setManualQty] = useState('1');
  const [manualCost, setManualCost] = useState('');
  const [manualSellPrice, setManualSellPrice] = useState('');
  const [saveManualToInventory, setSaveManualToInventory] = useState(false);

  const {
    currency,
    showCurrencySymbol,
    shopName,
    ownerName,
    companyPhone,
  } = state.settings;
  const currencyWord = getCurrencyWord(currency);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.products;
    return state.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [state.products, query]);

  const openPurchaseModal = () => {
    setDateKey(getTodayKey());
    setSheetOpen(true);
  };

  const addProduct = (prodId: string) => {
    const prod = state.products.find((p) => p.id === prodId);
    if (!prod) return;
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === prod.id);
      if (existing) {
        return prev.map((l) =>
          l.productId === prod.id ? { ...l, qty: l.qty + 1 } : l
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          unit: prod.unit,
          qty: 1,
          unitPrice: prod.sellPrice,
          unitCost: prod.costPrice,
        },
      ];
    });
  };

  const handleAddManualItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim();
    const cleanUnit = manualUnit.trim() || 'حبة';
    const qty = Math.max(1, Number(manualQty) || 0);
    const cost = Math.max(0, Number(manualCost) || 0);
    const sell = Math.max(0, Number(manualSellPrice) || cost);

    if (!cleanName) {
      showToast('اكتب اسم الصنف أولاً');
      return;
    }
    if (qty <= 0 || cost <= 0) {
      showToast('أدخل الكمية وسعر التكلفة');
      return;
    }

    let productId = `manual_${generateId('item')}`;
    if (saveManualToInventory) {
      const existingMatch = state.products.find(
        (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (existingMatch) {
        productId = existingMatch.id;
      } else {
        const created = await upsertProduct({
          name: cleanName,
          unit: cleanUnit,
          sku: '',
          costPrice: cost,
          sellPrice: sell,
          stock: 0,
          minStock: state.settings.lowStockThreshold || 10,
        });
        productId = created.id;
      }
    }

    setCart((prev) => {
      const existing = prev.find((l) => l.productId === productId);
      if (existing) {
        return prev.map((l) =>
          l.productId === productId
            ? { ...l, qty: l.qty + qty, unitCost: cost }
            : l
        );
      }
      return [
        ...prev,
        {
          productId,
          name: cleanName,
          unit: cleanUnit,
          qty,
          unitPrice: sell,
          unitCost: cost,
        },
      ];
    });

    setManualName('');
    setManualUnit('حبة');
    setManualQty('1');
    setManualCost('');
    setManualSellPrice('');
    setSaveManualToInventory(false);
    showToast(`تمت إضافة "${cleanName}" لفاتورة الشراء`);
  };

  const updateLine = (
    prodId: string,
    patch: Partial<{ qty: number; unitCost: number }>
  ) => {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.productId !== prodId) return l;
          const nextQty = patch.qty !== undefined ? patch.qty : l.qty;
          if (nextQty <= 0) return null;
          return {
            ...l,
            qty: nextQty,
            unitCost:
              patch.unitCost !== undefined
                ? Math.max(0, patch.unitCost)
                : l.unitCost,
          };
        })
        .filter((x): x is CartLine => x !== null)
    );
  };

  const cartTotal = cart.reduce((s, l) => s + l.qty * l.unitCost, 0);

  const handleCreatePurchase = async () => {
    if (cart.length === 0 || submitting) return;
    if (method === 'debt' && !supplierId) {
      showToast('اختر التاجر للشراء الآجل');
      return;
    }
    setSubmitting(true);
    try {
      const sup = state.suppliers.find((s) => s.id === supplierId);
      await createPurchase({
        lines: cart,
        method,
        supplierId: sup?.id || '',
        supplierName: sup?.name || 'تاجر عام',
        dateKey,
      });
      setCart([]);
      setSupplierId('');
      setMethod('cash');
      setDateKey(getTodayKey());
      setSheetOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const methods: InvoiceMethod[] = ['cash', 'bank', 'wallet', 'jawwal', 'debt'];

  const openPurchasesPdf = () => {
    setPdfData({
      title: 'كشف فواتير المشتريات',
      subtitle: `إجمالي الفواتير: ${state.purchases.length}`,
      fileName: 'كشف_المشتريات',
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: 'إجمالي المشتريات',
          value: `${formatMoney(metrics.totalPurchasesAllTime, 2)} ${currencyWord}`,
          tone: 'negative',
        },
        {
          label: 'عدد الفواتير',
          value: String(state.purchases.length),
          tone: 'neutral',
        },
      ],
      columns: [
        { key: 'date', label: 'التاريخ', isNumeric: true },
        { key: 'inv', label: 'رقم الفاتورة', isNumeric: true },
        { key: 'supplier', label: 'التاجر' },
        { key: 'items', label: 'الأصناف' },
        { key: 'method', label: 'الدفع' },
        { key: 'total', label: 'المبلغ', align: 'end', isNumeric: true },
      ],
      rows: state.purchases.map((p) => ({
        tone: p.method === 'debt' ? 'negative' : 'neutral',
        cells: {
          date: p.dateKey,
          inv: p.invoiceNumber,
          supplier: p.supplierName,
          items: p.itemsSummary,
          method: METHOD_LABELS[p.method],
          total: `${formatMoney(p.total, 2)} ${currencyWord}`,
        },
      })),
      footerNote: `${shopName} · كشف المشتريات`,
    });
  };

  return (
    <div className="space-y-3">
      {onBackHome && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-[#162a28] dark:text-[#d9c39e] bg-white dark:bg-[#171a21] px-3 py-1.5 rounded-xl border border-[#e5dfd3] dark:border-[#262b35]"
          >
            <ArrowRight className="w-4 h-4" />
            العودة للرئيسية
          </button>
          <span className="text-[13px] font-extrabold text-[#6c757d] dark:text-[#9ca3af]">
            فواتير المشتريات
          </span>
        </div>
      )}
      <section className="bg-[#162a28] dark:bg-[#132220] border border-[#2a4542] rounded-3xl p-5 text-white space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-[13px] text-[#d9c39e]/85 block">
              إجمالي المشتريات
            </span>
            <strong className="text-[26px] font-extrabold text-[#d9c39e] tabular-nums">
              {formatCompactMoney(
                metrics.totalPurchasesAllTime,
                currency,
                showCurrencySymbol
              )}
            </strong>
            <span className="text-[12px] text-white/70 block">
              {state.purchases.length} فاتورة شراء
            </span>
          </div>

          <button
            type="button"
            onClick={openPurchaseModal}
            className="px-4 py-2.5 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13.5px] flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            فاتورة شراء
          </button>
        </div>

        <button
          type="button"
          onClick={openPurchasesPdf}
          className="w-full py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-[#d9c39e]/35 text-[#f5f2eb] font-extrabold text-[13px] flex items-center justify-center gap-2 transition-colors"
        >
          <FileText className="w-4 h-4 text-[#d9c39e]" />
          كشف المشتريات · معاينة وتحميل PDF
        </button>
      </section>

      <div className="space-y-2.5">
        {state.purchases.length === 0 ? (
          <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-8 text-center text-[#6c757d] text-[14px]">
            لا توجد فواتير مشتريات مسجلة
          </div>
        ) : (
          state.purchases.map((p) => (
            <div
              key={p.id}
              className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-4 shadow-xs flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[15px] font-extrabold text-[#162a28] dark:text-white truncate">
                  {p.invoiceNumber} · {p.supplierName}
                </div>
                <div className="text-[12.5px] text-[#6c757d] dark:text-[#9ca3af] truncate">
                  {p.itemsSummary}
                </div>
                <div className="text-[11.5px] text-[#94a3b8] mt-0.5">
                  {p.dateKey} · {METHOD_LABELS[p.method]}
                </div>
              </div>
              <strong className="text-[16px] font-extrabold text-[#162a28] dark:text-white tabular-nums shrink-0">
                {formatMoney(p.total, 2, currency, showCurrencySymbol)}
              </strong>
            </div>
          ))
        )}
      </div>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تسجيل فاتورة مشتريات"
        >
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-lg rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="bg-[#162a28] border-b-[2px] border-[#d9c39e] text-white px-5 py-3.5 shrink-0 flex items-center justify-between">
              <h2 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                تسجيل فاتورة مشتريات
              </h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
              {/* Toggle: Inventory Items vs Manual Item Entry */}
              <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-[#171a21] p-1 rounded-2xl border border-[#e5dfd3] dark:border-[#262b35]">
                <button
                  type="button"
                  onClick={() => setEntryMode('inventory')}
                  className={`py-2 rounded-xl text-[13px] font-extrabold transition-colors ${
                    entryMode === 'inventory'
                      ? 'bg-[#162a28] text-[#d9c39e]'
                      : 'text-[#6c757d] dark:text-[#9ca3af]'
                  }`}
                >
                  اختيار من المخزن ({state.products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('manual')}
                  className={`py-2 rounded-xl text-[13px] font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
                    entryMode === 'manual'
                      ? 'bg-[#d9c39e] text-[#162a28]'
                      : 'text-[#6c757d] dark:text-[#9ca3af]'
                  }`}
                >
                  <PackagePlus className="w-4 h-4" />
                  كتابة صنف يدوياً
                </button>
              </div>

              {entryMode === 'inventory' ? (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#6c757d] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="ابحث عن صنف لتوريده للمخزن..."
                      className="w-full rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] pr-10 pl-4 py-2.5 text-[14px]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {filteredProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addProduct(p.id)}
                        className="bg-white dark:bg-[#171a21] rounded-2xl p-3 border border-[#e5dfd3] dark:border-[#262b35] text-start hover:border-[#d9c39e] active:scale-[0.98] transition-all"
                      >
                        <div className="text-[13.5px] font-extrabold text-[#162a28] dark:text-white leading-snug">
                          {p.name}
                        </div>
                        <div className="text-[11.5px] text-[#6c757d] dark:text-[#9ca3af]">
                          المخزن: {p.stock} {p.unit}
                        </div>
                        <div className="text-[12.5px] font-bold text-[#148358] tabular-nums mt-1">
                          التكلفة: {formatMoney(p.costPrice, 2)}
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <form
                  onSubmit={(e) => void handleAddManualItem(e)}
                  className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#d9c39e] space-y-3"
                >
                  <div>
                    <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                      اسم الصنف / البيان
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      placeholder="مثال: شاي علبة 5 كجم"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[14px] font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                        الوحدة
                      </label>
                      <input
                        type="text"
                        maxLength={30}
                        value={manualUnit}
                        onChange={(e) => setManualUnit(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[13px] font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                        الكمية
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        step="1"
                        value={manualQty}
                        onChange={(e) => setManualQty(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[13.5px] font-extrabold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                        سعر التكلفة
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        step="1"
                        placeholder="0"
                        value={manualCost}
                        onChange={(e) => setManualCost(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[13.5px] font-extrabold tabular-nums"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-2 rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 border border-[#e5dfd3] dark:border-[#2d333f] cursor-pointer">
                    <span className="text-[12.5px] font-bold text-[#162a28] dark:text-white">
                      حفظ الصنف الجديد في المخزن وتحديث رصيده
                    </span>
                    <input
                      type="checkbox"
                      checked={saveManualToInventory}
                      onChange={(e) => setSaveManualToInventory(e.target.checked)}
                      className="w-4 h-4 accent-[#162a28]"
                    />
                  </label>

                  {saveManualToInventory && (
                    <div>
                      <label className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                        سعر البيع المقترح (اختياري)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder={manualCost || '0'}
                        value={manualSellPrice}
                        onChange={(e) => setManualSellPrice(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[13.5px] font-extrabold tabular-nums"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13.5px] flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    إضافة الصنف إلى الفاتورة
                  </button>
                </form>
              )}

              <div className="bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] space-y-2">
                <h3 className="m-0 text-[14.5px] font-extrabold text-[#162a28] dark:text-white">
                  أصناف التوريد ({cart.length})
                </h3>
                {cart.length === 0 ? (
                  <p className="text-center text-[13px] text-[#6c757d] py-3 m-0">
                    اختر أصنافاً من المخزن أو اكتب صنفاً يدوياً لإضافته للفاتورة
                  </p>
                ) : (
                  <div className="divide-y divide-[#efeae0] dark:divide-[#262b35]">
                    {cart.map((line) => (
                      <div
                        key={line.productId}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-bold text-[#162a28] dark:text-white truncate">
                            {line.name}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11.5px] text-[#6c757d]">
                              التكلفة:
                            </span>
                            <input
                              type="number"
                              step="1"
                              min={0}
                              value={Math.round(line.unitCost)}
                              onChange={(e) =>
                                updateLine(line.productId, {
                                  unitCost: Number(e.target.value) || 0,
                                })
                              }
                              className="w-20 rounded-lg border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-2 py-0.5 text-[12px] font-bold tabular-nums"
                            />
                            <span className="text-[12px] font-extrabold text-[#162a28] dark:text-white tabular-nums">
                              = {formatMoney(line.qty * line.unitCost, 2)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.productId, { qty: line.qty - 1 })
                            }
                            className="w-7 h-7 rounded-lg bg-[#f5f2eb] dark:bg-[#20242c] flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={line.qty}
                            onChange={(e) =>
                              updateLine(line.productId, {
                                qty: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-11 text-center font-extrabold text-[13px] tabular-nums border border-[#e5dfd3] dark:border-[#2d333f] bg-white dark:bg-[#171a21] rounded-lg py-0.5"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.productId, { qty: line.qty + 1 })
                            }
                            className="w-7 h-7 rounded-lg bg-[#f5f2eb] dark:bg-[#20242c] flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.productId, { qty: 0 })
                            }
                            aria-label="حذف الصنف"
                            className="w-7 h-7 rounded-lg text-[#c43b3b] flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#171a21] border-t border-[#e5dfd3] dark:border-[#262b35] px-4 py-3 shrink-0 space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {methods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`flex-1 min-w-[55px] py-1.5 px-2 rounded-xl text-[12px] font-extrabold border ${
                      method === m
                        ? 'bg-[#162a28] text-[#d9c39e] border-[#d9c39e]'
                        : 'bg-[#f5f2eb] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#2d333f]'
                    }`}
                  >
                    {METHOD_LABELS[m]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  aria-label="اختيار التاجر"
                  className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-2.5 py-2 text-[13px] font-bold"
                >
                  <option value="">
                    {method === 'debt' ? 'اختر التاجر (مطلوب)' : 'تاجر عام'}
                  </option>
                  {state.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  aria-label="تاريخ الفاتورة"
                  className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-2.5 py-2 text-[13px] font-bold tabular-nums"
                />
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[13.5px] font-bold text-[#6c757d]">
                  إجمالي الشراء
                </span>
                <strong className="text-[19px] font-extrabold text-[#162a28] dark:text-white tabular-nums">
                  {formatMoney(cartTotal, 2, currency, showCurrencySymbol)}
                </strong>
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => void handleCreatePurchase()}
                className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15.5px] disabled:opacity-45"
              >
                {submitting ? 'جاري التسجيل...' : 'تأكيد فاتورة الشراء'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PdfPreviewModal data={pdfData} onClose={() => setPdfData(null)} />
    </div>
  );
};
