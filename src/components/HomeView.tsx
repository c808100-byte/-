import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Bell,
  BellRing,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  FilePlus2,
  FileText,
  Landmark,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Trash2,
  Truck,
  UserCheck,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { DEFAULT_HOME_ORDER, useLedger } from '../store/useLedgerStore';
import {
  DebtReminder,
  HomeSectionId,
  InvoiceMethod,
  PaymentMethod,
  TabId,
} from '../types';
import {
  isClickSoundMuted,
  setClickSoundMuted,
  subscribeClickSoundMute,
} from '../utils/clickSound';
import { buildReminderWhatsAppUrl } from '../utils/contacts';
import {
  EXPENSE_CATEGORIES,
  METHOD_LABELS,
  PAYMENT_METHODS,
  formatCompactMoney,
  formatMoney,
  formatSlashDate,
  getCurrencyWord,
  getTodayKey,
} from '../utils/format';

function addDaysToKey(baseKey: string, days: number): string {
  const [y, m, d] = baseKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return getTodayKey(dt);
}

function diffDaysKeys(targetKey: string, baseKey: string): number {
  const [ty, tm, td] = targetKey.split('-').map(Number);
  const [by, bm, bd] = baseKey.split('-').map(Number);
  const tMs = new Date(ty, (tm || 1) - 1, td || 1).getTime();
  const bMs = new Date(by, (bm || 1) - 1, bd || 1).getTime();
  return Math.round((tMs - bMs) / 86400000);
}

interface HomeViewProps {
  onNavigate: (tab: TabId) => void;
  onOpenSell: () => void;
}

const PM_ICONS: Record<PaymentMethod, React.ElementType> = {
  cash: Banknote,
  bank: Landmark,
  wallet: CreditCard,
  jawwal: Smartphone,
};

