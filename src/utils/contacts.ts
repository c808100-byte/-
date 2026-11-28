import { METHOD_LABELS, formatMoney, getCurrencyWord, getTodayKey } from './format';
import { Purchase, Sale, Payment } from '../types';

export interface CountryCodeOption {
  code: string;
  name: string;
}

export const COUNTRY_DIAL_CODES: ReadonlyArray<CountryCodeOption> = [
  { code: '+970', name: 'فلسطين (+970)' },
  { code: '+972', name: 'الداخل (+972)' },
  { code: '+962', name: 'الأردن (+962)' },
  { code: '+966', name: 'السعودية (+966)' },
  { code: '+20', name: 'مصر (+20)' },
  { code: '+971', name: 'الإمارات (+971)' },
  { code: '+974', name: 'قطر (+974)' },
  { code: '+965', name: 'الكويت (+965)' },
  { code: '+973', name: 'البحرين (+973)' },
  { code: '+968', name: 'عُمان (+968)' },
  { code: '+961', name: 'لبنان (+961)' },
  { code: '+964', name: 'العراق (+964)' },
  { code: '+963', name: 'سوريا (+963)' },
  { code: '+967', name: 'اليمن (+967)' },
  { code: '+212', name: 'المغرب (+212)' },
  { code: '+213', name: 'الجزائر (+213)' },
  { code: '+216', name: 'تونس (+216)' },
  { code: '+218', name: 'ليبيا (+218)' },
  { code: '+249', name: 'السودان (+249)' },
  { code: '+90', name: 'تركيا (+90)' },
  { code: '+1', name: 'أمريكا/كندا (+1)' },
  { code: '+44', name: 'بريطانيا (+44)' },
];

export const DEFAULT_DIAL_CODE = '+970';

export function splitPhoneNumber(rawPhone: string): {
  dialCode: string;
  localNumber: string;
} {
  const cleaned = (rawPhone || '').replace(/[\s\-().]/g, '').trim();
  if (!cleaned) {
    return { dialCode: DEFAULT_DIAL_CODE, localNumber: '' };
  }

  let normalized = cleaned;
  if (normalized.startsWith('00')) {
    normalized = '+' + normalized.slice(2);
  }

  if (normalized.startsWith('+')) {
    // Match longest dial code first
    const sorted = [...COUNTRY_DIAL_CODES].sort(
      (a, b) => b.code.length - a.code.length
    );
    for (const item of sorted) {
      if (normalized.startsWith(item.code)) {
        return {
          dialCode: item.code,
          localNumber: normalized.slice(item.code.length),
        };
      }
    }
    const generic = normalized.match(/^(\+\d{1,4})(\d+)$/);
    if (generic) {
      return { dialCode: generic[1], localNumber: generic[2] };
    }
  }

  return { dialCode: DEFAULT_DIAL_CODE, localNumber: normalized };
}

export function combinePhoneNumber(
  dialCode: string,
  localNumber: string
): string {
  const local = (localNumber || '').replace(/[\s\-().]/g, '').trim();
  if (!local) return '';
  if (local.startsWith('+')) return local.slice(0, 30);
  if (local.startsWith('00')) return ('+' + local.slice(2)).slice(0, 30);

  const code = (dialCode || DEFAULT_DIAL_CODE).trim();
  const codeDigits = code.replace(/\D/g, '');
  if (codeDigits && local.startsWith(codeDigits) && local.length > codeDigits.length + 5) {
    return `+${local}`.slice(0, 30);
  }
  const strippedLocal = local.startsWith('0') ? local.slice(1) : local;
  return `${code}${strippedLocal}`.slice(0, 30);
}

export interface PickedContact {
  name: string;
  dialCode: string;
  localNumber: string;
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: Array<'name' | 'tel'>,
      options?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
}

export function supportsNativeContactPicker(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithContacts;
  return Boolean(nav.contacts && typeof nav.contacts.select === 'function');
}

export async function pickNativeContact(): Promise<
  { status: 'picked'; contact: PickedContact } | { status: 'cancelled' } | { status: 'unsupported' }
> {
  const nav = navigator as NavigatorWithContacts;
  if (!nav.contacts || typeof nav.contacts.select !== 'function') {
    return { status: 'unsupported' };
  }
  try {
    const results = await nav.contacts.select(['name', 'tel'], {
      multiple: false,
    });
    if (!results || results.length === 0) {
      return { status: 'cancelled' };
    }
    const first = results[0];
    const name = (first.name?.[0] || '').trim();
    const rawTel = (first.tel?.[0] || '').trim();
    const { dialCode, localNumber } = splitPhoneNumber(rawTel);
    return {
      status: 'picked',
      contact: { name, dialCode, localNumber },
    };
  } catch (err) {
    // SecurityError / NotSupportedError / InvalidStateError in iframe or unsupported platforms
    const msg = err instanceof Error ? err.name : '';
    if (msg === 'AbortError') return { status: 'cancelled' };
    return { status: 'unsupported' };
  }
}

