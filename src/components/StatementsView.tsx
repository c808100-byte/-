import React, { useMemo, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import {
  METHOD_LABELS,
  formatMoney,
  formatSlashDate,
  getCurrencyWord,
} from '../utils/format';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

export const StatementsView: React.FC = () => {
  const { state, security } = useLedger();
  const [filterType, setFilterType] = useState<
    'all' | 'sales' | 'purchases' | 'payments' | 'expenses'
  >('all');
  const [filterReceiver, setFilterReceiver] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [pdfData, setPdfData] = useState<PdfReportData | null>(null);

  const receiversList =
    security.receivers.length > 0
      ? security.receivers
      : [{ id: 'rec_default', name: 'المالك', role: 'الصندوق الرئيسي' }];

  const { currency, shopName, ownerName, companyPhone } = state.settings;
  const currencyWord = getCurrencyWord(currency);

  const entries = useMemo(() => {
    const list: Array<{
      id: string;
      kind: 'sales' | 'purchases' | 'payments' | 'expenses';
      badge: string;
      title: string;
      sub: string;
      receiverName: string;
      methodLabel: string;
      dateKey: string;
      amount: number;
      isCredit: boolean;
      ts: number;
    }> = [
      ...state.sales.map((s) => ({
        id: s.id,
        kind: 'sales' as const,
        badge: `بيع ${s.invoiceNumber}`,
        title: s.customerName,
        sub: `${s.itemsSummary} · ${METHOD_LABELS[s.method]}${s.receiverName ? ` · المستلم: ${s.receiverName}` : ''}`,
        receiverName: s.receiverName || '',
        methodLabel: METHOD_LABELS[s.method],
        dateKey: s.dateKey,
        amount: s.total,
        isCredit: true,
        ts: s.createdAtMs,
      })),
      ...state.purchases.map((p) => ({
        id: p.id,
        kind: 'purchases' as const,
        badge: `شراء ${p.invoiceNumber}`,
        title: p.supplierName,
        sub: `${p.itemsSummary} · ${METHOD_LABELS[p.method]}`,
        receiverName: '',
        methodLabel: METHOD_LABELS[p.method],
        dateKey: p.dateKey,
        amount: p.total,
        isCredit: false,
        ts: p.createdAtMs,
      })),
      ...state.payments.map((p) => ({
        id: p.id,
        kind: 'payments' as const,
        badge: p.partyType === 'customer' ? 'دفعة زبون' : 'سداد تاجر',
        title: p.partyName,
        sub: `${METHOD_LABELS[p.method]}${p.receiverName ? ` · المستلم: ${p.receiverName}` : ''}${p.note ? ` · ${p.note}` : ''}`,
        receiverName: p.receiverName || '',
        methodLabel: METHOD_LABELS[p.method],
        dateKey: p.dateKey,
        amount: p.amount,
        isCredit: p.partyType === 'customer',
        ts: p.createdAtMs,
      })),
      ...state.expenses.map((e) => ({
        id: e.id,
        kind: 'expenses' as const,
        badge: `مصروف (${e.category})`,
        title: e.title,
        sub: `${METHOD_LABELS[e.method]}${e.receiverName ? ` · المستلم: ${e.receiverName}` : ''}${e.note ? ` · ${e.note}` : ''}`,
        receiverName: e.receiverName || '',
        methodLabel: METHOD_LABELS[e.method],
        dateKey: e.dateKey,
        amount: e.amount,
        isCredit: false,
        ts: e.createdAtMs,
      })),
    ];

    const q = query.trim().toLowerCase();
    return list
      .filter((item) => (filterType === 'all' ? true : item.kind === filterType))
      .filter((item) =>
        filterReceiver === 'all' ? true : item.receiverName === filterReceiver
      )
      .filter((item) =>
        !q
          ? true
          : item.title.toLowerCase().includes(q) ||
            item.sub.toLowerCase().includes(q) ||
            item.badge.toLowerCase().includes(q)
      )
      .sort((a, b) => b.ts - a.ts);
  }, [
    state.sales,
    state.purchases,
    state.payments,
    state.expenses,
    filterType,
    filterReceiver,
    query,
  ]);

  const openStatementsPdf = () => {
    const totalIn = entries
      .filter((e) => e.isCredit)
      .reduce((s, e) => s + e.amount, 0);
    const totalOut = entries
      .filter((e) => !e.isCredit)
      .reduce((s, e) => s + e.amount, 0);

    const typeNames: Record<typeof filterType, string> = {
      all: 'كشف الحركات الشامل',
      sales: 'كشف المبيعات',
      purchases: 'كشف المشتريات',
      payments: 'كشف الدفعات',
      expenses: 'كشف المصاريف',
    };

    setPdfData({
      title: typeNames[filterType],
      subtitle: `${filterReceiver === 'all' ? 'كل المستلمين والمشرفين' : `المستلم/المشرف: ${filterReceiver}`} · عدد الحركات: ${entries.length}`,
      fileName: typeNames[filterType].replace(/\s+/g, '_'),
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: 'الوارد (مبيعات وتحصيل)',
          value: `${formatMoney(totalIn, 2)} ${currencyWord}`,
          tone: 'positive',
        },
        {
          label: 'الصادر (مشتريات ومصاريف)',
          value: `${formatMoney(totalOut, 2)} ${currencyWord}`,
          tone: 'negative',
        },
        {
          label: 'عدد الحركات',
          value: String(entries.length),
          tone: 'neutral',
        },
      ],
      columns: [
        { key: 'date', label: 'التاريخ', isNumeric: true },
        { key: 'badge', label: 'النوع' },
        { key: 'title', label: 'الطرف / البيان' },
        { key: 'receiver', label: 'المستلم' },
        { key: 'method', label: 'الدفع' },
        { key: 'amount', label: 'المبلغ', align: 'end', isNumeric: true },
      ],
      rows: entries.map((e) => ({
        tone: e.isCredit ? 'positive' : 'negative',
        cells: {
          date: e.dateKey,
          badge: e.badge,
          title: e.title,
          receiver: e.receiverName || '-',
          method: e.methodLabel,
          amount: `${e.isCredit ? '+' : '-'}${formatMoney(e.amount, 2)} ${currencyWord}`,
        },
      })),
      footerNote: `${shopName} · ${typeNames[filterType]}`,
    });
  };

  return (
    <div className="space-y-3">
      <section className="bg-[#162a28] dark:bg-[#132220] border border-[#2a4542] rounded-3xl p-5 text-white flex items-center justify-between gap-3">
        <div>
          <span className="text-[12.5px] text-[#d9c39e]/85 block">
            الكشوفات والحركات
          </span>
          <h2 className="m-0 text-[20px] font-extrabold text-white">
            سجل الفواتير والدفعات والمصاريف
          </h2>
          <span className="text-[12px] text-white/70 block mt-0.5">
            إجمالي السجلات: {entries.length}
          </span>
        </div>

        <button
          type="button"
          onClick={openStatementsPdf}
          className="px-3.5 py-2.5 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13px] flex items-center gap-1.5 shrink-0 no-print"
        >
          <FileText className="w-4 h-4" />
          معاينة وتحميل PDF
        </button>
      </section>

      <div className="flex gap-1 overflow-x-auto bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] p-1.5 rounded-2xl shadow-xs no-print">
        {(
          [
            { id: 'all', label: 'الكل' },
            { id: 'sales', label: 'المبيعات' },
            { id: 'purchases', label: 'المشتريات' },
            { id: 'payments', label: 'الدفعات' },
            { id: 'expenses', label: 'المصاريف' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterType(tab.id)}
            className={`flex-1 min-w-[64px] py-2 px-2 rounded-xl text-[12px] font-extrabold whitespace-nowrap transition-colors ${
              filterType === tab.id
                ? 'bg-[#162a28] text-[#d9c39e]'
                : 'text-[#6c757d] dark:text-[#9ca3af]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Receiver / Supervisor filter + Search */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 no-print">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[#6c757d] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم الزبون أو التاجر أو رقم الفاتورة..."
            className="w-full rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] pr-10 pl-4 py-2.5 text-[14px]"
          />
        </div>
        <select
          value={filterReceiver}
          onChange={(e) => setFilterReceiver(e.target.value)}
          aria-label="تصفية حسب المستلم أو المشرف"
          className="rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[13px] font-extrabold text-[#162a28] dark:text-white"
        >
          <option value="all">كل المستلمين والمشرفين</option>
          {receiversList.map((r) => (
            <option key={r.id} value={r.name}>
              المستلم: {r.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2.5">
        {entries.length === 0 ? (
          <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-8 text-center text-[#6c757d] text-[14px]">
            <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
            لا توجد حركات مطابقة
          </div>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-4 shadow-xs flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[14.5px] font-extrabold text-[#162a28] dark:text-white truncate">
                  {entry.badge} · {entry.title}
                </div>
                <div className="text-[12px] text-[#6c757d] dark:text-[#9ca3af] truncate">
                  {entry.sub}
                </div>
                <div className="text-[11px] text-[#94a3b8] mt-0.5">
                  {entry.dateKey}
                </div>
              </div>
              <div className="text-end shrink-0">
                <strong
                  className={`text-[15px] font-extrabold tabular-nums block ${
                    entry.isCredit
                      ? 'text-[#148358]'
                      : 'text-[#c43b3b]'
                  }`}
                >
                  {formatMoney(entry.amount, 2)} {currencyWord}
                </strong>
              </div>
            </div>
          ))
        )}
      </div>

      <PdfPreviewModal data={pdfData} onClose={() => setPdfData(null)} />
    </div>
  );
};
