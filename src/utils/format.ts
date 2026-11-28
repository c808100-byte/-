import { InvoiceMethod, PaymentMethod } from '../types';

export const CURRENCY_OPTIONS = [
  { code: '₪', word: 'شيكل', label: 'شيكل (₪)' },
  { code: 'ر.س', word: 'ريال', label: 'ريال سعودي (ر.س)' },
  { code: 'د.أ', word: 'دينار', label: 'دينار أردني (د.أ)' },
  { code: '$', word: 'دولار', label: 'دولار أمريكي ($)' },
  { code: 'ج.م', word: 'جنيه', label: 'جنيه مصري (ج.م)' },
  { code: 'د.إ', word: 'درهم', label: 'درهم إماراتي (د.إ)' },
] as const;

export function getCurrencyWord(code: string): string {
  const found = CURRENCY_OPTIONS.find((c) => c.code === code);
  return found ? found.word : code || 'شيكل';
}

export const PAYMENT_METHODS: ReadonlyArray<{
  id: PaymentMethod;
  label: string;
  bg: string;
}> = [
  { id: 'cash', label: 'نقدي', bg: '#148358' },
  { id: 'bank', label: 'بنك', bg: '#2b5d8a' },
  { id: 'wallet', label: 'محفظة', bg: '#6b4c8c' },
  { id: 'jawwal', label: 'جوال بي', bg: '#b69158' },
];

export const METHOD_LABELS: Record<InvoiceMethod, string> = {
  cash: 'نقدي',
  bank: 'بنك',
  wallet: 'محفظة',
  jawwal: 'جوال بي',
  debt: 'آجل (دين)',
};

export const EXPENSE_CATEGORIES = [
  'نقل وشحن',
  'إيجار',
  'رواتب',
  'كهرباء وماء',
  'تغليف ومستلزمات',
  'أخرى',
] as const;

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatSlashDate(date: Date = new Date()): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

export function formatArabicDate(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return getTodayKey(date);
  }
}

export function formatMoney(
  value: number,
  _decimals = 0,
  currency = '',
  showSymbol = false
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Math.round(safe);
  const isNeg = rounded < 0;
  const abs = Math.abs(rounded);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(abs);
  const withSign = isNeg ? `${formatted}-` : formatted;
  return showSymbol && currency ? `${withSign} ${currency}` : withSign;
}

export function formatCompactMoney(
  value: number,
  currency = '',
  showSymbol = false
): string {
  return formatMoney(value, 0, currency, showSymbol);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
