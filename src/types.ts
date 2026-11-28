export type PaymentMethod = 'cash' | 'bank' | 'wallet' | 'jawwal';
export type InvoiceMethod = PaymentMethod | 'debt';

export type TabId =
  | 'home'
  | 'customers'
  | 'suppliers'
  | 'inventory'
  | 'purchases'
  | 'expenses'
  | 'statements'
  | 'reports'
  | 'settings';

export type HomeSectionId =
  | 'quickActions'
  | 'collectionReminders'
  | 'heroSummary'
  | 'quickEntry'
  | 'ledgerStats'
  | 'paymentBalances'
  | 'lowStock'
  | 'todayLog';

export type InvoiceTemplateId = 'classic' | 'minimal' | 'executive';

export interface WorkspaceSettings {
  ownerId: string;
  shopName: string;
  ownerName: string;
  companyPhone: string;
  currency: string;
  showCurrencySymbol: boolean;
  lowStockThreshold: number;
  cashOpening: number;
  bankOpening: number;
  walletOpening: number;
  jawwalOpening: number;
  homeOrder: string;
  hiddenSections: string;
  themeMode: 'light' | 'dark' | 'auto';
  accentColor: string;
  invoiceTemplate: InvoiceTemplateId;
  invoiceFooter: string;
}

export interface ReceiverPerson {
  id: string;
  name: string;
  role: string;
}

export interface StaffUser {
  id: string;
  name: string;
  role: 'owner' | 'cashier';
  pin: string;
  canEditInventory: boolean;
  canViewProfit: boolean;
  canDeleteRecords: boolean;
}

export interface SecurityPrefs {
  pinEnabled: boolean;
  pinCode: string;
  biometricEnabled: boolean;
  receivers: ReceiverPerson[];
  staffUsers: StaffUser[];
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  unit: string;
  sku: string;
  costPrice: number;
  sellPrice: number;
  stock: number;
  minStock: number;
  createdAtMs: number;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  debt: number;
  note: string;
  createdAtMs: number;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  debt: number;
  note: string;
  createdAtMs: number;
}

export interface Sale {
  id: string;
  ownerId: string;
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
  createdAtMs: number;
}

export interface Purchase {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  method: InvoiceMethod;
  total: number;
  itemsCount: number;
  itemsSummary: string;
  dateKey: string;
  createdAtMs: number;
}

export interface Expense {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  receiverName: string;
  method: PaymentMethod;
  amount: number;
  note: string;
  dateKey: string;
  createdAtMs: number;
}

export interface Payment {
  id: string;
  ownerId: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  method: PaymentMethod;
  amount: number;
  note: string;
  receiverName: string;
  dateKey: string;
  createdAtMs: number;
}

export interface CartLine {
  productId: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface DebtReminder {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  dueDate: string;
  dueTime: string;
  amount: number;
  note: string;
  status: 'pending' | 'done';
  createdAtMs: number;
}

export interface LedgerState {
  settings: WorkspaceSettings;
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  payments: Payment[];
  reminders: DebtReminder[];
}
