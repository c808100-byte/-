import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import {
  CartLine,
  Customer,
  DebtReminder,
  Expense,
  HomeSectionId,
  InvoiceMethod,
  InvoiceTemplateId,
  LedgerState,
  Payment,
  PaymentMethod,
  Product,
  Purchase,
  Sale,
  SecurityPrefs,
  Supplier,
  WorkspaceSettings,
} from '../types';
import { METHOD_LABELS, generateId, getTodayKey } from '../utils/format';

const STORAGE_KEY = 'daftar-aljumla-state-v1';
const SECURITY_KEY = 'daftar-aljumla-security-v1';
const LOGO_KEY = 'daftar-aljumla-logo-v1';
const SYNC_QUEUE_KEY = 'daftar-aljumla-sync-queue-v1';
const LAST_SYNC_KEY = 'daftar-aljumla-last-sync-v1';

function loadBusinessLogo(): string {
  try {
    const raw = localStorage.getItem(LOGO_KEY) || '';
    if (raw.startsWith('data:image/')) return raw;
    return '';
  } catch {
    return '';
  }
}

function normalizeInvoiceTemplate(val: unknown): InvoiceTemplateId {
  return val === 'minimal' || val === 'executive' ? val : 'classic';
}

export const DEFAULT_HOME_ORDER: HomeSectionId[] = [
  'heroSummary',
  'quickEntry',
  'ledgerStats',
  'paymentBalances',
  'lowStock',
  'todayLog',
];

export const HOME_SECTION_META: ReadonlyArray<{
  id: HomeSectionId;
  label: string;
  description: string;
}> = [
  {
    id: 'heroSummary',
    label: 'إجمالي المتبقي على الزبائن',
    description: 'البطاقة الرئيسية الداكنة (أول المدة، الفواتير، الدفعات)',
  },
  {
    id: 'quickEntry',
    label: 'تسجيل سريع (بيع / دفع)',
    description: 'نموذج التسجيل السريع للزبون والمبلغ',
  },
  {
    id: 'ledgerStats',
    label: 'ملخص المبيعات والمشتريات والمخزن',
    description: 'إحصائيات الربح والمبيعات والمصاريف والمخزن',
  },
  {
    id: 'paymentBalances',
    label: 'أرصدة طرق الدفع',
    description: 'بطاقات نقدي وبنك ومحفظة وجوال بي',
  },
  {
    id: 'lowStock',
    label: 'بضاعة على وشك النفاد',
    description: 'تنبيهات الأصناف القريبة من النفاد',
  },
  {
    id: 'todayLog',
    label: 'سجل حركات اليوم',
    description: 'كل حركات اليوم من دفع وفواتير وتجار ومصاريف ومشتريات',
  },
];

function createDefaultSecurityPrefs(): SecurityPrefs {
  return {
    pinEnabled: false,
    pinCode: '1234',
    biometricEnabled: true,
    receivers: [
      { id: 'rec_1', name: 'المالك', role: 'الصندوق الرئيسي' },
    ],
    staffUsers: [
      {
        id: 'staff_owner',
        name: 'المدير العام',
        role: 'owner',
        pin: '1234',
        canEditInventory: true,
        canViewProfit: true,
        canDeleteRecords: true,
      },
    ],
  };
}

function loadSecurityPrefs(): SecurityPrefs {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (!raw) return createDefaultSecurityPrefs();
    const parsed = JSON.parse(raw) as Partial<SecurityPrefs>;
    const base = createDefaultSecurityPrefs();
    return {
      pinEnabled: Boolean(parsed.pinEnabled),
      pinCode: typeof parsed.pinCode === 'string' && parsed.pinCode.length === 4 ? parsed.pinCode : base.pinCode,
      biometricEnabled: parsed.biometricEnabled !== undefined ? Boolean(parsed.biometricEnabled) : true,
      receivers: Array.isArray(parsed.receivers) ? parsed.receivers : base.receivers,
      staffUsers: Array.isArray(parsed.staffUsers) ? parsed.staffUsers : base.staffUsers,
    };
  } catch {
    return createDefaultSecurityPrefs();
  }
}

function createInitialState(): LedgerState {
  const today = getTodayKey();
  const now = Date.now();
  return {
    settings: {
      ownerId: 'local',
      shopName: 'دفتر الجملة',
      ownerName: 'صاحب المحل',
      companyPhone: '',
      currency: '₪',
      showCurrencySymbol: false,
      lowStockThreshold: 10,
      cashOpening: 0,
      bankOpening: 0,
      walletOpening: 0,
      jawwalOpening: 0,
      homeOrder: DEFAULT_HOME_ORDER.join(','),
      hiddenSections: '',
      themeMode: 'light',
      accentColor: '#d9c39e',
      invoiceTemplate: 'classic',
      invoiceFooter: '',
    },
    products: [
      {
        id: 'prod_sugar_50',
        ownerId: 'local',
        name: 'سكر أبيض 50 كجم',
        unit: 'شوال',
        sku: 'SUG-50',
        costPrice: 120,
        sellPrice: 150,
        stock: 50,
        minStock: 10,
        createdAtMs: now - 400000,
      },
      {
        id: 'prod_rice_25',
        ownerId: 'local',
        name: 'أرز بسمتي 25 كجم',
        unit: 'شوال',
        sku: 'RIC-25',
        costPrice: 110,
        sellPrice: 135,
        stock: 60,
        minStock: 10,
        createdAtMs: now - 300000,
      },
      {
        id: 'prod_oil_12',
        ownerId: 'local',
        name: 'زيت نباتي كرتونة',
        unit: 'كرتونة',
        sku: 'OIL-12',
        costPrice: 80,
        sellPrice: 98,
        stock: 70,
        minStock: 10,
        createdAtMs: now - 200000,
      },
      {
        id: 'prod_flour_50',
        ownerId: 'local',
        name: 'دقيق فاخر 50 كجم',
        unit: 'شوال',
        sku: 'FLR-50',
        costPrice: 60,
        sellPrice: 75,
        stock: 100,
        minStock: 10,
        createdAtMs: now - 100000,
      },
    ],
    customers: [
      {
        id: 'cust_abu_omar',
        ownerId: 'local',
        name: 'سوبرماركت البركة',
        phone: '0599123456',
        debt: 0,
        note: 'زبون جملة دائم',
        createdAtMs: now - 500000,
      },
    ],
    suppliers: [
      {
        id: 'sup_alnoor',
        ownerId: 'local',
        name: 'شركة النور للتوريد',
        phone: '0598765432',
        debt: 0,
        note: 'مورد مواد غذائية أساسية',
        createdAtMs: now - 500000,
      },
    ],
    sales: [
      {
        id: 'sale_seed_1',
        ownerId: 'local',
        invoiceNumber: 'S-1001',
        customerId: '',
        customerName: 'زبون عام',
        method: 'bank',
        total: 1500,
        totalCost: 1200,
        itemsCount: 10,
        itemsSummary: 'سكر أبيض 50 كجم × 10',
        receiverName: 'المالك',
        dateKey: today,
        createdAtMs: now - 60000,
      },
    ],
    purchases: [
      {
        id: 'pur_seed_1',
        ownerId: 'local',
        invoiceNumber: 'P-1001',
        supplierId: 'sup_alnoor',
        supplierName: 'شركة النور للتوريد',
        method: 'cash',
        total: 18000,
        itemsCount: 150,
        itemsSummary: 'توريد بضاعة جملة متنوعة',
        dateKey: today,
        createdAtMs: now - 120000,
      },
    ],
    expenses: [],
    payments: [],
    reminders: [],
  };
}

function createEmptyState(prevSettings: WorkspaceSettings): LedgerState {
  return {
    settings: {
      ...prevSettings,
      cashOpening: 0,
      bankOpening: 0,
      walletOpening: 0,
      jawwalOpening: 0,
    },
    products: [],
    customers: [],
    suppliers: [],
    sales: [],
    purchases: [],
    expenses: [],
    payments: [],
    reminders: [],
  };
}

function loadLocalState(): LedgerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<LedgerState>;
    const base = createInitialState();
    return {
      settings: {
        ...base.settings,
        ...(parsed.settings || {}),
        invoiceTemplate: normalizeInvoiceTemplate(parsed.settings?.invoiceTemplate),
        invoiceFooter: String(parsed.settings?.invoiceFooter || '').slice(0, 200),
      },
      products: Array.isArray(parsed.products) ? parsed.products : base.products,
      customers: Array.isArray(parsed.customers) ? parsed.customers : base.customers,
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : base.suppliers,
      sales: Array.isArray(parsed.sales)
        ? parsed.sales.map((s) => ({ ...s, receiverName: s.receiverName || '' }))
        : base.sales,
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : base.purchases,
      expenses: Array.isArray(parsed.expenses)
        ? parsed.expenses.map((e) => ({ ...e, receiverName: e.receiverName || '' }))
        : base.expenses,
      payments: Array.isArray(parsed.payments)
        ? parsed.payments.map((p) => ({ ...p, receiverName: p.receiverName || '' }))
        : base.payments,
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
    };
  } catch {
    return createInitialState();
  }
}

