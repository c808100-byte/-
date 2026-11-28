import React, { useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import { PaymentMethod } from '../types';
import {
  EXPENSE_CATEGORIES,
  METHOD_LABELS,
  PAYMENT_METHODS,
  formatMoney,
  formatSlashDate,
  getCurrencyWord,
  getTodayKey,
} from '../utils/format';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

export const ExpensesView: React.FC = () => {
  const { state, security, metrics, addExpense, deleteExpense } = useLedger();
  const receiversList =
    security.receivers.length > 0
      ? security.receivers
      : [{ id: 'rec_default', name: 'المالك', role: 'الصندوق الرئيسي' }];

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [receiverName, setReceiverName] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [dateKey, setDateKey] = useState(() => getTodayKey());
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const [filterReceiver, setFilterReceiver] = useState<string>('all');
  const [pdfData, setPdfData] = useState<PdfReportData | null>(null);

  const {
    currency,
    showCurrencySymbol,
    shopName,
    ownerName,
    companyPhone,
  } = state.settings;
  const currencyWord = getCurrencyWord(currency);

  const filteredExpenses = useMemo(() => {
    if (filterReceiver === 'all') return state.expenses;
    return state.expenses.filter((e) => e.receiverName === filterReceiver);
  }, [state.expenses, filterReceiver]);

  const totalFilteredExpenses = filteredExpenses.reduce(
    (s, e) => s + e.amount,
    0
  );

  const openForm = () => {
    setReceiverName(receiversList[0]?.name || 'المالك');
    setDateKey(getTodayKey());
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !num || num <= 0) return;
    await addExpense({
      title,
      category,
      receiverName,
      method,
      amount: num,
      note,
      dateKey,
    });
    setTitle('');
    setAmount('');
    setNote('');
    setFormOpen(false);
  };

  const openExpensesPdf = () => {
    const scopeLabel =
      filterReceiver === 'all' ? 'جميع المستلمين' : `المستلم: ${filterReceiver}`;
    setPdfData({
      title: 'كشف المصاريف',
      subtitle: `${scopeLabel} · عدد المصاريف: ${filteredExpenses.length}`,
      fileName:
        filterReceiver === 'all'
          ? 'كشف_المصاريف'
          : `كشف_مصاريف_${filterReceiver}`,
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: 'مصاريف اليوم',
          value: `${formatMoney(metrics.todayExpensesTotal, 2)} ${currencyWord}`,
          tone: 'negative',
        },
        {
          label: 'إجمالي الكشف',
          value: `${formatMoney(totalFilteredExpenses, 2)} ${currencyWord}`,
          tone: 'negative',
        },
        {
          label: 'عدد السجلات',
          value: String(filteredExpenses.length),
          tone: 'neutral',
        },
      ],
      columns: [
        { key: 'date', label: 'التاريخ', isNumeric: true },
        { key: 'title', label: 'البيان' },
        { key: 'category', label: 'التصنيف' },
        { key: 'receiver', label: 'المستلم' },
        { key: 'method', label: 'طريقة الدفع' },
        { key: 'amount', label: 'المبلغ', align: 'end', isNumeric: true },
      ],
      rows: filteredExpenses.map((exp) => ({
        tone: 'negative',
        cells: {
          date: exp.dateKey,
          title: exp.note ? `${exp.title} (${exp.note})` : exp.title,
          category: exp.category,
          receiver: exp.receiverName || '-',
          method: METHOD_LABELS[exp.method],
          amount: `${formatMoney(exp.amount, 2)} ${currencyWord}`,
        },
      })),
      footerNote: `${shopName} · كشف المصاريف`,
    });
  };

  return (
    <div className="space-y-3">
      <section className="bg-[#162a28] dark:bg-[#132220] border border-[#2a4542] rounded-3xl p-5 text-white space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-[13px] text-[#d9c39e]/85 block">مصاريف اليوم</span>
            <strong className="text-[26px] font-extrabold text-[#d9c39e] tabular-nums block">
              {formatMoney(metrics.todayExpensesTotal, 2, currency, showCurrencySymbol)}
            </strong>
            <span className="text-[12px] text-white/70 block">
              إجمالي المصاريف: {formatMoney(totalFilteredExpenses, 2, currency, showCurrencySymbol)}
            </span>
          </div>

          <button
            type="button"
            onClick={openForm}
            className="px-4 py-2.5 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13.5px] flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            إضافة مصروف
          </button>
        </div>

        <button
          type="button"
          onClick={openExpensesPdf}
          className="w-full py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-[#d9c39e]/35 text-[#f5f2eb] font-extrabold text-[13px] flex items-center justify-center gap-2 transition-colors"
        >
          <FileText className="w-4 h-4 text-[#d9c39e]" />
          كشف المصاريف · معاينة وتحميل PDF
        </button>
      </section>

      {/* Filter by Receiver */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setFilterReceiver('all')}
          className={`px-3.5 py-1.5 rounded-xl text-[12px] font-extrabold border whitespace-nowrap ${
            filterReceiver === 'all'
              ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
              : 'bg-white dark:bg-[#171a21] text-[#52605d] dark:text-[#9ca3af] border-[#e5dfd3] dark:border-[#262b35]'
          }`}
        >
          كل المستلمين ({state.expenses.length})
        </button>
        {receiversList.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setFilterReceiver(r.name)}
            className={`px-3.5 py-1.5 rounded-xl text-[12px] font-extrabold border whitespace-nowrap ${
              filterReceiver === r.name
                ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                : 'bg-white dark:bg-[#171a21] text-[#52605d] dark:text-[#9ca3af] border-[#e5dfd3] dark:border-[#262b35]'
            }`}
          >
            {r.name}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {filteredExpenses.length === 0 ? (
          <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-8 text-center text-[#6c757d] text-[14px]">
            لا توجد مصاريف مسجلة
          </div>
        ) : (
          filteredExpenses.map((exp) => (
            <div
              key={exp.id}
              className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-4 shadow-xs flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[15px] font-extrabold text-[#162a28] dark:text-white truncate">
                  {exp.title}
                </div>
                <div className="text-[12.5px] text-[#6c757d] dark:text-[#9ca3af]">
                  {exp.category} · {METHOD_LABELS[exp.method]} · {exp.dateKey}
                </div>
                {exp.receiverName && (
                  <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-lg bg-[#efe4d1] dark:bg-[#2a251c] text-[#8a6830] dark:text-[#d9c39e] text-[11px] font-extrabold">
                    <UserCheck className="w-3 h-3" />
                    المستلم: {exp.receiverName}
                  </div>
                )}
                {exp.note && (
                  <div className="text-[12px] text-[#94a3b8] truncate mt-0.5">
                    {exp.note}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <strong className="text-[16px] font-extrabold text-[#c43b3b] tabular-nums">
                  {formatMoney(exp.amount, 2, currency, showCurrencySymbol)}
                </strong>
                <button
                  type="button"
                  onClick={() => void deleteExpense(exp.id)}
                  aria-label="حذف المصروف"
                  className="p-2 rounded-xl bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                تسجيل مصروف جديد
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  بيان المصروف
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="مثال: أجرة نقل بضاعة"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    التصنيف
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[13.5px] font-bold"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    المبلغ
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-extrabold tabular-nums"
                  />
                </div>
              </div>

              {/* المستلم والتاريخ */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    المستلم (من قام بالصرف/الاستلام)
                  </label>
                  <select
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    aria-label="المستلم"
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[13.5px] font-bold"
                  >
                    {receiversList.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    aria-label="التاريخ"
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[13px] font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1.5">
                  مصدر الدفع
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setMethod(pm.id)}
                      className={`py-2 rounded-xl text-[13px] font-extrabold border ${
                        method === pm.id
                          ? 'bg-[#162a28] text-[#d9c39e] border-[#d9c39e]'
                          : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  ملاحظة (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15px]"
              >
                حفظ المصروف
              </button>
            </form>
          </div>
        </div>
      )}

      <PdfPreviewModal data={pdfData} onClose={() => setPdfData(null)} />
    </div>
  );
};