const SoundToggleButton: React.FC = () => {
  const [muted, setMuted] = useState<boolean>(() => isClickSoundMuted());

  useEffect(() => {
    return subscribeClickSoundMute(setMuted);
  }, []);

  return (
    <button
      type="button"
      data-sound-toggle="true"
      onClick={() => setClickSoundMuted(!muted)}
      aria-label={muted ? 'تشغيل صوت النقر' : 'كتم صوت النقر'}
      title={muted ? 'تشغيل صوت النقر' : 'كتم صوت النقر'}
      className={`bg-white dark:bg-[#171a21] rounded-xl px-2.5 py-1.5 shadow-xs border transition-colors flex items-center justify-center shrink-0 active:scale-95 ${
        muted
          ? 'border-[#e8c6c6] dark:border-[#5e2a2a] text-[#c43b3b]'
          : 'border-[#e5dfd3] dark:border-[#262b35] text-[#162a28] dark:text-[#d9c39e]'
      }`}
    >
      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
    </button>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onOpenSell,
}) => {
  const {
    state,
    security,
    metrics,
    upsertCustomer,
    recordPayment,
    recordQuickSale,
    upsertReminder,
    markReminderDone,
    snoozeReminder,
    deleteReminder,
    updateSale,
    deleteSale,
    updatePurchase,
    deletePurchase,
    updatePayment,
    deletePayment,
    updateExpense,
    deleteExpense,
    showToast,
    user,
    signInWithGoogle,
    signOutGoogle,
  } = useLedger();

  const receiversList =
    security.receivers.length > 0
      ? security.receivers
      : [{ id: 'rec_default', name: 'المالك', role: 'الصندوق الرئيسي' }];

  const [quickMode, setQuickMode] = useState<'sale' | 'payment'>('sale');
  const [quickCustId, setQuickCustId] = useState('');
  const [quickCustInput, setQuickCustInput] = useState('');
  const [quickDropdownOpen, setQuickDropdownOpen] = useState(false);
  const [quickMethod, setQuickMethod] = useState<InvoiceMethod>('debt');
  const [quickReceiver, setQuickReceiver] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [quickDate, setQuickDate] = useState(() => getTodayKey());
  const [quickAmount, setQuickAmount] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [todayFilter, setTodayFilter] = useState<
    'all' | 'sale' | 'payment' | 'supplier' | 'purchase' | 'expense'
  >('all');
  const quickInputRef = useRef<HTMLInputElement>(null);

  // Quick modal from customer payment button or reminder collect button
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  useEffect(() => {
    if (!homeMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHomeMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [homeMenuOpen]);
  const [custPayOpen, setCustPayOpen] = useState(false);
  const [payCustId, setPayCustId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payReceiver, setPayReceiver] = useState(
    () => receiversList[0]?.name || 'المالك'
  );
  const [payDate, setPayDate] = useState(() => getTodayKey());
  const [payReminderId, setPayReminderId] = useState<string | null>(null);

  // Scheduled Reminders state & modal
  const [remFilter, setRemFilter] = useState<'active' | 'due' | 'upcoming' | 'done'>('active');
  const [remModalOpen, setRemModalOpen] = useState(false);
  const [editingRem, setEditingRem] = useState<DebtReminder | null>(null);
  const [remCustId, setRemCustId] = useState('');
  const [remDueDate, setRemDueDate] = useState(() => addDaysToKey(getTodayKey(), 1));
  const [remDueTime, setRemDueTime] = useState('10:00');
  const [remAmount, setRemAmount] = useState('');
  const [remNote, setRemNote] = useState('');
  const [remBusy, setRemBusy] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  // Daily log clicked movement edit/delete modal
  const [selectedMovement, setSelectedMovement] = useState<{
    rawId: string;
    kind: 'sale' | 'payment' | 'supplier' | 'purchase' | 'expense';
    headerLabel: string;
  } | null>(null);
  const [movAmount, setMovAmount] = useState('');
  const [movMethod, setMovMethod] = useState<InvoiceMethod>('cash');
  const [movPayMethod, setMovPayMethod] = useState<PaymentMethod>('cash');
  const [movDate, setMovDate] = useState('');
  const [movReceiver, setMovReceiver] = useState('');
  const [movSummary, setMovSummary] = useState('');
  const [movTitle, setMovTitle] = useState('');
  const [movCategory, setMovCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [movNote, setMovNote] = useState('');
  const [movConfirmDelete, setMovConfirmDelete] = useState(false);
  const [movBusy, setMovBusy] = useState(false);

  const { currency, showCurrencySymbol, ownerName, shopName } = state.settings;
  const currencyWord = getCurrencyWord(currency);
  const todayKey = getTodayKey();
  const todaySlash = formatSlashDate(new Date());
  const displayOwner = (ownerName || '').trim() || shopName || 'صاحب المحل';

  const orderList: HomeSectionId[] = (() => {
    const raw = (state.settings.homeOrder || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is HomeSectionId =>
        DEFAULT_HOME_ORDER.includes(s as HomeSectionId)
      );
    const missing = DEFAULT_HOME_ORDER.filter((id) => !raw.includes(id));
    return [...raw, ...missing];
  })();

  const hiddenSet = new Set<HomeSectionId>(
    (state.settings.hiddenSections || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is HomeSectionId =>
        DEFAULT_HOME_ORDER.includes(s as HomeSectionId)
      )
  );

  const visibleSections = orderList.filter(
    (id) =>
      !hiddenSet.has(id) &&
      id !== 'quickActions' &&
      id !== 'collectionReminders'
  );

  const filteredQuickCustomers = useMemo(() => {
    const q = quickCustInput.trim().toLowerCase();
    if (!q) return state.customers;
    return state.customers.filter((c) => c.name.toLowerCase().includes(q));
  }, [state.customers, quickCustInput]);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(quickAmount);
    const typedName = quickCustInput.trim();
    const requiresCustomer = quickMode === 'payment' || quickMethod === 'debt';

    if (requiresCustomer && !typedName && !quickCustId) {
      showToast('اكتب اسم الزبون أو اختره من القائمة');
      return;
    }

    if (!amt || amt <= 0) {
      showToast('أدخل مبلغاً صحيحاً');
      return;
    }

    let targetCust =
      state.customers.find((c) => c.id === quickCustId) ||
      (typedName
        ? state.customers.find(
            (c) => c.name.trim().toLowerCase() === typedName.toLowerCase()
          )
        : undefined);

    setQuickBusy(true);
    try {
      if (!targetCust && typedName && requiresCustomer) {
        targetCust = await upsertCustomer({
          name: typedName,
          phone: '',
          note: '',
          debt: 0,
        });
        setQuickCustId(targetCust.id);
      }

      if (quickMode === 'sale') {
        await recordQuickSale({
          customerId: targetCust?.id || '',
          customerName: targetCust?.name || typedName || 'زبون عام',
          amount: amt,
          method: quickMethod,
          receiverName: quickReceiver,
          dateKey: quickDate,
        });
      } else {
        if (!targetCust) return;
        await recordPayment({
          partyType: 'customer',
          partyId: targetCust.id,
          partyName: targetCust.name,
          method: quickMethod === 'debt' ? 'cash' : quickMethod,
          amount: amt,
          note: 'دفع سريع',
          receiverName: quickReceiver,
          dateKey: quickDate,
        });
      }
      setQuickAmount('');
      setQuickDropdownOpen(false);
    } finally {
      setQuickBusy(false);
    }
  };

  type TodayEntryKind = 'sale' | 'payment' | 'supplier' | 'purchase' | 'expense';
  interface TodayLogEntry {
    id: string;
    rawId: string;
    kind: TodayEntryKind;
    tag: string;
    title: string;
    subtitle: string;
    amount: number;
    direction: 'in' | 'out' | 'debt';
    timeText: string;
    ts: number;
  }

  const todayMovements = useMemo<TodayLogEntry[]>(() => {
    const formatTime = (ms: number) => {
      try {
        return new Date(ms).toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
      } catch {
        return '';
      }
    };

    const salesEntries: TodayLogEntry[] = state.sales
      .filter((s) => s.dateKey === todayKey)
      .map((s) => ({
        id: `sale_${s.id}`,
        rawId: s.id,
        kind: 'sale',
        tag: 'فواتير',
        title: `${s.itemsSummary === 'تسجيل بيع سريع' ? 'بيع سريع' : `فاتورة بيع ${s.invoiceNumber}`} · ${s.customerName}`,
        subtitle: `${s.itemsSummary} · ${METHOD_LABELS[s.method]}${s.receiverName ? ` · المستلم: ${s.receiverName}` : ''}`,
        amount: s.total,
        direction: s.method === 'debt' ? 'debt' : 'in',
        timeText: formatTime(s.createdAtMs),
        ts: s.createdAtMs,
      }));

    const customerPayEntries: TodayLogEntry[] = state.payments
      .filter((p) => p.dateKey === todayKey && p.partyType === 'customer')
      .map((p) => ({
        id: `pay_c_${p.id}`,
        rawId: p.id,
        kind: 'payment',
        tag: 'دفع',
        title: `دفعة زبون · ${p.partyName}`,
        subtitle: `${METHOD_LABELS[p.method]}${p.receiverName ? ` · المستلم: ${p.receiverName}` : ''}${p.note ? ` · ${p.note}` : ''}`,
        amount: p.amount,
        direction: 'in',
        timeText: formatTime(p.createdAtMs),
        ts: p.createdAtMs,
      }));

    const supplierPayEntries: TodayLogEntry[] = state.payments
      .filter((p) => p.dateKey === todayKey && p.partyType === 'supplier')
      .map((p) => ({
        id: `pay_s_${p.id}`,
        rawId: p.id,
        kind: 'supplier',
        tag: 'تجار',
        title: `سداد تاجر · ${p.partyName}`,
        subtitle: `${METHOD_LABELS[p.method]}${p.receiverName ? ` · المستلم: ${p.receiverName}` : ''}${p.note ? ` · ${p.note}` : ''}`,
        amount: p.amount,
        direction: 'out',
        timeText: formatTime(p.createdAtMs),
        ts: p.createdAtMs,
      }));

    const purchaseEntries: TodayLogEntry[] = state.purchases
      .filter((p) => p.dateKey === todayKey)
      .map((p) => ({
        id: `pur_${p.id}`,
        rawId: p.id,
        kind: 'purchase',
        tag: 'مشتريات',
        title: `فاتورة شراء ${p.invoiceNumber} · ${p.supplierName}`,
        subtitle: `${p.itemsSummary} · ${METHOD_LABELS[p.method]}`,
        amount: p.total,
        direction: 'out',
        timeText: formatTime(p.createdAtMs),
        ts: p.createdAtMs,
      }));

    const expenseEntries: TodayLogEntry[] = state.expenses
      .filter((e) => e.dateKey === todayKey)
      .map((e) => ({
        id: `exp_${e.id}`,
        rawId: e.id,
        kind: 'expense',
        tag: 'مصاريف',
        title: `مصروف: ${e.title}`,
        subtitle: `${e.category} · ${METHOD_LABELS[e.method]}${e.receiverName ? ` · المستلم: ${e.receiverName}` : ''}${e.note ? ` · ${e.note}` : ''}`,
        amount: e.amount,
        direction: 'out',
        timeText: formatTime(e.createdAtMs),
        ts: e.createdAtMs,
      }));

    return [
      ...salesEntries,
      ...customerPayEntries,
      ...supplierPayEntries,
      ...purchaseEntries,
      ...expenseEntries,
    ].sort((a, b) => b.ts - a.ts);
  }, [state.sales, state.payments, state.purchases, state.expenses, todayKey]);

  const openMovementModal = (entry: TodayLogEntry) => {
    setMovConfirmDelete(false);
    setMovBusy(false);

    if (entry.kind === 'sale') {
      const s = state.sales.find((x) => x.id === entry.rawId);
      if (!s) return;
      setSelectedMovement({
        rawId: s.id,
        kind: 'sale',
        headerLabel: `${s.invoiceNumber} · ${s.customerName}`,
      });
      setMovAmount(String(Math.round(s.total)));
      setMovMethod(s.method);
      setMovDate(s.dateKey);
      setMovReceiver(s.receiverName || receiversList[0]?.name || 'المالك');
      setMovSummary(s.itemsSummary);
      return;
    }

    if (entry.kind === 'purchase') {
      const p = state.purchases.find((x) => x.id === entry.rawId);
      if (!p) return;
      setSelectedMovement({
        rawId: p.id,
        kind: 'purchase',
        headerLabel: `${p.invoiceNumber} · ${p.supplierName}`,
      });
      setMovAmount(String(Math.round(p.total)));
      setMovMethod(p.method);
      setMovDate(p.dateKey);
      setMovSummary(p.itemsSummary);
      return;
    }

    if (entry.kind === 'payment' || entry.kind === 'supplier') {
      const pay = state.payments.find((x) => x.id === entry.rawId);
      if (!pay) return;
      setSelectedMovement({
        rawId: pay.id,
        kind: entry.kind,
        headerLabel: `${pay.partyType === 'customer' ? 'دفعة زبون' : 'سداد تاجر'} · ${pay.partyName}`,
      });
      setMovAmount(String(Math.round(pay.amount)));
      setMovPayMethod(pay.method);
      setMovDate(pay.dateKey);
      setMovReceiver(pay.receiverName || receiversList[0]?.name || 'المالك');
      setMovNote(pay.note || '');
      return;
    }

    if (entry.kind === 'expense') {
      const exp = state.expenses.find((x) => x.id === entry.rawId);
      if (!exp) return;
      setSelectedMovement({
        rawId: exp.id,
        kind: 'expense',
        headerLabel: `مصروف · ${exp.title}`,
      });
      setMovTitle(exp.title);
      setMovCategory(exp.category || EXPENSE_CATEGORIES[0]);
      setMovAmount(String(Math.round(exp.amount)));
      setMovPayMethod(exp.method);
      setMovDate(exp.dateKey);
      setMovReceiver(exp.receiverName || receiversList[0]?.name || 'المالك');
      setMovNote(exp.note || '');
    }
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMovement || movBusy) return;
    const amt = Number(movAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('أدخل مبلغاً صحيحاً أكبر من صفر');
      return;
    }
    setMovBusy(true);
    try {
      if (selectedMovement.kind === 'sale') {
        await updateSale(selectedMovement.rawId, {
          total: amt,
          method: movMethod,
          dateKey: movDate,
          receiverName: movReceiver,
          itemsSummary: movSummary,
        });
      } else if (selectedMovement.kind === 'purchase') {
        await updatePurchase(selectedMovement.rawId, {
          total: amt,
          method: movMethod,
          dateKey: movDate,
          itemsSummary: movSummary,
        });
      } else if (
        selectedMovement.kind === 'payment' ||
        selectedMovement.kind === 'supplier'
      ) {
        await updatePayment(selectedMovement.rawId, {
          amount: amt,
          method: movPayMethod,
          dateKey: movDate,
          receiverName: movReceiver,
          note: movNote,
        });
      } else if (selectedMovement.kind === 'expense') {
        if (!movTitle.trim()) {
          showToast('أدخل بيان المصروف');
          setMovBusy(false);
          return;
        }
        await updateExpense(selectedMovement.rawId, {
          title: movTitle,
          category: movCategory,
          amount: amt,
          method: movPayMethod,
          receiverName: movReceiver,
          note: movNote,
          dateKey: movDate,
        });
      }
      setSelectedMovement(null);
    } finally {
      setMovBusy(false);
    }
  };

  const handleDeleteMovement = async () => {
    if (!selectedMovement || movBusy) return;
    setMovBusy(true);
    try {
      if (selectedMovement.kind === 'sale') {
        await deleteSale(selectedMovement.rawId);
      } else if (selectedMovement.kind === 'purchase') {
        await deletePurchase(selectedMovement.rawId);
      } else if (
        selectedMovement.kind === 'payment' ||
        selectedMovement.kind === 'supplier'
      ) {
        await deletePayment(selectedMovement.rawId);
      } else if (selectedMovement.kind === 'expense') {
        await deleteExpense(selectedMovement.rawId);
      }
      setSelectedMovement(null);
    } finally {
      setMovBusy(false);
    }
  };

  const filteredTodayMovements = useMemo(() => {
    if (todayFilter === 'all') return todayMovements;
    return todayMovements.filter((m) => m.kind === todayFilter);
  }, [todayMovements, todayFilter]);

  const pendingReminders = useMemo(
    () => state.reminders.filter((r) => r.status === 'pending'),
    [state.reminders]
  );

  const overdueReminders = useMemo(
    () => pendingReminders.filter((r) => r.dueDate < todayKey),
    [pendingReminders, todayKey]
  );

  const dueTodayReminders = useMemo(
    () => pendingReminders.filter((r) => r.dueDate === todayKey),
    [pendingReminders, todayKey]
  );

  const upcomingReminders = useMemo(
    () => pendingReminders.filter((r) => r.dueDate > todayKey),
    [pendingReminders, todayKey]
  );

  const unscheduledDebtors = useMemo(() => {
    const scheduledIds = new Set(pendingReminders.map((r) => r.customerId));
    return state.customers
      .filter((c) => c.debt > 0 && !scheduledIds.has(c.id))
      .map((c) => {
        const creditDates = state.sales
          .filter((s) => s.customerId === c.id && s.method === 'debt')
          .map((s) => s.dateKey)
          .sort();
        const oldestDate = creditDates[0] || getTodayKey(new Date(c.createdAtMs));
        const ageDays = Math.max(0, diffDaysKeys(todayKey, oldestDate));
        return { customer: c, oldestDate, ageDays };
      })
      .sort((a, b) => b.ageDays - a.ageDays || b.customer.debt - a.customer.debt);
  }, [state.customers, state.sales, pendingReminders, todayKey]);

  const overdueUnscheduledCount = useMemo(
    () => unscheduledDebtors.filter((d) => d.ageDays >= 7).length,
    [unscheduledDebtors]
  );

  // Trigger browser notifications once per day for due/overdue reminders if granted
  useEffect(() => {
    if (notifPerm !== 'granted') return;
    const dueNow = pendingReminders.filter((r) => r.dueDate <= todayKey);
    if (dueNow.length === 0) return;
    try {
      const cacheKey = `daftar-notified-rems-${todayKey}`;
      const raw = localStorage.getItem(cacheKey);
      const already = new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
      const fresh = dueNow.filter((r) => !already.has(r.id));
      if (fresh.length === 0) return;
      const names = fresh.slice(0, 3).map((r) => r.customerName).join('، ');
      new Notification('تذكير تحصيل ديون — ' + shopName, {
        body:
          fresh.length === 1
            ? `موعد تحصيل مستحق: ${fresh[0].customerName}`
            : `لديك ${fresh.length} مواعيد تحصيل مستحقة (${names})`,
      });
      fresh.forEach((r) => already.add(r.id));
      localStorage.setItem(cacheKey, JSON.stringify(Array.from(already)));
    } catch {
      // Ignore if Notifications constructor is restricted in preview iframe
    }
  }, [notifPerm, pendingReminders, todayKey, shopName]);

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('المتصفح لا يدعم إشعارات النظام');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        showToast('تم تفعيل إشعارات مواعيد التحصيل');
      } else {
        showToast('تم رفض صلاحية إشعارات المتصفح');
      }
    } catch {
      showToast('تعذر تفعيل إشعارات المتصفح');
    }
  };

  const openScheduleModal = (
    customerId?: string,
    existing?: DebtReminder
  ) => {
    if (existing) {
      setEditingRem(existing);
      setRemCustId(existing.customerId);
      setRemDueDate(existing.dueDate);
      setRemDueTime(existing.dueTime || '10:00');
      setRemAmount(existing.amount > 0 ? String(Math.round(existing.amount)) : '');
      setRemNote(existing.note);
    } else {
      const defaultCust =
        state.customers.find((c) => c.id === customerId) ||
        unscheduledDebtors[0]?.customer ||
        state.customers.find((c) => c.debt > 0) ||
        state.customers[0];
      setEditingRem(null);
      setRemCustId(defaultCust?.id || '');
      setRemDueDate(addDaysToKey(todayKey, 1));
      setRemDueTime('10:00');
      setRemAmount(defaultCust && defaultCust.debt > 0 ? String(Math.round(defaultCust.debt)) : '');
      setRemNote('');
    }
    setRemModalOpen(true);
  };

  const handleReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = state.customers.find((c) => c.id === remCustId);
    if (!cust || remBusy) {
      showToast('اختر الزبون أولاً');
      return;
    }
    setRemBusy(true);
    try {
      await upsertReminder(
        {
          customerId: cust.id,
          customerName: cust.name,
          customerPhone: cust.phone,
          dueDate: remDueDate,
          dueTime: remDueTime,
          amount: Number(remAmount) || 0,
          note: remNote,
          status: 'pending',
        },
        editingRem?.id
      );
      setRemModalOpen(false);
    } finally {
      setRemBusy(false);
    }
  };

  const handleCustPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    const cust = state.customers.find((c) => c.id === payCustId);
    if (!cust || !amt || amt <= 0) return;
    await recordPayment({
      partyType: 'customer',
      partyId: cust.id,
      partyName: cust.name,
      method: payMethod,
      amount: amt,
      note: 'دفعة زبون',
      receiverName: payReceiver,
      dateKey: payDate,
    });
    if (payReminderId) {
      await markReminderDone(payReminderId);
      setPayReminderId(null);
    }
    setPayAmount('');
    setCustPayOpen(false);
  };

  const renderSection = (sectionId: HomeSectionId) => {
    switch (sectionId) {
      case 'quickActions':
        return (
          <section
            key="quickActions"
            className="bg-white dark:bg-[#171a21] rounded-3xl px-3 py-4 border border-[#e5dfd3] dark:border-[#262b35] shadow-[0_2px_10px_-6px_rgba(22,42,40,0.08)]"
          >
            <div className="grid grid-cols-3 gap-2 text-center">
              <button
                type="button"
                onClick={onOpenSell}
                className="flex flex-col items-center gap-2 group active:scale-95 transition-transform"
              >
                <span className="w-[50px] h-[50px] rounded-2xl bg-[#efe4d1] dark:bg-[#2e261a] text-[#162a28] dark:text-[#e6d1ae] border border-[#d9c39e]/60 flex items-center justify-center">
                  <FilePlus2 className="w-[22px] h-[22px]" strokeWidth={2} />
                </span>
                <span className="text-[12px] font-extrabold text-[#162a28] dark:text-[#e5e7eb] leading-tight">
                  فاتورة بيع
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPayReminderId(null);
                  setPayCustId(state.customers[0]?.id || '');
                  setPayReceiver(receiversList[0]?.name || 'المالك');
                  setPayDate(getTodayKey());
                  setCustPayOpen(true);
                }}
                className="flex flex-col items-center gap-2 group active:scale-95 transition-transform"
              >
                <span className="w-[50px] h-[50px] rounded-2xl bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b] border border-[#148358]/20 flex items-center justify-center">
                  <Wallet className="w-[22px] h-[22px]" strokeWidth={2} />
                </span>
                <span className="text-[12px] font-extrabold text-[#162a28] dark:text-[#e5e7eb] leading-tight">
                  دفعة زبون
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('suppliers')}
                className="flex flex-col items-center gap-2 group active:scale-95 transition-transform"
              >
                <span className="w-[50px] h-[50px] rounded-2xl bg-[#e7eef5] dark:bg-[#18293a] text-[#2b5d8a] dark:text-[#89b9e6] border border-[#2b5d8a]/20 flex items-center justify-center">
                  <Truck className="w-[22px] h-[22px]" strokeWidth={2} />
                </span>
                <span className="text-[12px] font-extrabold text-[#162a28] dark:text-[#e5e7eb] leading-tight">
                  شراء من مورد
                </span>
              </button>
            </div>
          </section>
        );

      case 'collectionReminders': {
        const displayedReminders = state.reminders.filter((r) => {
          if (remFilter === 'done') return r.status === 'done';
          if (r.status !== 'pending') return false;
          if (remFilter === 'due') return r.dueDate <= todayKey;
          if (remFilter === 'upcoming') return r.dueDate > todayKey;
          return true;
        });

        const urgentCount = overdueReminders.length + dueTodayReminders.length;

        return (
          <section
            key="collectionReminders"
            className={`bg-white dark:bg-[#171a21] rounded-3xl p-4 border shadow-[0_2px_10px_-6px_rgba(22,42,40,0.08)] space-y-3 ${
              urgentCount > 0
                ? 'border-[#c43b3b]/45 dark:border-[#c43b3b]/55'
                : 'border-[#e5dfd3] dark:border-[#262b35]'
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    urgentCount > 0
                      ? 'bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b] dark:text-[#ff8a80]'
                      : 'bg-[#efe4d1] dark:bg-[#2a251c] text-[#8a6830] dark:text-[#d9c39e]'
                  }`}
                >
                  {urgentCount > 0 ? (
                    <BellRing className="w-4 h-4" />
                  ) : (
                    <CalendarClock className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <h2 className="m-0 text-[15.5px] font-extrabold text-[#162a28] dark:text-white leading-tight truncate">
                    مواعيد التحصيل والتنبيهات
                  </h2>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    {overdueReminders.length > 0 && (
                      <span className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b] dark:text-[#ff8a80]">
                        متأخر ({overdueReminders.length})
                      </span>
                    )}
                    {dueTodayReminders.length > 0 && (
                      <span className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#efe4d1] dark:bg-[#2e261a] text-[#8a6830] dark:text-[#d9c39e]">
                        اليوم ({dueTodayReminders.length})
                      </span>
                    )}
                    {upcomingReminders.length > 0 && (
                      <span className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b]">
                        قادم ({upcomingReminders.length})
                      </span>
                    )}
                    {pendingReminders.length === 0 && (
                      <span className="text-[11px] font-bold text-[#6c757d] dark:text-[#9ca3af]">
                        لا توجد مواعيد مجدولة
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={() => void requestBrowserNotifications()}
                    title="تفعيل إشعارات المتصفح"
                    className="p-2 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] text-[#8a6830] dark:text-[#d9c39e]"
                  >
                    <Bell className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openScheduleModal()}
                  className="px-3 py-2 rounded-xl bg-[#162a28] text-[#d9c39e] text-[12px] font-extrabold flex items-center gap-1 active:scale-95 transition-transform"
                >
                  <Plus className="w-3.5 h-3.5" />
                  جدولة
                </button>
              </div>
            </div>

            {/* Filter Pills */}
            {state.reminders.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {(
                  [
                    { id: 'active', label: `القادمة والمتأخرة (${pendingReminders.length})` },
                    { id: 'due', label: `مستحقة/متأخرة (${urgentCount})` },
                    { id: 'upcoming', label: `مجدولة (${upcomingReminders.length})` },
                    {
                      id: 'done',
                      label: `مكتملة (${state.reminders.filter((r) => r.status === 'done').length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRemFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap border transition-colors ${
                      remFilter === tab.id
                        ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                        : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#52605d] dark:text-[#9ca3af] border-[#e5dfd3] dark:border-[#2d333f]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Scheduled Reminders List */}
            {displayedReminders.length > 0 && (
              <div className="space-y-2">
                {displayedReminders.map((rem) => {
                  const cust = state.customers.find((c) => c.id === rem.customerId);
                  const currentDebt = cust ? cust.debt : rem.amount;
                  const diff = diffDaysKeys(rem.dueDate, todayKey);
                  const isOverdue = rem.status === 'pending' && diff < 0;
                  const isToday = rem.status === 'pending' && diff === 0;
                  const badgeText =
                    rem.status === 'done'
                      ? 'تم التحصيل'
                      : isOverdue
                        ? `متأخر بـ ${Math.abs(diff)} يوم`
                        : isToday
                          ? `اليوم · ${rem.dueTime}`
                          : diff === 1
                            ? `غداً · ${rem.dueTime}`
                            : `بعد ${diff} أيام · ${rem.dueDate}`;

                  const targetAmt = rem.amount > 0 ? rem.amount : currentDebt;

                  return (
                    <div
                      key={rem.id}
                      className={`rounded-2xl p-3 border space-y-2.5 ${
                        rem.status === 'done'
                          ? 'bg-[#f9f7f2] dark:bg-[#1d212a] border-[#e5dfd3] dark:border-[#262b35] opacity-75'
                          : isOverdue
                            ? 'bg-[#fdf6f6] dark:bg-[#291719] border-[#c43b3b]/35'
                            : isToday
                              ? 'bg-[#fbf7ee] dark:bg-[#262116] border-[#d9c39e]'
                              : 'bg-[#f9f7f2] dark:bg-[#1d212a] border-[#e5dfd3] dark:border-[#2a303c]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-full ${
                                rem.status === 'done'
                                  ? 'bg-[#e3f3eb] text-[#148358]'
                                  : isOverdue
                                    ? 'bg-[#c43b3b] text-white'
                                    : isToday
                                      ? 'bg-[#162a28] text-[#d9c39e]'
                                      : 'bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b]'
                              }`}
                            >
                              {badgeText}
                            </span>
                            <strong className="text-[14px] font-extrabold text-[#162a28] dark:text-white truncate">
                              {cust?.name || rem.customerName}
                            </strong>
                          </div>

                          <div className="text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] mt-1">
                            موعد التحصيل: <span dir="ltr" className="tabular-nums font-bold">{rem.dueDate}</span> · {rem.dueTime}
                            {rem.note ? ` · ${rem.note}` : ''}
                          </div>
                        </div>

                        <div className="text-end shrink-0">
                          <span className="text-[10.5px] text-[#6c757d] dark:text-[#9ca3af] block">
                            المطلوب
                          </span>
                          <strong className="text-[14.5px] font-extrabold text-[#162a28] dark:text-[#d9c39e] tabular-nums">
                            {formatCompactMoney(targetAmt)} {currencyWord}
                          </strong>
                        </div>
                      </div>

                      {rem.status === 'pending' ? (
                        <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-black/5 dark:border-white/5">
                          <button
                            type="button"
                            onClick={() => {
                              setPayReminderId(rem.id);
                              setPayCustId(rem.customerId);
                              setPayAmount(targetAmt > 0 ? String(Math.round(targetAmt)) : '');
                              setPayReceiver(receiversList[0]?.name || 'المالك');
                              setPayDate(todayKey);
                              setCustPayOpen(true);
                            }}
                            className="py-1.5 px-1 rounded-xl bg-[#148358] text-white text-[11px] font-extrabold flex items-center justify-center gap-1"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            تحصيل
                          </button>

                          <a
                            href={buildReminderWhatsAppUrl({
                              shopName,
                              currency,
                              customerName: cust?.name || rem.customerName,
                              customerPhone: cust?.phone || rem.customerPhone,
                              amount: targetAmt,
                              dueDate: rem.dueDate,
                              note: rem.note,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-1.5 px-1 rounded-xl bg-[#e3f3eb] dark:bg-[#143025] text-[#148358] dark:text-[#6fd49b] text-[11px] font-extrabold flex items-center justify-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            واتساب
                          </a>

                          <button
                            type="button"
                            onClick={() =>
                              void snoozeReminder(rem.id, addDaysToKey(todayKey, 3))
                            }
                            className="py-1.5 px-1 rounded-xl bg-[#efe4d1] dark:bg-[#2a251c] text-[#8a6830] dark:text-[#d9c39e] text-[11px] font-extrabold flex items-center justify-center gap-1"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            +3 أيام
                          </button>

                          <button
                            type="button"
                            onClick={() => openScheduleModal(rem.customerId, rem)}
                            aria-label="تعديل الموعد"
                            className="py-1.5 px-1 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[#52605d] dark:text-[#cbd5e1] text-[11px] font-extrabold flex items-center justify-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>

                          <button
                            type="button"
                            onClick={() => void markReminderDone(rem.id)}
                            aria-label="تم"
                            className="py-1.5 px-1 rounded-xl bg-[#162a28] text-[#d9c39e] text-[11px] font-extrabold flex items-center justify-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            تم
                          </button>
                        </div>
                      ) : (
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => void deleteReminder(rem.id)}
                            className="text-[11px] font-bold text-[#c43b3b] flex items-center gap-1 px-2 py-1 rounded-lg bg-[#fdf0f0] dark:bg-[#3a1a1a]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            حذف
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Auto-detected Debtors Without Scheduled Reminder */}
            {unscheduledDebtors.length > 0 && (
              <div className="rounded-2xl bg-[#f9f7f2] dark:bg-[#1d212a] border border-[#e5dfd3] dark:border-[#2a303c] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-[#b69158] shrink-0" />
                    <span className="text-[12px] font-extrabold text-[#162a28] dark:text-white truncate">
                      {overdueUnscheduledCount > 0
                        ? `${overdueUnscheduledCount} زبائن بديون متأخرة بدون موعد`
                        : `${unscheduledDebtors.length} زبائن عليهم ديون بدون موعد تحصيل`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openScheduleModal(unscheduledDebtors[0].customer.id)}
                    className="text-[11px] font-extrabold text-[#148358] shrink-0"
                  >
                    جدولة الآن
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {unscheduledDebtors.slice(0, 4).map(({ customer, ageDays }) => (
                    <button
                      key={customer.id}
                      type="button"
                      onClick={() => openScheduleModal(customer.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[11.5px] font-bold text-[#162a28] dark:text-white whitespace-nowrap flex items-center gap-1.5 hover:border-[#d9c39e]"
                    >
                      <span>{customer.name}</span>
                      <span className="text-[#c43b3b] font-extrabold tabular-nums">
                        {formatCompactMoney(customer.debt)}
                      </span>
                      {ageDays >= 7 && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b]">
                          {ageDays} يوم
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      }

      case 'heroSummary':
        return (
          <section
            key="heroSummary"
            className="bg-[#162a28] dark:bg-[#132220] rounded-[26px] p-5 text-white relative overflow-hidden border border-[#2a4542] shadow-[0_14px_30px_-14px_rgba(22,42,40,0.55)]"
          >
            {/* Architectural geometric accent bands */}
            <div
              aria-hidden="true"
              className="absolute -top-12 -left-12 w-40 h-40 rotate-45 bg-[#203c39] pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute -bottom-14 -left-10 w-36 h-36 rotate-45 bg-[#d9c39e]/15 border border-[#d9c39e]/30 pointer-events-none"
            />

            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-block bg-[#d9c39e]/15 border border-[#d9c39e]/35 text-[#e9d9bd] text-[12px] font-bold px-3.5 py-1 rounded-full">
                  إجمالي المتبقي على الزبائن
                </span>
                <span className="text-[11.5px] font-bold text-white/65 tabular-nums">
                  {state.customers.length} زبون
                </span>
              </div>

              <div className="mt-3.5 mb-5 flex items-baseline justify-center gap-2">
                <strong className="text-[38px] sm:text-[42px] font-extrabold text-[#f5f2eb] tabular-nums leading-none tracking-tight">
                  {formatCompactMoney(metrics.customerDebtsTotal)}
                </strong>
                <span className="text-[15.5px] font-bold text-[#d9c39e]">
                  {currencyWord}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-white/[0.07] border border-white/10 rounded-2xl px-2.5 py-2.5 text-center">
                  <span className="block text-[11px] text-[#d9c39e]/85 font-medium">
                    أول المدة
                  </span>
                  <strong className="block text-[15px] font-extrabold text-white tabular-nums mt-0.5">
                    {formatCompactMoney(metrics.customerOpeningTotal)}
                  </strong>
                </div>

                <div className="bg-white/[0.07] border border-white/10 rounded-2xl px-2.5 py-2.5 text-center">
                  <span className="block text-[11px] text-[#d9c39e]/85 font-medium">
                    الفواتير
                  </span>
                  <strong className="block text-[15px] font-extrabold text-white tabular-nums mt-0.5">
                    {formatCompactMoney(metrics.customerInvoicesTotal)}
                  </strong>
                </div>

                <div className="bg-[#d9c39e]/15 border border-[#d9c39e]/30 rounded-2xl px-2.5 py-2.5 text-center">
                  <span className="block text-[11px] text-[#e9d9bd] font-medium">
                    الدفعات
                  </span>
                  <strong className="block text-[15px] font-extrabold text-[#f5f2eb] tabular-nums mt-0.5">
                    {formatCompactMoney(metrics.customerPaymentsTotal)}
                  </strong>
                </div>
              </div>
            </div>
          </section>
        );

      case 'quickEntry': {
        const quickMethods: InvoiceMethod[] =
          quickMode === 'sale'
            ? ['cash', 'bank', 'wallet', 'jawwal', 'debt']
            : ['cash', 'bank', 'wallet', 'jawwal'];
        return (
          <section
            key="quickEntry"
            className="bg-white dark:bg-[#171a21] rounded-3xl p-4 border border-[#e5dfd3] dark:border-[#262b35] shadow-[0_2px_10px_-6px_rgba(22,42,40,0.08)] relative"
          >
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-[#efe4d1] dark:bg-[#2a251c] text-[#162a28] dark:text-[#d9c39e] flex items-center justify-center">
                  <Zap className="w-4 h-4" strokeWidth={2.3} />
                </span>
                <h2 className="m-0 text-[16px] font-extrabold text-[#162a28] dark:text-white leading-tight">
                  تسجيل سريع
                </h2>
              </div>

              <div className="bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] p-1 rounded-xl flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setQuickMode('sale')}
                  className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-extrabold flex items-center gap-1.5 transition-all ${
                    quickMode === 'sale'
                      ? 'bg-[#d9c39e] text-[#162a28] shadow-xs'
                      : 'text-[#6c757d] dark:text-[#9ca3af]'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  بيع
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('payment');
                    if (quickMethod === 'debt') {
                      setQuickMethod('cash');
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-extrabold flex items-center gap-1.5 transition-all ${
                    quickMode === 'payment'
                      ? 'bg-[#148358] text-white shadow-xs'
                      : 'text-[#6c757d] dark:text-[#9ca3af]'
                  }`}
                >
                  <Banknote className="w-3.5 h-3.5" />
                  دفع
                </button>
              </div>
            </div>

            <form onSubmit={handleQuickSubmit} className="space-y-2.5">
              {/* حقل واحد مرن: اختيار زبون أو كتابة الاسم يدوياً */}
              <div className="relative">
                <div className="flex items-center rounded-2xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] focus-within:border-[#c2a475] transition-colors">
                  <input
                    ref={quickInputRef}
                    type="text"
                    value={quickCustInput}
                    onFocus={() => setQuickDropdownOpen(true)}
                    onBlur={() => {
                      setTimeout(() => setQuickDropdownOpen(false), 160);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickCustInput(val);
                      const exact = state.customers.find(
                        (c) => c.name.trim().toLowerCase() === val.trim().toLowerCase()
                      );
                      setQuickCustId(exact ? exact.id : '');
                      setQuickDropdownOpen(true);
                    }}
                    placeholder={
                      quickMode === 'sale' && quickMethod !== 'debt'
                        ? 'اختر الزبون أو اكتب اسمه يدوياً (اختياري)...'
                        : 'اختر الزبون أو اكتب اسمه يدوياً...'
                    }
                    aria-label="اسم الزبون"
                    className="flex-1 min-w-0 bg-transparent px-4 py-3 text-[14px] font-bold text-[#162a28] dark:text-white placeholder:text-[#7c848e] outline-none"
                  />
                  {quickCustInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCustInput('');
                        setQuickCustId('');
                        quickInputRef.current?.focus();
                      }}
                      aria-label="مسح الاسم"
                      className="p-2 text-[#7c848e] hover:text-[#162a28] dark:hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuickDropdownOpen((v) => !v)}
                    aria-label="عرض قائمة الزبائن"
                    className="pl-3 pr-1 py-3 text-[#52605d] dark:text-[#cbd5e1]"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        quickDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                {quickDropdownOpen && filteredQuickCustomers.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-30 max-h-48 overflow-y-auto rounded-2xl bg-white dark:bg-[#1c2028] border border-[#e5dfd3] dark:border-[#2d333f] shadow-xl divide-y divide-[#f2ede3] dark:divide-[#262b35]">
                    {filteredQuickCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          setQuickCustId(c.id);
                          setQuickCustInput(c.name);
                          setQuickDropdownOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-start flex items-center justify-between gap-2 hover:bg-[#f5f2eb] dark:hover:bg-[#242934]"
                      >
                        <span className="text-[13.5px] font-bold text-[#162a28] dark:text-white truncate">
                          {c.name}
                        </span>
                        {c.debt > 0 && (
                          <span className="text-[12px] font-extrabold text-[#c43b3b] tabular-nums shrink-0">
                            عليه {formatCompactMoney(c.debt)}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* طرق الدفع */}
              <div>
                <span className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1.5 px-1">
                  طريقة الدفع
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {quickMethods.map((m) => {
                    const active = quickMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setQuickMethod(m)}
                        className={`flex-1 min-w-[58px] py-2 px-2 rounded-xl text-[12px] font-extrabold border transition-all ${
                          active
                            ? quickMode === 'sale'
                              ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28] dark:bg-[#d9c39e] dark:text-[#162a28] dark:border-[#d9c39e] shadow-xs'
                              : 'bg-[#148358] text-white border-[#148358] shadow-xs'
                            : 'bg-[#f5f2eb] dark:bg-[#20242c] text-[#52605d] dark:text-[#cbd5e1] border-[#e5dfd3] dark:border-[#2d333f]'
                        }`}
                      >
                        {METHOD_LABELS[m]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* المستلم والتاريخ */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2">
                  <label className="flex items-center gap-1 text-[11px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-0.5">
                    <UserCheck className="w-3 h-3 text-[#b69158]" />
                    المستلم
                  </label>
                  <select
                    value={quickReceiver}
                    onChange={(e) => setQuickReceiver(e.target.value)}
                    aria-label="المستلم"
                    className="w-full bg-transparent text-[13px] font-extrabold text-[#162a28] dark:text-white outline-none"
                  >
                    {receiversList.map((r) => (
                      <option
                        key={r.id}
                        value={r.name}
                        className="bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white"
                      >
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-2xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-3 py-2">
                  <label className="flex items-center gap-1 text-[11px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-0.5">
                    <Calendar className="w-3 h-3 text-[#2b5d8a]" />
                    التاريخ
                  </label>
                  <input
                    type="date"
                    value={quickDate}
                    onChange={(e) => setQuickDate(e.target.value)}
                    aria-label="التاريخ"
                    className="w-full bg-transparent text-[12.5px] font-extrabold text-[#162a28] dark:text-white tabular-nums outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center justify-between rounded-2xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] px-4 py-2.5">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={quickAmount}
                    onChange={(e) => setQuickAmount(e.target.value)}
                    className="w-full bg-transparent text-[18px] font-extrabold text-[#162a28] dark:text-white tabular-nums outline-none"
                  />
                  <span className="text-[13px] font-bold text-[#7c848e] shrink-0">
                    {currencyWord}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={quickBusy}
                  className={`px-5 py-3 rounded-2xl font-extrabold text-[14px] shrink-0 active:scale-95 transition-transform disabled:opacity-50 ${
                    quickMode === 'sale'
                      ? 'bg-[#d9c39e] text-[#162a28] border border-[#c2a475]/50'
                      : 'bg-[#148358] text-white'
                  }`}
                >
                  {quickMode === 'sale' ? 'تسجيل' : 'تحصيل'}
                </button>
              </div>
            </form>
          </section>
        );
      }

      case 'ledgerStats':
        return (
          <section key="ledgerStats" className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="bg-white dark:bg-[#171a21] rounded-2xl p-3 border border-[#e5dfd3] dark:border-[#262b35] border-t-[3px] border-t-[#162a28] dark:border-t-[#d9c39e] text-center shadow-xs"
            >
              <span className="block text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] font-bold">
                مبيعات اليوم
              </span>
              <strong className="block text-[16px] font-extrabold text-[#162a28] dark:text-white tabular-nums mt-1">
                {formatCompactMoney(metrics.todaySalesTotal)}
              </strong>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="bg-white dark:bg-[#171a21] rounded-2xl p-3 border border-[#e5dfd3] dark:border-[#262b35] border-t-[3px] border-t-[#c43b3b] text-center shadow-xs"
            >
              <span className="block text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] font-bold">
                ديون التجار
              </span>
              <strong className="block text-[16px] font-extrabold text-[#c43b3b] tabular-nums mt-1">
                {formatCompactMoney(metrics.supplierDebtsTotal)}
              </strong>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="bg-white dark:bg-[#171a21] rounded-2xl p-3 border border-[#e5dfd3] dark:border-[#262b35] border-t-[3px] border-t-[#148358] text-center shadow-xs"
            >
              <span className="block text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] font-bold">
                قيمة المخزن
              </span>
              <strong className="block text-[16px] font-extrabold text-[#148358] tabular-nums mt-1">
                {formatCompactMoney(metrics.inventoryValue)}
              </strong>
            </button>
          </section>
        );

      case 'paymentBalances':
        return (
          <section
            key="paymentBalances"
            className="bg-white dark:bg-[#171a21] rounded-3xl p-4 border border-[#e5dfd3] dark:border-[#262b35] shadow-[0_2px_10px_-6px_rgba(22,42,40,0.08)]"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="m-0 text-[15.5px] font-extrabold text-[#162a28] dark:text-white">
                أرصدة طرق الدفع
              </h2>
              <span className="text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af]">
                {currencyWord}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {PAYMENT_METHODS.map((pm) => {
                const Icon = PM_ICONS[pm.id];
                return (
                  <div
                    key={pm.id}
                    className="rounded-2xl p-3 bg-[#f9f7f2] dark:bg-[#1d212a] border border-[#e5dfd3] dark:border-[#2a303c] flex items-center gap-2.5"
                  >
                    <span
                      style={{ backgroundColor: pm.bg }}
                      className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af]">
                        {pm.label}
                      </span>
                      <strong className="block text-[15.5px] font-extrabold text-[#162a28] dark:text-white tabular-nums truncate">
                        {formatMoney(metrics.methodBalances[pm.id], 2)}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );

      case 'lowStock':
        return (
          <section
            key="lowStock"
            className="bg-white dark:bg-[#171a21] rounded-3xl p-4 border border-[#e5dfd3] dark:border-[#262b35] shadow-[0_2px_10px_-6px_rgba(22,42,40,0.08)]"
          >
            <div className="flex items-center justify-between mb-2">
              <h2 className="m-0 text-[15.5px] font-extrabold text-[#162a28] dark:text-white">
                بضاعة على وشك النفاد
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#efe4d1] dark:bg-[#2a251c] text-[#7a5a2b] dark:text-[#d9c39e] text-[11.5px] font-extrabold tabular-nums">
                {metrics.lowStockProducts.length}
              </span>
            </div>
            {metrics.lowStockProducts.length === 0 ? (
              <p className="m-0 text-center text-[13.5px] text-[#6c757d] py-3">
                كل البضاعة بكميات كافية
              </p>
            ) : (
              <div className="divide-y divide-[#efeae0] dark:divide-[#262b35]">
                {metrics.lowStockProducts.map((item) => (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between text-[13px]"
                  >
                    <span className="font-bold text-[#162a28] dark:text-white">
                      {item.name}
                    </span>
                    <span className="font-extrabold text-[#c43b3b] tabular-nums">
                      {item.stock} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'todayLog': {
        const filterTabs: Array<{
          id: 'all' | TodayEntryKind;
          label: string;
        }> = [
          { id: 'all', label: `الكل (${todayMovements.length})` },
          { id: 'sale', label: 'فواتير' },
          { id: 'payment', label: 'دفع' },
          { id: 'supplier', label: 'تجار' },
          { id: 'purchase', label: 'مشتريات' },
          { id: 'expense', label: 'مصاريف' },
        ];

        const kindStyles: Record<
          TodayEntryKind,
          { bg: string; iconColor: string; Icon: React.ElementType }
        > = {
          sale: {
            bg: 'bg-[#efe4d1] dark:bg-[#2e261a]',
            iconColor: 'text-[#8a6830] dark:text-[#d9c39e]',
            Icon: ShoppingBag,
          },
          payment: {
            bg: 'bg-[#e3f3eb] dark:bg-[#143025]',
            iconColor: 'text-[#148358] dark:text-[#6fd49b]',
            Icon: ArrowDownLeft,
          },
          supplier: {
            bg: 'bg-[#e7eef5] dark:bg-[#18293a]',
            iconColor: 'text-[#2b5d8a] dark:text-[#89b9e6]',
            Icon: Truck,
          },
          purchase: {
            bg: 'bg-[#ebe7f5] dark:bg-[#231d36]',
            iconColor: 'text-[#6b4c8c] dark:text-[#c4b5fd]',
            Icon: ShoppingCart,
          },
          expense: {
            bg: 'bg-[#fdf0f0] dark:bg-[#3a1a1a]',
            iconColor: 'text-[#c43b3b] dark:text-[#ff8a80]',
            Icon: Receipt,
          },
        };

        return (
          <section
            key="todayLog"
            className="bg-white dark:bg-[#171a21] rounded-3xl p-4 border border-[#e5dfd3] dark:border-[#262b35] shadow-[0_2px_10px_-6px_rgba(22,42,40,0.08)] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#162a28] text-[#d9c39e] flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="m-0 text-[15.5px] font-extrabold text-[#162a28] dark:text-white leading-tight">
                    سجل حركات اليوم
                  </h2>
                  <span className="text-[11px] font-bold text-[#6c757d] dark:text-[#9ca3af] tabular-nums">
                    {todaySlash} · {todayMovements.length} حركة
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('statements')}
                className="px-3 py-1.5 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] text-[11.5px] font-extrabold text-[#162a28] dark:text-[#d9c39e]"
              >
                السجل الكامل
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {filterTabs.map((tab) => {
                const active = todayFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTodayFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11.5px] font-extrabold whitespace-nowrap border transition-colors ${
                      active
                        ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                        : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#52605d] dark:text-[#9ca3af] border-[#e5dfd3] dark:border-[#2d333f]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {filteredTodayMovements.length === 0 ? (
              <div className="rounded-2xl bg-[#f9f7f2] dark:bg-[#1d212a] border border-[#efeae0] dark:border-[#262b35] py-6 px-4 text-center">
                <p className="m-0 text-[13px] font-bold text-[#6c757d] dark:text-[#9ca3af]">
                  لا توجد حركات مسجلة لهذا التصنيف اليوم
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#efeae0] dark:divide-[#262b35]">
                {filteredTodayMovements.map((entry) => {
                  const style = kindStyles[entry.kind];
                  const Icon = style.Icon;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => openMovementModal(entry)}
                      className="w-full py-2.5 px-2 -mx-2 rounded-2xl hover:bg-[#f9f7f2] dark:hover:bg-[#1d212a] active:scale-[0.99] transition-all flex items-center justify-between gap-2.5 text-start cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.bg} ${style.iconColor}`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-[#f5f2eb] dark:bg-[#20242c] text-[#52605d] dark:text-[#d9c39e] shrink-0">
                              {entry.tag}
                            </span>
                            <strong className="text-[13px] font-extrabold text-[#162a28] dark:text-white truncate">
                              {entry.title}
                            </strong>
                          </div>
                          <p className="m-0 text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] truncate mt-0.5">
                            {entry.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        <strong
                          className={`text-[13.5px] font-extrabold tabular-nums flex items-center justify-end gap-0.5 ${
                            entry.direction === 'in'
                              ? 'text-[#148358] dark:text-[#6fd49b]'
                              : entry.direction === 'out'
                                ? 'text-[#c43b3b] dark:text-[#ff8a80]'
                                : 'text-[#8a6830] dark:text-[#d9c39e]'
                          }`}
                        >
                          {entry.direction === 'out' && (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {formatMoney(
                            entry.amount,
                            2,
                            currency,
                            showCurrencySymbol
                          )}
                        </strong>
                        <span className="flex items-center justify-end gap-1 text-[10.5px] text-[#94a3b8] tabular-nums mt-0.5">
                          <Pencil className="w-2.5 h-2.5 opacity-75" />
                          {entry.timeText || 'تعديل'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      }
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Greeting + 3-Line Menu + Sound Mute + Date Pill Row */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setHomeMenuOpen(true)}
            aria-label="قائمة الجرد والمشتريات"
            title="القائمة (الجرد والمشتريات)"
            className="w-10 h-10 rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] text-[#162a28] dark:text-[#d9c39e] shadow-xs flex items-center justify-center shrink-0 active:scale-95 transition-transform"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <p className="m-0 text-[12.5px] font-bold text-[#8a6d3b] dark:text-[#d9c39e]">
              أهلاً بك 👋
            </p>
            <h2 className="m-0 text-[22px] sm:text-[24px] font-extrabold text-[#162a28] dark:text-white leading-tight truncate">
              {displayOwner}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SoundToggleButton />
          <span className="bg-white dark:bg-[#171a21] rounded-xl px-3.5 py-1.5 shadow-xs border border-[#e5dfd3] dark:border-[#262b35] text-[12.5px] font-extrabold text-[#162a28] dark:text-[#d9c39e] tabular-nums shrink-0">
            {todaySlash}
          </span>
        </div>
      </div>

      {/* Smooth Right Side Compact Beige Menu: قائمة الثلاث خطوط */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-300 ease-out ${
          homeMenuOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!homeMenuOpen}
        aria-label="القائمة الرئيسية"
      >
        <div
          onClick={() => setHomeMenuOpen(false)}
          className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
        />

        <aside
          className={`fixed top-0 bottom-0 right-0 w-[185px] max-w-[65vw] bg-[#f2e7d5] dark:bg-[#2a2319] border-l border-[#d4ba8a] dark:border-[#4b3e2b] rounded-l-2xl shadow-[-8px_0_24px_-8px_rgba(22,42,40,0.28)] flex flex-col overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            homeMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="px-3 py-2.5 flex items-center justify-between border-b border-[#dcc7a4] dark:border-[#4b3e2b] shrink-0">
            <span className="text-[12.5px] font-extrabold text-[#162a28] dark:text-[#f5ebd6]">
              القائمة
            </span>
            <button
              type="button"
              onClick={() => setHomeMenuOpen(false)}
              aria-label="إغلاق القائمة"
              className="w-7 h-7 rounded-lg text-[#5c4a32] dark:text-[#d9c39e] hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="py-1.5 px-2 space-y-0.5 overflow-y-auto flex-1">
            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                onOpenSell();
              }}
              className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
            >
              <FilePlus2 className="w-4 h-4 text-[#7a5824] dark:text-[#e6c994] shrink-0" />
              <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                فاتورة بيع
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                setPayReminderId(null);
                setPayCustId(state.customers[0]?.id || '');
                setPayReceiver(receiversList[0]?.name || 'المالك');
                setPayDate(getTodayKey());
                setCustPayOpen(true);
              }}
              className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
            >
              <Wallet className="w-4 h-4 text-[#148358] dark:text-[#6fd49b] shrink-0" />
              <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                دفعة زبون
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                onNavigate('suppliers');
              }}
              className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
            >
              <Truck className="w-4 h-4 text-[#2b5d8a] dark:text-[#89b9e6] shrink-0" />
              <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                التجار
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                onNavigate('statements');
              }}
              className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
            >
              <FileText className="w-4 h-4 text-[#6d4c2f] dark:text-[#d9c39e] shrink-0" />
              <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                الكشوفات
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                onNavigate('inventory');
              }}
              className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
            >
              <Package className="w-4 h-4 text-[#8a6830] dark:text-[#d9c39e] shrink-0" />
              <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                الجرد والمخزون
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHomeMenuOpen(false);
                onNavigate('purchases');
              }}
              className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
            >
              <ShoppingCart className="w-4 h-4 text-[#6b4c8c] dark:text-[#c4b5fd] shrink-0" />
              <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                المشتريات
              </span>
            </button>
          </div>

          <div className="p-2 border-t border-[#dcc7a4] dark:border-[#4b3e2b] shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setHomeMenuOpen(false);
                  void signOutGoogle();
                }}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
              >
                <LogOut className="w-4 h-4 text-[#b3261e] dark:text-[#ff8a80] shrink-0" />
                <span className="text-[13px] font-bold text-[#b3261e] dark:text-[#ff8a80] truncate">
                  تسجيل الخروج
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setHomeMenuOpen(false);
                  void signInWithGoogle();
                }}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#e7d7bd] dark:hover:bg-[#382f22] flex items-center gap-2.5 text-start active:scale-[0.98] transition-all"
              >
                <LogIn className="w-4 h-4 text-[#148358] dark:text-[#6fd49b] shrink-0" />
                <span className="text-[13px] font-bold text-[#162a28] dark:text-[#f5ebd6] truncate">
                  تسجيل الإيميل
                </span>
              </button>
            )}
          </div>
        </aside>
      </div>

      {visibleSections.length === 0 ? (
        <div className="bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] rounded-3xl p-8 text-center space-y-3">
          <p className="m-0 text-[14.5px] font-bold text-[#6c757d]">
            جميع القوائم مخفية حالياً
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2.5 rounded-xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13px]"
          >
            إظهار القوائم من الإعدادات
          </button>
        </div>
      ) : (
        visibleSections.map((id) => renderSection(id))
      )}

      {/* Modal: دفعة زبون */}
      {custPayOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                تحصيل دفعة زبون
              </h3>
              <button
                type="button"
                onClick={() => setCustPayOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCustPayment} className="p-5 space-y-3 overflow-y-auto">
              <select
                required
                value={payCustId}
                onChange={(e) => setPayCustId(e.target.value)}
                className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold"
              >
                <option value="">اختر الزبون</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({formatCompactMoney(c.debt)} {currencyWord})
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min="1"
                step="1"
                placeholder="المبلغ"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[16px] font-extrabold tabular-nums"
              />
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPayMethod(pm.id)}
                    className={`py-2 rounded-xl text-[13px] font-bold border ${
                      payMethod === pm.id
                        ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                        : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={payReceiver}
                  onChange={(e) => setPayReceiver(e.target.value)}
                  aria-label="المستلم"
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold"
                >
                  {receiversList.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  aria-label="التاريخ"
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#148358] text-white font-extrabold text-[15px]"
              >
                تأكيد التحصيل
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: جدولة إشعار تذكير تحصيل */}
      {remModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                {editingRem ? 'تعديل موعد التحصيل' : 'جدولة تذكير تحصيل دين'}
              </h3>
              <button
                type="button"
                onClick={() => setRemModalOpen(false)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReminderSubmit} className="p-5 space-y-3">
              <div>
                <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  الزبون
                </label>
                <select
                  required
                  disabled={Boolean(editingRem)}
                  value={remCustId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setRemCustId(nextId);
                    const c = state.customers.find((x) => x.id === nextId);
                    if (c && c.debt > 0) setRemAmount(String(c.debt));
                  }}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold disabled:opacity-70"
                >
                  <option value="">اختر الزبون...</option>
                  {state.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (الرصيد: {formatCompactMoney(c.debt)} {currencyWord})
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Date Presets */}
              <div>
                <span className="block text-[11.5px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1.5">
                  اختيار سريع للموعد
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'اليوم', days: 0 },
                    { label: 'غداً', days: 1 },
                    { label: 'بعد 3 أيام', days: 3 },
                    { label: 'بعد أسبوع', days: 7 },
                  ].map((preset) => {
                    const key = addDaysToKey(todayKey, preset.days);
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setRemDueDate(key)}
                        className={`py-2 px-1.5 rounded-xl text-[11.5px] font-extrabold border ${
                          remDueDate === key
                            ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                            : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    تاريخ الاستحقاق
                  </label>
                  <input
                    type="date"
                    required
                    value={remDueDate}
                    onChange={(e) => setRemDueDate(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    وقت التذكير
                  </label>
                  <input
                    type="time"
                    required
                    value={remDueTime}
                    onChange={(e) => setRemDueTime(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  المبلغ المطلوب تحصيله ({currencyWord})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="اتركه 0 لاعتماد كامل الرصيد"
                  value={remAmount}
                  onChange={(e) => setRemAmount(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[15px] font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  ملاحظة التذكير (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  placeholder="مثال: وعد بالسداد يوم الخميس صباحاً"
                  value={remNote}
                  onChange={(e) => setRemNote(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13.5px]"
                />
              </div>

              <button
                type="submit"
                disabled={remBusy}
                className="w-full py-3 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[15px] disabled:opacity-50"
              >
                {remBusy ? 'جاري الحفظ...' : editingRem ? 'تحديث الموعد' : 'حفظ وجدولة التذكير'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: تعديل أو حذف حركة من سجل حركات اليوم */}
      {selectedMovement && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="m-0 text-[16.5px] font-extrabold text-[#d9c39e] truncate">
                  تعديل / حذف الحركة
                </h3>
                <p className="m-0 text-[12px] text-white/80 truncate mt-0.5">
                  {selectedMovement.headerLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMovement(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveMovement}
              className="p-5 space-y-3 overflow-y-auto"
            >
              {selectedMovement.kind === 'expense' && (
                <>
                  <div>
                    <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                      بيان المصروف
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={movTitle}
                      onChange={(e) => setMovTitle(e.target.value)}
                      className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[14px] font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                      التصنيف
                    </label>
                    <select
                      value={movCategory}
                      onChange={(e) => setMovCategory(e.target.value)}
                      className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[13.5px] font-bold"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {(selectedMovement.kind === 'sale' ||
                selectedMovement.kind === 'purchase') && (
                <div>
                  <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    البيان / الأصناف
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={movSummary}
                    onChange={(e) => setMovSummary(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[13.5px] font-bold"
                  />
                </div>
              )}

              <div>
                <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                  المبلغ ({currencyWord})
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={movAmount}
                  onChange={(e) => setMovAmount(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2.5 text-[17px] font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1.5">
                  طريقة الدفع
                </label>
                {selectedMovement.kind === 'sale' ||
                selectedMovement.kind === 'purchase' ? (
                  <div className="grid grid-cols-5 gap-1.5">
                    {(
                      ['cash', 'bank', 'wallet', 'jawwal', 'debt'] as InvoiceMethod[]
                    ).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMovMethod(m)}
                        className={`py-2 px-1 rounded-xl text-[11.5px] font-extrabold border ${
                          movMethod === m
                            ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                            : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                        }`}
                      >
                        {METHOD_LABELS[m]}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {PAYMENT_METHODS.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setMovPayMethod(pm.id)}
                        className={`py-2 rounded-xl text-[13px] font-extrabold border ${
                          movPayMethod === pm.id
                            ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                            : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`grid ${
                  selectedMovement.kind === 'purchase' ? 'grid-cols-1' : 'grid-cols-2'
                } gap-2`}
              >
                {selectedMovement.kind !== 'purchase' && (
                  <div>
                    <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                      المستلم
                    </label>
                    <select
                      value={movReceiver}
                      onChange={(e) => setMovReceiver(e.target.value)}
                      className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold"
                    >
                      {receiversList.map((r) => (
                        <option key={r.id} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    required
                    value={movDate}
                    onChange={(e) => setMovDate(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold tabular-nums"
                  />
                </div>
              </div>

              {(selectedMovement.kind === 'payment' ||
                selectedMovement.kind === 'supplier' ||
                selectedMovement.kind === 'expense') && (
                <div>
                  <label className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af] mb-1">
                    ملاحظة (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={movNote}
                    onChange={(e) => setMovNote(e.target.value)}
                    className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13.5px]"
                  />
                </div>
              )}

              <div className="pt-1 space-y-2">
                <button
                  type="submit"
                  disabled={movBusy}
                  className="w-full py-3 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[15px] disabled:opacity-50"
                >
                  {movBusy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>

                {movConfirmDelete ? (
                  <div className="bg-[#fdf0f0] dark:bg-[#3a1a1a] border border-[#e8c6c6] dark:border-[#5e2a2a] rounded-2xl p-3 space-y-2">
                    <p className="m-0 text-[12.5px] font-extrabold text-[#c43b3b] text-center">
                      هل أنت متأكد من حذف هذه الحركة نهائياً وتحديث الأرصدة؟
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={movBusy}
                        onClick={() => void handleDeleteMovement()}
                        className="flex-1 py-2.5 rounded-xl bg-[#c43b3b] text-white font-extrabold text-[13px] disabled:opacity-50"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setMovConfirmDelete(false)}
                        className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white font-bold text-[13px]"
                      >
                        تراجع
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMovConfirmDelete(true)}
                    className="w-full py-2.5 rounded-2xl bg-[#fdf0f0] dark:bg-[#3a1a1a] text-[#c43b3b] font-extrabold text-[14px] flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    حذف الحركة
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
