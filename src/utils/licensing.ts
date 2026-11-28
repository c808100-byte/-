import { User } from 'firebase/auth';

export const OWNER_ADMIN_EMAIL = 'agx808@gmail.com';

const DEVICE_ID_KEY = 'daftar-aljumla-device-id-v1';
const LICENSE_STATE_KEY = 'daftar-aljumla-license-v1';
const LICENSING_CONFIG_KEY = 'daftar-aljumla-licensing-cfg-v1';
const ISSUED_CODES_KEY = 'daftar-aljumla-issued-codes-v1';

const SAFE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SIGNING_SALT = 'daftar-aljumla-kashirak-lic-2026-v1';
const DAY_MS = 86400000;

export type TrialMode = 'customers' | 'days' | 'none';

export interface LicensingConfig {
  price: number;
  currency: string;
  whatsapp: string;
  trialMode: TrialMode;
  maxCustomers: number;
  trialDays: number;
}

export interface LocalLicenseState {
  deviceId: string;
  activated: boolean;
  activatedCode: string;
  usedCodes: string[];
  trialStartedAt: number;
}

export interface ActivationCodeRecord {
  id: string;
  ownerId: string;
  code: string;
  deviceId: string;
  used: boolean;
  createdAtMs: number;
  activatedAtMs: number | null;
  activatedByUid: string;
}

export interface TrialStatusInfo {
  isUnlimited: boolean;
  isOwnerAdmin: boolean;
  isActivated: boolean;
  isExpired: boolean;
  mode: TrialMode;
  customersRemaining: number;
  customersLimit: number;
  customersUsed: number;
  daysRemaining: number;
  daysLimit: number;
}

export const DEFAULT_LICENSING_CONFIG: LicensingConfig = {
  price: 50,
  currency: 'شيكل',
  whatsapp: '',
  trialMode: 'customers',
  maxCustomers: 10,
  trialDays: 7,
};

export function isOwnerAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email) return false;
  return (
    user.email.trim().toLowerCase() === OWNER_ADMIN_EMAIL &&
    user.emailVerified !== false
  );
}

function randomChars(length: number): string {
  let out = '';
  const buf =
    typeof crypto !== 'undefined' && crypto.getRandomValues
      ? crypto.getRandomValues(new Uint8Array(length))
      : null;
  for (let i = 0; i < length; i++) {
    const idx = buf
      ? buf[i] % SAFE_ALPHA.length
      : Math.floor(Math.random() * SAFE_ALPHA.length);
    out += SAFE_ALPHA[idx];
  }
  return out;
}

