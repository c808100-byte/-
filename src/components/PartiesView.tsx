import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  ChevronLeft,
  FilePlus2,
  FileText,
  MessageCircle,
  Minus,
  Pencil,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import {
  CartLine,
  Customer,
  InvoiceMethod,
  PaymentMethod,
  Supplier,
} from '../types';
import {
  DEFAULT_DIAL_CODE,
  buildReminderWhatsAppUrl,
  buildStatementWhatsAppUrl,
  combinePhoneNumber,
  splitPhoneNumber,
} from '../utils/contacts';
import {
  METHOD_LABELS,
  PAYMENT_METHODS,
  formatMoney,
  formatSlashDate,
  getCurrencyWord,
  getTodayKey,
} from '../utils/format';
import { ContactPhoneInput, ContactPickerIconButton } from './ContactPhoneInput';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

function addDaysToDateKey(baseKey: string, days: number): string {
  const [y, m, d] = baseKey.split('-').map(Number);
  return getTodayKey(new Date(y, (m || 1) - 1, (d || 1) + days));
}

interface PartiesViewProps {
  mode: 'customers' | 'suppliers';
}

export const PartiesView: React.FC<PartiesViewProps> = ({ mode }) => {
  const {
    state,
    security,
    upsertCustomer,
    deleteCustomer,
    upsertSupplier,
    deleteSupplier,
    recordPayment,
    updatePayment,
    deletePayment,
    recordQuickSale,
    createSale,
    updateSale,
    deleteSale,
    createPurchase,
    updatePurchase,
    deletePurchase,
    upsertReminder,
    markReminderDone,
    deleteReminder,
    showToast,
  } = useLedger();

  const receiversList =
    security.receivers.length > 0
      ? security.receivers
      : [{ id: 'rec_default', name: 'المالك', role: 'الصندوق الرئيسي' }];

  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | Supplier | null>(null);
  const [name, setName] = useState('');
  const [dialCode, setDialCode] = useState(DEFAULT_DIAL_CODE);
  const [localPhone, setLocalPhone] = useState('');
  const [debt, setDebt] = useState('0');
  const [note, setNote] = useState('');

  // Standalone quick payment modal (from card icon)
  const [payTarget, setPayTarget] = useState<Customer | Supplier | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payReceiver, setPayReceiver] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [payDate, setPayDate] = useState(() => getTodayKey());
  const [payNote, setPayNote] = useState('');

  // Live selected party ID for internal detail/statement sheet
  const [statementPartyId, setStatementPartyId] = useState<string | null>(null);
  const [innerPanel, setInnerPanel] = useState<
    'none' | 'invoice' | 'payment' | 'reminder'
  >('none');

  // Inner invoice form states
  const [invType, setInvType] = useState<'quick' | 'items'>('quick');
  const [invAmount, setInvAmount] = useState('');
  const [invNote, setInvNote] = useState('');
  const [invMethod, setInvMethod] = useState<InvoiceMethod>('debt');
  const [invReceiver, setInvReceiver] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [invDate, setInvDate] = useState(() => getTodayKey());
  const [invCart, setInvCart] = useState<CartLine[]>([]);
  const [invProdQuery, setInvProdQuery] = useState('');
  const [innerBusy, setInnerBusy] = useState(false);

  // Inner payment form states
  const [inPayAmount, setInPayAmount] = useState('');
  const [inPayMethod, setInPayMethod] = useState<PaymentMethod>('cash');
  const [inPayReceiver, setInPayReceiver] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [inPayDate, setInPayDate] = useState(() => getTodayKey());
  const [inPayNote, setInPayNote] = useState('');

  // Inner reminder form states
  const [inRemDueDate, setInRemDueDate] = useState(() =>
    addDaysToDateKey(getTodayKey(), 3)
  );
  const [inRemDueTime, setInRemDueTime] = useState('10:00');
  const [inRemAmount, setInRemAmount] = useState('');
  const [inRemNote, setInRemNote] = useState('');

  // PDF Preview state
  const [pdfData, setPdfData] = useState<PdfReportData | null>(null);

  // Edit / Delete movement entry inside سجل الحركات
  const [editingEntry, setEditingEntry] = useState<{
    id: string;
    entryType: 'sale' | 'purchase' | 'payment';
    title: string;
    amount: string;
    method: InvoiceMethod;
    dateKey: string;
    receiverName: string;
    noteOrSummary: string;
  } | null>(null);
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [entryBusy, setEntryBusy] = useState(false);

  const isCustomer = mode === 'customers';
  const items = isCustomer ? state.customers : state.suppliers;
  const {
    currency,
    showCurrencySymbol,
    shopName,
    ownerName,
    companyPhone,
  } = state.settings;
  const currencyWord = getCurrencyWord(currency);

  const statementTarget = useMemo(
    () => items.find((p) => p.id === statementPartyId) || null,
    [items, statementPartyId]
  );

  const totalDebt = items.reduce((s, p) => s + Math.max(0, p.debt), 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q)
    );
  }, [items, query]);

  const filteredProducts = useMemo(() => {
    const q = invProdQuery.trim().toLowerCase();
    if (!q) return state.products;
    return state.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [state.products, invProdQuery]);

  const openPartyDetail = (party: Customer | Supplier) => {
    setStatementPartyId(party.id);
    setInnerPanel('none');
    setInvType('quick');
    setInvAmount('');
    setInvNote('');
    setInvMethod('debt');
    setInvReceiver(receiversList[0]?.name || 'المالك');
    setInvDate(getTodayKey());
    setInvCart([]);
    setInvProdQuery('');
    setInPayAmount(party.debt > 0 ? String(party.debt) : '');
    setInPayMethod('cash');
    setInPayReceiver(receiversList[0]?.name || 'المالك');
    setInPayDate(getTodayKey());
    setInPayNote('');
    setInRemDueDate(addDaysToDateKey(getTodayKey(), 3));
    setInRemDueTime('10:00');
    setInRemAmount(party.debt > 0 ? String(party.debt) : '');
    setInRemNote('');
    setEditingEntry(null);
    setConfirmDeleteEntryId(null);
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDialCode(DEFAULT_DIAL_CODE);
    setLocalPhone('');
    setDebt('0');
    setNote('');
    setFormOpen(true);
  };

  const openEdit = (party: Customer | Supplier) => {
    setEditing(party);
    setName(party.name);
    const split = splitPhoneNumber(party.phone);
    setDialCode(split.dialCode);
    setLocalPhone(split.localNumber);
    setDebt(String(party.debt));
    setNote(party.note);
    setFormOpen(true);
  };

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const payload = {
      name,
      phone: combinePhoneNumber(dialCode, localPhone),
      note,
      debt: editing ? undefined : Number(debt) || 0,
    };
    if (isCustomer) {
      await upsertCustomer(payload, editing?.id);
    } else {
      await upsertSupplier(payload, editing?.id);
    }
    setFormOpen(false);
  };

  const openPayment = (party: Customer | Supplier) => {
    setPayTarget(party);
    setPayAmount(party.debt > 0 ? String(party.debt) : '');
    setPayMethod('cash');
    setPayReceiver(receiversList[0]?.name || 'المالك');
    setPayDate(getTodayKey());
    setPayNote('');
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;
    await recordPayment({
      partyType: isCustomer ? 'customer' : 'supplier',
      partyId: payTarget.id,
      partyName: payTarget.name,
      method: payMethod,
      amount: amt,
      note: payNote,
      receiverName: payReceiver,
      dateKey: payDate,
    });
    setPayTarget(null);
  };

  const addProductToInnerCart = (prodId: string) => {
    const prod = state.products.find((p) => p.id === prodId);
    if (!prod) return;
    if (isCustomer && prod.stock <= 0) {
      showToast('الكمية غير متوفرة في المخزن');
      return;
    }
    setInvCart((prev) => {
      const existing = prev.find((l) => l.productId === prod.id);
      if (existing) {
        if (isCustomer && existing.qty >= prod.stock) {
          showToast(`المتوفر في المخزن ${prod.stock} ${prod.unit}`);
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

  const updateInnerCartQty = (prodId: string, delta: number) => {
    const prod = state.products.find((p) => p.id === prodId);
    setInvCart((prev) =>
      prev
        .map((l) => {
          if (l.productId !== prodId) return l;
          const next = l.qty + delta;
          if (next <= 0) return null;
          if (isCustomer && prod && next > prod.stock) {
            showToast(`المتوفر في المخزن ${prod.stock} ${prod.unit}`);
            return l;
          }
          return { ...l, qty: next };
        })
        .filter((x): x is CartLine => x !== null)
    );
  };

  const innerCartTotal = invCart.reduce(
    (s, l) => s + l.qty * (isCustomer ? l.unitPrice : l.unitCost),
    0
  );

  const handleInnerInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statementTarget || innerBusy) return;
    setInnerBusy(true);
    try {
      if (isCustomer) {
        if (invType === 'quick') {
          const amt = Number(invAmount);
          if (!amt || amt <= 0) {
            showToast('أدخل مبلغ الفاتورة');
            return;
          }
          await recordQuickSale({
            customerId: statementTarget.id,
            customerName: statementTarget.name,
            amount: amt,
            method: invMethod,
            receiverName: invReceiver,
            dateKey: invDate,
            note: invNote.trim() || 'فاتورة من ملف الزبون',
          });
          setInvAmount('');
          setInvNote('');
        } else {
          if (invCart.length === 0) {
            showToast('أضف صنفاً واحداً على الأقل');
            return;
          }
          await createSale({
            lines: invCart,
            method: invMethod,
            customerId: statementTarget.id,
            customerName: statementTarget.name,
            receiverName: invReceiver,
            dateKey: invDate,
          });
          setInvCart([]);
        }
      } else {
        if (invType === 'quick') {
          const amt = Number(invAmount);
          if (!amt || amt <= 0) {
            showToast('أدخل مبلغ فاتورة الشراء');
            return;
          }
          const summaryText = invNote.trim() || 'فاتورة شراء مباشرة';
          await createPurchase({
            lines: [
              {
                productId: 'quick_purchase',
                name: summaryText,
                unit: 'فاتورة',
                qty: 1,
                unitPrice: amt,
                unitCost: amt,
              },
            ],
            method: invMethod,
            supplierId: statementTarget.id,
            supplierName: statementTarget.name,
            dateKey: invDate,
            customSummary: summaryText,
          });
          setInvAmount('');
          setInvNote('');
        } else {
          if (invCart.length === 0) {
            showToast('اختر أصناف فاتورة الشراء');
            return;
          }
          await createPurchase({
            lines: invCart,
            method: invMethod,
            supplierId: statementTarget.id,
            supplierName: statementTarget.name,
            dateKey: invDate,
          });
          setInvCart([]);
        }
      }
      setInnerPanel('none');
    } finally {
      setInnerBusy(false);
    }
  };

  const handleInnerPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statementTarget || innerBusy) return;
    const amt = Number(inPayAmount);
    if (!amt || amt <= 0) {
      showToast('أدخل مبلغ الدفعة');
      return;
    }
    setInnerBusy(true);
    try {
      await recordPayment({
        partyType: isCustomer ? 'customer' : 'supplier',
        partyId: statementTarget.id,
        partyName: statementTarget.name,
        method: inPayMethod,
        amount: amt,
        note: inPayNote,
        receiverName: inPayReceiver,
        dateKey: inPayDate,
      });
      setInPayAmount('');
      setInPayNote('');
      setInnerPanel('none');
    } finally {
      setInnerBusy(false);
    }
  };

  const handleInnerReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statementTarget || !isCustomer || innerBusy) return;
    setInnerBusy(true);
    try {
      await upsertReminder({
        customerId: statementTarget.id,
        customerName: statementTarget.name,
        customerPhone: statementTarget.phone,
        dueDate: inRemDueDate,
        dueTime: inRemDueTime,
        amount: Number(inRemAmount) || 0,
        note: inRemNote,
        status: 'pending',
      });
      setInRemNote('');
      setInnerPanel('none');
    } finally {
      setInnerBusy(false);
    }
  };

  const partyPendingReminders = useMemo(() => {
    if (!statementTarget || !isCustomer) return [];
    return state.reminders.filter(
      (r) => r.customerId === statementTarget.id && r.status === 'pending'
    );
  }, [state.reminders, statementTarget, isCustomer]);

  const todayKey = getTodayKey();

  const buildPartyWhatsApp = (party: Customer | Supplier) =>
    buildStatementWhatsAppUrl({
      shopName,
      currency,
      partyType: isCustomer ? 'customer' : 'supplier',
      partyName: party.name,
      partyPhone: party.phone,
      currentBalance: party.debt,
      sales: isCustomer
        ? state.sales.filter((s) => s.customerId === party.id)
        : [],
      purchases: !isCustomer
        ? state.purchases.filter((p) => p.supplierId === party.id)
        : [],
      payments: state.payments.filter(
        (p) =>
          p.partyId === party.id &&
          p.partyType === (isCustomer ? 'customer' : 'supplier')
      ),
    });

  const statementEntries = useMemo(() => {
    if (!statementTarget) return [];
    const invoices = isCustomer
      ? state.sales
          .filter((s) => s.customerId === statementTarget.id)
          .map((s) => ({
            id: s.id,
            entryType: 'sale' as const,
            title: `فاتورة بيع ${s.invoiceNumber}`,
            sub: `${s.itemsSummary} · ${METHOD_LABELS[s.method]}${s.receiverName ? ` · المستلم: ${s.receiverName}` : ''}`,
            methodLabel: METHOD_LABELS[s.method],
            rawMethod: s.method as InvoiceMethod,
            receiverLabel: s.receiverName || '-',
            rawReceiver: s.receiverName || '',
            rawNoteOrSummary: s.itemsSummary || '',
            dateKey: s.dateKey,
            amount: s.total,
            kind: s.method === 'debt' ? ('debit' as const) : ('cash' as const),
            ts: s.createdAtMs,
          }))
      : state.purchases
          .filter((p) => p.supplierId === statementTarget.id)
          .map((p) => ({
            id: p.id,
            entryType: 'purchase' as const,
            title: `فاتورة شراء ${p.invoiceNumber}`,
            sub: `${p.itemsSummary} · ${METHOD_LABELS[p.method]}`,
            methodLabel: METHOD_LABELS[p.method],
            rawMethod: p.method as InvoiceMethod,
            receiverLabel: '-',
            rawReceiver: '',
            rawNoteOrSummary: p.itemsSummary || '',
            dateKey: p.dateKey,
            amount: p.total,
            kind: p.method === 'debt' ? ('debit' as const) : ('cash' as const),
            ts: p.createdAtMs,
          }));

    const pays = state.payments
      .filter(
        (p) =>
          p.partyId === statementTarget.id &&
          p.partyType === (isCustomer ? 'customer' : 'supplier')
      )
      .map((p) => ({
        id: p.id,
        entryType: 'payment' as const,
        title: isCustomer ? 'تحصيل دفعة' : 'سداد دفعة',
        sub: `${METHOD_LABELS[p.method]}${p.receiverName ? ` · المستلم: ${p.receiverName}` : ''}${p.note ? ` · ${p.note}` : ''}`,
        methodLabel: METHOD_LABELS[p.method],
        rawMethod: p.method as InvoiceMethod,
        receiverLabel: p.receiverName || '-',
        rawReceiver: p.receiverName || '',
        rawNoteOrSummary: p.note || '',
        dateKey: p.dateKey,
        amount: p.amount,
        kind: 'credit' as const,
        ts: p.createdAtMs,
      }));

    return [...invoices, ...pays].sort((a, b) => b.ts - a.ts);
  }, [statementTarget, isCustomer, state.sales, state.purchases, state.payments]);

  const startEditEntry = (entry: (typeof statementEntries)[number]) => {
    setConfirmDeleteEntryId(null);
    setEditingEntry({
      id: entry.id,
      entryType: entry.entryType,
      title: entry.title,
      amount: String(Math.round(entry.amount)),
      method: entry.rawMethod,
      dateKey: entry.dateKey,
      receiverName: entry.rawReceiver || receiversList[0]?.name || 'المالك',
      noteOrSummary: entry.rawNoteOrSummary,
    });
  };

  const handleSaveEntryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry || entryBusy) return;
    const amt = Number(editingEntry.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('أدخل مبلغاً صحيحاً أكبر من صفر');
      return;
    }
    setEntryBusy(true);
    try {
      if (editingEntry.entryType === 'sale') {
        await updateSale(editingEntry.id, {
          total: amt,
          method: editingEntry.method,
          dateKey: editingEntry.dateKey,
          receiverName: editingEntry.receiverName,
          itemsSummary: editingEntry.noteOrSummary || 'فاتورة بيع',
        });
      } else if (editingEntry.entryType === 'purchase') {
        await updatePurchase(editingEntry.id, {
          total: amt,
          method: editingEntry.method,
          dateKey: editingEntry.dateKey,
          itemsSummary: editingEntry.noteOrSummary || 'فاتورة شراء',
        });
      } else {
        const payMethod: PaymentMethod =
          editingEntry.method === 'debt' ? 'cash' : editingEntry.method;
        await updatePayment(editingEntry.id, {
          amount: amt,
          method: payMethod,
          dateKey: editingEntry.dateKey,
          receiverName: editingEntry.receiverName,
          note: editingEntry.noteOrSummary,
        });
      }
      setEditingEntry(null);
    } finally {
      setEntryBusy(false);
    }
  };

  const handleDeleteEntry = async (entry: (typeof statementEntries)[number]) => {
    if (entryBusy) return;
    setEntryBusy(true);
    try {
      if (entry.entryType === 'sale') {
        await deleteSale(entry.id);
      } else if (entry.entryType === 'purchase') {
        await deletePurchase(entry.id);
      } else {
        await deletePayment(entry.id);
      }
      setConfirmDeleteEntryId(null);
      if (editingEntry?.id === entry.id) {
        setEditingEntry(null);
      }
    } finally {
      setEntryBusy(false);
    }
  };

  const openAllPartiesPdf = () => {
    const listToExport = filtered.length > 0 ? filtered : items;
    const totalInvoices = isCustomer
      ? listToExport.reduce(
          (sum, c) =>
            sum +
            state.sales
              .filter((s) => s.customerId === c.id)
              .reduce((a, s) => a + s.total, 0),
          0
        )
      : listToExport.reduce(
          (sum, sup) =>
            sum +
            state.purchases
              .filter((p) => p.supplierId === sup.id)
              .reduce((a, p) => a + p.total, 0),
          0
        );
    const totalPaid = listToExport.reduce(
      (sum, party) =>
        sum +
        state.payments
          .filter(
            (p) =>
              p.partyId === party.id &&
              p.partyType === (isCustomer ? 'customer' : 'supplier')
          )
          .reduce((a, p) => a + p.amount, 0),
      0
    );

    setPdfData({
      title: isCustomer ? 'كشف حسابات جميع الزبائن' : 'كشف حسابات جميع التجار',
      subtitle: `${isCustomer ? 'عدد الزبائن' : 'عدد التجار'}: ${listToExport.length}`,
      fileName: isCustomer ? 'كشف_كل_الزبائن' : 'كشف_كل_التجار',
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        {
          label: isCustomer ? 'إجمالي الديون لك' : 'إجمالي الديون عليك',
          value: `${formatMoney(
            listToExport.reduce((s, p) => s + Math.max(0, p.debt), 0),
            2
          )} ${currencyWord}`,
          tone: isCustomer ? 'positive' : 'negative',
        },
        {
          label: isCustomer ? 'إجمالي الفواتير' : 'إجمالي المشتريات',
          value: `${formatMoney(totalInvoices, 2)} ${currencyWord}`,
          tone: 'neutral',
        },
        {
          label: isCustomer ? 'إجمالي التحصيل' : 'إجمالي السداد',
          value: `${formatMoney(totalPaid, 2)} ${currencyWord}`,
          tone: 'positive',
        },
      ],
      columns: [
        { key: 'idx', label: '#', align: 'center', isNumeric: true },
        { key: 'name', label: isCustomer ? 'اسم الزبون' : 'اسم التاجر' },
        { key: 'phone', label: 'الجوال', isNumeric: true },
        {
          key: 'invoices',
          label: isCustomer ? 'الفواتير' : 'المشتريات',
          align: 'end',
          isNumeric: true,
        },
        {
          key: 'paid',
          label: 'الدفعات',
          align: 'end',
          isNumeric: true,
        },
        {
          key: 'balance',
          label: 'الرصيد الحالي',
          align: 'end',
          isNumeric: true,
        },
      ],
      rows: listToExport.map((party, i) => {
        const invSum = isCustomer
          ? state.sales
              .filter((s) => s.customerId === party.id)
              .reduce((a, s) => a + s.total, 0)
          : state.purchases
              .filter((p) => p.supplierId === party.id)
              .reduce((a, p) => a + p.total, 0);
        const paySum = state.payments
          .filter(
            (p) =>
              p.partyId === party.id &&
              p.partyType === (isCustomer ? 'customer' : 'supplier')
          )
          .reduce((a, p) => a + p.amount, 0);
        return {
          tone:
            party.debt > 0
              ? isCustomer
                ? 'positive'
                : 'negative'
              : 'neutral',
          cells: {
            idx: String(i + 1),
            name: party.name,
            phone: party.phone || '-',
            invoices: formatMoney(invSum, 2),
            paid: formatMoney(paySum, 2),
            balance: `${formatMoney(party.debt, 2)} ${currencyWord}`,
          },
        };
      }),
      footerNote: `${shopName} · ${isCustomer ? 'كشف أرصدة الزبائن' : 'كشف أرصدة التجار'}`,
    });
  };

  const openSinglePartyPdf = (party: Customer | Supplier) => {
    const totalInvoices = statementEntries
      .filter((e) => e.kind !== 'credit')
      .reduce((s, e) => s + e.amount, 0);
    const totalDebtInvoices = statementEntries
      .filter((e) => e.kind === 'debit')
      .reduce((s, e) => s + e.amount, 0);
    const totalPaid = statementEntries
      .filter((e) => e.kind === 'credit')
      .reduce((s, e) => s + e.amount, 0);
    const openingBalance = party.debt - (totalDebtInvoices - totalPaid);

    const summaryItems: PdfReportData['summary'] = [
      {
        label: 'الرصيد المتبقي',
        value: `${formatMoney(party.debt, 2)} ${currencyWord}`,
        tone: party.debt > 0 ? (isCustomer ? 'positive' : 'negative') : 'neutral',
      },
      {
        label: isCustomer ? 'مجموع الفواتير' : 'مجموع المشتريات',
        value: `${formatMoney(totalInvoices, 2)} ${currencyWord}`,
        tone: 'neutral',
      },
      {
        label: 'مجموع الدفعات',
        value: `${formatMoney(totalPaid, 2)} ${currencyWord}`,
        tone: 'positive',
      },
      Math.abs(openingBalance) > 0.009
        ? {
            label: 'رصيد أول المدة',
            value: `${formatMoney(openingBalance, 2)} ${currencyWord}`,
            tone: 'neutral',
          }
        : {
            label: 'عدد الحركات',
            value: String(statementEntries.length),
            tone: 'neutral',
          },
    ];

    setPdfData({
      title: isCustomer ? 'كشف حساب زبون' : 'كشف حساب تاجر',
      subtitle: `${party.name}${party.phone ? ` · ${party.phone}` : ''}`,
      fileName: `كشف_${party.name}`,
      shopName,
      ownerName,
      companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: summaryItems,
      columns: [
        { key: 'date', label: 'التاريخ', isNumeric: true },
        { key: 'title', label: 'البيان' },
        { key: 'details', label: 'التفاصيل' },
        { key: 'method', label: 'الدفع' },
        { key: 'receiver', label: 'المستلم' },
        { key: 'amount', label: 'المبلغ', align: 'end', isNumeric: true },
      ],
      rows: statementEntries.map((entry) => ({
        tone:
          entry.kind === 'credit'
            ? 'positive'
            : entry.kind === 'debit'
              ? 'negative'
              : 'neutral',
        cells: {
          date: entry.dateKey,
          title: entry.title,
          details: entry.sub,
          method: entry.methodLabel,
          receiver: entry.receiverLabel,
          amount: `${entry.kind === 'credit' ? '-' : '+'}${formatMoney(entry.amount, 2)} ${currencyWord}`,
        },
      })),
      footerNote: `${shopName} · كشف حركات ${party.name}`,
    });
  };

  return (
    <div className="space-y-3">
      {/* Summary Header Card */}
      <section className="bg-[#162a28] dark:bg-[#132220] border border-[#2a4542] rounded-3xl p-5 text-white space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-[13px] text-[#d9c39e]/85 block">
              {isCustomer ? 'ديون الزبائن لك' : 'ديون التجار عليك'}
            </span>
            <strong
              className={`text-[26px] font-extrabold tabular-nums ${
                isCustomer ? 'text-[#6fd49b]' : 'text-[#ff8a80]'
              }`}
            >
              {formatMoney(totalDebt, 2, currency, showCurrencySymbol)}
            </strong>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13.5px] flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isCustomer ? 'إضافة زبون' : 'إضافة تاجر'}
          </button>
        </div>

        <button
          type="button"
          onClick={openAllPartiesPdf}
          className="w-full py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-[#d9c39e]/35 text-[#f5f2eb] font-extrabold text-[13px] flex items-center justify-center gap-2 transition-colors"
        >
          <FileText className="w-4 h-4 text-[#d9c39e]" />
          معاينة وتحميل PDF
        </button>
      </section>

      <div className="relative">
        <Search className="w-4 h-4 text-[#6c757d] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            isCustomer
              ? 'ابحث باسم الزبون أو الجوال...'
              : 'ابحث باسم التاجر أو الجوال...'
          }
          className="w-full rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] pr-10 pl-4 py-2.5 text-[14px]"
        />
      </div>

      {/* List */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-8 text-center text-[#6c757d] text-[14px]">
            {isCustomer ? 'لا يوجد زبائن مطابقون' : 'لا يوجد تجار مطابقون'}
          </div>
        ) : (
          filtered.map((party) => {
            const nextRem = isCustomer
              ? state.reminders.find(
                  (r) => r.customerId === party.id && r.status === 'pending'
                )
              : undefined;
            const remOverdue = Boolean(nextRem && nextRem.dueDate < todayKey);
            const remToday = Boolean(nextRem && nextRem.dueDate === todayKey);

            return (
              <div
                key={party.id}
                className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-4 shadow-xs space-y-3"
              >
                {/* Clickable Name + Balance Header */}
                <button
                  type="button"
                  onClick={() => openPartyDetail(party)}
                  className="w-full text-start flex items-start justify-between gap-3 group"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="m-0 text-[16px] font-extrabold text-[#162a28] dark:text-white truncate group-hover:text-[#8a6830] dark:group-hover:text-[#d9c39e] transition-colors">
                        {party.name}
                      </h3>
                      <ChevronLeft className="w-4 h-4 text-[#94a3b8] shrink-0" />
                    </div>
                    {party.phone && (
                      <div className="flex items-center gap-1 text-[12.5px] text-[#64748b] dark:text-[#9ca3af] mt-0.5">
                        <Phone className="w-3.5 h-3.5" />
                        <span dir="ltr">{party.phone}</span>
                      </div>
                    )}
                    {nextRem && (
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full mt-1 ${
                          remOverdue
                            ? 'bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b] dark:text-[#ff8a80]'
                            : remToday
                              ? 'bg-[#efe4d1] dark:bg-[#2e261a] text-[#8a6830] dark:text-[#d9c39e]'
                              : 'bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b]'
                        }`}
                      >
                        <CalendarClock className="w-3 h-3" />
                        <span>
                          {remOverdue
                            ? `تذكير متأخر: ${nextRem.dueDate}`
                            : remToday
                              ? `تحصيل اليوم · ${nextRem.dueTime}`
                              : `موعد تحصيل: ${nextRem.dueDate}`}
                        </span>
                      </div>
                    )}
                    {party.note && (
                      <p className="m-0 text-[12px] text-[#94a3b8] mt-0.5 truncate">
                        {party.note}
                      </p>
                    )}
                  </div>

                <div className="text-end shrink-0">
                  <span className="text-[11.5px] text-[#64748b] dark:text-[#9ca3af] block">
                    {isCustomer ? 'الرصيد المستحق' : 'المستحق له'}
                  </span>
                  <strong
                    className={`text-[17px] font-extrabold tabular-nums ${
                      party.debt > 0
                        ? isCustomer
                          ? 'text-[#148358]'
                          : 'text-[#c43b3b]'
                        : 'text-[#162a28] dark:text-white'
                    }`}
                  >
                    {formatMoney(party.debt, 2, currency, showCurrencySymbol)}
                  </strong>
                </div>
              </button>

              {/* Ordered 5-column Action Bar directly under name */}
              <div className="grid grid-cols-5 gap-1.5 pt-2.5 border-t border-[#efeae0] dark:border-[#262b35]">
                <button
                  type="button"
                  onClick={() => openPayment(party)}
                  className="py-2 px-1 rounded-xl bg-[#162a28] text-[#d9c39e] flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
                >
                  <Wallet className="w-4 h-4" />
                  <span className="text-[11px] font-extrabold leading-none">
                    {isCustomer ? 'تحصيل' : 'سداد'}
                  </span>
                </button>
                <a
                  href={buildPartyWhatsApp(party)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="إرسال الكشف عبر واتساب"
                  className="py-2 px-1 rounded-xl bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b] flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span className="text-[11px] font-extrabold leading-none">
                    واتساب
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => openPartyDetail(party)}
                  className="py-2 px-1 rounded-xl bg-[#efe4d1] dark:bg-[#2a251c] text-[#162a28] dark:text-[#e6d1ae] flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
                >
                  <FileText className="w-4 h-4" />
                  <span className="text-[11px] font-extrabold leading-none">
                    كشف
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(party)}
                  aria-label="تعديل"
                  className="py-2 px-1 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
                >
                  <Pencil className="w-4 h-4" />
                  <span className="text-[11px] font-extrabold leading-none">
                    تعديل
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void (isCustomer
                      ? deleteCustomer(party.id)
                      : deleteSupplier(party.id))
                  }
                  aria-label="حذف"
                  className="py-2 px-1 rounded-xl bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b] flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
                >
                  <Trash2 className="w-4 h-4" />
                  <span className="text-[11px] font-extrabold leading-none">
                    حذف
                  </span>
                </button>
              </div>
            </div>
            );
          })
        )}
      </div>

      {/* Add/Edit Party Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                {editing
                  ? isCustomer
                    ? 'تعديل بيانات الزبون'
                    : 'تعديل بيانات التاجر'
                  : isCustomer
                    ? 'إضافة زبون جديد'
                    : 'إضافة تاجر جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveParty} className="p-5 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-[12.5px] font-bold text-[#64748b] dark:text-[#9ca3af] mb-1">
                  الاسم
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="flex-1 min-w-0 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold"
                  />
                  <ContactPickerIconButton
                    onContactPicked={(c) => {
                      if (c.name) setName(c.name);
                      setDialCode(c.dialCode);
                      setLocalPhone(c.localNumber);
                    }}
                  />
                </div>
              </div>

              <ContactPhoneInput
                dialCode={dialCode}
                localNumber={localPhone}
                onDialCodeChange={setDialCode}
                onLocalNumberChange={setLocalPhone}
                onContactPicked={(c) => {
                  if (c.name) setName(c.name);
                  setDialCode(c.dialCode);
                  setLocalPhone(c.localNumber);
                }}
              />

              {!editing && (
                <div>
                  <label className="block text-[12.5px] font-bold text-[#64748b] dark:text-[#9ca3af] mb-1">
                    رصيد دين افتتاحي
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={debt}
                    onChange={(e) => setDebt(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold tabular-nums"
                  />
                </div>
              )}
              <div>
                <label className="block text-[12.5px] font-bold text-[#64748b] dark:text-[#9ca3af] mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15px]"
              >
                حفظ
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Payment Modal (from card button) */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                {isCustomer ? 'تحصيل دفعة من' : 'سداد دفعة إلى'} {payTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePaymentSubmit} className="p-5 space-y-3.5 overflow-y-auto">
              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  المبلغ
                </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[16px] font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1.5">
                  طريقة الدفع
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPayMethod(pm.id)}
                      className={`py-2 rounded-xl text-[13px] font-extrabold border ${
                        payMethod === pm.id
                          ? 'bg-[#162a28] text-[#d9c39e] border-[#d9c39e]'
                          : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    المستلم
                  </label>
                  <select
                    value={payReceiver}
                    onChange={(e) => setPayReceiver(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold"
                  >
                    {receiversList.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  ملاحظة (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[14px]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15px]"
              >
                تأكيد الدفعة
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Internal Party Detail & Statement Modal (إضافة فاتورة / إضافة دفعة / كشف / PDF / واتساب) */}
      {statementTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-lg rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e] truncate">
                  {statementTarget.name}
                </h3>
                <p className="m-0 text-[12.5px] text-white/80 tabular-nums mt-0.5">
                  الرصيد الحالي:{' '}
                  <strong className="text-[#d9c39e]">
                    {formatMoney(
                      statementTarget.debt,
                      2,
                      currency,
                      showCurrencySymbol
                    )}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatementPartyId(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Inner Actions Bar: Add Invoice + Add Payment (+ Schedule Reminder for Customers) */}
            <div className="px-4 pt-3 pb-2 bg-white dark:bg-[#171a21] border-b border-[#e5dfd3] dark:border-[#262b35] shrink-0">
              <div className={`grid ${isCustomer ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                <button
                  type="button"
                  onClick={() => {
                    setInnerPanel((prev) =>
                      prev === 'invoice' ? 'none' : 'invoice'
                    );
                  }}
                  className={`py-2.5 px-2 rounded-xl font-extrabold text-[12.5px] flex items-center justify-center gap-1 border transition-colors ${
                    innerPanel === 'invoice'
                      ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                      : 'bg-[#efe4d1] dark:bg-[#2a251c] text-[#162a28] dark:text-[#e6d1ae] border-[#d9c39e]'
                  }`}
                >
                  {isCustomer ? (
                    <FilePlus2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                  )}
                  {isCustomer ? 'إضافة فاتورة' : 'فاتورة شراء'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setInnerPanel((prev) =>
                      prev === 'payment' ? 'none' : 'payment'
                    )
                  }
                  className={`py-2.5 px-2 rounded-xl font-extrabold text-[12.5px] flex items-center justify-center gap-1 border transition-colors ${
                    innerPanel === 'payment'
                      ? 'bg-[#148358] text-white border-[#148358]'
                      : 'bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b] border-[#148358]/25'
                  }`}
                >
                  <Wallet className="w-4 h-4 shrink-0" />
                  {isCustomer ? 'إضافة دفعة' : 'سداد دفعة'}
                </button>

                {isCustomer && (
                  <button
                    type="button"
                    onClick={() =>
                      setInnerPanel((prev) =>
                        prev === 'reminder' ? 'none' : 'reminder'
                      )
                    }
                    className={`py-2.5 px-2 rounded-xl font-extrabold text-[12.5px] flex items-center justify-center gap-1 border transition-colors ${
                      innerPanel === 'reminder'
                        ? 'bg-[#8a6830] text-white border-[#8a6830]'
                        : 'bg-[#f5f2eb] dark:bg-[#20242c] text-[#8a6830] dark:text-[#d9c39e] border-[#d9c39e]'
                    }`}
                  >
                    <CalendarClock className="w-4 h-4 shrink-0" />
                    تذكير تحصيل
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              {/* Inline Add Invoice Panel */}
              {innerPanel === 'invoice' && (
                <form
                  onSubmit={handleInnerInvoiceSubmit}
                  className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border-2 border-[#d9c39e] space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="m-0 text-[14.5px] font-extrabold text-[#162a28] dark:text-white">
                      {isCustomer
                        ? `فاتورة جديدة لـ ${statementTarget.name}`
                        : `فاتورة شراء من ${statementTarget.name}`}
                    </h4>
                    <div className="flex bg-[#f5f2eb] dark:bg-[#20242c] p-0.5 rounded-lg border border-[#e5dfd3] dark:border-[#2d333f]">
                      <button
                        type="button"
                        onClick={() => setInvType('quick')}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-extrabold ${
                          invType === 'quick'
                            ? 'bg-[#162a28] text-[#d9c39e]'
                            : 'text-[#6c757d]'
                        }`}
                      >
                        مبلغ مباشر
                      </button>
                      <button
                        type="button"
                        onClick={() => setInvType('items')}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-extrabold ${
                          invType === 'items'
                            ? 'bg-[#162a28] text-[#d9c39e]'
                            : 'text-[#6c757d]'
                        }`}
                      >
                        من المخزن
                      </button>
                    </div>
                  </div>

                  {invType === 'quick' ? (
                    <div className="space-y-2.5">
                      <input
                        type="number"
                        required
                        min="1"
                        step="1"
                        placeholder={`مبلغ الفاتورة (${currencyWord})`}
                        value={invAmount}
                        onChange={(e) => setInvAmount(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2.5 text-[16px] font-extrabold tabular-nums"
                      />
                      <input
                        type="text"
                        maxLength={200}
                        placeholder="بيان / ملاحظة الفاتورة (اختياري)"
                        value={invNote}
                        onChange={(e) => setInvNote(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[13.5px]"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <input
                        type="search"
                        placeholder="ابحث عن صنف لإضافته..."
                        value={invProdQuery}
                        onChange={(e) => setInvProdQuery(e.target.value)}
                        className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[13px]"
                      />
                      <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                        {filteredProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => addProductToInnerCart(p.id)}
                            className="p-2 rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] text-start hover:border-[#d9c39e]"
                          >
                            <div className="text-[12.5px] font-extrabold text-[#162a28] dark:text-white truncate">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-[#6c757d] tabular-nums">
                              {formatMoney(
                                isCustomer ? p.sellPrice : p.costPrice,
                                2
                              )}{' '}
                              · متوفر {p.stock}
                            </div>
                          </button>
                        ))}
                      </div>

                      {invCart.length > 0 && (
                        <div className="bg-[#f9f7f2] dark:bg-[#20242c] rounded-xl p-2.5 space-y-1.5 border border-[#e5dfd3] dark:border-[#2d333f]">
                          {invCart.map((line) => (
                            <div
                              key={line.productId}
                              className="flex items-center justify-between gap-2 text-[12.5px]"
                            >
                              <span className="font-bold truncate flex-1">
                                {line.name}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateInnerCartQty(line.productId, -1)
                                  }
                                  className="w-6 h-6 rounded-lg bg-white dark:bg-[#171a21] flex items-center justify-center"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-extrabold tabular-nums w-5 text-center">
                                  {line.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateInnerCartQty(line.productId, 1)
                                  }
                                  className="w-6 h-6 rounded-lg bg-white dark:bg-[#171a21] flex items-center justify-center"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-extrabold text-[#148358] tabular-nums mr-1">
                                  {formatMoney(
                                    line.qty *
                                      (isCustomer
                                        ? line.unitPrice
                                        : line.unitCost),
                                    2
                                  )}
                                </span>
                              </div>
                            </div>
                          ))}
                          <div className="pt-1 border-t border-[#e5dfd3] dark:border-[#2d333f] flex justify-between font-extrabold text-[13px]">
                            <span>الإجمالي</span>
                            <span className="tabular-nums">
                              {formatMoney(innerCartTotal, 2)} {currencyWord}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Method */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      ['debt', 'cash', 'bank', 'wallet', 'jawwal'] as InvoiceMethod[]
                    ).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setInvMethod(m)}
                        className={`flex-1 min-w-[54px] py-1.5 px-2 rounded-xl text-[12px] font-extrabold border ${
                          invMethod === m
                            ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                            : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#2d333f]'
                        }`}
                      >
                        {METHOD_LABELS[m]}
                      </button>
                    ))}
                  </div>

                  {/* Receiver + Date */}
                  <div className={`grid ${isCustomer ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                    {isCustomer && (
                      <select
                        value={invReceiver}
                        onChange={(e) => setInvReceiver(e.target.value)}
                        aria-label="المستلم"
                        className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[12.5px] font-bold"
                      >
                        {receiversList.map((r) => (
                          <option key={r.id} value={r.name}>
                            المستلم: {r.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="date"
                      value={invDate}
                      onChange={(e) => setInvDate(e.target.value)}
                      aria-label="التاريخ"
                      className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[12.5px] font-bold tabular-nums"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={innerBusy}
                    className="w-full py-2.5 rounded-xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[14px] disabled:opacity-50"
                  >
                    {innerBusy ? 'جاري الحفظ...' : 'حفظ الفاتورة'}
                  </button>
                </form>
              )}

              {/* Inline Add Payment Panel */}
              {innerPanel === 'payment' && (
                <form
                  onSubmit={handleInnerPaymentSubmit}
                  className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border-2 border-[#148358]/50 space-y-3 shadow-sm"
                >
                  <h4 className="m-0 text-[14.5px] font-extrabold text-[#148358]">
                    {isCustomer
                      ? `تحصيل دفعة من ${statementTarget.name}`
                      : `سداد دفعة إلى ${statementTarget.name}`}
                  </h4>

                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    placeholder={`المبلغ (${currencyWord})`}
                    value={inPayAmount}
                    onChange={(e) => setInPayAmount(e.target.value)}
                    className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2.5 text-[16px] font-extrabold tabular-nums"
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    {PAYMENT_METHODS.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setInPayMethod(pm.id)}
                        className={`py-2 rounded-xl text-[12.5px] font-extrabold border ${
                          inPayMethod === pm.id
                            ? 'bg-[#148358] text-white border-[#148358]'
                            : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#2d333f]'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={inPayReceiver}
                      onChange={(e) => setInPayReceiver(e.target.value)}
                      aria-label="المستلم"
                      className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[12.5px] font-bold"
                    >
                      {receiversList.map((r) => (
                        <option key={r.id} value={r.name}>
                          المستلم: {r.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={inPayDate}
                      onChange={(e) => setInPayDate(e.target.value)}
                      aria-label="التاريخ"
                      className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[12.5px] font-bold tabular-nums"
                    />
                  </div>

                  <input
                    type="text"
                    maxLength={200}
                    placeholder="ملاحظة (اختياري)"
                    value={inPayNote}
                    onChange={(e) => setInPayNote(e.target.value)}
                    className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[13.5px]"
                  />

                  <button
                    type="submit"
                    disabled={innerBusy}
                    className="w-full py-2.5 rounded-xl bg-[#148358] text-white font-extrabold text-[14px] disabled:opacity-50"
                  >
                    {innerBusy ? 'جاري الحفظ...' : 'تأكيد الدفعة'}
                  </button>
                </form>
              )}

              {/* Inline Schedule Reminder Panel */}
              {isCustomer && innerPanel === 'reminder' && (
                <form
                  onSubmit={handleInnerReminderSubmit}
                  className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border-2 border-[#b69158] space-y-3 shadow-sm"
                >
                  <h4 className="m-0 text-[14.5px] font-extrabold text-[#8a6830] dark:text-[#d9c39e]">
                    جدولة تذكير تحصيل لـ {statementTarget.name}
                  </h4>

                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: 'غداً', days: 1 },
                      { label: '3 أيام', days: 3 },
                      { label: 'أسبوع', days: 7 },
                      { label: 'شهر', days: 30 },
                    ].map((p) => {
                      const dKey = addDaysToDateKey(todayKey, p.days);
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setInRemDueDate(dKey)}
                          className={`py-1.5 rounded-lg text-[11.5px] font-extrabold border ${
                            inRemDueDate === dKey
                              ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                              : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#2d333f]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      value={inRemDueDate}
                      onChange={(e) => setInRemDueDate(e.target.value)}
                      aria-label="تاريخ التذكير"
                      className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[12.5px] font-bold tabular-nums"
                    />
                    <input
                      type="time"
                      required
                      value={inRemDueTime}
                      onChange={(e) => setInRemDueTime(e.target.value)}
                      aria-label="وقت التذكير"
                      className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-2 text-[12.5px] font-bold tabular-nums"
                    />
                  </div>

                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder={`المبلغ المطلوب (${currencyWord})`}
                    value={inRemAmount}
                    onChange={(e) => setInRemAmount(e.target.value)}
                    className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[15px] font-extrabold tabular-nums"
                  />

                  <input
                    type="text"
                    maxLength={300}
                    placeholder="ملاحظة التذكير (اختياري)"
                    value={inRemNote}
                    onChange={(e) => setInRemNote(e.target.value)}
                    className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2 text-[13px]"
                  />

                  <button
                    type="submit"
                    disabled={innerBusy}
                    className="w-full py-2.5 rounded-xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[14px] disabled:opacity-50"
                  >
                    {innerBusy ? 'جاري الحفظ...' : 'حفظ موعد التحصيل'}
                  </button>
                </form>
              )}

              {/* Active Scheduled Reminders for This Customer */}
              {isCustomer && partyPendingReminders.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[12px] font-extrabold text-[#8a6830] dark:text-[#d9c39e] block px-1">
                    مواعيد التحصيل المجدولة ({partyPendingReminders.length})
                  </span>
                  {partyPendingReminders.map((rem) => {
                    const isLate = rem.dueDate < todayKey;
                    const remAmt = rem.amount > 0 ? rem.amount : statementTarget.debt;
                    return (
                      <div
                        key={rem.id}
                        className={`rounded-2xl p-3 border flex items-center justify-between gap-2 ${
                          isLate
                            ? 'bg-[#fdf6f6] dark:bg-[#291719] border-[#c43b3b]/35'
                            : 'bg-white dark:bg-[#171a21] border-[#d9c39e]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-extrabold text-[#162a28] dark:text-white flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 text-[#8a6830]" />
                            <span dir="ltr" className="tabular-nums">{rem.dueDate}</span>
                            <span>· {rem.dueTime}</span>
                            {isLate && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#c43b3b] text-white">
                                متأخر
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] truncate mt-0.5">
                            المطلوب: {formatMoney(remAmt, 2, currency, showCurrencySymbol)}
                            {rem.note ? ` · ${rem.note}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={buildReminderWhatsAppUrl({
                              shopName,
                              currency,
                              customerName: statementTarget.name,
                              customerPhone: statementTarget.phone,
                              amount: remAmt,
                              dueDate: rem.dueDate,
                              note: rem.note,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="تذكير واتساب"
                            className="p-2 rounded-xl bg-[#e3f3eb] dark:bg-[#143025] text-[#148358]"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void markReminderDone(rem.id)}
                            title="تم التحصيل"
                            className="p-2 rounded-xl bg-[#162a28] text-[#d9c39e]"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteReminder(rem.id)}
                            title="حذف"
                            className="p-2 rounded-xl bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Movements List */}
              <div className="flex items-center justify-between px-1">
                <span className="text-[13px] font-extrabold text-[#162a28] dark:text-white">
                  سجل الحركات ({statementEntries.length})
                </span>
              </div>

              {statementEntries.length === 0 ? (
                <p className="text-center text-[#6c757d] py-8">
                  لا توجد حركات مسجلة لهذا الحساب
                </p>
              ) : (
                statementEntries.map((entry) => {
                  const isEditingThis = editingEntry?.id === entry.id;
                  const isDeletingThis = confirmDeleteEntryId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className="bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-extrabold text-[#162a28] dark:text-white">
                            {entry.title}
                          </div>
                          <div className="text-[12px] text-[#6c757d] dark:text-[#9ca3af] truncate">
                            {entry.sub}
                          </div>
                          <div className="text-[11px] text-[#94a3b8] tabular-nums">
                            {entry.dateKey}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <strong
                            className={`text-[15px] font-extrabold tabular-nums ${
                              entry.kind === 'credit'
                                ? 'text-[#148358]'
                                : entry.kind === 'debit'
                                  ? 'text-[#c43b3b]'
                                  : 'text-[#162a28] dark:text-white'
                            }`}
                          >
                            {formatMoney(entry.amount, 2, currency, showCurrencySymbol)}
                          </strong>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                isEditingThis
                                  ? setEditingEntry(null)
                                  : startEditEntry(entry)
                              }
                              aria-label="تعديل الحركة"
                              title="تعديل"
                              className="px-2 py-1 rounded-lg bg-[#f5f2eb] dark:bg-[#20242c] text-[#162a28] dark:text-[#d9c39e] text-[11px] font-bold flex items-center gap-1 border border-[#e5dfd3] dark:border-[#2d333f]"
                            >
                              <Pencil className="w-3 h-3" />
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEntry(null);
                                setConfirmDeleteEntryId((prev) =>
                                  prev === entry.id ? null : entry.id
                                );
                              }}
                              aria-label="حذف الحركة"
                              title="حذف"
                              className="px-2 py-1 rounded-lg bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b] text-[11px] font-bold flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              حذف
                            </button>
                          </div>
                        </div>
                      </div>

                      {isDeletingThis && (
                        <div className="pt-2 border-t border-[#efeae0] dark:border-[#262b35] flex items-center justify-between gap-2">
                          <span className="text-[12px] font-extrabold text-[#c43b3b]">
                            حذف الحركة وإعادة حساب الرصيد؟
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={entryBusy}
                              onClick={() => void handleDeleteEntry(entry)}
                              className="px-3 py-1 rounded-lg bg-[#c43b3b] text-white text-[12px] font-extrabold disabled:opacity-50"
                            >
                              {entryBusy ? 'جاري الحذف...' : 'تأكيد'}
                            </button>
                            <button
                              type="button"
                              disabled={entryBusy}
                              onClick={() => setConfirmDeleteEntryId(null)}
                              className="px-2.5 py-1 rounded-lg bg-[#f5f2eb] dark:bg-[#20242c] text-[#6c757d] text-[12px] font-bold"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      )}

                      {isEditingThis && editingEntry && (
                        <form
                          onSubmit={handleSaveEntryEdit}
                          className="pt-2.5 border-t border-[#d9c39e] space-y-2.5"
                        >
                          <div className="text-[12.5px] font-extrabold text-[#8a6830] dark:text-[#d9c39e]">
                            تعديل {editingEntry.title}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-[#6c757d] mb-0.5">
                                المبلغ ({currencyWord})
                              </label>
                              <input
                                type="number"
                                required
                                min="1"
                                step="1"
                                value={editingEntry.amount}
                                onChange={(e) =>
                                  setEditingEntry((prev) =>
                                    prev ? { ...prev, amount: e.target.value } : null
                                  )
                                }
                                className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-1.5 text-[14px] font-extrabold tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-[#6c757d] mb-0.5">
                                التاريخ
                              </label>
                              <input
                                type="date"
                                required
                                value={editingEntry.dateKey}
                                onChange={(e) =>
                                  setEditingEntry((prev) =>
                                    prev ? { ...prev, dateKey: e.target.value } : null
                                  )
                                }
                                className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-1.5 text-[12.5px] font-bold tabular-nums"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {(editingEntry.entryType === 'payment'
                              ? (['cash', 'bank', 'wallet', 'jawwal'] as InvoiceMethod[])
                              : (['debt', 'cash', 'bank', 'wallet', 'jawwal'] as InvoiceMethod[])
                            ).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  setEditingEntry((prev) =>
                                    prev ? { ...prev, method: m } : null
                                  )
                                }
                                className={`flex-1 min-w-[52px] py-1.5 px-1.5 rounded-lg text-[11.5px] font-extrabold border ${
                                  editingEntry.method === m
                                    ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                                    : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#2d333f]'
                                }`}
                              >
                                {METHOD_LABELS[m]}
                              </button>
                            ))}
                          </div>

                          {editingEntry.entryType !== 'purchase' && (
                            <select
                              value={editingEntry.receiverName}
                              onChange={(e) =>
                                setEditingEntry((prev) =>
                                  prev
                                    ? { ...prev, receiverName: e.target.value }
                                    : null
                                )
                              }
                              aria-label="المستلم"
                              className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-1.5 text-[12.5px] font-bold"
                            >
                              {receiversList.map((r) => (
                                <option key={r.id} value={r.name}>
                                  المستلم: {r.name}
                                </option>
                              ))}
                            </select>
                          )}

                          <input
                            type="text"
                            maxLength={300}
                            placeholder={
                              editingEntry.entryType === 'payment'
                                ? 'ملاحظة الدفعة'
                                : 'بيان / أصناف الفاتورة'
                            }
                            value={editingEntry.noteOrSummary}
                            onChange={(e) =>
                              setEditingEntry((prev) =>
                                prev
                                  ? { ...prev, noteOrSummary: e.target.value }
                                  : null
                              )
                            }
                            className="w-full rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-2.5 py-1.5 text-[12.5px]"
                          />

                          <div className="flex gap-2">
                            <button
                              type="submit"
                              disabled={entryBusy}
                              className="flex-1 py-2 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13px] disabled:opacity-50"
                            >
                              {entryBusy ? 'جاري الحفظ...' : 'حفظ التعديل'}
                            </button>
                            <button
                              type="button"
                              disabled={entryBusy}
                              onClick={() => setEditingEntry(null)}
                              className="px-3.5 py-2 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] text-[#6c757d] font-bold text-[12.5px]"
                            >
                              إلغاء
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer: PDF Preview/Download + WhatsApp */}
            <div className="p-3.5 bg-white dark:bg-[#171a21] border-t border-[#e5dfd3] dark:border-[#262b35] shrink-0 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openSinglePartyPdf(statementTarget)}
                className="py-3 px-3 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13.5px] flex items-center justify-center gap-1.5 shadow-sm"
              >
                <FileText className="w-4 h-4" />
                معاينة وتحميل PDF
              </button>

              <a
                href={buildPartyWhatsApp(statementTarget)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3 px-3 rounded-2xl bg-[#148358] text-white font-extrabold text-[13.5px] flex items-center justify-center gap-1.5 shadow-sm"
              >
                <MessageCircle className="w-4 h-4" />
                إرسال واتساب
              </a>
            </div>
          </div>
        </div>
      )}

      {/* PDF Preview & Download Modal */}
      <PdfPreviewModal data={pdfData} onClose={() => setPdfData(null)} />
    </div>
  );
};
