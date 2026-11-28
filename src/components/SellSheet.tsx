import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import { CartLine, InvoiceMethod } from '../types';
import { DEFAULT_DIAL_CODE, combinePhoneNumber } from '../utils/contacts';
import { METHOD_LABELS, formatMoney, getTodayKey } from '../utils/format';
import { ContactPhoneInput, ContactPickerIconButton } from './ContactPhoneInput';

interface SellSheetProps {
  open: boolean;
  onClose: () => void;
}

export const SellSheet: React.FC<SellSheetProps> = ({ open, onClose }) => {
  const { state, security, createSale, upsertCustomer, showToast } = useLedger();
  const receiversList =
    security.receivers.length > 0
      ? security.receivers
      : [{ id: 'rec_default', name: 'المالك', role: 'الصندوق الرئيسي' }];

  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<InvoiceMethod>('cash');
  const [customerId, setCustomerId] = useState('');
  const [receiverName, setReceiverName] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [dateKey, setDateKey] = useState(() => getTodayKey());
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustDial, setNewCustDial] = useState(DEFAULT_DIAL_CODE);
  const [newCustPhone, setNewCustPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { currency, showCurrencySymbol } = state.settings;

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.products;
    return state.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [state.products, query]);

  if (!open) return null;

  const addProductToCart = (prodId: string) => {
    const prod = state.products.find((p) => p.id === prodId);
    if (!prod) return;
    if (prod.stock <= 0) {
      showToast('الكمية غير متوفرة في المخزن');
      return;
    }

    setCart((prev) => {
      const existing = prev.find((l) => l.productId === prod.id);
      if (existing) {
        if (existing.qty >= prod.stock) {
          showToast(`الحد الأقصى المتوفر في المخزن ${prod.stock} ${prod.unit}`);
          return prev;
        }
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

  const updateLineQty = (prodId: string, delta: number) => {
    const prod = state.products.find((p) => p.id === prodId);
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.productId !== prodId) return l;
          const next = l.qty + delta;
          if (next <= 0) return null;
          if (prod && next > prod.stock) {
            showToast(`المتوفر في المخزن ${prod.stock} ${prod.unit}`);
            return l;
          }
          return { ...l, qty: next };
        })
        .filter((x): x is CartLine => x !== null)
    );
  };

  const updateLinePrice = (prodId: string, price: number) => {
    setCart((prev) =>
      prev.map((l) =>
        l.productId === prodId
          ? { ...l, unitPrice: Math.max(0, price) }
          : l
      )
    );
  };

  const total = cart.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const totalCost = cart.reduce((s, l) => s + l.qty * l.unitCost, 0);
  const estimatedProfit = total - totalCost;

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const created = await upsertCustomer({
      name: newCustName,
      phone: combinePhoneNumber(newCustDial, newCustPhone),
      note: '',
      debt: 0,
    });
    setCustomerId(created.id);
    setNewCustName('');
    setNewCustDial(DEFAULT_DIAL_CODE);
    setNewCustPhone('');
    setAddingCustomer(false);
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || submitting) return;
    if (method === 'debt' && !customerId) {
      showToast('اختر الزبون لإتمام البيع الآجل');
      return;
    }
    setSubmitting(true);
    try {
      const cust = state.customers.find((c) => c.id === customerId);
      await createSale({
        lines: cart,
        method,
        customerId: cust?.id || '',
        customerName: cust?.name || 'زبون عام',
        receiverName,
        dateKey,
      });
      setCart([]);
      setCustomerId('');
      setMethod('cash');
      setDateKey(getTodayKey());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const methods: InvoiceMethod[] = ['cash', 'bank', 'wallet', 'jawwal', 'debt'];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="فاتورة بيع"
    >
      <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-lg rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="bg-[#162a28] border-b-[2px] border-[#d9c39e] text-white px-5 py-3.5 shrink-0 flex items-center justify-between">
          <h2 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
            فاتورة بيع جديدة
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6c757d] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن صنف بالاسم أو الرمز..."
              className="w-full rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] pr-10 pl-4 py-2.5 text-[14px] font-medium"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProductToCart(p.id)}
                disabled={p.stock <= 0}
                className="bg-white dark:bg-[#171a21] rounded-2xl p-3 border border-[#e5dfd3] dark:border-[#262b35] text-start flex flex-col justify-between gap-1 hover:border-[#d9c39e] active:scale-[0.98] transition-all disabled:opacity-50"
              >
                <div>
                  <div className="text-[14px] font-extrabold text-[#162a28] dark:text-white leading-snug">
                    {p.name}
                  </div>
                  <div className="text-[12px] text-[#6c757d] dark:text-[#9ca3af]">
                    المتوفر: {p.stock} {p.unit}
                  </div>
                </div>
                <div className="text-[14px] font-extrabold text-[#9e7840] dark:text-[#d9c39e] tabular-nums pt-1">
                  {formatMoney(p.sellPrice, 2, currency, showCurrencySymbol)}
                </div>
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#171a21] rounded-3xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="m-0 text-[15px] font-extrabold text-[#162a28] dark:text-white">
                سلة الفاتورة ({cart.length})
              </h3>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-[12px] font-bold text-[#c43b3b]"
                >
                  إفراغ السلة
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="text-center text-[13.5px] text-[#6c757d] py-5 m-0">
                اضغط على أي صنف أعلاه لإضافته للفاتورة
              </p>
            ) : (
              <div className="divide-y divide-[#efeae0] dark:divide-[#262b35]">
                {cart.map((line) => (
                  <div
                    key={line.productId}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-bold text-[#162a28] dark:text-white truncate">
                        {line.name}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[12px] text-[#6c757d]">السعر:</span>
                        <input
                          type="number"
                          step="1"
                          min={0}
                          value={Math.round(line.unitPrice)}
                          onChange={(e) =>
                            updateLinePrice(
                              line.productId,
                              Number(e.target.value) || 0
                            )
                          }
                          className="w-20 rounded-lg border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-2 py-0.5 text-[12.5px] font-bold tabular-nums"
                        />
                        <span className="text-[12px] font-extrabold text-[#148358] tabular-nums">
                          = {formatMoney(line.qty * line.unitPrice, 2)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.productId, -1)}
                        className="w-8 h-8 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] flex items-center justify-center text-[#162a28] dark:text-white"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-7 text-center font-extrabold text-[14px] tabular-nums">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.productId, 1)}
                        className="w-8 h-8 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] flex items-center justify-center text-[#162a28] dark:text-white"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.productId, -line.qty)}
                        className="w-8 h-8 rounded-xl text-[#c43b3b] flex items-center justify-center"
                        aria-label="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Checkout Footer */}
      <div className="bg-white dark:bg-[#171a21] border-t border-[#e5dfd3] dark:border-[#262b35] px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] shrink-0">
        <div className="max-w-lg lg:max-w-4xl mx-auto space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`flex-1 min-w-[60px] py-2 px-2 rounded-xl text-[12.5px] font-extrabold border transition-colors ${
                  method === m
                    ? 'bg-[#162a28] text-[#d9c39e] border-[#d9c39e]'
                    : 'bg-[#f5f2eb] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#2d333f]'
                }`}
              >
                {METHOD_LABELS[m]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              aria-label="اختيار الزبون"
              className="flex-1 rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13.5px] font-bold text-[#162a28] dark:text-white"
            >
              <option value="">
                {method === 'debt' ? 'اختر الزبون (مطلوب للآجل)' : 'زبون عام'}
              </option>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.debt > 0 ? `(عليه ${formatMoney(c.debt, 2)})` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAddingCustomer((v) => !v)}
              className="px-3 py-2 rounded-xl bg-[#efe4d1] dark:bg-[#2a251c] border border-[#d9c39e] text-[#162a28] dark:text-[#e6d1ae] flex items-center gap-1 text-[12.5px] font-bold shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              زبون
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={receiverName}
              onChange={(e) => setReceiverName(e.target.value)}
              aria-label="المستلم"
              className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-1.5 text-[12.5px] font-bold text-[#162a28] dark:text-white"
            >
              {receiversList.map((r) => (
                <option key={r.id} value={r.name}>
                  المستلم: {r.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateKey}
              onChange={(e) => setDateKey(e.target.value)}
              aria-label="التاريخ"
              className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-1.5 text-[12.5px] font-bold text-[#162a28] dark:text-white tabular-nums"
            />
          </div>

          {addingCustomer && (
            <form
              onSubmit={handleQuickAddCustomer}
              className="space-y-2 bg-[#f9f7f2] dark:bg-[#20242c] p-3 rounded-xl border border-[#e5dfd3] dark:border-[#2d333f]"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  placeholder="اسم الزبون"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-[#e5dfd3] dark:border-[#2d333f] bg-white dark:bg-[#171a21] px-2.5 py-2 text-[13px] font-bold"
                />
                <ContactPickerIconButton
                  compact
                  onContactPicked={(c) => {
                    if (c.name) setNewCustName(c.name);
                    setNewCustDial(c.dialCode);
                    setNewCustPhone(c.localNumber);
                  }}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#162a28] text-[#d9c39e] text-[12.5px] font-extrabold shrink-0"
                >
                  حفظ
                </button>
              </div>
              <ContactPhoneInput
                compact
                dialCode={newCustDial}
                localNumber={newCustPhone}
                onDialCodeChange={setNewCustDial}
                onLocalNumberChange={setNewCustPhone}
                onContactPicked={(c) => {
                  if (c.name) setNewCustName(c.name);
                  setNewCustDial(c.dialCode);
                  setNewCustPhone(c.localNumber);
                }}
              />
            </form>
          )}

          <div className="flex items-center justify-between pt-1">
            <div>
              <div className="text-[12px] text-[#6c757d]">الإجمالي</div>
              <div className="text-[20px] font-extrabold text-[#162a28] dark:text-white tabular-nums">
                {formatMoney(total, 2, currency, showCurrencySymbol)}
              </div>
            </div>
            <div className="text-end">
              <div className="text-[12px] text-[#6c757d]">الربح التقديري</div>
              <div className="text-[15px] font-extrabold text-[#148358] tabular-nums">
                {formatMoney(estimatedProfit, 2, currency, showCurrencySymbol)}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || submitting}
            onClick={() => void handleCheckout()}
            className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15.5px] disabled:opacity-45 shadow-sm"
          >
            {submitting ? 'جاري الحفظ...' : 'إتمام البيع'}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
};