export function normalizeDeviceId(input: string): string {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const core = clean.startsWith('DYN') ? clean.slice(3) : clean;
  if (core.length < 8) return '';
  const body = core.slice(0, 8);
  return `DYN-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

export function getOrCreateDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY);
    if (saved) {
      const normalized = normalizeDeviceId(saved);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore storage error
  }
  const fresh = `DYN-${randomChars(4)}-${randomChars(4)}`;
  try {
    localStorage.setItem(DEVICE_ID_KEY, fresh);
  } catch {
    // Ignore storage error
  }
  return fresh;
}

export function loadLocalLicenseState(): LocalLicenseState {
  const deviceId = getOrCreateDeviceId();
  try {
    const raw = localStorage.getItem(LICENSE_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalLicenseState>;
      return {
        deviceId,
        activated: Boolean(parsed.activated),
        activatedCode: String(parsed.activatedCode || ''),
        usedCodes: Array.isArray(parsed.usedCodes)
          ? parsed.usedCodes.map((c) => String(c))
          : [],
        trialStartedAt:
          typeof parsed.trialStartedAt === 'number' && parsed.trialStartedAt > 0
            ? parsed.trialStartedAt
            : Date.now(),
      };
    }
  } catch {
    // Ignore parse failure
  }
  const initial: LocalLicenseState = {
    deviceId,
    activated: false,
    activatedCode: '',
    usedCodes: [],
    trialStartedAt: Date.now(),
  };
  saveLocalLicenseState(initial);
  return initial;
}

export function saveLocalLicenseState(next: LocalLicenseState): void {
  try {
    localStorage.setItem(LICENSE_STATE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
}

export function loadCachedLicensingConfig(): LicensingConfig {
  try {
    const raw = localStorage.getItem(LICENSING_CONFIG_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<LicensingConfig>;
      return {
        price: Math.max(0, Math.round(Number(p.price ?? DEFAULT_LICENSING_CONFIG.price))),
        currency:
          String(p.currency || DEFAULT_LICENSING_CONFIG.currency).trim().slice(0, 20) ||
          'شيكل',
        whatsapp: String(p.whatsapp || '').trim().slice(0, 30),
        trialMode:
          p.trialMode === 'days' || p.trialMode === 'none'
            ? p.trialMode
            : 'customers',
        maxCustomers: Math.max(
          0,
          Math.round(Number(p.maxCustomers ?? DEFAULT_LICENSING_CONFIG.maxCustomers))
        ),
        trialDays: Math.max(
          0,
          Math.round(Number(p.trialDays ?? DEFAULT_LICENSING_CONFIG.trialDays))
        ),
      };
    }
  } catch {
    // Ignore parse failure
  }
  return { ...DEFAULT_LICENSING_CONFIG };
}

export function saveCachedLicensingConfig(cfg: LicensingConfig): void {
  try {
    localStorage.setItem(LICENSING_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export function loadCachedIssuedCodes(): ActivationCodeRecord[] {
  try {
    const raw = localStorage.getItem(ISSUED_CODES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ActivationCodeRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedIssuedCodes(codes: ActivationCodeRecord[]): void {
  try {
    localStorage.setItem(ISSUED_CODES_KEY, JSON.stringify(codes));
  } catch {
    // Ignore storage error
  }
}

async function computeDigestBytes(payload: string): Promise<Uint8Array> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(payload);
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return new Uint8Array(hashBuf);
  }
  // Deterministic non-subtle fallback
  const bytes = new Uint8Array(16);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    bytes[i % 16] = (bytes[i % 16] ^ ((h1 >>> ((i % 4) * 8)) & 0xff) ^ (h2 & 0xff)) & 0xff;
  }
  for (let i = 0; i < 16; i++) {
    h1 = Math.imul(h1 ^ (i * 31 + 17), 0x01000193) >>> 0;
    bytes[i] = (bytes[i] ^ (h1 & 0xff)) & 0xff;
  }
  return bytes;
}

async function computeSignatureChunk(deviceId: string, tag: string): Promise<string> {
  const bytes = await computeDigestBytes(`${SIGNING_SALT}:${deviceId}:${tag}`);
  let sig = '';
  for (let i = 0; i < 8; i++) {
    sig += SAFE_ALPHA[bytes[i % bytes.length] % SAFE_ALPHA.length];
  }
  return sig;
}

export function formatCodeWithDashes(raw12: string): string {
  return `${raw12.slice(0, 4)}-${raw12.slice(4, 8)}-${raw12.slice(8, 12)}`;
}

export function extractActivationCode(rawText: string): string | null {
  const upper = String(rawText || '').toUpperCase();
  const dashed = upper.match(/\b([A-Z2-9]{4})[\s\-_]*([A-Z2-9]{4})[\s\-_]*([A-Z2-9]{4})\b/);
  if (dashed) {
    const joined = `${dashed[1]}${dashed[2]}${dashed[3]}`;
    if ([...joined].every((ch) => SAFE_ALPHA.includes(ch))) {
      return formatCodeWithDashes(joined);
    }
  }
  const compact = upper.replace(/[^A-Z0-9]/g, '');
  if (compact.length === 12 && [...compact].every((ch) => SAFE_ALPHA.includes(ch))) {
    return formatCodeWithDashes(compact);
  }
  return null;
}

export async function generateActivationCodeForDevice(rawDeviceId: string): Promise<{
  code: string;
  normalizedDeviceId: string;
} | null> {
  const normalizedDeviceId = normalizeDeviceId(rawDeviceId);
  if (!normalizedDeviceId) return null;
  const tag = randomChars(4);
  const sig = await computeSignatureChunk(normalizedDeviceId, tag);
  const code = formatCodeWithDashes(`${tag}${sig}`);
  return { code, normalizedDeviceId };
}

export async function verifyDeviceActivationCode(
  deviceId: string,
  rawCodeInput: string
): Promise<{ valid: boolean; formattedCode: string | null }> {
  const normalizedDeviceId = normalizeDeviceId(deviceId);
  const formattedCode = extractActivationCode(rawCodeInput);
  if (!normalizedDeviceId || !formattedCode) {
    return { valid: false, formattedCode: null };
  }
  const raw12 = formattedCode.replace(/-/g, '');
  const tag = raw12.slice(0, 4);
  const providedSig = raw12.slice(4, 12);
  const expectedSig = await computeSignatureChunk(normalizedDeviceId, tag);
  return {
    valid: providedSig === expectedSig,
    formattedCode,
  };
}

export function computeTrialStatus(params: {
  isOwnerAdmin: boolean;
  config: LicensingConfig;
  license: LocalLicenseState;
  customersCount: number;
}): TrialStatusInfo {
  const { isOwnerAdmin, config, license, customersCount } = params;
  const isActivated = Boolean(license.activated);
  const isUnlimited = isOwnerAdmin || isActivated;

  const customersLimit = Math.max(0, config.maxCustomers);
  const customersUsed = Math.max(0, customersCount);
  const customersRemaining = Math.max(0, customersLimit - customersUsed);

  const daysLimit = Math.max(0, config.trialDays);
  const elapsedDays = Math.max(
    0,
    Math.floor((Date.now() - (license.trialStartedAt || Date.now())) / DAY_MS)
  );
  const daysRemaining = Math.max(0, daysLimit - elapsedDays);

  let isExpired = false;
  if (!isUnlimited) {
    if (config.trialMode === 'none') {
      isExpired = true;
    } else if (config.trialMode === 'customers') {
      isExpired = customersUsed >= customersLimit;
    } else if (config.trialMode === 'days') {
      isExpired = daysRemaining <= 0;
    }
  }

  return {
    isUnlimited,
    isOwnerAdmin,
    isActivated,
    isExpired,
    mode: config.trialMode,
    customersRemaining,
    customersLimit,
    customersUsed,
    daysRemaining,
    daysLimit,
  };
}

export function buildActivationRequestWhatsAppUrl(params: {
  whatsapp: string;
  deviceId: string;
  shopName: string;
  price: number;
  currency: string;
  userEmail?: string | null;
}): string {
  const cleanPhone = String(params.whatsapp || '').replace(/[^\d]/g, '');
  const lines = [
    `طلب تفعيل تطبيق ${params.shopName || 'دفتر الجملة'}`,
    `رقم الجهاز: ${params.deviceId}`,
    `قيمة التفعيل: ${params.price} ${params.currency}`,
  ];
  if (params.userEmail) {
    lines.push(`البريد: ${params.userEmail}`);
  }
  const text = encodeURIComponent(lines.join('\n'));
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}
