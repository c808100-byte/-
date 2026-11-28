import React, { useState } from 'react';
import { FileText } from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import {
  METHOD_LABELS,
  PAYMENT_METHODS,
  formatCompactMoney,
  formatMoney,
  formatSlashDate,
  getCurrencyWord,
} from '../utils/format';
import { InventoryView } from './InventoryView';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

export const ReportsView: React.FC = () => {
  const { state, metrics } = useLedger();
  const [subTab, setSubTab] = useState<'financial' | 'inventory'>('financial');
  const [pdfData, setPdfData] = useState<PdfReportData | null>(null);

  const { currency, shopName, ownerName, companyPhone } = state.settings;
  const currencyWord = getCurrencyWord(currency);
  const totalExpensesAll = state.expenses.reduce((s, e) => s + e.amount, 0);

  const openFinancialPdf = () => {
    const rows: PdfReportData['rows'] = [
      {
        tone: metrics.estimatedNetProfit >= 0 ? 'positive' : 'negative',
        cells: {
          item: 'صافي الربح التقديري (اليوم)',
          details: 'الربح بعد خصم مصاريف اليوم',
          amount: `${formatMoney(metrics.estimatedNetProfit, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'neutral',
        cells: {
          item: 'مبيعات اليوم',
          details: `${metrics.todaySalesCount} عملية بيع`,
          amount: `${formatMoney(metrics.todaySalesTotal, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'positive',
        cells: {
          item: 'إجمالي المبيعات (الكل)',
          details: `${state.sales.length} فاتورة بيع`,
          amount: `${formatMoney(metrics.totalSalesAllTime, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'neutral',
        cells: {
          item: 'إجمالي المشتريات (الكل)',
          details: `${state.purchases.length} فاتورة شراء`,
          amount: `${formatMoney(metrics.totalPurchasesAllTime, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'accent',
        cells: {
          item: 'قيمة المخزن الحالي',
          details: `${state.products.length} صنف بسعر التكلفة`,
          amount: `${formatMoney(metrics.inventoryValue, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'negative',
        cells: {
          item: 'إجمالي المصاريف',
          details: `${state.expenses.length} مصروف (اليوم: ${formatMoney(metrics.todayExpensesTotal, 2)})`,
          amount: `${formatMoney(totalExpensesAll, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'positive',
        cells: {
          item: 'ديون الزبائن لك',
          details: `${state.customers.length} زبون`,
          amount: `${formatMoney(metrics.customerDebtsTotal, 2)} ${currencyWord}`,
        },
      },
      {
        tone: 'negative',
        cells: {
          item: 'ديون التجار عليك',
          details: `${state.suppliers.length} تاجر`,
          amount: `${formatMoney(metrics.supplierDebtsTotal, 2)} ${currencyWord}`,
        },
      },
      ...PAYMENT_METHODS.map((pm) => ({
        tone:
          metrics.methodBalances[pm.id] >= 0
            ? ('positive' as const)
            : ('negative' as const),
        cells: {
          item: `رصيد ${pm.label}`,
          details: 'الصافي بعد الافتتاحي والحركات',
          amount: `${formatMoney(metrics.methodBalances[pm.id], 2)} ${currencyWord}`,
        },
      })),
    ];

    setPdfData({
      title: 'التقرير المالي والأرصدة',
      subtitle: 'ملخص الأرباح والمبيعات والمشتريات والذمم وأرصدة الصناديق',
      fileName: 'التقرير_المالي_والارصدة',
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: 'صافي ربح اليوم',
          value: `${formatMoney(metrics.estimatedNetProfit, 2)} ${currencyWord}`,
          tone: metrics.estimatedNetProfit >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'ديون الزبائن لك',
          value: `${formatMoney(metrics.customerDebtsTotal, 2)} ${currencyWord}`,
          tone: 'positive',
        },
        {
          label: 'ديون التجار عليك',
          value: `${formatMoney(metrics.supplierDebtsTotal, 2)} ${currencyWord}`,
          tone: 'negative',
        },
        {
          label: 'قيمة المخزن',
          value: `${formatMoney(metrics.inventoryValue, 2)} ${currencyWord}`,
          tone: 'neutral',
        },
      ],
      columns: [
        { key: 'item', label: 'البند المالي' },
        { key: 'details', label: 'التفاصيل' },
        { key: 'amount', label: 'القيمة', align: 'end', isNumeric: true },
      ],
      rows,
      footerNote: `${shopName} · التقرير المالي الشامل`,
    });
  };

  const openSalesPdf = () => {
    const cashSalesTotal = state.sales
      .filter((s) => s.method !== 'debt')
      .reduce((sum, s) => sum + s.total, 0);
    const debtSalesTotal = state.sales
      .filter((s) => s.method === 'debt')
      .reduce((sum, s) => sum + s.total, 0);
    const totalProfitEst = state.sales.reduce(
      (sum, s) => sum + (s.total - (s.totalCost || 0)),
      0
    );

    setPdfData({
      title: 'تقرير المبيعات التفصيلي',
      subtitle: `جميع فواتير البيع (${state.sales.length} فاتورة)`,
      fileName: 'تقرير_المبيعات',
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: 'إجمالي المبيعات',
          value: `${formatMoney(metrics.totalSalesAllTime, 2)} ${currencyWord}`,
          tone: 'positive',
        },
        {
          label: 'مبيعات محصّلة',
          value: `${formatMoney(cashSalesTotal, 2)} ${currencyWord}`,
          tone: 'neutral',
        },
        {
          label: 'مبيعات آجل (دين)',
          value: `${formatMoney(debtSalesTotal, 2)} ${currencyWord}`,
          tone: 'negative',
        },
        {
          label: 'مجمل الربح التقديري',
          value: `${formatMoney(totalProfitEst, 2)} ${currencyWord}`,
          tone: totalProfitEst >= 0 ? 'positive' : 'negative',
        },
      ],
      columns: [
        { key: 'invoice', label: 'الفاتورة', isNumeric: true },
        { key: 'date', label: 'التاريخ', isNumeric: true },
        { key: 'customer', label: 'الزبون' },
        { key: 'items', label: 'الأصناف' },
        { key: 'method', label: 'الدفع' },
        { key: 'total', label: 'الإجمالي', align: 'end', isNumeric: true },
      ],
      rows: state.sales.map((s) => ({
        tone: s.method === 'debt' ? 'accent' : 'positive',
        cells: {
          invoice: s.invoiceNumber,
          date: s.dateKey,
          customer: s.customerName,
          items: s.itemsSummary || `${s.itemsCount} صنف`,
          method: METHOD_LABELS[s.method] || s.method,
          total: `${formatMoney(s.total, 2)} ${currencyWord}`,
        },
      })),
      footerNote: `${shopName} · تقرير المبيعات الشامل`,
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] p-1.5 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => setSubTab('financial')}
          className={`flex-1 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors ${
            subTab === 'financial'
              ? 'bg-[#162a28] text-[#d9c39e]'
              : 'text-[#6c757d] dark:text-[#9ca3af]'
          }`}
        >
          التقارير المالية والأرصدة
        </button>
        <button
          type="button"
          onClick={() => setSubTab('inventory')}
          className={`flex-1 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors ${
            subTab === 'inventory'
              ? 'bg-[#d9c39e] text-[#162a28]'
              : 'text-[#6c757d] dark:text-[#9ca3af]'
          }`}
        >
          الجرد والمخزون ({state.products.length})
        </button>
      </div>

      {subTab === 'inventory' ? (
        <InventoryView />
      ) : (
        <div className="space-y-3">
          <section className="bg-[#162a28] dark:bg-[#132220] border border-[#2a4542] rounded-3xl p-5 text-white space-y-3.5">
            <div className="grid grid-cols-2 gap-3 text-center">
              <div>
                <span className="text-[12.5px] text-[#d9c39e]/85 block">
                  صافي الربح التقديري (اليوم)
                </span>
                <strong className="text-[24px] font-extrabold text-[#d9c39e] tabular-nums block mt-1">
                  {formatMoney(metrics.estimatedNetProfit, 2)} {currencyWord}
                </strong>
              </div>
              <div>
                <span className="text-[12.5px] text-white/75 block">
                  مبيعات اليوم ({metrics.todaySalesCount})
                </span>
                <strong className="text-[24px] font-extrabold text-white tabular-nums block mt-1">
                  {formatMoney(metrics.todaySalesTotal, 2)} {currencyWord}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={openFinancialPdf}
                className="w-full py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-[#d9c39e]/35 text-[#f5f2eb] font-extrabold text-[13px] flex items-center justify-center gap-2 transition-colors"
              >
                <FileText className="w-4 h-4 text-[#d9c39e]" />
                تقرير الأرصدة والمالية PDF
              </button>
              <button
                type="button"
                onClick={openSalesPdf}
                className="w-full py-2.5 px-4 rounded-2xl bg-[#d9c39e] hover:bg-[#e3cfa9] text-[#162a28] font-extrabold text-[13px] flex items-center justify-center gap-2 transition-colors"
              >
                <FileText className="w-4 h-4 text-[#162a28]" />
                تقرير فواتير المبيعات PDF
              </button>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-2.5">
            <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-2xl p-4 shadow-xs">
              <span className="text-[12px] text-[#6c757d] dark:text-[#9ca3af] block">
                إجمالي المبيعات
              </span>
              <strong className="text-[19px] font-extrabold text-[#148358] tabular-nums block mt-1">
                {formatCompactMoney(metrics.totalSalesAllTime)} {currencyWord}
              </strong>
            </div>
            <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-2xl p-4 shadow-xs">
              <span className="text-[12px] text-[#6c757d] dark:text-[#9ca3af] block">
                إجمالي المشتريات
              </span>
              <strong className="text-[19px] font-extrabold text-[#162a28] dark:text-white tabular-nums block mt-1">
                {formatCompactMoney(metrics.totalPurchasesAllTime)} {currencyWord}
              </strong>
            </div>
            <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-2xl p-4 shadow-xs">
              <span className="text-[12px] text-[#6c757d] dark:text-[#9ca3af] block">
                قيمة المخزن
              </span>
              <strong className="text-[19px] font-extrabold text-[#2b5d8a] tabular-nums block mt-1">
                {formatCompactMoney(metrics.inventoryValue)} {currencyWord}
              </strong>
            </div>
            <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-2xl p-4 shadow-xs">
              <span className="text-[12px] text-[#6c757d] dark:text-[#9ca3af] block">
                إجمالي المصاريف
              </span>
              <strong className="text-[19px] font-extrabold text-[#c43b3b] tabular-nums block mt-1">
                {formatMoney(totalExpensesAll, 2)} {currencyWord}
              </strong>
            </div>
          </section>

          <section className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-4 shadow-xs space-y-3">
            <h3 className="m-0 text-[16px] font-extrabold text-[#162a28] dark:text-white">
              أرصدة طرق الدفع
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {PAYMENT_METHODS.map((pm) => (
                <div
                  key={pm.id}
                  className="rounded-2xl p-3.5 bg-[#f9f7f2] dark:bg-[#1d212a] border border-[#e5dfd3] dark:border-[#2a303c] text-center"
                >
                  <span
                    style={{ color: pm.bg }}
                    className="block text-[13px] font-extrabold"
                  >
                    {pm.label}
                  </span>
                  <strong className="block text-[18px] font-extrabold text-[#162a28] dark:text-white tabular-nums mt-0.5">
                    {formatMoney(metrics.methodBalances[pm.id], 2)}
                  </strong>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      <PdfPreviewModal data={pdfData} onClose={() => setPdfData(null)} />
    </div>
  );
};