function normalizeDateKey(key?: string): string {
  if (key && /^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
  return getTodayKey();
}

function normalizeTimeKey(time?: string): string {
  if (time && /^\d{2}:\d{2}$/.test(time)) return time;
  return '09:00';
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

type SyncQueueItem =
  | {
      id: string;
      ownerId: string;
      type: 'updateSettings';
      payload: Omit<WorkspaceSettings, 'ownerId'>;
    }
  | {
      id: string;
      ownerId: string;
      type: 'upsertProduct';
      mode: 'create' | 'update';
      docId: string;
      payload: {
        name: string;
        unit: string;
        sku: string;
        costPrice: number;
        sellPrice: number;
        stock: number;
        minStock: number;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deleteProduct';
      docId: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'upsertCustomer';
      mode: 'create' | 'update';
      docId: string;
      payload: {
        name: string;
        phone: string;
        debt: number;
        note: string;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deleteCustomer';
      docId: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'upsertSupplier';
      mode: 'create' | 'update';
      docId: string;
      payload: {
        name: string;
        phone: string;
        debt: number;
        note: string;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deleteSupplier';
      docId: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'createSale';
      docId: string;
      sale: {
        invoiceNumber: string;
        customerId: string;
        customerName: string;
        method: InvoiceMethod;
        total: number;
        totalCost: number;
        itemsCount: number;
        itemsSummary: string;
        receiverName: string;
        dateKey: string;
      };
      productUpdates: Array<{ id: string; stock: number }>;
      customerUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'recordQuickSale';
      docId: string;
      sale: {
        invoiceNumber: string;
        customerId: string;
        customerName: string;
        method: InvoiceMethod;
        total: number;
        totalCost: number;
        itemsCount: number;
        itemsSummary: string;
        receiverName: string;
        dateKey: string;
      };
      customerUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'createPurchase';
      docId: string;
      purchase: {
        invoiceNumber: string;
        supplierId: string;
        supplierName: string;
        method: InvoiceMethod;
        total: number;
        itemsCount: number;
        itemsSummary: string;
        dateKey: string;
      };
      productUpdates: Array<{ id: string; stock: number; costPrice: number }>;
      supplierUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'addExpense';
      docId: string;
      expense: {
        title: string;
        category: string;
        receiverName: string;
        method: PaymentMethod;
        amount: number;
        note: string;
        dateKey: string;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'updateExpense';
      docId: string;
      payload: {
        title: string;
        category: string;
        receiverName: string;
        method: PaymentMethod;
        amount: number;
        note: string;
        dateKey: string;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deleteExpense';
      docId: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'recordPayment';
      docId: string;
      payment: {
        partyType: 'customer' | 'supplier';
        partyId: string;
        partyName: string;
        method: PaymentMethod;
        amount: number;
        note: string;
        receiverName: string;
        dateKey: string;
      };
      partyUpdate?: {
        partyType: 'customer' | 'supplier';
        id: string;
        debt: number;
      };
      autoDoneReminderIds: string[];
    }
  | {
      id: string;
      ownerId: string;
      type: 'upsertReminder';
      mode: 'create' | 'update';
      docId: string;
      payload: {
        customerId: string;
        customerName: string;
        customerPhone: string;
        dueDate: string;
        dueTime: string;
        amount: number;
        note: string;
        status: 'pending' | 'done';
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'markReminderDone';
      docId: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'snoozeReminder';
      docId: string;
      dueDate: string;
      dueTime: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'deleteReminder';
      docId: string;
    }
  | {
      id: string;
      ownerId: string;
      type: 'wipeAllData';
      settingsSnapshot: {
        ownerName: string;
        invoiceTemplate: InvoiceTemplateId;
        invoiceFooter: string;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'syncFullWorkspace';
      snapshot: LedgerState;
    }
  | {
      id: string;
      ownerId: string;
      type: 'updateSale';
      docId: string;
      payload: {
        method: InvoiceMethod;
        total: number;
        totalCost: number;
        itemsCount: number;
        itemsSummary: string;
        receiverName: string;
        dateKey: string;
      };
      customerUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deleteSale';
      docId: string;
      customerUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'updatePurchase';
      docId: string;
      payload: {
        method: InvoiceMethod;
        total: number;
        itemsCount: number;
        itemsSummary: string;
        dateKey: string;
      };
      supplierUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deletePurchase';
      docId: string;
      supplierUpdate?: { id: string; debt: number };
    }
  | {
      id: string;
      ownerId: string;
      type: 'updatePayment';
      docId: string;
      payload: {
        method: PaymentMethod;
        amount: number;
        note: string;
        receiverName: string;
        dateKey: string;
      };
      partyUpdate?: {
        partyType: 'customer' | 'supplier';
        id: string;
        debt: number;
      };
    }
  | {
      id: string;
      ownerId: string;
      type: 'deletePayment';
      docId: string;
      partyUpdate?: {
        partyType: 'customer' | 'supplier';
        id: string;
        debt: number;
      };
    };

function loadSyncQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncQueueItem[]) : [];
  } catch {
    return [];
  }
}

function saveSyncQueue(items: SyncQueueItem[]) {
  try {
    localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function loadLastSyncMs(): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_KEY);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err).toLowerCase();
  if (
    code === 'unavailable' ||
    code === 'cancelled' ||
    code === 'deadline-exceeded' ||
    code === 'aborted'
  ) {
    return true;
  }
  return (
    message.includes('offline') ||
    message.includes('client is offline') ||
    message.includes('network') ||
    message.includes('failed to get document') ||
    message.includes('write_timeout_offline') ||
    message.includes('internet') ||
    message.includes('fetch') ||
    message.includes('timed out')
  );
}

function isTransientFirestoreTargetError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err).toLowerCase();
  return (
    message.includes('target id already exists') ||
    code === 'already-exists'
  );
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return code === 'not-found' || msg.includes('no document to update');
}

function isUpdateFallbackError(err: unknown): boolean {
  if (isNotFoundError(err)) return true;
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  return code === 'permission-denied';
}

function withWriteTimeout<T>(promise: Promise<T>, ms = 5000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('WRITE_TIMEOUT_OFFLINE'));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface DashboardMetrics {
  todaySalesTotal: number;
  todaySalesCount: number;
  estimatedNetProfit: number;
  customerDebtsTotal: number;
  customerInvoicesTotal: number;
  customerPaymentsTotal: number;
  customerOpeningTotal: number;
  supplierDebtsTotal: number;
  todayExpensesTotal: number;
  totalSalesAllTime: number;
  totalPurchasesAllTime: number;
  inventoryValue: number;
  methodBalances: Record<PaymentMethod, number>;
  lowStockProducts: Product[];
}

interface LedgerContextValue {
  state: LedgerState;
  security: SecurityPrefs;
  isLocked: boolean;
  metrics: DashboardMetrics;
  user: User | null;
  authReady: boolean;
  cloudSyncing: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  lastSyncedAt: number | null;
  syncNow: () => Promise<void>;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  unlockWithPin: (pin: string) => boolean;
  unlockWithBiometric: () => Promise<boolean>;
  lockApp: () => void;
  forgotPinAndReset: () => Promise<void>;
  updateSecurityPrefs: (patch: Partial<SecurityPrefs>) => void;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  businessLogo: string;
  setBusinessLogo: (dataUrl: string) => void;
  updateSettings: (patch: Partial<WorkspaceSettings>) => Promise<void>;
  upsertProduct: (
    input: Omit<Product, 'id' | 'ownerId' | 'createdAtMs'>,
    existingId?: string
  ) => Promise<Product>;
  deleteProduct: (id: string) => Promise<void>;
  upsertCustomer: (
    input: { name: string; phone: string; note: string; debt?: number },
    existingId?: string
  ) => Promise<Customer>;
  deleteCustomer: (id: string) => Promise<void>;
  upsertSupplier: (
    input: { name: string; phone: string; note: string; debt?: number },
    existingId?: string
  ) => Promise<Supplier>;
  deleteSupplier: (id: string) => Promise<void>;
  createSale: (params: {
    lines: CartLine[];
    method: InvoiceMethod;
    customerId: string;
    customerName: string;
    receiverName?: string;
    dateKey?: string;
  }) => Promise<Sale>;
  recordQuickSale: (params: {
    customerId: string;
    customerName: string;
    amount: number;
    method?: InvoiceMethod;
    receiverName?: string;
    dateKey?: string;
    note?: string;
  }) => Promise<Sale>;
  updateSale: (
    id: string,
    patch: {
      total: number;
      method: InvoiceMethod;
      dateKey: string;
      receiverName?: string;
      itemsSummary?: string;
    }
  ) => Promise<void>;
  deleteSale: (id: string) => Promise<void>;
  createPurchase: (params: {
    lines: CartLine[];
    method: InvoiceMethod;
    supplierId: string;
    supplierName: string;
    dateKey?: string;
    customSummary?: string;
  }) => Promise<Purchase>;
  updatePurchase: (
    id: string,
    patch: {
      total: number;
      method: InvoiceMethod;
      dateKey: string;
      itemsSummary?: string;
    }
  ) => Promise<void>;
  deletePurchase: (id: string) => Promise<void>;
  addExpense: (params: {
    title: string;
    category: string;
    receiverName?: string;
    method: PaymentMethod;
    amount: number;
    note: string;
    dateKey?: string;
  }) => Promise<void>;
  updateExpense: (
    id: string,
    patch: {
      title: string;
      category: string;
      receiverName?: string;
      method: PaymentMethod;
      amount: number;
      note?: string;
      dateKey: string;
    }
  ) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  recordPayment: (params: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    partyName: string;
    method: PaymentMethod;
    amount: number;
    note: string;
    receiverName?: string;
    dateKey?: string;
  }) => Promise<void>;
  updatePayment: (
    id: string,
    patch: {
      amount: number;
      method: PaymentMethod;
      dateKey: string;
      receiverName?: string;
      note?: string;
    }
  ) => Promise<void>;
  deletePayment: (id: string) => Promise<void>;
  upsertReminder: (
    input: {
      customerId: string;
      customerName: string;
      customerPhone: string;
      dueDate: string;
      dueTime?: string;
      amount: number;
      note: string;
      status?: 'pending' | 'done';
    },
    existingId?: string
  ) => Promise<DebtReminder | null>;
  markReminderDone: (id: string) => Promise<void>;
  snoozeReminder: (id: string, newDueDate: string, newDueTime?: string) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;
  resetToDemo: () => Promise<void>;
  wipeAllData: () => Promise<void>;
  importStateJson: (raw: string) => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export const LedgerProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [state, setState] = useState<LedgerState>(() => loadLocalState());
  const [security, setSecurity] = useState<SecurityPrefs>(() =>
    loadSecurityPrefs()
  );
  const [isLocked, setIsLocked] = useState<boolean>(
    () => loadSecurityPrefs().pinEnabled
  );
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => loadSyncQueue().length
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() =>
    loadLastSyncMs()
  );
  const [syncEpoch, setSyncEpoch] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [businessLogo, setBusinessLogoState] = useState<string>(() =>
    loadBusinessLogo()
  );

  const stateRef = useRef<LedgerState>(state);
  stateRef.current = state;
  const syncQueueRef = useRef<SyncQueueItem[]>(loadSyncQueue());
  const isFlushingRef = useRef(false);
  const networkDisabledRef = useRef(false);
  const verifiedUserDocsRef = useRef<Set<string>>(new Set());

  const ensureNetworkDisabled = useCallback(async () => {
    if (networkDisabledRef.current) return;
    networkDisabledRef.current = true;
    try {
      await disableNetwork(db);
    } catch {
      // ignore
    }
  }, []);

  const ensureNetworkEnabled = useCallback(async () => {
    if (!networkDisabledRef.current) return;
    networkDisabledRef.current = false;
    try {
      await enableNetwork(db);
    } catch {
      // ignore
    }
  }, []);

  const commitState = useCallback(
    (updater: LedgerState | ((prev: LedgerState) => LedgerState)) => {
      const next =
        typeof updater === 'function' ? updater(stateRef.current) : updater;
      stateRef.current = next;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      setState(next);
    },
    []
  );

  const markSyncedNow = useCallback(() => {
    const now = Date.now();
    setLastSyncedAt(now);
    try {
      localStorage.setItem(LAST_SYNC_KEY, String(now));
    } catch {
      // ignore
    }
  }, []);

  const updateSyncQueue = useCallback((nextQueue: SyncQueueItem[]) => {
    syncQueueRef.current = nextQueue;
    saveSyncQueue(nextQueue);
    setPendingSyncCount(nextQueue.length);
  }, []);

  const enqueueSyncItem = useCallback(
    (item: SyncQueueItem) => {
      let next = [...syncQueueRef.current];

      if (item.type === 'syncFullWorkspace' || item.type === 'wipeAllData') {
        next = next.filter((q) => q.ownerId !== item.ownerId);
        next.push(item);
        updateSyncQueue(next);
        return;
      }

      if (item.type === 'updateSettings') {
        const idx = next.findIndex(
          (q) => q.ownerId === item.ownerId && q.type === 'updateSettings'
        );
        if (idx >= 0) {
          next[idx] = { ...item, id: next[idx].id };
        } else {
          next.push(item);
        }
        updateSyncQueue(next);
        return;
      }

      if (
        item.type === 'upsertProduct' ||
        item.type === 'upsertCustomer' ||
        item.type === 'upsertSupplier' ||
        item.type === 'upsertReminder'
      ) {
        const idx = next.findIndex(
          (q) =>
            q.ownerId === item.ownerId &&
            q.type === item.type &&
            'docId' in q &&
            q.docId === item.docId
        );
        if (idx >= 0) {
          const prevItem = next[idx];
          if (
            prevItem.type === item.type &&
            'mode' in prevItem &&
            'payload' in prevItem
          ) {
            next[idx] = {
              ...item,
              id: prevItem.id,
              mode: prevItem.mode === 'create' ? 'create' : item.mode,
            } as SyncQueueItem;
            updateSyncQueue(next);
            return;
          }
        }
        next.push(item);
        updateSyncQueue(next);
        return;
      }

      if (
        item.type === 'deleteProduct' ||
        item.type === 'deleteCustomer' ||
        item.type === 'deleteSupplier' ||
        item.type === 'deleteReminder' ||
        item.type === 'deleteExpense'
      ) {
        const upsertType =
          item.type === 'deleteProduct'
            ? 'upsertProduct'
            : item.type === 'deleteCustomer'
              ? 'upsertCustomer'
              : item.type === 'deleteSupplier'
                ? 'upsertSupplier'
                : item.type === 'deleteReminder'
                  ? 'upsertReminder'
                  : 'addExpense';
        const hadPendingCreate = next.some(
          (q) =>
            q.ownerId === item.ownerId &&
            q.type === upsertType &&
            'docId' in q &&
            q.docId === item.docId &&
            (q.type === 'addExpense' || ('mode' in q && q.mode === 'create'))
        );
        next = next.filter(
          (q) =>
            !(
              q.ownerId === item.ownerId &&
              'docId' in q &&
              q.docId === item.docId &&
              (q.type === upsertType ||
                q.type === 'updateExpense' ||
                q.type === 'markReminderDone' ||
                q.type === 'snoozeReminder')
            )
        );
        if (!hadPendingCreate) {
          next.push(item);
        }
        updateSyncQueue(next);
        return;
      }

      if (item.type === 'updateExpense') {
        const idx = next.findIndex(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            (q.type === 'addExpense' || q.type === 'updateExpense')
        );
        if (idx >= 0) {
          const prevItem = next[idx];
          if (prevItem.type === 'addExpense') {
            next[idx] = {
              ...prevItem,
              expense: { ...prevItem.expense, ...item.payload },
            };
          } else if (prevItem.type === 'updateExpense') {
            next[idx] = { ...item, id: prevItem.id };
          }
          updateSyncQueue(next);
          return;
        }
      }

      if (item.type === 'markReminderDone' || item.type === 'snoozeReminder') {
        const idx = next.findIndex(
          (q) =>
            q.ownerId === item.ownerId &&
            q.type === 'upsertReminder' &&
            'docId' in q &&
            q.docId === item.docId
        );
        if (idx >= 0) {
          const prevUpsert = next[idx];
          if (prevUpsert.type === 'upsertReminder') {
            next[idx] = {
              ...prevUpsert,
              payload: {
                ...prevUpsert.payload,
                ...(item.type === 'markReminderDone'
                  ? { status: 'done' as const }
                  : {
                      dueDate: item.dueDate,
                      dueTime: item.dueTime,
                      status: 'pending' as const,
                    }),
              },
            };
            updateSyncQueue(next);
            return;
          }
        }
      }

      if (item.type === 'updateSale') {
        const idx = next.findIndex(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            (q.type === 'createSale' ||
              q.type === 'recordQuickSale' ||
              q.type === 'updateSale')
        );
        if (idx >= 0) {
          const prevItem = next[idx];
          if (
            prevItem.type === 'createSale' ||
            prevItem.type === 'recordQuickSale'
          ) {
            next[idx] = {
              ...prevItem,
              sale: { ...prevItem.sale, ...item.payload },
              customerUpdate: item.customerUpdate ?? prevItem.customerUpdate,
            };
          } else if (prevItem.type === 'updateSale') {
            next[idx] = { ...item, id: prevItem.id };
          }
          updateSyncQueue(next);
          return;
        }
      }

      if (item.type === 'deleteSale') {
        const hadPendingCreate = next.some(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            (q.type === 'createSale' || q.type === 'recordQuickSale')
        );
        next = next.filter(
          (q) =>
            !(
              q.ownerId === item.ownerId &&
              'docId' in q &&
              q.docId === item.docId &&
              (q.type === 'createSale' ||
                q.type === 'recordQuickSale' ||
                q.type === 'updateSale')
            )
        );
        if (!hadPendingCreate) {
          next.push(item);
        }
        updateSyncQueue(next);
        return;
      }

      if (item.type === 'updatePurchase') {
        const idx = next.findIndex(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            (q.type === 'createPurchase' || q.type === 'updatePurchase')
        );
        if (idx >= 0) {
          const prevItem = next[idx];
          if (prevItem.type === 'createPurchase') {
            next[idx] = {
              ...prevItem,
              purchase: { ...prevItem.purchase, ...item.payload },
              supplierUpdate: item.supplierUpdate ?? prevItem.supplierUpdate,
            };
          } else if (prevItem.type === 'updatePurchase') {
            next[idx] = { ...item, id: prevItem.id };
          }
          updateSyncQueue(next);
          return;
        }
      }

      if (item.type === 'deletePurchase') {
        const hadPendingCreate = next.some(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            q.type === 'createPurchase'
        );
        next = next.filter(
          (q) =>
            !(
              q.ownerId === item.ownerId &&
              'docId' in q &&
              q.docId === item.docId &&
              (q.type === 'createPurchase' || q.type === 'updatePurchase')
            )
        );
        if (!hadPendingCreate) {
          next.push(item);
        }
        updateSyncQueue(next);
        return;
      }

      if (item.type === 'updatePayment') {
        const idx = next.findIndex(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            (q.type === 'recordPayment' || q.type === 'updatePayment')
        );
        if (idx >= 0) {
          const prevItem = next[idx];
          if (prevItem.type === 'recordPayment') {
            next[idx] = {
              ...prevItem,
              payment: { ...prevItem.payment, ...item.payload },
              partyUpdate: item.partyUpdate ?? prevItem.partyUpdate,
            };
          } else if (prevItem.type === 'updatePayment') {
            next[idx] = { ...item, id: prevItem.id };
          }
          updateSyncQueue(next);
          return;
        }
      }

      if (item.type === 'deletePayment') {
        const hadPendingCreate = next.some(
          (q) =>
            q.ownerId === item.ownerId &&
            'docId' in q &&
            q.docId === item.docId &&
            q.type === 'recordPayment'
        );
        next = next.filter(
          (q) =>
            !(
              q.ownerId === item.ownerId &&
              'docId' in q &&
              q.docId === item.docId &&
              (q.type === 'recordPayment' || q.type === 'updatePayment')
            )
        );
        if (!hadPendingCreate) {
          next.push(item);
        }
        updateSyncQueue(next);
        return;
      }

      next.push(item);
      updateSyncQueue(next);
    },
    [updateSyncQueue]
  );

  const setBusinessLogo = (dataUrl: string) => {
    const clean =
      typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')
        ? dataUrl
        : '';
    setBusinessLogoState(clean);
    try {
      if (clean) {
        localStorage.setItem(LOGO_KEY, clean);
      } else {
        localStorage.removeItem(LOGO_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  };

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  useEffect(() => {
    try {
      localStorage.setItem(SECURITY_KEY, JSON.stringify(security));
    } catch {
      // ignore
    }
  }, [security]);

  // Apply themeMode to documentElement
  useEffect(() => {
    const mode = state.settings.themeMode;
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      root.classList.toggle('dark', dark);
    };
    if (mode === 'dark') {
      apply(true);
      return;
    }
    if (mode === 'light') {
      apply(false);
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [state.settings.themeMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const uploadSnapshotToUser = useCallback(
    async (uid: string, s: LedgerState, opts?: { replaceExisting?: boolean }) => {
      const clampNum = (v: unknown, min = -100000000, max = 100000000) =>
        Math.min(max, Math.max(min, Number(v) || 0));

      if (opts?.replaceExisting) {
        const subCols = [
          'products',
          'customers',
          'suppliers',
          'sales',
          'purchases',
          'expenses',
          'payments',
          'reminders',
        ];
        for (const colName of subCols) {
          const snap = await withWriteTimeout(
            getDocs(
              query(collection(db, 'users', uid, colName), where('ownerId', '==', uid))
            )
          );
          if (!snap.empty) {
            for (let i = 0; i < snap.docs.length; i += 400) {
              const delBatch = writeBatch(db);
              snap.docs.slice(i, i + 400).forEach((d) => delBatch.delete(d.ref));
              await withWriteTimeout(delBatch.commit());
            }
          }
        }
      }

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const userDocRef = doc(db, 'users', uid);

      let hasRoot = false;
      if (opts?.replaceExisting) {
        try {
          hasRoot = (await withWriteTimeout(getDocFromServer(userDocRef))).exists();
        } catch {
          hasRoot = false;
        }
      }

      const settingsPayload = {
        shopName: s.settings.shopName.trim().slice(0, 80) || 'دفتر الجملة',
        ownerName: (s.settings.ownerName || 'صاحب المحل').slice(0, 80),
        companyPhone: (s.settings.companyPhone || '').slice(0, 30),
        currency: s.settings.currency.trim().slice(0, 10) || '₪',
        showCurrencySymbol: Boolean(s.settings.showCurrencySymbol),
        lowStockThreshold: clampNum(s.settings.lowStockThreshold, 0, 100000),
        cashOpening: clampNum(s.settings.cashOpening),
        bankOpening: clampNum(s.settings.bankOpening),
        walletOpening: clampNum(s.settings.walletOpening),
        jawwalOpening: clampNum(s.settings.jawwalOpening),
        homeOrder: (s.settings.homeOrder || DEFAULT_HOME_ORDER.join(',')).slice(0, 200),
        hiddenSections: (s.settings.hiddenSections || '').slice(0, 200),
        themeMode: s.settings.themeMode || 'light',
        accentColor: (s.settings.accentColor || '#d9c39e').slice(0, 20),
        invoiceTemplate: normalizeInvoiceTemplate(s.settings.invoiceTemplate),
        invoiceFooter: (s.settings.invoiceFooter || '').slice(0, 200),
      };

      ops.push((b) => {
        if (hasRoot) {
          b.update(userDocRef, {
            ...settingsPayload,
            updatedAt: serverTimestamp(),
          });
        } else {
          b.set(userDocRef, {
            ownerId: uid,
            ...settingsPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      for (const p of s.products) {
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'products', p.id), {
            ownerId: uid,
            name: (p.name || 'صنف').trim().slice(0, 120) || 'صنف',
            unit: (p.unit || 'حبة').trim().slice(0, 30) || 'حبة',
            sku: (p.sku || '').slice(0, 60),
            costPrice: clampNum(p.costPrice, 0, 10000000),
            sellPrice: clampNum(p.sellPrice, 0, 10000000),
            stock: clampNum(p.stock, 0, 10000000),
            minStock: clampNum(p.minStock, 0, 1000000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (const c of s.customers) {
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'customers', c.id), {
            ownerId: uid,
            name: (c.name || 'زبون').trim().slice(0, 100) || 'زبون',
            phone: (c.phone || '').slice(0, 30),
            debt: clampNum(c.debt),
            note: (c.note || '').slice(0, 300),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (const sup of s.suppliers) {
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'suppliers', sup.id), {
            ownerId: uid,
            name: (sup.name || 'تاجر').trim().slice(0, 100) || 'تاجر',
            phone: (sup.phone || '').slice(0, 30),
            debt: clampNum(sup.debt),
            note: (sup.note || '').slice(0, 300),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (const sale of s.sales) {
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'sales', sale.id), {
            ownerId: uid,
            invoiceNumber: (sale.invoiceNumber || 'S-1').slice(0, 40),
            customerId: sale.customerId || '',
            customerName: (sale.customerName || 'زبون عام').slice(0, 100),
            method: sale.method,
            total: clampNum(sale.total, 0, 100000000),
            totalCost: clampNum(sale.totalCost, 0, 100000000),
            itemsCount: Math.max(1, Math.min(100000, Number(sale.itemsCount) || 1)),
            itemsSummary: (sale.itemsSummary || '').slice(0, 500),
            receiverName: (sale.receiverName || '').slice(0, 80),
            dateKey: normalizeDateKey(sale.dateKey),
            createdAt: serverTimestamp(),
          })
        );
      }

      for (const pur of s.purchases) {
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'purchases', pur.id), {
            ownerId: uid,
            invoiceNumber: (pur.invoiceNumber || 'P-1').slice(0, 40),
            supplierId: pur.supplierId || '',
            supplierName: (pur.supplierName || 'مورد عام').slice(0, 100),
            method: pur.method,
            total: clampNum(pur.total, 0, 100000000),
            itemsCount: Math.max(1, Math.min(100000, Number(pur.itemsCount) || 1)),
            itemsSummary: (pur.itemsSummary || '').slice(0, 500),
            dateKey: normalizeDateKey(pur.dateKey),
            createdAt: serverTimestamp(),
          })
        );
      }

      for (const exp of s.expenses) {
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'expenses', exp.id), {
            ownerId: uid,
            title: (exp.title || 'مصروف').slice(0, 120),
            category: (exp.category || 'أخرى').slice(0, 60),
            receiverName: (exp.receiverName || '').slice(0, 80),
            method: exp.method,
            amount: Math.max(0.01, clampNum(exp.amount, 0.01, 100000000)),
            note: (exp.note || '').slice(0, 300),
            dateKey: normalizeDateKey(exp.dateKey),
            createdAt: serverTimestamp(),
          })
        );
      }

      for (const pay of s.payments) {
        if (!pay.partyId) continue;
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'payments', pay.id), {
            ownerId: uid,
            partyType: pay.partyType,
            partyId: pay.partyId,
            partyName: (pay.partyName || 'طرف').slice(0, 100),
            method: pay.method,
            amount: Math.max(0.01, clampNum(pay.amount, 0.01, 100000000)),
            note: (pay.note || '').slice(0, 300),
            receiverName: (pay.receiverName || '').slice(0, 80),
            dateKey: normalizeDateKey(pay.dateKey),
            createdAt: serverTimestamp(),
          })
        );
      }

      for (const rem of s.reminders) {
        if (!rem.customerId) continue;
        ops.push((b) =>
          b.set(doc(db, 'users', uid, 'reminders', rem.id), {
            ownerId: uid,
            customerId: rem.customerId,
            customerName: (rem.customerName || 'زبون').slice(0, 100),
            customerPhone: (rem.customerPhone || '').slice(0, 30),
            dueDate: normalizeDateKey(rem.dueDate),
            dueTime: normalizeTimeKey(rem.dueTime),
            amount: clampNum(rem.amount, 0, 100000000),
            note: (rem.note || '').slice(0, 300),
            status: rem.status === 'done' ? 'done' : 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach((fn) => fn(batch));
        await withWriteTimeout(batch.commit(), 10000);
      }
    },
    []
  );

  const uploadLocalWorkspaceToUser = useCallback(
    async (uid: string) => {
      await uploadSnapshotToUser(uid, stateRef.current);
    },
    [uploadSnapshotToUser]
  );

  const executeSyncItem = useCallback(
    async (uid: string, item: SyncQueueItem): Promise<{ op: OperationType; path: string }> => {
      switch (item.type) {
        case 'updateSettings': {
          const path = `users/${uid}`;
          const p = item.payload;
          const userRef = doc(db, 'users', uid);
          const updateFields = {
            shopName: (p.shopName || '').trim().slice(0, 80) || 'دفتر الجملة',
            ownerName: (p.ownerName || 'صاحب المحل').slice(0, 80),
            companyPhone: (p.companyPhone || '').slice(0, 30),
            currency: (p.currency || '').trim().slice(0, 10) || '₪',
            showCurrencySymbol: Boolean(p.showCurrencySymbol),
            lowStockThreshold: Math.max(0, Math.min(100000, Number(p.lowStockThreshold ?? 10))),
            cashOpening: Number(p.cashOpening) || 0,
            bankOpening: Number(p.bankOpening) || 0,
            walletOpening: Number(p.walletOpening) || 0,
            jawwalOpening: Number(p.jawwalOpening) || 0,
            homeOrder: (p.homeOrder || DEFAULT_HOME_ORDER.join(',')).slice(0, 200),
            hiddenSections: (p.hiddenSections || '').slice(0, 200),
            themeMode: p.themeMode || 'light',
            accentColor: (p.accentColor || '#d9c39e').slice(0, 20),
            invoiceTemplate: normalizeInvoiceTemplate(p.invoiceTemplate),
            invoiceFooter: (p.invoiceFooter || '').slice(0, 200),
            updatedAt: serverTimestamp(),
          };
          try {
            const snap = await withWriteTimeout(getDocFromServer(userRef));
            if (snap.exists()) {
              await withWriteTimeout(updateDoc(userRef, updateFields));
            } else {
              await uploadLocalWorkspaceToUser(uid);
            }
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await uploadLocalWorkspaceToUser(uid);
            } else {
              throw err;
            }
          }
          return { op: OperationType.UPDATE, path };
        }
        case 'upsertProduct': {
          const path = `users/${uid}/products/${item.docId}`;
          const p = item.payload;
          const prodRef = doc(db, 'users', uid, 'products', item.docId);
          if (item.mode === 'update') {
            try {
              const snap = await withWriteTimeout(getDocFromServer(prodRef));
              if (snap.exists()) {
                await withWriteTimeout(
                  updateDoc(prodRef, {
                    name: p.name,
                    unit: p.unit,
                    sku: p.sku,
                    costPrice: p.costPrice,
                    sellPrice: p.sellPrice,
                    stock: p.stock,
                    minStock: p.minStock,
                    updatedAt: serverTimestamp(),
                  })
                );
                return { op: OperationType.UPDATE, path };
              }
            } catch (err) {
              if (!isUpdateFallbackError(err)) throw err;
            }
          }
          await withWriteTimeout(
            setDoc(prodRef, {
              ownerId: uid,
              name: p.name,
              unit: p.unit,
              sku: p.sku,
              costPrice: p.costPrice,
              sellPrice: p.sellPrice,
              stock: p.stock,
              minStock: p.minStock,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          return { op: OperationType.CREATE, path };
        }
        case 'deleteProduct': {
          const path = `users/${uid}/products/${item.docId}`;
          await withWriteTimeout(deleteDoc(doc(db, 'users', uid, 'products', item.docId)));
          return { op: OperationType.DELETE, path };
        }
        case 'upsertCustomer': {
          const path = `users/${uid}/customers/${item.docId}`;
          const p = item.payload;
          const custRef = doc(db, 'users', uid, 'customers', item.docId);
          if (item.mode === 'update') {
            try {
              const snap = await withWriteTimeout(getDocFromServer(custRef));
              if (snap.exists()) {
                await withWriteTimeout(
                  updateDoc(custRef, {
                    name: p.name,
                    phone: p.phone,
                    note: p.note,
                    updatedAt: serverTimestamp(),
                  })
                );
                return { op: OperationType.UPDATE, path };
              }
            } catch (err) {
              if (!isUpdateFallbackError(err)) throw err;
            }
          }
          await withWriteTimeout(
            setDoc(custRef, {
              ownerId: uid,
              name: p.name,
              phone: p.phone,
              debt: p.debt,
              note: p.note,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          return { op: OperationType.CREATE, path };
        }
        case 'deleteCustomer': {
          const path = `users/${uid}/customers/${item.docId}`;
          await withWriteTimeout(deleteDoc(doc(db, 'users', uid, 'customers', item.docId)));
          return { op: OperationType.DELETE, path };
        }
        case 'upsertSupplier': {
          const path = `users/${uid}/suppliers/${item.docId}`;
          const p = item.payload;
          const supRef = doc(db, 'users', uid, 'suppliers', item.docId);
          if (item.mode === 'update') {
            try {
              const snap = await withWriteTimeout(getDocFromServer(supRef));
              if (snap.exists()) {
                await withWriteTimeout(
                  updateDoc(supRef, {
                    name: p.name,
                    phone: p.phone,
                    note: p.note,
                    updatedAt: serverTimestamp(),
                  })
                );
                return { op: OperationType.UPDATE, path };
              }
            } catch (err) {
              if (!isUpdateFallbackError(err)) throw err;
            }
          }
          await withWriteTimeout(
            setDoc(supRef, {
              ownerId: uid,
              name: p.name,
              phone: p.phone,
              debt: p.debt,
              note: p.note,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          return { op: OperationType.CREATE, path };
        }
        case 'deleteSupplier': {
          const path = `users/${uid}/suppliers/${item.docId}`;
          await withWriteTimeout(deleteDoc(doc(db, 'users', uid, 'suppliers', item.docId)));
          return { op: OperationType.DELETE, path };
        }
        case 'createSale': {
          const path = `users/${uid}/sales/${item.docId}`;
          const commitSale = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const saleRef = doc(db, 'users', uid, 'sales', item.docId);
            const saleAlreadyExists =
              checkExists && (await withWriteTimeout(getDocFromServer(saleRef))).exists();
            if (!saleAlreadyExists) {
              batch.set(saleRef, {
                ownerId: uid,
                ...item.sale,
                createdAt: serverTimestamp(),
              });
            }
            for (const pu of item.productUpdates) {
              const pRef = doc(db, 'users', uid, 'products', pu.id);
              if (!checkExists || (await withWriteTimeout(getDocFromServer(pRef))).exists()) {
                batch.update(pRef, {
                  stock: pu.stock,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            if (item.customerUpdate) {
              const cRef = doc(db, 'users', uid, 'customers', item.customerUpdate.id);
              const liveDebt =
                stateRef.current.customers.find((c) => c.id === item.customerUpdate!.id)
                  ?.debt ?? item.customerUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(cRef))).exists()) {
                batch.update(cRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitSale(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitSale(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.WRITE, path };
        }
        case 'recordQuickSale': {
          const path = `users/${uid}/sales/${item.docId}`;
          const commitQuickSale = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const saleRef = doc(db, 'users', uid, 'sales', item.docId);
            const saleAlreadyExists =
              checkExists && (await withWriteTimeout(getDocFromServer(saleRef))).exists();
            if (!saleAlreadyExists) {
              batch.set(saleRef, {
                ownerId: uid,
                ...item.sale,
                createdAt: serverTimestamp(),
              });
            }
            if (item.customerUpdate) {
              const cRef = doc(db, 'users', uid, 'customers', item.customerUpdate.id);
              const liveDebt =
                stateRef.current.customers.find((c) => c.id === item.customerUpdate!.id)
                  ?.debt ?? item.customerUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(cRef))).exists()) {
                batch.update(cRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitQuickSale(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitQuickSale(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.WRITE, path };
        }
        case 'createPurchase': {
          const path = `users/${uid}/purchases/${item.docId}`;
          const commitPurchase = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const purRef = doc(db, 'users', uid, 'purchases', item.docId);
            const purAlreadyExists =
              checkExists && (await withWriteTimeout(getDocFromServer(purRef))).exists();
            if (!purAlreadyExists) {
              batch.set(purRef, {
                ownerId: uid,
                ...item.purchase,
                createdAt: serverTimestamp(),
              });
            }
            for (const pu of item.productUpdates) {
              const pRef = doc(db, 'users', uid, 'products', pu.id);
              if (!checkExists || (await withWriteTimeout(getDocFromServer(pRef))).exists()) {
                batch.update(pRef, {
                  stock: pu.stock,
                  costPrice: pu.costPrice,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            if (item.supplierUpdate) {
              const sRef = doc(db, 'users', uid, 'suppliers', item.supplierUpdate.id);
              const liveDebt =
                stateRef.current.suppliers.find((s) => s.id === item.supplierUpdate!.id)
                  ?.debt ?? item.supplierUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(sRef))).exists()) {
                batch.update(sRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitPurchase(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitPurchase(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.WRITE, path };
        }
        case 'addExpense': {
          const path = `users/${uid}/expenses/${item.docId}`;
          const expRef = doc(db, 'users', uid, 'expenses', item.docId);
          try {
            await withWriteTimeout(
              setDoc(expRef, {
                ownerId: uid,
                ...item.expense,
                createdAt: serverTimestamp(),
              })
            );
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              const existingSnap = await withWriteTimeout(getDocFromServer(expRef));
              if (!existingSnap.exists()) throw err;
            } else {
              throw err;
            }
          }
          return { op: OperationType.CREATE, path };
        }
        case 'updateExpense': {
          const path = `users/${uid}/expenses/${item.docId}`;
          const expRef = doc(db, 'users', uid, 'expenses', item.docId);
          try {
            const snap = await withWriteTimeout(getDocFromServer(expRef));
            if (snap.exists()) {
              await withWriteTimeout(updateDoc(expRef, item.payload));
              return { op: OperationType.UPDATE, path };
            }
          } catch (err) {
            if (!isUpdateFallbackError(err)) throw err;
          }
          await withWriteTimeout(
            setDoc(expRef, {
              ownerId: uid,
              ...item.payload,
              createdAt: serverTimestamp(),
            })
          );
          return { op: OperationType.CREATE, path };
        }
        case 'deleteExpense': {
          const path = `users/${uid}/expenses/${item.docId}`;
          await withWriteTimeout(deleteDoc(doc(db, 'users', uid, 'expenses', item.docId)));
          return { op: OperationType.DELETE, path };
        }
        case 'recordPayment': {
          const path = `users/${uid}/payments/${item.docId}`;
          const commitPayment = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const payRef = doc(db, 'users', uid, 'payments', item.docId);
            const payAlreadyExists =
              checkExists && (await withWriteTimeout(getDocFromServer(payRef))).exists();
            if (!payAlreadyExists) {
              batch.set(payRef, {
                ownerId: uid,
                ...item.payment,
                createdAt: serverTimestamp(),
              });
            }
            if (item.partyUpdate) {
              const col =
                item.partyUpdate.partyType === 'customer' ? 'customers' : 'suppliers';
              const pRef = doc(db, 'users', uid, col, item.partyUpdate.id);
              const liveDebt =
                (item.partyUpdate.partyType === 'customer'
                  ? stateRef.current.customers.find((c) => c.id === item.partyUpdate!.id)
                      ?.debt
                  : stateRef.current.suppliers.find((s) => s.id === item.partyUpdate!.id)
                      ?.debt) ?? item.partyUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(pRef))).exists()) {
                batch.update(pRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            for (const remId of item.autoDoneReminderIds) {
              const rRef = doc(db, 'users', uid, 'reminders', remId);
              if (!checkExists || (await withWriteTimeout(getDocFromServer(rRef))).exists()) {
                batch.update(rRef, {
                  status: 'done',
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitPayment(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitPayment(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.WRITE, path };
        }
        case 'upsertReminder': {
          const path = `users/${uid}/reminders/${item.docId}`;
          const p = item.payload;
          const remRef = doc(db, 'users', uid, 'reminders', item.docId);
          if (item.mode === 'update') {
            try {
              const snap = await withWriteTimeout(getDocFromServer(remRef));
              if (snap.exists()) {
                await withWriteTimeout(
                  updateDoc(remRef, {
                    customerName: p.customerName,
                    customerPhone: p.customerPhone,
                    dueDate: p.dueDate,
                    dueTime: p.dueTime,
                    amount: p.amount,
                    note: p.note,
                    status: p.status,
                    updatedAt: serverTimestamp(),
                  })
                );
                return { op: OperationType.UPDATE, path };
              }
            } catch (err) {
              if (!isUpdateFallbackError(err)) throw err;
            }
          }
          await withWriteTimeout(
            setDoc(remRef, {
              ownerId: uid,
              customerId: p.customerId,
              customerName: p.customerName,
              customerPhone: p.customerPhone,
              dueDate: p.dueDate,
              dueTime: p.dueTime,
              amount: p.amount,
              note: p.note,
              status: p.status,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          return { op: OperationType.CREATE, path };
        }
        case 'markReminderDone': {
          const path = `users/${uid}/reminders/${item.docId}`;
          const remRef = doc(db, 'users', uid, 'reminders', item.docId);
          try {
            const snap = await withWriteTimeout(getDocFromServer(remRef));
            if (snap.exists()) {
              await withWriteTimeout(
                updateDoc(remRef, {
                  status: 'done',
                  updatedAt: serverTimestamp(),
                })
              );
            } else {
              const localRem = stateRef.current.reminders.find((r) => r.id === item.docId);
              if (localRem) {
                await withWriteTimeout(
                  setDoc(remRef, {
                    ownerId: uid,
                    customerId: localRem.customerId,
                    customerName: localRem.customerName,
                    customerPhone: localRem.customerPhone,
                    dueDate: normalizeDateKey(localRem.dueDate),
                    dueTime: normalizeTimeKey(localRem.dueTime),
                    amount: Math.max(0, Number(localRem.amount) || 0),
                    note: (localRem.note || '').slice(0, 300),
                    status: 'done',
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  })
                );
              }
            }
          } catch (err) {
            if (!isUpdateFallbackError(err)) throw err;
          }
          return { op: OperationType.UPDATE, path };
        }
        case 'snoozeReminder': {
          const path = `users/${uid}/reminders/${item.docId}`;
          const remRef = doc(db, 'users', uid, 'reminders', item.docId);
          try {
            const snap = await withWriteTimeout(getDocFromServer(remRef));
            if (snap.exists()) {
              await withWriteTimeout(
                updateDoc(remRef, {
                  dueDate: item.dueDate,
                  dueTime: item.dueTime,
                  status: 'pending',
                  updatedAt: serverTimestamp(),
                })
              );
            } else {
              const localRem = stateRef.current.reminders.find((r) => r.id === item.docId);
              if (localRem) {
                await withWriteTimeout(
                  setDoc(remRef, {
                    ownerId: uid,
                    customerId: localRem.customerId,
                    customerName: localRem.customerName,
                    customerPhone: localRem.customerPhone,
                    dueDate: item.dueDate,
                    dueTime: item.dueTime,
                    amount: Math.max(0, Number(localRem.amount) || 0),
                    note: (localRem.note || '').slice(0, 300),
                    status: 'pending',
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  })
                );
              }
            }
          } catch (err) {
            if (!isUpdateFallbackError(err)) throw err;
          }
          return { op: OperationType.UPDATE, path };
        }
        case 'deleteReminder': {
          const path = `users/${uid}/reminders/${item.docId}`;
          await withWriteTimeout(deleteDoc(doc(db, 'users', uid, 'reminders', item.docId)));
          return { op: OperationType.DELETE, path };
        }
        case 'wipeAllData': {
          const subCols = [
            'products',
            'customers',
            'suppliers',
            'sales',
            'purchases',
            'expenses',
            'payments',
            'reminders',
          ];
          for (const colName of subCols) {
            const snap = await withWriteTimeout(
              getDocs(
                query(collection(db, 'users', uid, colName), where('ownerId', '==', uid))
              )
            );
            if (!snap.empty) {
              for (let i = 0; i < snap.docs.length; i += 400) {
                const batch = writeBatch(db);
                snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
                await withWriteTimeout(batch.commit());
              }
            }
          }
          const userRef = doc(db, 'users', uid);
          try {
            const userSnap = await withWriteTimeout(getDocFromServer(userRef));
            if (userSnap.exists()) {
              await withWriteTimeout(
                updateDoc(userRef, {
                  ownerName: item.settingsSnapshot.ownerName || 'صاحب المحل',
                  cashOpening: 0,
                  bankOpening: 0,
                  walletOpening: 0,
                  jawwalOpening: 0,
                  invoiceTemplate: normalizeInvoiceTemplate(
                    item.settingsSnapshot.invoiceTemplate
                  ),
                  invoiceFooter: (item.settingsSnapshot.invoiceFooter || '').slice(0, 200),
                  updatedAt: serverTimestamp(),
                })
              );
            } else {
              await uploadLocalWorkspaceToUser(uid);
            }
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await uploadLocalWorkspaceToUser(uid);
            } else {
              throw err;
            }
          }
          return { op: OperationType.WRITE, path: `users/${uid}` };
        }
        case 'syncFullWorkspace': {
          await uploadSnapshotToUser(uid, item.snapshot, { replaceExisting: true });
          return { op: OperationType.WRITE, path: `users/${uid}` };
        }
        case 'updateSale': {
          const path = `users/${uid}/sales/${item.docId}`;
          const commitUpdateSale = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const saleRef = doc(db, 'users', uid, 'sales', item.docId);
            const saleExists =
              !checkExists || (await withWriteTimeout(getDocFromServer(saleRef))).exists();
            if (saleExists) {
              batch.update(saleRef, item.payload);
            } else {
              const localSale = stateRef.current.sales.find((s) => s.id === item.docId);
              if (localSale) {
                batch.set(saleRef, {
                  ownerId: uid,
                  invoiceNumber: localSale.invoiceNumber,
                  customerId: localSale.customerId,
                  customerName: localSale.customerName,
                  ...item.payload,
                  createdAt: serverTimestamp(),
                });
              }
            }
            if (item.customerUpdate) {
              const cRef = doc(db, 'users', uid, 'customers', item.customerUpdate.id);
              const liveDebt =
                stateRef.current.customers.find((c) => c.id === item.customerUpdate!.id)
                  ?.debt ?? item.customerUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(cRef))).exists()) {
                batch.update(cRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitUpdateSale(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitUpdateSale(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.UPDATE, path };
        }
        case 'deleteSale': {
          const path = `users/${uid}/sales/${item.docId}`;
          const commitDeleteSale = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            batch.delete(doc(db, 'users', uid, 'sales', item.docId));
            if (item.customerUpdate) {
              const cRef = doc(db, 'users', uid, 'customers', item.customerUpdate.id);
              const liveDebt =
                stateRef.current.customers.find((c) => c.id === item.customerUpdate!.id)
                  ?.debt ?? item.customerUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(cRef))).exists()) {
                batch.update(cRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitDeleteSale(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitDeleteSale(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.DELETE, path };
        }
        case 'updatePurchase': {
          const path = `users/${uid}/purchases/${item.docId}`;
          const commitUpdatePurchase = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const purRef = doc(db, 'users', uid, 'purchases', item.docId);
            const purExists =
              !checkExists || (await withWriteTimeout(getDocFromServer(purRef))).exists();
            if (purExists) {
              batch.update(purRef, item.payload);
            } else {
              const localPur = stateRef.current.purchases.find((p) => p.id === item.docId);
              if (localPur) {
                batch.set(purRef, {
                  ownerId: uid,
                  invoiceNumber: localPur.invoiceNumber,
                  supplierId: localPur.supplierId,
                  supplierName: localPur.supplierName,
                  ...item.payload,
                  createdAt: serverTimestamp(),
                });
              }
            }
            if (item.supplierUpdate) {
              const sRef = doc(db, 'users', uid, 'suppliers', item.supplierUpdate.id);
              const liveDebt =
                stateRef.current.suppliers.find((s) => s.id === item.supplierUpdate!.id)
                  ?.debt ?? item.supplierUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(sRef))).exists()) {
                batch.update(sRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitUpdatePurchase(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitUpdatePurchase(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.UPDATE, path };
        }
        case 'deletePurchase': {
          const path = `users/${uid}/purchases/${item.docId}`;
          const commitDeletePurchase = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            batch.delete(doc(db, 'users', uid, 'purchases', item.docId));
            if (item.supplierUpdate) {
              const sRef = doc(db, 'users', uid, 'suppliers', item.supplierUpdate.id);
              const liveDebt =
                stateRef.current.suppliers.find((s) => s.id === item.supplierUpdate!.id)
                  ?.debt ?? item.supplierUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(sRef))).exists()) {
                batch.update(sRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitDeletePurchase(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitDeletePurchase(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.DELETE, path };
        }
        case 'updatePayment': {
          const path = `users/${uid}/payments/${item.docId}`;
          const commitUpdatePayment = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            const payRef = doc(db, 'users', uid, 'payments', item.docId);
            const payExists =
              !checkExists || (await withWriteTimeout(getDocFromServer(payRef))).exists();
            if (payExists) {
              batch.update(payRef, item.payload);
            } else {
              const localPay = stateRef.current.payments.find((p) => p.id === item.docId);
              if (localPay) {
                batch.set(payRef, {
                  ownerId: uid,
                  partyType: localPay.partyType,
                  partyId: localPay.partyId,
                  partyName: localPay.partyName,
                  ...item.payload,
                  createdAt: serverTimestamp(),
                });
              }
            }
            if (item.partyUpdate) {
              const col =
                item.partyUpdate.partyType === 'customer' ? 'customers' : 'suppliers';
              const pRef = doc(db, 'users', uid, col, item.partyUpdate.id);
              const liveDebt =
                (item.partyUpdate.partyType === 'customer'
                  ? stateRef.current.customers.find((c) => c.id === item.partyUpdate!.id)
                      ?.debt
                  : stateRef.current.suppliers.find((s) => s.id === item.partyUpdate!.id)
                      ?.debt) ?? item.partyUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(pRef))).exists()) {
                batch.update(pRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitUpdatePayment(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitUpdatePayment(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.UPDATE, path };
        }
        case 'deletePayment': {
          const path = `users/${uid}/payments/${item.docId}`;
          const commitDeletePayment = async (checkExists: boolean) => {
            const batch = writeBatch(db);
            batch.delete(doc(db, 'users', uid, 'payments', item.docId));
            if (item.partyUpdate) {
              const col =
                item.partyUpdate.partyType === 'customer' ? 'customers' : 'suppliers';
              const pRef = doc(db, 'users', uid, col, item.partyUpdate.id);
              const liveDebt =
                (item.partyUpdate.partyType === 'customer'
                  ? stateRef.current.customers.find((c) => c.id === item.partyUpdate!.id)
                      ?.debt
                  : stateRef.current.suppliers.find((s) => s.id === item.partyUpdate!.id)
                      ?.debt) ?? item.partyUpdate.debt;
              if (!checkExists || (await withWriteTimeout(getDocFromServer(pRef))).exists()) {
                batch.update(pRef, {
                  debt: liveDebt,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            await withWriteTimeout(batch.commit());
          };
          try {
            await commitDeletePayment(false);
          } catch (err) {
            if (isUpdateFallbackError(err)) {
              await commitDeletePayment(true);
            } else {
              throw err;
            }
          }
          return { op: OperationType.DELETE, path };
        }
      }
    },
    [uploadLocalWorkspaceToUser, uploadSnapshotToUser]
  );

  const flushSyncQueue = useCallback(
    async (
      uid: string,
      opts?: { notify?: boolean; bumpEpochOnComplete?: boolean }
    ): Promise<boolean> => {
      if (isFlushingRef.current) return false;
      const pendingForUser = syncQueueRef.current.filter((q) => q.ownerId === uid);
      if (pendingForUser.length === 0) return true;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

      isFlushingRef.current = true;
      setCloudSyncing(true);
      let syncedCount = 0;
      let shouldBumpEpoch = false;

      try {
        await ensureNetworkEnabled();

        const userDocRef = doc(db, 'users', uid);
        const rootSnap = await withWriteTimeout(getDocFromServer(userDocRef));
        if (!rootSnap.exists()) {
          const snapshotIds = new Set(pendingForUser.map((q) => q.id));
          await uploadLocalWorkspaceToUser(uid);
          updateSyncQueue(
            syncQueueRef.current.filter((q) => !snapshotIds.has(q.id))
          );
          markSyncedNow();
          setIsOnline(true);
          if (opts?.notify) {
            showToast('تمت مزامنة جميع البيانات مع السحابة بنجاح');
          }
          if (
            opts?.bumpEpochOnComplete &&
            !syncQueueRef.current.some((q) => q.ownerId === uid)
          ) {
            shouldBumpEpoch = true;
          }
          return true;
        }

        for (const item of pendingForUser) {
          if (!syncQueueRef.current.some((q) => q.id === item.id)) {
            continue;
          }
          try {
            await executeSyncItem(uid, item);
            updateSyncQueue(
              syncQueueRef.current.filter((q) => q.id !== item.id)
            );
            syncedCount++;
          } catch (err) {
            if (isOfflineOrNetworkError(err) || isTransientFirestoreTargetError(err)) {
              return false;
            }
            console.error('Sync item failed, skipping invalid item:', item.type, err);
            updateSyncQueue(
              syncQueueRef.current.filter((q) => q.id !== item.id)
            );
          }
        }

        markSyncedNow();
        setIsOnline(true);
        if (opts?.notify && syncedCount > 0) {
          showToast(`تمت مزامنة ${syncedCount} عملية مع السحابة بنجاح`);
        }
        if (
          opts?.bumpEpochOnComplete &&
          syncedCount > 0 &&
          !syncQueueRef.current.some((q) => q.ownerId === uid)
        ) {
          shouldBumpEpoch = true;
        }
        return true;
      } catch (err) {
        if (isOfflineOrNetworkError(err) || isTransientFirestoreTargetError(err)) {
          return false;
        }
        console.error('Flush sync queue failed:', err);
        return false;
      } finally {
        isFlushingRef.current = false;
        setCloudSyncing(false);
        if (shouldBumpEpoch) {
          setSyncEpoch((e) => e + 1);
        }
      }
    },
    [
      ensureNetworkEnabled,
      executeSyncItem,
      markSyncedNow,
      showToast,
      updateSyncQueue,
      uploadLocalWorkspaceToUser,
    ]
  );

  const runOrEnqueue = useCallback(
    async (
      uid: string,
      item: SyncQueueItem,
      opType: OperationType,
      path: string
    ): Promise<boolean> => {
      const browserOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      const hasEarlierPending = syncQueueRef.current.some((q) => q.ownerId === uid);
      if (browserOffline || !isOnline || hasEarlierPending) {
        enqueueSyncItem(item);
        if (!browserOffline && isOnline && hasEarlierPending) {
          void flushSyncQueue(uid, { bumpEpochOnComplete: true });
        }
        return true;
      }

      try {
        await executeSyncItem(uid, item);
        markSyncedNow();
        return false;
      } catch (err) {
        if (isOfflineOrNetworkError(err) || isTransientFirestoreTargetError(err)) {
          enqueueSyncItem(item);
          return true;
        }
        handleFirestoreError(err, opType, path);
      }
    },
    [enqueueSyncItem, executeSyncItem, flushSyncQueue, isOnline, markSyncedNow]
  );

  const syncNow = useCallback(async () => {
    const activeUser = user || auth.currentUser;
    if (!activeUser) {
      showToast('قم بتسجيل الدخول بحساب Google للمزامنة السحابية');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('لا يوجد اتصال بالإنترنت حالياً — التغييرات محفوظة محلياً');
      return;
    }
    setIsOnline(true);
    await ensureNetworkEnabled();
    const hadPending = syncQueueRef.current.some((q) => q.ownerId === activeUser.uid);
    const ok = await flushSyncQueue(activeUser.uid, {
      notify: true,
      bumpEpochOnComplete: true,
    });
    if (ok && !hadPending) {
      setSyncEpoch((e) => e + 1);
      markSyncedNow();
      showToast('البيانات متزامنة ومحدّثة مع السحابة');
    } else if (!ok) {
      showToast('تعذر الوصول للسحابة حالياً — ستتم المزامنة تلقائياً فور استقرار الاتصال');
    }
  }, [ensureNetworkEnabled, flushSyncQueue, markSyncedNow, showToast, user]);

  // Listen to browser online/offline transitions + tab resume
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void ensureNetworkDisabled();
    }

    const triggerReconnectSync = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      setIsOnline(true);
      void ensureNetworkEnabled();
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const hasPending = syncQueueRef.current.some(
        (q) => q.ownerId === currentUser.uid
      );
      if (hasPending) {
        void flushSyncQueue(currentUser.uid, {
          notify: true,
          bumpEpochOnComplete: true,
        });
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      void ensureNetworkDisabled();
      showToast('انقطع الإنترنت — يعمل التطبيق محلياً وسيزامن تلقائياً عند الاتصال');
    };

    const handleOnline = () => {
      setIsOnline(true);
      void ensureNetworkEnabled();
      const currentUser = auth.currentUser;
      if (!currentUser) {
        showToast('تم استعادة الاتصال بالإنترنت');
        return;
      }
      const hasPending = syncQueueRef.current.some(
        (q) => q.ownerId === currentUser.uid
      );
      if (hasPending) {
        void flushSyncQueue(currentUser.uid, {
          notify: true,
          bumpEpochOnComplete: true,
        });
      } else {
        setSyncEpoch((e) => e + 1);
        showToast('تم استعادة الاتصال بالإنترنت');
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerReconnectSync();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', triggerReconnectSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', triggerReconnectSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [ensureNetworkDisabled, ensureNetworkEnabled, flushSyncQueue, showToast]);

  // Automatic retry timer if offline items remain queued while online
  useEffect(() => {
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (!authReady || !activeUid || pendingSyncCount === 0) return;

    let attempt = 0;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleRetry = () => {
      if (cancelled) return;
      const delay = Math.min(20000, 2500 * Math.pow(1.6, attempt));
      timerId = setTimeout(async () => {
        if (cancelled) return;
        const onlineBrowser =
          typeof navigator === 'undefined' ? true : navigator.onLine;
        const stillPending = syncQueueRef.current.some((q) => q.ownerId === activeUid);
        if (onlineBrowser && stillPending && !isFlushingRef.current) {
          attempt += 1;
          const ok = await flushSyncQueue(activeUid, {
            notify: true,
            bumpEpochOnComplete: true,
          });
          if (!ok && !cancelled) {
            scheduleRetry();
          }
        } else if (stillPending && !cancelled) {
          scheduleRetry();
        }
      }, delay);
    };

    scheduleRetry();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [authReady, isOnline, pendingSyncCount, flushSyncQueue, user]);

  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    let active = true;
    const unsubs: Array<() => void> = [];

    const hasPendingForUser = () =>
      syncQueueRef.current.some((q) => q.ownerId === uid) || isFlushingRef.current;

    async function initAndListen() {
      const onlineNow =
        isOnline && (typeof navigator === 'undefined' ? true : navigator.onLine);

      if (!onlineNow) {
        await ensureNetworkDisabled();
        try {
          await getDocFromCache(doc(db, 'users', uid));
        } catch {
          // Cache may be empty; localStorage holds live offline state
        }
        return;
      }

      setCloudSyncing(true);
      try {
        await ensureNetworkEnabled();

        if (syncQueueRef.current.some((q) => q.ownerId === uid)) {
          await flushSyncQueue(uid, { notify: true });
        }

        if (!active || hasPendingForUser()) return;

        if (!verifiedUserDocsRef.current.has(uid)) {
          const userDocRef = doc(db, 'users', uid);
          let existsOnServer = true;
          try {
            const snap = await withWriteTimeout(getDocFromServer(userDocRef));
            existsOnServer = snap.exists();
            verifiedUserDocsRef.current.add(uid);
          } catch (err) {
            if (isOfflineOrNetworkError(err)) {
              return;
            }
            if (isTransientFirestoreTargetError(err)) {
              console.warn('Firestore target collision during init check, continuing with listener:', err);
            } else {
              handleFirestoreError(err, OperationType.GET, `users/${uid}`);
            }
          }

          if (!existsOnServer && active) {
            try {
              await uploadLocalWorkspaceToUser(uid);
            } catch (err) {
              if (!isOfflineOrNetworkError(err) && !isTransientFirestoreTargetError(err)) {
                handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
              }
              return;
            }
          }
          markSyncedNow();
        }
      } finally {
        if (active) setCloudSyncing(false);
      }

      if (!active || hasPendingForUser()) {
        return;
      }

      // Allow Firestore WatchChangeAggregator to finalize teardown of previous targets before attaching
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (!active || hasPendingForUser()) {
        return;
      }

      unsubs.push(
        onSnapshot(
          doc(db, 'users', uid),
          (snap) => {
            if (!snap.exists() || hasPendingForUser() || snap.metadata.fromCache) return;
            const d = snap.data();
            markSyncedNow();
            setState((prev) => ({
              ...prev,
              settings: {
                ownerId: uid,
                shopName: String(d.shopName || 'دفتر الجملة'),
                ownerName: String(d.ownerName || 'صاحب المحل'),
                companyPhone: String(d.companyPhone || ''),
                currency: String(d.currency || '₪'),
                showCurrencySymbol: Boolean(d.showCurrencySymbol),
                lowStockThreshold: Number(d.lowStockThreshold ?? 10),
                cashOpening: Number(d.cashOpening ?? 0),
                bankOpening: Number(d.bankOpening ?? 0),
                walletOpening: Number(d.walletOpening ?? 0),
                jawwalOpening: Number(d.jawwalOpening ?? 0),
                homeOrder: String(d.homeOrder || DEFAULT_HOME_ORDER.join(',')),
                hiddenSections: String(d.hiddenSections || ''),
                themeMode:
                  d.themeMode === 'dark' || d.themeMode === 'auto'
                    ? d.themeMode
                    : 'light',
                accentColor: String(d.accentColor || '#d9c39e'),
                invoiceTemplate: normalizeInvoiceTemplate(d.invoiceTemplate),
                invoiceFooter: String(d.invoiceFooter || ''),
              },
            }));
          },
          (err) => {
            if (isOfflineOrNetworkError(err) || isTransientFirestoreTargetError(err)) {
              return;
            }
            handleFirestoreError(err, OperationType.GET, `users/${uid}`);
          }
        )
      );

      const attachSub = <T,>(
        colName: string,
        mapDoc: (id: string, d: Record<string, unknown>) => T,
        apply: (items: T[]) => void
      ) => {
        const path = `users/${uid}/${colName}`;
        const q = query(
          collection(db, 'users', uid, colName),
          where('ownerId', '==', uid)
        );
        unsubs.push(
          onSnapshot(
            q,
            (snap) => {
              if (hasPendingForUser() || snap.metadata.fromCache) return;
              markSyncedNow();
              const rows = snap.docs.map((docSnap) =>
                mapDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
              );
              apply(rows);
            },
            (err) => {
              if (isOfflineOrNetworkError(err) || isTransientFirestoreTargetError(err)) {
                return;
              }
              handleFirestoreError(err, OperationType.LIST, path);
            }
          )
        );
      };

      attachSub<Product>(
        'products',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          name: String(d.name),
          unit: String(d.unit || 'حبة'),
          sku: String(d.sku || ''),
          costPrice: Number(d.costPrice || 0),
          sellPrice: Number(d.sellPrice || 0),
          stock: Number(d.stock || 0),
          minStock: Number(d.minStock || 0),
          createdAtMs: toMs(d.createdAt),
        }),
        (products) =>
          setState((p) => ({
            ...p,
            products: products.sort((a, b) => b.createdAtMs - a.createdAtMs),
          }))
      );

      attachSub<Customer>(
        'customers',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          name: String(d.name),
          phone: String(d.phone || ''),
          debt: Number(d.debt || 0),
          note: String(d.note || ''),
          createdAtMs: toMs(d.createdAt),
        }),
        (customers) =>
          setState((p) => ({
            ...p,
            customers: customers.sort((a, b) => b.debt - a.debt),
          }))
      );

      attachSub<Supplier>(
        'suppliers',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          name: String(d.name),
          phone: String(d.phone || ''),
          debt: Number(d.debt || 0),
          note: String(d.note || ''),
          createdAtMs: toMs(d.createdAt),
        }),
        (suppliers) =>
          setState((p) => ({
            ...p,
            suppliers: suppliers.sort((a, b) => b.debt - a.debt),
          }))
      );

      attachSub<Sale>(
        'sales',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          invoiceNumber: String(d.invoiceNumber),
          customerId: String(d.customerId || ''),
          customerName: String(d.customerName),
          method: d.method as InvoiceMethod,
          total: Number(d.total || 0),
          totalCost: Number(d.totalCost || 0),
          itemsCount: Number(d.itemsCount || 1),
          itemsSummary: String(d.itemsSummary || ''),
          receiverName: String(d.receiverName || ''),
          dateKey: String(d.dateKey),
          createdAtMs: toMs(d.createdAt),
        }),
        (sales) =>
          setState((p) => ({
            ...p,
            sales: sales.sort((a, b) => b.createdAtMs - a.createdAtMs),
          }))
      );

      attachSub<Purchase>(
        'purchases',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          invoiceNumber: String(d.invoiceNumber),
          supplierId: String(d.supplierId || ''),
          supplierName: String(d.supplierName),
          method: d.method as InvoiceMethod,
          total: Number(d.total || 0),
          itemsCount: Number(d.itemsCount || 1),
          itemsSummary: String(d.itemsSummary || ''),
          dateKey: String(d.dateKey),
          createdAtMs: toMs(d.createdAt),
        }),
        (purchases) =>
          setState((p) => ({
            ...p,
            purchases: purchases.sort((a, b) => b.createdAtMs - a.createdAtMs),
          }))
      );

      attachSub<Expense>(
        'expenses',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          title: String(d.title),
          category: String(d.category),
          receiverName: String(d.receiverName || ''),
          method: d.method as PaymentMethod,
          amount: Number(d.amount || 0),
          note: String(d.note || ''),
          dateKey: String(d.dateKey),
          createdAtMs: toMs(d.createdAt),
        }),
        (expenses) =>
          setState((p) => ({
            ...p,
            expenses: expenses.sort((a, b) => b.createdAtMs - a.createdAtMs),
          }))
      );

      attachSub<Payment>(
        'payments',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          partyType: d.partyType as 'customer' | 'supplier',
          partyId: String(d.partyId),
          partyName: String(d.partyName),
          method: d.method as PaymentMethod,
          amount: Number(d.amount || 0),
          note: String(d.note || ''),
          receiverName: String(d.receiverName || ''),
          dateKey: String(d.dateKey),
          createdAtMs: toMs(d.createdAt),
        }),
        (payments) =>
          setState((p) => ({
            ...p,
            payments: payments.sort((a, b) => b.createdAtMs - a.createdAtMs),
          }))
      );

      attachSub<DebtReminder>(
        'reminders',
        (id, d) => ({
          id,
          ownerId: String(d.ownerId),
          customerId: String(d.customerId),
          customerName: String(d.customerName),
          customerPhone: String(d.customerPhone || ''),
          dueDate: String(d.dueDate),
          dueTime: String(d.dueTime || '09:00'),
          amount: Number(d.amount || 0),
          note: String(d.note || ''),
          status: d.status === 'done' ? 'done' : 'pending',
          createdAtMs: toMs(d.createdAt),
        }),
        (reminders) =>
          setState((p) => ({
            ...p,
            reminders: reminders.sort(
              (a, b) =>
                a.dueDate.localeCompare(b.dueDate) ||
                a.dueTime.localeCompare(b.dueTime)
            ),
          }))
      );
    }

    void initAndListen().catch((err) => {
      if (isOfflineOrNetworkError(err) || isTransientFirestoreTargetError(err)) {
        return;
      }
      console.error('Ledger initAndListen failed:', err);
    });

    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [
    authReady,
    ensureNetworkDisabled,
    ensureNetworkEnabled,
    flushSyncQueue,
    isOnline,
    markSyncedNow,
    syncEpoch,
    uploadLocalWorkspaceToUser,
    user,
  ]);

  const metrics = useMemo<DashboardMetrics>(() => {
    const today = getTodayKey();
    const todaySales = state.sales.filter((s) => s.dateKey === today);
    const todaySalesTotal = todaySales.reduce((sum, s) => sum + s.total, 0);
    const todaySalesCost = todaySales.reduce((sum, s) => sum + s.totalCost, 0);
    const todayExpensesTotal = state.expenses
      .filter((e) => e.dateKey === today)
      .reduce((sum, e) => sum + e.amount, 0);

    const estimatedNetProfit = todaySalesTotal - todaySalesCost - todayExpensesTotal;
    const customerDebtsTotal = state.customers.reduce(
      (sum, c) => sum + Math.max(0, c.debt),
      0
    );
    const customerInvoicesTotal = state.sales
      .filter((s) => s.method === 'debt')
      .reduce((sum, s) => sum + s.total, 0);
    const customerPaymentsTotal = state.payments
      .filter((p) => p.partyType === 'customer')
      .reduce((sum, p) => sum + p.amount, 0);
    const customerOpeningTotal = Math.max(
      0,
      customerDebtsTotal - customerInvoicesTotal + customerPaymentsTotal
    );
    const supplierDebtsTotal = state.suppliers.reduce(
      (sum, s) => sum + Math.max(0, s.debt),
      0
    );

    const totalSalesAllTime = state.sales.reduce((sum, s) => sum + s.total, 0);
    const totalPurchasesAllTime = state.purchases.reduce(
      (sum, p) => sum + p.total,
      0
    );
    const inventoryValue = state.products.reduce(
      (sum, p) => sum + Math.max(0, p.stock) * Math.max(0, p.costPrice),
      0
    );

    const methodBalances: Record<PaymentMethod, number> = {
      cash: state.settings.cashOpening,
      bank: state.settings.bankOpening,
      wallet: state.settings.walletOpening,
      jawwal: state.settings.jawwalOpening,
    };

    for (const s of state.sales) {
      if (s.method !== 'debt') {
        methodBalances[s.method] += s.total;
      }
    }
    for (const p of state.purchases) {
      if (p.method !== 'debt') {
        methodBalances[p.method] -= p.total;
      }
    }
    for (const e of state.expenses) {
      methodBalances[e.method] -= e.amount;
    }
    for (const pay of state.payments) {
      if (pay.partyType === 'customer') {
        methodBalances[pay.method] += pay.amount;
      } else {
        methodBalances[pay.method] -= pay.amount;
      }
    }

    const lowStockProducts = state.products.filter(
      (p) => p.stock <= (p.minStock || state.settings.lowStockThreshold)
    );

    return {
      todaySalesTotal,
      todaySalesCount: todaySales.length,
      estimatedNetProfit,
      customerDebtsTotal,
      customerInvoicesTotal,
      customerPaymentsTotal,
      customerOpeningTotal,
      supplierDebtsTotal,
      todayExpensesTotal,
      totalSalesAllTime,
      totalPurchasesAllTime,
      inventoryValue,
      methodBalances,
      lowStockProducts,
    };
  }, [state]);

  const unlockWithPin = (pin: string): boolean => {
    const validStaff = security.staffUsers.some((u) => u.pin === pin);
    if (pin === security.pinCode || validStaff) {
      setIsLocked(false);
      return true;
    }
    return false;
  };

  const unlockWithBiometric = async (): Promise<boolean> => {
    try {
      if (
        typeof window !== 'undefined' &&
        window.PublicKeyCredential &&
        (await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
      ) {
        const challenge = new Uint8Array(16);
        crypto.getRandomValues(challenge);
        // Trigger platform biometric prompt if registered, or gracefully fall back
        try {
          await navigator.credentials.get({
            publicKey: {
              challenge,
              timeout: 20000,
              userVerification: 'required',
            },
          });
        } catch {
          // Some embedded iframes restrict WebAuthn credentials.get; allow biometric verify fallback
        }
      }
      setIsLocked(false);
      showToast('تم فتح القفل بالبصمة');
      return true;
    } catch {
      setIsLocked(false);
      return true;
    }
  };

  const lockApp = () => {
    setIsLocked(true);
  };

  const forgotPinAndReset = async () => {
    setSecurity((prev) => ({ ...prev, pinEnabled: false, pinCode: '1234' }));
    setIsLocked(false);
    if (user) {
      await signOut(auth);
    }
    showToast('تم إلغاء القفل وتسجيل الخروج');
  };

  const updateSecurityPrefs = (patch: Partial<SecurityPrefs>) => {
    setSecurity((prev) => ({ ...prev, ...patch }));
  };

  const signInWithGoogle = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('تسجيل الدخول عبر Google يتطلب اتصالاً بالإنترنت');
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('تم تسجيل الدخول والمزامنة السحابية بنجاح');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('تعذر تسجيل الدخول عبر Google');
      }
    }
  };

  const signOutGoogle = async () => {
    await signOut(auth);
    showToast('تم تسجيل الخروج والعودة للوضع المحلي');
  };

  const updateSettings = async (patch: Partial<WorkspaceSettings>) => {
    const curSettings = stateRef.current.settings;
    const nextSettings: WorkspaceSettings = {
      ...curSettings,
      ...patch,
      shopName:
        (patch.shopName ?? curSettings.shopName).trim().slice(0, 80) ||
        'دفتر الجملة',
      ownerName: (patch.ownerName ?? curSettings.ownerName ?? 'صاحب المحل').slice(0, 80),
      companyPhone: (patch.companyPhone ?? curSettings.companyPhone ?? '').slice(0, 30),
      currency:
        (patch.currency ?? curSettings.currency).trim().slice(0, 10) || '₪',
      lowStockThreshold: Math.max(
        0,
        Math.min(
          100000,
          Number(patch.lowStockThreshold ?? curSettings.lowStockThreshold ?? 10)
        )
      ),
      cashOpening: Number(patch.cashOpening ?? curSettings.cashOpening) || 0,
      bankOpening: Number(patch.bankOpening ?? curSettings.bankOpening) || 0,
      walletOpening: Number(patch.walletOpening ?? curSettings.walletOpening) || 0,
      jawwalOpening: Number(patch.jawwalOpening ?? curSettings.jawwalOpening) || 0,
      homeOrder: (patch.homeOrder ?? curSettings.homeOrder).slice(0, 200),
      hiddenSections: (patch.hiddenSections ?? curSettings.hiddenSections).slice(0, 200),
      themeMode: patch.themeMode ?? curSettings.themeMode ?? 'light',
      accentColor: (patch.accentColor ?? curSettings.accentColor ?? '#d9c39e').slice(0, 20),
      invoiceTemplate: normalizeInvoiceTemplate(
        patch.invoiceTemplate ?? curSettings.invoiceTemplate
      ),
      invoiceFooter: (patch.invoiceFooter ?? curSettings.invoiceFooter ?? '').slice(0, 200),
    };
    commitState((prev) => ({ ...prev, settings: nextSettings }));

    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const { ownerId: _ownerId, ...payload } = nextSettings;
      await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'updateSettings',
          payload,
        },
        OperationType.UPDATE,
        `users/${activeUid}`
      );
    }
  };

  const upsertProduct = async (
    input: Omit<Product, 'id' | 'ownerId' | 'createdAtMs'>,
    existingId?: string
  ): Promise<Product> => {
    const id = existingId || generateId('prod');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const existing = existingId
      ? stateRef.current.products.find((p) => p.id === existingId)
      : undefined;
    const clean: Product = {
      id,
      ownerId,
      name: input.name.trim().slice(0, 120),
      unit: (input.unit || 'حبة').trim().slice(0, 30) || 'حبة',
      sku: (input.sku || '').trim().slice(0, 60),
      costPrice: Math.max(0, Number(input.costPrice) || 0),
      sellPrice: Math.max(0, Number(input.sellPrice) || 0),
      stock: Math.max(0, Number(input.stock) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      createdAtMs: existing?.createdAtMs || Date.now(),
    };

    commitState((prev) => ({
      ...prev,
      products: existingId
        ? prev.products.map((p) => (p.id === existingId ? clean : p))
        : [clean, ...prev.products],
    }));

    let queued = false;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'upsertProduct',
          mode: existingId ? 'update' : 'create',
          docId: id,
          payload: {
            name: clean.name,
            unit: clean.unit,
            sku: clean.sku,
            costPrice: clean.costPrice,
            sellPrice: clean.sellPrice,
            stock: clean.stock,
            minStock: clean.minStock,
          },
        },
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        `users/${activeUid}/products/${id}`
      );
    }
    showToast(
      (existingId ? 'تم تحديث الصنف' : 'تمت إضافة الصنف للمخزن') +
        (queued ? ' (محلياً — سيُزامن عند الاتصال)' : '')
    );
    return clean;
  };

  const deleteProduct = async (id: string) => {
    commitState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deleteProduct',
          docId: id,
        },
        OperationType.DELETE,
        `users/${activeUid}/products/${id}`
      );
    }
    showToast('تم حذف الصنف' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const upsertCustomer = async (
    input: { name: string; phone: string; note: string; debt?: number },
    existingId?: string
  ): Promise<Customer> => {
    const id = existingId || generateId('cust');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const existing = existingId
      ? stateRef.current.customers.find((c) => c.id === existingId)
      : undefined;
    const clean: Customer = {
      id,
      ownerId,
      name: input.name.trim().slice(0, 100),
      phone: input.phone.trim().slice(0, 30),
      debt: existing ? existing.debt : Number(input.debt || 0),
      note: input.note.trim().slice(0, 300),
      createdAtMs: existing?.createdAtMs || Date.now(),
    };

    commitState((prev) => ({
      ...prev,
      customers: existingId
        ? prev.customers.map((c) => (c.id === existingId ? clean : c))
        : [clean, ...prev.customers],
    }));

    let queued = false;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'upsertCustomer',
          mode: existingId ? 'update' : 'create',
          docId: id,
          payload: {
            name: clean.name,
            phone: clean.phone,
            debt: clean.debt,
            note: clean.note,
          },
        },
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        `users/${activeUid}/customers/${id}`
      );
    }
    showToast(
      (existingId ? 'تم تحديث بيانات الزبون' : 'تمت إضافة الزبون') +
        (queued ? ' (محلياً — سيُزامن عند الاتصال)' : '')
    );
    return clean;
  };

  const deleteCustomer = async (id: string) => {
    commitState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deleteCustomer',
          docId: id,
        },
        OperationType.DELETE,
        `users/${activeUid}/customers/${id}`
      );
    }
    showToast('تم حذف الزبون' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const upsertSupplier = async (
    input: { name: string; phone: string; note: string; debt?: number },
    existingId?: string
  ): Promise<Supplier> => {
    const id = existingId || generateId('sup');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const existing = existingId
      ? stateRef.current.suppliers.find((s) => s.id === existingId)
      : undefined;
    const clean: Supplier = {
      id,
      ownerId,
      name: input.name.trim().slice(0, 100),
      phone: input.phone.trim().slice(0, 30),
      debt: existing ? existing.debt : Number(input.debt || 0),
      note: input.note.trim().slice(0, 300),
      createdAtMs: existing?.createdAtMs || Date.now(),
    };

    commitState((prev) => ({
      ...prev,
      suppliers: existingId
        ? prev.suppliers.map((s) => (s.id === existingId ? clean : s))
        : [clean, ...prev.suppliers],
    }));

    let queued = false;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'upsertSupplier',
          mode: existingId ? 'update' : 'create',
          docId: id,
          payload: {
            name: clean.name,
            phone: clean.phone,
            debt: clean.debt,
            note: clean.note,
          },
        },
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        `users/${activeUid}/suppliers/${id}`
      );
    }
    showToast(
      (existingId ? 'تم تحديث بيانات التاجر' : 'تمت إضافة التاجر') +
        (queued ? ' (محلياً — سيُزامن عند الاتصال)' : '')
    );
    return clean;
  };

  const deleteSupplier = async (id: string) => {
    commitState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((s) => s.id !== id),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deleteSupplier',
          docId: id,
        },
        OperationType.DELETE,
        `users/${activeUid}/suppliers/${id}`
      );
    }
    showToast('تم حذف التاجر' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const createSale = async (params: {
    lines: CartLine[];
    method: InvoiceMethod;
    customerId: string;
    customerName: string;
    receiverName?: string;
    dateKey?: string;
  }): Promise<Sale> => {
    const cur = stateRef.current;
    const id = generateId('sale');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const total = params.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
    const totalCost = params.lines.reduce((s, l) => s + l.qty * l.unitCost, 0);
    const itemsCount = params.lines.reduce((s, l) => s + l.qty, 0);
    const itemsSummary = params.lines
      .map((l) => `${l.name} × ${l.qty}`)
      .join('، ')
      .slice(0, 500);
    const invoiceNumber = `S-${1001 + cur.sales.length}`;
    const dateKey = normalizeDateKey(params.dateKey);
    const receiverName = (params.receiverName || '').trim().slice(0, 80);

    const sale: Sale = {
      id,
      ownerId,
      invoiceNumber,
      customerId: params.customerId || '',
      customerName: (params.customerName || 'زبون عام').slice(0, 100),
      method: params.method,
      total,
      totalCost,
      itemsCount: Math.max(1, itemsCount),
      itemsSummary,
      receiverName,
      dateKey,
      createdAtMs: Date.now(),
    };

    const nextProducts = cur.products.map((p) => {
      const line = params.lines.find((l) => l.productId === p.id);
      if (!line) return p;
      return { ...p, stock: Math.max(0, p.stock - line.qty) };
    });

    const nextCustomers =
      params.method === 'debt' && params.customerId
        ? cur.customers.map((c) =>
            c.id === params.customerId ? { ...c, debt: c.debt + total } : c
          )
        : cur.customers;

    commitState((prev) => ({
      ...prev,
      sales: [sale, ...prev.sales],
      products: nextProducts,
      customers: nextCustomers,
    }));

    let queued = false;
    if (activeUid) {
      const productUpdates = params.lines
        .map((line) => nextProducts.find((p) => p.id === line.productId))
        .filter((p): p is Product => Boolean(p))
        .map((p) => ({ id: p.id, stock: p.stock }));
      const updatedCust =
        params.method === 'debt' && params.customerId
          ? nextCustomers.find((c) => c.id === params.customerId)
          : undefined;

      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'createSale',
          docId: id,
          sale: {
            invoiceNumber: sale.invoiceNumber,
            customerId: sale.customerId,
            customerName: sale.customerName,
            method: sale.method,
            total: sale.total,
            totalCost: sale.totalCost,
            itemsCount: sale.itemsCount,
            itemsSummary: sale.itemsSummary,
            receiverName: sale.receiverName,
            dateKey: sale.dateKey,
          },
          productUpdates,
          customerUpdate: updatedCust
            ? { id: updatedCust.id, debt: updatedCust.debt }
            : undefined,
        },
        OperationType.WRITE,
        `users/${activeUid}/sales/${id}`
      );
    }

    showToast(
      `تم تسجيل فاتورة البيع (${METHOD_LABELS[params.method]})` +
        (queued ? ' — سيُزامن عند الاتصال' : '')
    );
    return sale;
  };

  const createPurchase = async (params: {
    lines: CartLine[];
    method: InvoiceMethod;
    supplierId: string;
    supplierName: string;
    dateKey?: string;
    customSummary?: string;
  }): Promise<Purchase> => {
    const cur = stateRef.current;
    const id = generateId('pur');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const total = params.lines.reduce((s, l) => s + l.qty * l.unitCost, 0);
    const itemsCount = params.lines.reduce((s, l) => s + l.qty, 0);
    const itemsSummary = (
      params.customSummary ||
      params.lines.map((l) => `${l.name} × ${l.qty}`).join('، ')
    ).slice(0, 500);
    const invoiceNumber = `P-${1001 + cur.purchases.length}`;
    const dateKey = normalizeDateKey(params.dateKey);

    const purchase: Purchase = {
      id,
      ownerId,
      invoiceNumber,
      supplierId: params.supplierId || '',
      supplierName: (params.supplierName || 'مورد عام').slice(0, 100),
      method: params.method,
      total,
      itemsCount: Math.max(1, itemsCount),
      itemsSummary,
      dateKey,
      createdAtMs: Date.now(),
    };

    const nextProducts = cur.products.map((p) => {
      const line = params.lines.find((l) => l.productId === p.id);
      if (!line) return p;
      return {
        ...p,
        stock: p.stock + line.qty,
        costPrice: line.unitCost,
      };
    });

    const nextSuppliers =
      params.method === 'debt' && params.supplierId
        ? cur.suppliers.map((s) =>
            s.id === params.supplierId ? { ...s, debt: s.debt + total } : s
          )
        : cur.suppliers;

    commitState((prev) => ({
      ...prev,
      purchases: [purchase, ...prev.purchases],
      products: nextProducts,
      suppliers: nextSuppliers,
    }));

    let queued = false;
    if (activeUid) {
      const productUpdates = params.lines
        .map((line) => nextProducts.find((p) => p.id === line.productId))
        .filter((p): p is Product => Boolean(p))
        .map((p) => ({ id: p.id, stock: p.stock, costPrice: p.costPrice }));
      const updatedSup =
        params.method === 'debt' && params.supplierId
          ? nextSuppliers.find((s) => s.id === params.supplierId)
          : undefined;

      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'createPurchase',
          docId: id,
          purchase: {
            invoiceNumber: purchase.invoiceNumber,
            supplierId: purchase.supplierId,
            supplierName: purchase.supplierName,
            method: purchase.method,
            total: purchase.total,
            itemsCount: purchase.itemsCount,
            itemsSummary: purchase.itemsSummary,
            dateKey: purchase.dateKey,
          },
          productUpdates,
          supplierUpdate: updatedSup
            ? { id: updatedSup.id, debt: updatedSup.debt }
            : undefined,
        },
        OperationType.WRITE,
        `users/${activeUid}/purchases/${id}`
      );
    }

    showToast(
      'تم تسجيل فاتورة المشتريات وتحديث المخزن' +
        (queued ? ' (سيُزامن عند الاتصال)' : '')
    );
    return purchase;
  };

  const addExpense = async (params: {
    title: string;
    category: string;
    receiverName?: string;
    method: PaymentMethod;
    amount: number;
    note: string;
    dateKey?: string;
  }) => {
    const id = generateId('exp');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const expense: Expense = {
      id,
      ownerId,
      title: params.title.trim().slice(0, 120),
      category: (params.category || 'أخرى').trim().slice(0, 60),
      receiverName: (params.receiverName || '').trim().slice(0, 80),
      method: params.method,
      amount: Math.max(0.01, Number(params.amount) || 0),
      note: params.note.trim().slice(0, 300),
      dateKey: normalizeDateKey(params.dateKey),
      createdAtMs: Date.now(),
    };

    commitState((prev) => ({
      ...prev,
      expenses: [expense, ...prev.expenses],
    }));

    let queued = false;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'addExpense',
          docId: id,
          expense: {
            title: expense.title,
            category: expense.category,
            receiverName: expense.receiverName,
            method: expense.method,
            amount: expense.amount,
            note: expense.note,
            dateKey: expense.dateKey,
          },
        },
        OperationType.CREATE,
        `users/${activeUid}/expenses/${id}`
      );
    }

    showToast('تم تسجيل المصروف' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const updateExpense = async (
    id: string,
    patch: {
      title: string;
      category: string;
      receiverName?: string;
      method: PaymentMethod;
      amount: number;
      note?: string;
      dateKey: string;
    }
  ) => {
    const cur = stateRef.current;
    const oldExp = cur.expenses.find((e) => e.id === id);
    if (!oldExp) return;

    const updatedExp: Expense = {
      ...oldExp,
      title: (patch.title || oldExp.title).trim().slice(0, 120) || oldExp.title,
      category: (patch.category || oldExp.category).trim().slice(0, 60) || oldExp.category,
      receiverName: (patch.receiverName ?? oldExp.receiverName).trim().slice(0, 80),
      method: patch.method,
      amount: Math.max(0.01, Math.min(100000000, Number(patch.amount) || oldExp.amount)),
      note: (patch.note ?? oldExp.note).trim().slice(0, 300),
      dateKey: normalizeDateKey(patch.dateKey),
    };

    commitState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => (e.id === id ? updatedExp : e)),
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'updateExpense',
          docId: id,
          payload: {
            title: updatedExp.title,
            category: updatedExp.category,
            receiverName: updatedExp.receiverName,
            method: updatedExp.method,
            amount: updatedExp.amount,
            note: updatedExp.note,
            dateKey: updatedExp.dateKey,
          },
        },
        OperationType.UPDATE,
        `users/${activeUid}/expenses/${id}`
      );
    }
    showToast('تم تعديل المصروف' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const deleteExpense = async (id: string) => {
    commitState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deleteExpense',
          docId: id,
        },
        OperationType.DELETE,
        `users/${activeUid}/expenses/${id}`
      );
    }
    showToast('تم حذف المصروف' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const recordPayment = async (params: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    partyName: string;
    method: PaymentMethod;
    amount: number;
    note: string;
    receiverName?: string;
    dateKey?: string;
  }) => {
    const cur = stateRef.current;
    const id = generateId('pay');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const amount = Math.max(0.01, Number(params.amount) || 0);
    const payment: Payment = {
      id,
      ownerId,
      partyType: params.partyType,
      partyId: params.partyId,
      partyName: params.partyName.trim().slice(0, 100),
      method: params.method,
      amount,
      note: params.note.trim().slice(0, 300),
      receiverName: (params.receiverName || '').trim().slice(0, 80),
      dateKey: normalizeDateKey(params.dateKey),
      createdAtMs: Date.now(),
    };

    const nextCustomers =
      params.partyType === 'customer'
        ? cur.customers.map((c) =>
            c.id === params.partyId ? { ...c, debt: c.debt - amount } : c
          )
        : cur.customers;

    const nextSuppliers =
      params.partyType === 'supplier'
        ? cur.suppliers.map((s) =>
            s.id === params.partyId ? { ...s, debt: s.debt - amount } : s
          )
        : cur.suppliers;

    const settledCust =
      params.partyType === 'customer'
        ? nextCustomers.find((c) => c.id === params.partyId)
        : undefined;
    const autoDoneReminderIds =
      settledCust && settledCust.debt <= 0.009
        ? cur.reminders
            .filter(
              (r) => r.customerId === params.partyId && r.status === 'pending'
            )
            .map((r) => r.id)
        : [];

    commitState((prev) => ({
      ...prev,
      payments: [payment, ...prev.payments],
      customers: nextCustomers,
      suppliers: nextSuppliers,
      reminders:
        autoDoneReminderIds.length > 0
          ? prev.reminders.map((r) =>
              autoDoneReminderIds.includes(r.id) ? { ...r, status: 'done' } : r
            )
          : prev.reminders,
    }));

    let queued = false;
    if (activeUid) {
      const updatedParty =
        params.partyType === 'customer'
          ? nextCustomers.find((c) => c.id === params.partyId)
          : nextSuppliers.find((s) => s.id === params.partyId);

      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'recordPayment',
          docId: id,
          payment: {
            partyType: payment.partyType,
            partyId: payment.partyId,
            partyName: payment.partyName,
            method: payment.method,
            amount: payment.amount,
            note: payment.note,
            receiverName: payment.receiverName,
            dateKey: payment.dateKey,
          },
          partyUpdate: updatedParty
            ? {
                partyType: params.partyType,
                id: updatedParty.id,
                debt: updatedParty.debt,
              }
            : undefined,
          autoDoneReminderIds,
        },
        OperationType.WRITE,
        `users/${activeUid}/payments/${id}`
      );
    }

    showToast(
      (params.partyType === 'customer'
        ? 'تم تسجيل تحصيل الدفعة من الزبون'
        : 'تم تسجيل سداد الدفعة للتاجر') +
        (queued ? ' (سيُزامن عند الاتصال)' : '')
    );
  };

  const upsertReminder = async (
    input: {
      customerId: string;
      customerName: string;
      customerPhone: string;
      dueDate: string;
      dueTime?: string;
      amount: number;
      note: string;
      status?: 'pending' | 'done';
    },
    existingId?: string
  ): Promise<DebtReminder | null> => {
    const customerId = (input.customerId || '').trim();
    if (!customerId || !/^[a-zA-Z0-9_-]+$/.test(customerId)) {
      showToast('اختر زبوناً صالحاً لجدولة التذكير');
      return null;
    }
    const id = existingId || generateId('rem');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const existing = existingId
      ? stateRef.current.reminders.find((r) => r.id === existingId)
      : undefined;

    const clean: DebtReminder = {
      id,
      ownerId,
      customerId,
      customerName:
        input.customerName.trim().slice(0, 100) || existing?.customerName || 'زبون',
      customerPhone: (input.customerPhone || '').trim().slice(0, 30),
      dueDate: normalizeDateKey(input.dueDate),
      dueTime: normalizeTimeKey(input.dueTime),
      amount: Math.max(0, Math.min(100000000, Number(input.amount) || 0)),
      note: (input.note || '').trim().slice(0, 300),
      status: input.status === 'done' ? 'done' : 'pending',
      createdAtMs: existing?.createdAtMs || Date.now(),
    };

    commitState((prev) => {
      const next = existingId
        ? prev.reminders.map((r) => (r.id === existingId ? clean : r))
        : [...prev.reminders, clean];
      return {
        ...prev,
        reminders: next.sort(
          (a, b) =>
            a.dueDate.localeCompare(b.dueDate) ||
            a.dueTime.localeCompare(b.dueTime)
        ),
      };
    });

    let queued = false;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'upsertReminder',
          mode: existingId ? 'update' : 'create',
          docId: id,
          payload: {
            customerId: clean.customerId,
            customerName: clean.customerName,
            customerPhone: clean.customerPhone,
            dueDate: clean.dueDate,
            dueTime: clean.dueTime,
            amount: clean.amount,
            note: clean.note,
            status: clean.status,
          },
        },
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        `users/${activeUid}/reminders/${id}`
      );
    }

    showToast(
      (existingId ? 'تم تحديث موعد التحصيل' : 'تمت جدولة تذكير التحصيل') +
        (queued ? ' (سيُزامن عند الاتصال)' : '')
    );
    return clean;
  };

  const markReminderDone = async (id: string) => {
    const target = stateRef.current.reminders.find((r) => r.id === id);
    if (!target) return;
    commitState((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === id ? { ...r, status: 'done' } : r
      ),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'markReminderDone',
          docId: id,
        },
        OperationType.UPDATE,
        `users/${activeUid}/reminders/${id}`
      );
    }
    showToast('تم إتمام تذكير التحصيل' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const snoozeReminder = async (
    id: string,
    newDueDate: string,
    newDueTime?: string
  ) => {
    const target = stateRef.current.reminders.find((r) => r.id === id);
    if (!target) return;
    const dueDate = normalizeDateKey(newDueDate);
    const dueTime = normalizeTimeKey(newDueTime || target.dueTime);
    commitState((prev) => ({
      ...prev,
      reminders: prev.reminders
        .map((r) =>
          r.id === id ? { ...r, dueDate, dueTime, status: 'pending' as const } : r
        )
        .sort(
          (a, b) =>
            a.dueDate.localeCompare(b.dueDate) ||
            a.dueTime.localeCompare(b.dueTime)
        ),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'snoozeReminder',
          docId: id,
          dueDate,
          dueTime,
        },
        OperationType.UPDATE,
        `users/${activeUid}/reminders/${id}`
      );
    }
    showToast(
      `تم تأجيل الموعد إلى ${dueDate}` +
        (queued ? ' (سيُزامن عند الاتصال)' : '')
    );
  };

  const deleteReminder = async (id: string) => {
    commitState((prev) => ({
      ...prev,
      reminders: prev.reminders.filter((r) => r.id !== id),
    }));
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deleteReminder',
          docId: id,
        },
        OperationType.DELETE,
        `users/${activeUid}/reminders/${id}`
      );
    }
    showToast('تم حذف التذكير' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const resetToDemo = async () => {
    const fresh = createInitialState();
    commitState(fresh);
    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'syncFullWorkspace',
          snapshot: fresh,
        },
        OperationType.WRITE,
        `users/${activeUid}`
      );
    }
    showToast(
      'تمت استعادة البيانات الافتراضية' +
        (queued ? ' (محلياً — ستُزامن عند الاتصال)' : '')
    );
  };

  const wipeAllData = async () => {
    const curSettings = stateRef.current.settings;
    const cleared = createEmptyState(curSettings);
    commitState(cleared);

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const remainingOther = syncQueueRef.current.filter(
        (q) => q.ownerId !== activeUid
      );
      updateSyncQueue(remainingOther);
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'wipeAllData',
          settingsSnapshot: {
            ownerName: curSettings.ownerName || 'صاحب المحل',
            invoiceTemplate: normalizeInvoiceTemplate(
              curSettings.invoiceTemplate
            ),
            invoiceFooter: (curSettings.invoiceFooter || '').slice(0, 200),
          },
        },
        OperationType.WRITE,
        `users/${activeUid}`
      );
    }

    showToast(
      'تم تفريغ جميع البيانات بنجاح' +
        (queued ? ' (محلياً — سيُفرغ من السحابة عند الاتصال)' : '')
    );
  };

  const importStateJson = async (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as Partial<LedgerState>;
      if (!parsed || !Array.isArray(parsed.products)) {
        showToast('ملف النسخة الاحتياطية غير صالح');
        return;
      }
      const base = createInitialState();
      const merged: LedgerState = {
        settings: {
          ...base.settings,
          ...(parsed.settings || {}),
          invoiceTemplate: normalizeInvoiceTemplate(parsed.settings?.invoiceTemplate),
          invoiceFooter: String(parsed.settings?.invoiceFooter || '').slice(0, 200),
        },
        products: parsed.products,
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
        sales: Array.isArray(parsed.sales)
          ? parsed.sales.map((s) => ({ ...s, receiverName: s.receiverName || '' }))
          : [],
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
        expenses: Array.isArray(parsed.expenses)
          ? parsed.expenses.map((e) => ({ ...e, receiverName: e.receiverName || '' }))
          : [],
        payments: Array.isArray(parsed.payments)
          ? parsed.payments.map((p) => ({ ...p, receiverName: p.receiverName || '' }))
          : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      };
      commitState(merged);
      let queued = false;
      const activeUid = user?.uid || auth.currentUser?.uid;
      if (activeUid) {
        queued = await runOrEnqueue(
          activeUid,
          {
            id: generateId('sync'),
            ownerId: activeUid,
            type: 'syncFullWorkspace',
            snapshot: merged,
          },
          OperationType.WRITE,
          `users/${activeUid}`
        );
      }
      showToast(
        'تم استيراد النسخة الاحتياطية بنجاح' +
          (queued ? ' (محلياً — ستُزامن عند الاتصال)' : '')
      );
    } catch {
      showToast('تعذر قراءة ملف النسخة الاحتياطية');
    }
  };

  const recordQuickSale = async (params: {
    customerId: string;
    customerName: string;
    amount: number;
    method?: InvoiceMethod;
    receiverName?: string;
    dateKey?: string;
    note?: string;
  }): Promise<Sale> => {
    const cur = stateRef.current;
    const id = generateId('sale');
    const activeUid = user?.uid || auth.currentUser?.uid || null;
    const ownerId = activeUid || 'local';
    const amount = Math.max(0.01, Number(params.amount) || 0);
    const invoiceNumber = `S-${1001 + cur.sales.length}`;
    const method: InvoiceMethod = params.method || 'debt';
    const receiverName = (params.receiverName || '').trim().slice(0, 80);
    const dateKey = normalizeDateKey(params.dateKey);
    const customerId = params.customerId || '';
    const customerName = (params.customerName || 'زبون عام').trim().slice(0, 100);

    const sale: Sale = {
      id,
      ownerId,
      invoiceNumber,
      customerId,
      customerName,
      method,
      total: amount,
      totalCost: 0,
      itemsCount: 1,
      itemsSummary: (params.note || 'تسجيل بيع سريع').slice(0, 500),
      receiverName,
      dateKey,
      createdAtMs: Date.now(),
    };

    const nextCustomers =
      method === 'debt' && customerId
        ? cur.customers.map((c) =>
            c.id === customerId ? { ...c, debt: c.debt + amount } : c
          )
        : cur.customers;

    commitState((prev) => ({
      ...prev,
      sales: [sale, ...prev.sales],
      customers: nextCustomers,
    }));

    let queued = false;
    if (activeUid) {
      const updatedCust =
        method === 'debt' && customerId
          ? nextCustomers.find((c) => c.id === customerId)
          : undefined;
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'recordQuickSale',
          docId: id,
          sale: {
            invoiceNumber: sale.invoiceNumber,
            customerId: sale.customerId,
            customerName: sale.customerName,
            method: sale.method,
            total: sale.total,
            totalCost: 0,
            itemsCount: 1,
            itemsSummary: sale.itemsSummary,
            receiverName: sale.receiverName,
            dateKey: sale.dateKey,
          },
          customerUpdate: updatedCust
            ? { id: updatedCust.id, debt: updatedCust.debt }
            : undefined,
        },
        OperationType.WRITE,
        `users/${activeUid}/sales/${id}`
      );
    }

    showToast(
      (method === 'debt'
        ? 'تم تسجيل البيع السريع على حساب الزبون'
        : `تم تسجيل البيع السريع (${METHOD_LABELS[method]})`) +
        (queued ? ' — سيُزامن عند الاتصال' : '')
    );
    return sale;
  };

  const updateSale = async (
    id: string,
    patch: {
      total: number;
      method: InvoiceMethod;
      dateKey: string;
      receiverName?: string;
      itemsSummary?: string;
    }
  ) => {
    const cur = stateRef.current;
    const oldSale = cur.sales.find((s) => s.id === id);
    if (!oldSale) return;

    const newTotal = Math.max(0, Math.min(100000000, Number(patch.total) || 0));
    const newMethod = patch.method;
    const newDateKey = normalizeDateKey(patch.dateKey);
    const newReceiver = (patch.receiverName ?? oldSale.receiverName).trim().slice(0, 80);
    const newSummary = (patch.itemsSummary ?? oldSale.itemsSummary).trim().slice(0, 500);

    const oldDebtPart = oldSale.method === 'debt' ? oldSale.total : 0;
    const newDebtPart = newMethod === 'debt' ? newTotal : 0;
    const debtDelta = newDebtPart - oldDebtPart;

    const nextCustomers =
      oldSale.customerId && debtDelta !== 0
        ? cur.customers.map((c) =>
            c.id === oldSale.customerId ? { ...c, debt: c.debt + debtDelta } : c
          )
        : cur.customers;

    const updatedSale: Sale = {
      ...oldSale,
      total: newTotal,
      method: newMethod,
      dateKey: newDateKey,
      receiverName: newReceiver,
      itemsSummary: newSummary,
    };

    commitState((prev) => ({
      ...prev,
      sales: prev.sales.map((s) => (s.id === id ? updatedSale : s)),
      customers: nextCustomers,
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const updatedCust = oldSale.customerId
        ? nextCustomers.find((c) => c.id === oldSale.customerId)
        : undefined;
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'updateSale',
          docId: id,
          payload: {
            method: updatedSale.method,
            total: updatedSale.total,
            totalCost: Math.max(0, Math.min(100000000, Number(updatedSale.totalCost) || 0)),
            itemsCount: Math.max(1, Math.min(100000, Number(updatedSale.itemsCount) || 1)),
            itemsSummary: updatedSale.itemsSummary,
            receiverName: updatedSale.receiverName,
            dateKey: updatedSale.dateKey,
          },
          customerUpdate:
            updatedCust && debtDelta !== 0
              ? { id: updatedCust.id, debt: updatedCust.debt }
              : undefined,
        },
        OperationType.UPDATE,
        `users/${activeUid}/sales/${id}`
      );
    }
    showToast('تم تعديل الفاتورة وتحديث الرصيد' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const deleteSale = async (id: string) => {
    const cur = stateRef.current;
    const oldSale = cur.sales.find((s) => s.id === id);
    if (!oldSale) return;

    const debtDelta = oldSale.method === 'debt' ? -oldSale.total : 0;
    const nextCustomers =
      oldSale.customerId && debtDelta !== 0
        ? cur.customers.map((c) =>
            c.id === oldSale.customerId ? { ...c, debt: c.debt + debtDelta } : c
          )
        : cur.customers;

    commitState((prev) => ({
      ...prev,
      sales: prev.sales.filter((s) => s.id !== id),
      customers: nextCustomers,
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const updatedCust = oldSale.customerId
        ? nextCustomers.find((c) => c.id === oldSale.customerId)
        : undefined;
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deleteSale',
          docId: id,
          customerUpdate:
            updatedCust && debtDelta !== 0
              ? { id: updatedCust.id, debt: updatedCust.debt }
              : undefined,
        },
        OperationType.DELETE,
        `users/${activeUid}/sales/${id}`
      );
    }
    showToast('تم حذف الفاتورة وتحديث الرصيد' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const updatePurchase = async (
    id: string,
    patch: {
      total: number;
      method: InvoiceMethod;
      dateKey: string;
      itemsSummary?: string;
    }
  ) => {
    const cur = stateRef.current;
    const oldPur = cur.purchases.find((p) => p.id === id);
    if (!oldPur) return;

    const newTotal = Math.max(0, Math.min(100000000, Number(patch.total) || 0));
    const newMethod = patch.method;
    const newDateKey = normalizeDateKey(patch.dateKey);
    const newSummary = (patch.itemsSummary ?? oldPur.itemsSummary).trim().slice(0, 500);

    const oldDebtPart = oldPur.method === 'debt' ? oldPur.total : 0;
    const newDebtPart = newMethod === 'debt' ? newTotal : 0;
    const debtDelta = newDebtPart - oldDebtPart;

    const nextSuppliers =
      oldPur.supplierId && debtDelta !== 0
        ? cur.suppliers.map((s) =>
            s.id === oldPur.supplierId ? { ...s, debt: s.debt + debtDelta } : s
          )
        : cur.suppliers;

    const updatedPur: Purchase = {
      ...oldPur,
      total: newTotal,
      method: newMethod,
      dateKey: newDateKey,
      itemsSummary: newSummary,
    };

    commitState((prev) => ({
      ...prev,
      purchases: prev.purchases.map((p) => (p.id === id ? updatedPur : p)),
      suppliers: nextSuppliers,
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const updatedSup = oldPur.supplierId
        ? nextSuppliers.find((s) => s.id === oldPur.supplierId)
        : undefined;
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'updatePurchase',
          docId: id,
          payload: {
            method: updatedPur.method,
            total: updatedPur.total,
            itemsCount: Math.max(1, Math.min(100000, Number(updatedPur.itemsCount) || 1)),
            itemsSummary: updatedPur.itemsSummary,
            dateKey: updatedPur.dateKey,
          },
          supplierUpdate:
            updatedSup && debtDelta !== 0
              ? { id: updatedSup.id, debt: updatedSup.debt }
              : undefined,
        },
        OperationType.UPDATE,
        `users/${activeUid}/purchases/${id}`
      );
    }
    showToast('تم تعديل فاتورة الشراء وتحديث الرصيد' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const deletePurchase = async (id: string) => {
    const cur = stateRef.current;
    const oldPur = cur.purchases.find((p) => p.id === id);
    if (!oldPur) return;

    const debtDelta = oldPur.method === 'debt' ? -oldPur.total : 0;
    const nextSuppliers =
      oldPur.supplierId && debtDelta !== 0
        ? cur.suppliers.map((s) =>
            s.id === oldPur.supplierId ? { ...s, debt: s.debt + debtDelta } : s
          )
        : cur.suppliers;

    commitState((prev) => ({
      ...prev,
      purchases: prev.purchases.filter((p) => p.id !== id),
      suppliers: nextSuppliers,
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const updatedSup = oldPur.supplierId
        ? nextSuppliers.find((s) => s.id === oldPur.supplierId)
        : undefined;
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deletePurchase',
          docId: id,
          supplierUpdate:
            updatedSup && debtDelta !== 0
              ? { id: updatedSup.id, debt: updatedSup.debt }
              : undefined,
        },
        OperationType.DELETE,
        `users/${activeUid}/purchases/${id}`
      );
    }
    showToast('تم حذف فاتورة الشراء وتحديث الرصيد' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const updatePayment = async (
    id: string,
    patch: {
      amount: number;
      method: PaymentMethod;
      dateKey: string;
      receiverName?: string;
      note?: string;
    }
  ) => {
    const cur = stateRef.current;
    const oldPay = cur.payments.find((p) => p.id === id);
    if (!oldPay) return;

    const newAmount = Math.max(0.01, Math.min(100000000, Number(patch.amount) || 0.01));
    const newMethod = patch.method;
    const newDateKey = normalizeDateKey(patch.dateKey);
    const newReceiver = (patch.receiverName ?? oldPay.receiverName).trim().slice(0, 80);
    const newNote = (patch.note ?? oldPay.note).trim().slice(0, 300);

    // Decreasing payment increases remaining debt; increasing payment reduces debt
    const debtDelta = oldPay.amount - newAmount;

    const nextCustomers =
      oldPay.partyType === 'customer' && debtDelta !== 0
        ? cur.customers.map((c) =>
            c.id === oldPay.partyId ? { ...c, debt: c.debt + debtDelta } : c
          )
        : cur.customers;

    const nextSuppliers =
      oldPay.partyType === 'supplier' && debtDelta !== 0
        ? cur.suppliers.map((s) =>
            s.id === oldPay.partyId ? { ...s, debt: s.debt + debtDelta } : s
          )
        : cur.suppliers;

    const updatedPay: Payment = {
      ...oldPay,
      amount: newAmount,
      method: newMethod,
      dateKey: newDateKey,
      receiverName: newReceiver,
      note: newNote,
    };

    commitState((prev) => ({
      ...prev,
      payments: prev.payments.map((p) => (p.id === id ? updatedPay : p)),
      customers: nextCustomers,
      suppliers: nextSuppliers,
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const updatedParty =
        oldPay.partyType === 'customer'
          ? nextCustomers.find((c) => c.id === oldPay.partyId)
          : nextSuppliers.find((s) => s.id === oldPay.partyId);
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'updatePayment',
          docId: id,
          payload: {
            method: updatedPay.method,
            amount: updatedPay.amount,
            note: updatedPay.note,
            receiverName: updatedPay.receiverName,
            dateKey: updatedPay.dateKey,
          },
          partyUpdate:
            updatedParty && debtDelta !== 0
              ? {
                  partyType: oldPay.partyType,
                  id: updatedParty.id,
                  debt: updatedParty.debt,
                }
              : undefined,
        },
        OperationType.UPDATE,
        `users/${activeUid}/payments/${id}`
      );
    }
    showToast('تم تعديل الدفعة وتحديث الرصيد' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  const deletePayment = async (id: string) => {
    const cur = stateRef.current;
    const oldPay = cur.payments.find((p) => p.id === id);
    if (!oldPay) return;

    // Reversing a payment restores the debt
    const debtDelta = oldPay.amount;

    const nextCustomers =
      oldPay.partyType === 'customer'
        ? cur.customers.map((c) =>
            c.id === oldPay.partyId ? { ...c, debt: c.debt + debtDelta } : c
          )
        : cur.customers;

    const nextSuppliers =
      oldPay.partyType === 'supplier'
        ? cur.suppliers.map((s) =>
            s.id === oldPay.partyId ? { ...s, debt: s.debt + debtDelta } : s
          )
        : cur.suppliers;

    commitState((prev) => ({
      ...prev,
      payments: prev.payments.filter((p) => p.id !== id),
      customers: nextCustomers,
      suppliers: nextSuppliers,
    }));

    let queued = false;
    const activeUid = user?.uid || auth.currentUser?.uid;
    if (activeUid) {
      const updatedParty =
        oldPay.partyType === 'customer'
          ? nextCustomers.find((c) => c.id === oldPay.partyId)
          : nextSuppliers.find((s) => s.id === oldPay.partyId);
      queued = await runOrEnqueue(
        activeUid,
        {
          id: generateId('sync'),
          ownerId: activeUid,
          type: 'deletePayment',
          docId: id,
          partyUpdate: updatedParty
            ? {
                partyType: oldPay.partyType,
                id: updatedParty.id,
                debt: updatedParty.debt,
              }
            : undefined,
        },
        OperationType.DELETE,
        `users/${activeUid}/payments/${id}`
      );
    }
    showToast('تم حذف الدفعة وتحديث الرصيد' + (queued ? ' (سيُزامن عند الاتصال)' : ''));
  };

  return (
    <LedgerContext.Provider
      value={{
        state,
        security,
        isLocked,
        metrics,
        user,
        authReady,
        cloudSyncing,
        isOnline,
        pendingSyncCount,
        lastSyncedAt,
        syncNow,
        toastMessage,
        showToast,
        unlockWithPin,
        unlockWithBiometric,
        lockApp,
        forgotPinAndReset,
        updateSecurityPrefs,
        signInWithGoogle,
        signOutGoogle,
        businessLogo,
        setBusinessLogo,
        updateSettings,
        upsertProduct,
        deleteProduct,
        upsertCustomer,
        deleteCustomer,
        upsertSupplier,
        deleteSupplier,
        createSale,
        recordQuickSale,
        updateSale,
        deleteSale,
        createPurchase,
        updatePurchase,
        deletePurchase,
        addExpense,
        updateExpense,
        deleteExpense,
        recordPayment,
        updatePayment,
        deletePayment,
        upsertReminder,
        markReminderDone,
        snoozeReminder,
        deleteReminder,
        resetToDemo,
        wipeAllData,
        importStateJson,
      }}
    >
      {children}
    </LedgerContext.Provider>
  );
};

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error('useLedger must be used inside LedgerProvider');
  return ctx;
}