function decodeQuotedPrintableUtf8(str: string): string {
  const clean = str.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(clean.slice(i + 1, i + 3))) {
      bytes.push(parseInt(clean.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(clean.charCodeAt(i));
    }
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  } catch {
    return str;
  }
}

export function parseVCardText(rawText: string): PickedContact | null {
  const unfolded = rawText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  let name = '';
  let phone = '';

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx).toUpperCase();
    let valPart = line.slice(colonIdx + 1).trim();
    if (keyPart.includes('ENCODING=QUOTED-PRINTABLE')) {
      valPart = decodeQuotedPrintableUtf8(valPart);
    }

    if (!name && (keyPart === 'FN' || keyPart.startsWith('FN;'))) {
      name = valPart;
    } else if (!name && (keyPart === 'N' || keyPart.startsWith('N;'))) {
      const parts = valPart.split(';').map((s) => s.trim()).filter(Boolean);
      name = parts.reverse().join(' ');
    } else if (!phone && (keyPart === 'TEL' || keyPart.startsWith('TEL;'))) {
      phone = valPart;
    }
  }

  if (!name && !phone) return null;
  const { dialCode, localNumber } = splitPhoneNumber(phone);
  return {
    name: name.trim(),
    dialCode,
    localNumber,
  };
}

export function formatWhatsAppDigits(rawPhone: string): string {
  const trimmed = (rawPhone || '').trim();
  if (!trimmed) return '';
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  return digits;
}

export function buildStatementWhatsAppUrl(params: {
  shopName: string;
  currency: string;
  partyType: 'customer' | 'supplier';
  partyName: string;
  partyPhone: string;
  currentBalance: number;
  sales: Sale[];
  purchases: Purchase[];
  payments: Payment[];
}): string {
  const currencyWord = getCurrencyWord(params.currency);
  const title =
    params.partyType === 'customer'
      ? `كشف حساب زبون: ${params.partyName}`
      : `كشف حساب مورد: ${params.partyName}`;

  const balanceLabel =
    params.partyType === 'customer'
      ? `الرصيد المستحق عليكم: ${formatMoney(params.currentBalance, 2)} ${currencyWord}`
      : `الرصيد المستحق لكم: ${formatMoney(params.currentBalance, 2)} ${currencyWord}`;

  const movementLines: Array<{ ts: number; text: string }> = [];

  if (params.partyType === 'customer') {
    for (const s of params.sales) {
      movementLines.push({
        ts: s.createdAtMs,
        text: `• ${s.dateKey} | فاتورة ${s.invoiceNumber} (${METHOD_LABELS[s.method]}${s.receiverName ? ` - ${s.receiverName}` : ''}): ${formatMoney(s.total, 2)} ${currencyWord}`,
      });
    }
  } else {
    for (const p of params.purchases) {
      movementLines.push({
        ts: p.createdAtMs,
        text: `• ${p.dateKey} | توريد ${p.invoiceNumber} (${METHOD_LABELS[p.method]}): ${formatMoney(p.total, 2)} ${currencyWord}`,
      });
    }
  }

  for (const pay of params.payments) {
    movementLines.push({
      ts: pay.createdAtMs,
      text: `• ${pay.dateKey} | ${params.partyType === 'customer' ? 'دفعة محصلة' : 'دفعة مسددة'} (${METHOD_LABELS[pay.method]}${pay.receiverName ? ` - ${pay.receiverName}` : ''}): ${formatMoney(pay.amount, 2)} ${currencyWord}`,
    });
  }

  const recent = movementLines
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 12)
    .map((m) => m.text);

  const lines = [
    `*${params.shopName}*`,
    title,
    `تاريخ الكشف: ${getTodayKey()}`,
    `----------------`,
    `*${balanceLabel}*`,
  ];

  if (recent.length > 0) {
    lines.push('', 'آخر الحركات:', ...recent);
  } else {
    lines.push('', 'لا توجد حركات مسجلة.');
  }

  const encoded = encodeURIComponent(lines.join('\n'));
  const digits = formatWhatsAppDigits(params.partyPhone);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildReminderWhatsAppUrl(params: {
  shopName: string;
  currency: string;
  customerName: string;
  customerPhone: string;
  amount: number;
  dueDate: string;
  note?: string;
}): string {
  const currencyWord = getCurrencyWord(params.currency);
  const lines = [
    `*${params.shopName}*`,
    `السلام عليكم الأخ/ ${params.customerName} المحترم،`,
    `تذكير ودي بموعد سداد الدفعة المستحقة بتاريخ *${params.dueDate}*.`,
  ];

  if (params.amount > 0) {
    lines.push(
      `المبلغ المطلوب: *${formatMoney(params.amount, 2)} ${currencyWord}*`
    );
  }
  if (params.note && params.note.trim()) {
    lines.push(`ملاحظة: ${params.note.trim()}`);
  }
  lines.push('', 'شكراً لتعاونكم الدائم.');

  const encoded = encodeURIComponent(lines.join('\n'));
  const digits = formatWhatsAppDigits(params.customerPhone);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
