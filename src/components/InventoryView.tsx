import React, { useMemo, useState } from 'react';
import { ArrowRight, FileText, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import { Product } from '../types';
import {
  formatCompactMoney,
  formatMoney,
  formatSlashDate,
  getCurrencyWord,
} from '../utils/format';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

interface InventoryViewProps {
  onBackHome?: () => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({ onBackHome }) => {
  const { state, metrics, upsertProduct, deleteProduct } = useLedger();
  const [query, setQuery] = useState('');
  const [filterLow, setFilterLow] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('شوال');
  const [sku, setSku] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState('10');
  const [pdfData, setPdfData] = useState<PdfReportData | null>(null);

  const {
    currency,
    showCurrencySymbol,
    shopName,
    ownerName,
    companyPhone,
    lowStockThreshold,
  } = state.settings;
  const currencyWord = getCurrencyWord(currency);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.products.filter((p) => {
      if (
        filterLow &&
        p.stock > (p.minStock || state.settings.lowStockThreshold)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
      );
    });
  }, [state.products, query, filterLow, state.settings.lowStockThreshold]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setUnit('كرتونة');
    setSku('');
    setCostPrice('');
    setSellPrice('');
    setStock('0');
    setMinStock(String(state.settings.lowStockThreshold));
    setFormOpen(true);
  };

  const openEdit = (prod: Product) => {
    setEditing(prod);
    setName(prod.name);
    setUnit(prod.unit);
    setSku(prod.sku);
    setCostPrice(String(Math.round(prod.costPrice)));
    setSellPrice(String(Math.round(prod.sellPrice)));
    setStock(String(Math.round(prod.stock)));
    setMinStock(String(Math.round(prod.minStock)));
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await upsertProduct(
      {
        name,
        unit: unit || 'حبة',
        sku,
        costPrice: Number(costPrice) || 0,
        sellPrice: Number(sellPrice) || 0,
        stock: Number(stock) || 0,
        minStock: Number(minStock) || 0,
      },
      editing?.id
    );
    setFormOpen(false);
  };

  const openInventoryPdf = () => {
    const filteredValue = filtered.reduce(
      (sum, p) => sum + p.stock * p.costPrice,
      0
    );
    const lowCount = filtered.filter(
      (p) => p.stock <= (p.minStock || lowStockThreshold)
    ).length;

    setPdfData({
      title: filterLow ? 'كشف الأصناف القريبة من النفاد' : 'كشف الجرد والمخزون',
      subtitle: `عدد الأصناف: ${filtered.length}${query.trim() ? ` · البحث: ${query.trim()}` : ''}`,
      fileName: 'كشف_الجرد_والمخزون',
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: 'قيمة المخزن',
          value: `${formatMoney(filteredValue, 2)} ${currencyWord}`,
          tone: 'neutral',
        },
        {
          label: 'عدد الأصناف',
          value: String(filtered.length),
          tone: 'positive',
        },
        {
          label: 'أصناف منخفضة',
          value: String(lowCount),
          tone: lowCount > 0 ? 'negative' : 'positive',
        },
      ],
      columns: [
        { key: 'idx', label: '#', align: 'center', isNumeric: true },
        { key: 'name', label: 'الصنف' },
        { key: 'unit', label: 'الوحدة', align: 'center' },
        { key: 'cost', label: 'التكلفة', align: 'end', isNumeric: true },
        { key: 'sell', label: 'البيع', align: 'end', isNumeric: true },
        { key: 'stock', label: 'الكمية', align: 'center', isNumeric: true },
        { key: 'value', label: 'القيمة', align: 'end', isNumeric: true },
        { key: 'status', label: 'الحالة', align: 'center' },
      ],
      rows: filtered.map((p, i) => {
        const isLow = p.stock <= (p.minStock || lowStockThreshold);
        return {
          tone: isLow ? 'negative' : 'positive',
          cells: {
            idx: String(i + 1),
            name: p.sku ? `${p.name} (${p.sku})` : p.name,
            unit: p.unit,
            cost: formatMoney(p.costPrice, 2),
            sell: formatMoney(p.sellPrice, 2),
            stock: String(p.stock),
            value: `${formatMoney(p.stock * p.costPrice, 2)} ${currencyWord}`,
            status: isLow ? 'منخفض' : 'متوفر',
          },
        };
      }),
      footerNote: `${shopName} · كشف جرد المخزون`,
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
            الجرد والمخزون
          </span>
        </div>
      )}
      <section className="bg-[#162a28] dark:bg-[#132220] border border-[#2a4542] rounded-3xl p-5 text-white space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-[13px] text-[#d9c39e]/85 block">قيمة المخزن</span>
            <strong className="text-[26px] font-extrabold text-[#d9c39e] tabular-nums">
              {formatCompactMoney(
                metrics.inventoryValue,
                currency,
                showCurrencySymbol
              )}
            </strong>
            <span className="text-[12px] text-white/70 block">
              {state.products.length} صنف · {metrics.lowStockProducts.length} منخفض
            </span>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13.5px] flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            إضافة صنف
          </button>
        </div>

        <button
          type="button"
          onClick={openInventoryPdf}
          className="w-full py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-[#d9c39e]/35 text-[#f5f2eb] font-extrabold text-[13px] flex items-center justify-center gap-2 transition-colors"
        >
          <FileText className="w-4 h-4 text-[#d9c39e]" />
          كشف الجرد والمخزون ({filtered.length}) · معاينة وتحميل PDF
        </button>
      </section>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6c757d] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في الجرد..."
            className="w-full rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] pr-10 pl-4 py-2.5 text-[14px]"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterLow((v) => !v)}
          className={`px-3.5 py-2.5 rounded-2xl text-[13px] font-bold border shrink-0 ${
            filterLow
              ? 'bg-[#162a28] text-[#d9c39e] border-[#d9c39e]'
              : 'bg-white dark:bg-[#171a21] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#262b35]'
          }`}
        >
          منخفض ({metrics.lowStockProducts.length})
        </button>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-8 text-center text-[#6c757d] text-[14px]">
            لا توجد أصناف مطابقة
          </div>
        ) : (
          filtered.map((p) => {
            const isLow =
              p.stock <= (p.minStock || state.settings.lowStockThreshold);
            const totalVal = p.stock * p.costPrice;
            return (
              <div
                key={p.id}
                className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-4 shadow-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="m-0 text-[15.5px] font-extrabold text-[#162a28] dark:text-white truncate">
                      {p.name}
                    </h3>
                    <div className="text-[12.5px] text-[#6c757d] dark:text-[#9ca3af]">
                      التكلفة: {formatMoney(p.costPrice, 2)} · البيع:{' '}
                      {formatMoney(p.sellPrice, 2)} · {p.unit}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <span
                      className={`text-[15px] font-extrabold tabular-nums block ${
                        isLow ? 'text-[#c43b3b]' : 'text-[#148358]'
                      }`}
                    >
                      {p.stock} {p.unit}
                    </span>
                    <span className="text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] tabular-nums">
                      القيمة: {formatCompactMoney(totalVal)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#efeae0] dark:border-[#262b35]">
                  <span className="text-[12px] text-[#94a3b8]">
                    {p.sku ? `رمز: ${p.sku}` : 'بدون رمز'} · حد التنبيه:{' '}
                    {p.minStock}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="px-3 py-1.5 rounded-xl bg-[#efe4d1] dark:bg-[#2a251c] text-[#162a28] dark:text-[#e6d1ae] text-[12px] font-bold flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteProduct(p.id)}
                      aria-label="حذف الصنف"
                      className="p-1.5 rounded-xl bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                {editing ? 'تعديل صنف' : 'إضافة صنف جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  اسم الصنف
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    الوحدة (شوال / كرتونة)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    الرمز / SKU
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    سعر التكلفة
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="1"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px] font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    سعر البيع
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="1"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px] font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    الكمية الحالية
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="1"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px] font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    حد التنبيه
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px] font-bold tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15px]"
              >
                حفظ الصنف
              </button>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal data={pdfData} onClose={() => setPdfData(null)} />
    </div>
  );
};
