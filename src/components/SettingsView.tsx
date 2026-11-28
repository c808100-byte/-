import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  Check,
  Cloud,
  Copy,
  DatabaseBackup,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  Fingerprint,
  ImagePlus,
  LayoutGrid,
  LayoutTemplate,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  SquareX,
  Trash2,
  Upload,
  UserCheck,
  UserCircle,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  DEFAULT_HOME_ORDER,
  HOME_SECTION_META,
  useLedger,
} from '../store/useLedgerStore';
import {
  HomeSectionId,
  InvoiceTemplateId,
  ReceiverPerson,
  StaffUser,
} from '../types';
import {
  CURRENCY_OPTIONS,
  formatCompactMoney,
  formatSlashDate,
  generateId,
} from '../utils/format';
import {
  canShareFilePayload,
  downloadToDownloadsFolder,
  getDownloadsFolderHint,
  saveViaMobileChooser,
  tryNativeFolderSave,
} from '../utils/fileSave';
import { PWAInstallButton } from './PWAInstallButton';
import { PdfPreviewModal, PdfReportData } from './PdfPreviewModal';

type SectionModalId =
  | null
  | 'company'
  | 'templates'
  | 'security'
  | 'opening'
  | 'receivers'
  | 'homeLayout'
  | 'backup'
  | 'users'
  | 'wipe'
  | 'account'
  | 'installApp';

const INVOICE_TEMPLATES: ReadonlyArray<{
  id: InvoiceTemplateId;
  name: string;
  desc: string;
}> = [
  {
    id: 'classic',
    name: 'القالب الكلاسيكي الفاخر',
    desc: 'ترويسة خضراء داكنة بإطار بيج رملي، بطاقات ملخص واضحة وجدول مخطط',
  },
  {
    id: 'minimal',
    name: 'القالب العصري البسيط',
    desc: 'تصميم أبيض نظيف موفر للحبر مع شريط علوي أنيق وفواصل دقيقة',
  },
  {
    id: 'executive',
    name: 'القالب الرسمي المزدوج',
    desc: 'بطاقة تعريف مزدوجة للمحل والوثيقة مع إطار رسمي وتوقيعات سفلية',
  },
];

const LOGO_STYLE_PRESETS = [
  'عصري بسيط',
  'كلاسيكي فاخر',
  'ختم تجاري دائري',
  'هندسي أنيق',
];

async function rasterizeImageFileToLogo(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('تعذر قراءة الصورة'));
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.clearRect(0, 0, size, size);
      const scale = Math.min(size / img.width, size / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('تنسيق الصورة غير مدعوم'));
    img.src = dataUrl;
  });
}

async function rasterizeSvgToLogo(svgText: string): Promise<string> {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          resolve(canvas.toDataURL('image/png'));
          return;
        }
        const utf8Base64 = btoa(unescape(encodeURIComponent(svgText)));
        resolve(`data:image/svg+xml;base64,${utf8Base64}`);
      };
      img.onerror = () => {
        const utf8Base64 = btoa(unescape(encodeURIComponent(svgText)));
        resolve(`data:image/svg+xml;base64,${utf8Base64}`);
      };
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface SettingsViewProps {
  onBackHome: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onBackHome }) => {
  const {
    state,
    security,
    user,
    cloudSyncing,
    isOnline,
    pendingSyncCount,
    lastSyncedAt,
    syncNow,
    businessLogo,
    setBusinessLogo,
    updateSettings,
    updateSecurityPrefs,
    lockApp,
    signInWithGoogle,
    signOutGoogle,
    resetToDemo,
    wipeAllData,
    importStateJson,
    showToast,
  } = useLedger();

  const { isInstalled, isInstallable, isIOS } = usePWAInstall();

  const [activeModal, setActiveModal] = useState<SectionModalId>(null);
  const [saving, setSaving] = useState(false);

  // 1. Company draft state
  const [draftOwnerName, setDraftOwnerName] = useState(state.settings.ownerName);
  const [draftShopName, setDraftShopName] = useState(state.settings.shopName);
  const [draftCompanyPhone, setDraftCompanyPhone] = useState(state.settings.companyPhone);
  const [draftLowStock, setDraftLowStock] = useState(String(state.settings.lowStockThreshold));
  const [draftCurrency, setDraftCurrency] = useState(state.settings.currency);
  const [draftShowCurrencySymbol, setDraftShowCurrencySymbol] = useState(
    state.settings.showCurrencySymbol
  );

  // 3. Templates & logo draft state
  const [draftTemplate, setDraftTemplate] = useState<InvoiceTemplateId>(
    state.settings.invoiceTemplate || 'classic'
  );
  const [draftFooter, setDraftFooter] = useState(state.settings.invoiceFooter || '');
  const [draftLogo, setDraftLogo] = useState(businessLogo);
  const [logoStyle, setLogoStyle] = useState<string>(LOGO_STYLE_PRESETS[0]);
  const [logoPrompt, setLogoPrompt] = useState<string>('');
  const [generatingLogo, setGeneratingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [samplePdfData, setSamplePdfData] = useState<PdfReportData | null>(null);

  // 4. Security draft state
  const [draftPinEnabled, setDraftPinEnabled] = useState(security.pinEnabled);
  const [draftBioEnabled, setDraftBioEnabled] = useState(security.biometricEnabled);
  const [draftPinCode, setDraftPinCode] = useState(security.pinCode);

  // 5. Opening balances draft state
  const [cashOpen, setCashOpen] = useState(String(state.settings.cashOpening));
  const [bankOpen, setBankOpen] = useState(String(state.settings.bankOpening));
  const [walletOpen, setWalletOpen] = useState(String(state.settings.walletOpening));
  const [jawwalOpen, setJawwalOpen] = useState(String(state.settings.jawwalOpening));

  // 6. Receivers draft state
  const [draftReceivers, setDraftReceivers] = useState<ReceiverPerson[]>(security.receivers);
  const [recName, setRecName] = useState('');
  const [recRole, setRecRole] = useState('');

  // 7. Home layout draft state
  const [draftOrderList, setDraftOrderList] = useState<HomeSectionId[]>(DEFAULT_HOME_ORDER);
  const [draftHiddenSet, setDraftHiddenSet] = useState<Set<HomeSectionId>>(new Set());

  // 8. Backup confirmation state
  const [pendingImportRaw, setPendingImportRaw] = useState<string | null>(null);
  const [pendingExportName, setPendingExportName] = useState<string | null>(null);
  const [confirmDemoReset, setConfirmDemoReset] = useState(false);

  // 9. Staff users draft state
  const [draftStaffUsers, setDraftStaffUsers] = useState<StaffUser[]>(security.staffUsers);
  const [staffName, setStaffName] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [staffRole, setStaffRole] = useState<'owner' | 'cashier'>('cashier');

  // 10. Wipe & Account confirm state
  const [wipeStep, setWipeStep] = useState<1 | 2>(1);
  const [wiping, setWiping] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const parseOrderList = (): HomeSectionId[] => {
    const raw = (state.settings.homeOrder || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is HomeSectionId =>
        DEFAULT_HOME_ORDER.includes(s as HomeSectionId)
      );
    const missing = DEFAULT_HOME_ORDER.filter((id) => !raw.includes(id));
    return [...raw, ...missing];
  };

  const parseHiddenSet = (): Set<HomeSectionId> =>
    new Set<HomeSectionId>(
      (state.settings.hiddenSections || '')
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is HomeSectionId =>
          DEFAULT_HOME_ORDER.includes(s as HomeSectionId)
        )
    );

  const openModal = (id: SectionModalId) => {
    if (id === 'company') {
      setDraftOwnerName(state.settings.ownerName);
      setDraftShopName(state.settings.shopName);
      setDraftCompanyPhone(state.settings.companyPhone);
      setDraftLowStock(String(state.settings.lowStockThreshold));
      setDraftCurrency(state.settings.currency);
      setDraftShowCurrencySymbol(state.settings.showCurrencySymbol);
    }
    if (id === 'templates') {
      setDraftTemplate(state.settings.invoiceTemplate || 'classic');
      setDraftFooter(state.settings.invoiceFooter || '');
      setDraftLogo(businessLogo);
      setLogoError(null);
    }
    if (id === 'security') {
      setDraftPinEnabled(security.pinEnabled);
      setDraftBioEnabled(security.biometricEnabled);
      setDraftPinCode(security.pinCode);
    }
    if (id === 'opening') {
      setCashOpen(String(Math.round(state.settings.cashOpening)));
      setBankOpen(String(Math.round(state.settings.bankOpening)));
      setWalletOpen(String(Math.round(state.settings.walletOpening)));
      setJawwalOpen(String(Math.round(state.settings.jawwalOpening)));
    }
    if (id === 'receivers') {
      setDraftReceivers(security.receivers);
      setRecName('');
      setRecRole('');
    }
    if (id === 'homeLayout') {
      setDraftOrderList(parseOrderList());
      setDraftHiddenSet(parseHiddenSet());
    }
    if (id === 'backup') {
      setPendingImportRaw(null);
      setPendingExportName(null);
      setConfirmDemoReset(false);
    }
    if (id === 'users') {
      setDraftStaffUsers(security.staffUsers);
      setStaffName('');
      setStaffPin('');
      setStaffRole('cashier');
    }
    if (id === 'wipe') {
      setWipeStep(1);
    }
    if (id === 'account') {
      setConfirmSignOut(false);
    }
    setActiveModal(id);
  };

  const toggleDraftSectionVisibility = (id: HomeSectionId) => {
    setDraftHiddenSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const moveDraftSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draftOrderList.length) return;
    setDraftOrderList((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const backupFileName = () =>
    `daftar-aljumla-backup-${new Date().toISOString().slice(0, 10)}.json`;

  const exportBackup = async () => {
    const jsonText = JSON.stringify(state, null, 2);
    const fileName = backupFileName();

    const nativeResult = await tryNativeFolderSave(
      jsonText,
      fileName,
      'ملف نسخة احتياطية JSON',
      { 'application/json': ['.json'] }
    );
    if (nativeResult === 'saved') {
      showToast('تم حفظ النسخة الاحتياطية في المجلد المحدد');
      return;
    }
    if (nativeResult === 'cancelled') {
      return;
    }

    setPendingExportName(fileName);
  };

  const normalizeBackupFileName = (raw: string) => {
    const clean = raw.trim() || backupFileName();
    return clean.toLowerCase().endsWith('.json') ? clean : `${clean}.json`;
  };

  const confirmFallbackExport = () => {
    if (!pendingExportName) return;
    const finalName = normalizeBackupFileName(pendingExportName);
    const jsonText = JSON.stringify(state, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    downloadToDownloadsFolder(blob, finalName);
    setPendingExportName(null);
    showToast(`تم حفظ النسخة في مجلد التنزيلات (Downloads) باسم: ${finalName}`);
  };

  const confirmMobileFolderExport = async () => {
    if (!pendingExportName) return;
    const finalName = normalizeBackupFileName(pendingExportName);
    const jsonText = JSON.stringify(state, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const res = await saveViaMobileChooser(
      blob,
      finalName,
      'application/json',
      'حفظ النسخة الاحتياطية - دفتر الجملة'
    );
    if (res === 'shared') {
      setPendingExportName(null);
      showToast(`تم حفظ النسخة (${finalName}) في الموقع الذي اخترته`);
    } else if (res === 'unsupported') {
      showToast('اختر الحفظ في مجلد التنزيلات أدناه');
    }
  };

  const handleGenerateLogo = async () => {
    if (generatingLogo) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const msg = 'توليد الشعار بالذكاء الاصطناعي يتطلب اتصالاً بالإنترنت';
      setLogoError(msg);
      showToast(msg);
      return;
    }
    setGeneratingLogo(true);
    setLogoError(null);
    try {
      const res = await fetch('/api/generate-logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: state.settings.shopName,
          style: logoStyle,
          prompt: logoPrompt,
          accentColor: state.settings.accentColor,
        }),
      });
      const json = (await res.json()) as { svg?: string; error?: string };
      if (!res.ok || !json.svg) {
        throw new Error(json.error || 'تعذر توليد الشعار بالذكاء الاصطناعي');
      }
      const pngDataUrl = await rasterizeSvgToLogo(json.svg);
      setDraftLogo(pngDataUrl);
      showToast('تم تصميم الشعار — اضغط حفظ لتأكيد الاعتماد');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة توليد الشعار';
      setLogoError(msg);
      showToast(msg);
    } finally {
      setGeneratingLogo(false);
    }
  };

  const openSamplePreview = () => {
    const cur = state.settings.currency;
    const showCur = state.settings.showCurrencySymbol;
    const fmt = (n: number) => formatCompactMoney(n, cur, showCur);
    setSamplePdfData({
      title: 'فاتورة بيع تجريبية #S-1024',
      subtitle: 'الزبون: سوبرماركت البركة · الدفع: آجل',
      fileName: 'معاينة-قالب-الفاتورة',
      shopName: state.settings.shopName,
      ownerName: state.settings.ownerName,
      companyPhone: state.settings.companyPhone,
      generatedDate: formatSlashDate(new Date()),
      summary: [
        { label: 'عدد الأصناف', value: '3', tone: 'neutral' },
        { label: 'الإجمالي', value: fmt(2740), tone: 'neutral' },
        { label: 'المدفوع', value: fmt(1000), tone: 'positive' },
        { label: 'المتبقي', value: fmt(1740), tone: 'negative' },
      ],
      columns: [
        { key: 'item', label: 'الصنف', align: 'start' },
        { key: 'qty', label: 'الكمية', align: 'center', isNumeric: true },
        { key: 'price', label: 'السعر', align: 'center', isNumeric: true },
        { key: 'total', label: 'المجموع', align: 'end', isNumeric: true },
      ],
      rows: [
        {
          cells: {
            item: 'سكر أبيض 50 كجم',
            qty: '10 شوال',
            price: fmt(150),
            total: fmt(1500),
          },
          tone: 'neutral',
        },
        {
          cells: {
            item: 'أرز بسمتي 25 كجم',
            qty: '4 شوال',
            price: fmt(135),
            total: fmt(540),
          },
          tone: 'neutral',
        },
        {
          cells: {
            item: 'زيت نباتي كرتونة',
            qty: '7 كرتونة',
            price: fmt(100),
            total: fmt(700),
          },
          tone: 'accent',
        },
      ],
      footerNote: 'كشف تجريبي لمعاينة قالب التصدير والطباعة',
    });
  };

  const renderSaveActions = (
    onSave: () => Promise<void> | void,
    saveLabel = 'حفظ التغييرات'
  ) => (
    <div className="flex gap-2 pt-2 border-t border-[#e5dfd3] dark:border-[#262b35]">
      <button
        type="button"
        disabled={saving}
        onClick={async () => {
          if (saving) return;
          setSaving(true);
          try {
            await onSave();
          } finally {
            setSaving(false);
          }
        }}
        className="flex-1 py-3 px-4 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[14.5px] flex items-center justify-center gap-2 shadow-sm disabled:opacity-55 active:scale-[0.98] transition-transform"
      >
        <Save className="w-4 h-4" />
        {saving ? 'جاري الحفظ...' : saveLabel}
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={() => setActiveModal(null)}
        className="py-3 px-4 rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[#6c757d] dark:text-[#d1d5db] font-bold text-[14px]"
      >
        إلغاء
      </button>
    </div>
  );

  const tiles: Array<{
    id: Exclude<SectionModalId, null>;
    label: string;
    bg: string;
    Icon: React.ElementType;
  }> = [
    { id: 'company', label: 'بيانات الشركة', bg: '#162a28', Icon: Building2 },
    { id: 'templates', label: 'قوالب الفواتير', bg: '#20534d', Icon: LayoutTemplate },
    { id: 'security', label: 'الرمز والبصمة', bg: '#148358', Icon: Fingerprint },
    { id: 'opening', label: 'صندوق أول المدة', bg: '#c48a28', Icon: SquareX },
    { id: 'receivers', label: 'المستلمون', bg: '#2b5d8a', Icon: UserCheck },
    { id: 'homeLayout', label: 'ترتيب الرئيسية', bg: '#1f7a8c', Icon: LayoutGrid },
    { id: 'backup', label: 'النسخ الاحتياطي', bg: '#6b4c8c', Icon: DatabaseBackup },
    { id: 'users', label: 'المستخدمون', bg: '#a34054', Icon: ShieldCheck },
    { id: 'installApp', label: 'نسخة الهاتف APK', bg: '#1a6850', Icon: Smartphone },
    { id: 'wipe', label: 'تفريغ البيانات', bg: '#c43b3b', Icon: Eraser },
    { id: 'account', label: 'الحساب', bg: '#52605d', Icon: UserCircle },
  ];

  const appUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-pre-gz6solzam64buzomrrtj4y-463022469058.europe-west2.run.app';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="m-0 text-[24px] font-extrabold text-[#162a28] dark:text-white leading-tight">
            الإعدادات
          </h2>
          <p className="m-0 text-[13.5px] text-[#6c757d] dark:text-[#9ca3af] mt-0.5">
            اختر القسم الذي تريد ضبطه ثم اضغط حفظ للتأكيد
          </p>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] text-[13px] font-bold text-[#162a28] dark:text-white flex items-center gap-1.5 shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
          الرئيسية
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {tiles.map((t) => {
          const Icon = t.Icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => openModal(t.id)}
              className="bg-white dark:bg-[#171a21] rounded-3xl px-2 py-4 shadow-[0_2px_10px_-6px_rgba(22,42,40,0.12)] border border-[#e5dfd3] dark:border-[#262b35] flex flex-col items-center justify-center text-center gap-2.5 min-h-[124px] active:scale-95 transition-transform"
            >
              <span
                style={{ backgroundColor: t.bg }}
                className="w-[50px] h-[50px] rounded-2xl text-white flex items-center justify-center shadow-xs"
              >
                <Icon className="w-6 h-6" strokeWidth={2} />
              </span>
              <span className="text-[13px] font-extrabold text-[#162a28] dark:text-[#f3f4f6] leading-snug">
                {t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Hidden File Input for JSON Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              setPendingImportRaw(reader.result);
            }
          };
          reader.readAsText(file);
        }}
      />

      {/* Hidden File Input for Logo Upload */}
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const logoDataUrl = await rasterizeImageFileToLogo(file);
            setDraftLogo(logoDataUrl);
            setLogoError(null);
            showToast('تم رفع الصورة — اضغط حفظ لتأكيد اعتماد الشعار');
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'تعذر تحميل صورة الشعار';
            setLogoError(msg);
            showToast(msg);
          }
        }}
      />

      {/* Modal Container */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-md rounded-[26px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="bg-[#162a28] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="m-0 text-[17px] font-extrabold text-[#d9c39e]">
                {tiles.find((t) => t.id === activeModal)?.label}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* 1. بيانات الشركة والعملة */}
              {activeModal === 'company' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 space-y-3 border border-[#e5dfd3] dark:border-[#262b35]">
                    <div>
                      <label className="block text-[12.5px] font-bold text-[#6c757d] mb-1">
                        اسم صاحب المحل (يظهر في الرئيسية)
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        placeholder="مثال: أحمد محمد"
                        value={draftOwnerName}
                        onChange={(e) => setDraftOwnerName(e.target.value)}
                        className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[14px] font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-bold text-[#6c757d] mb-1">
                        اسم الشركة / المحل
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={draftShopName}
                        onChange={(e) => setDraftShopName(e.target.value)}
                        className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[14px] font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-bold text-[#6c757d] mb-1">
                        هاتف الشركة
                      </label>
                      <input
                        type="tel"
                        maxLength={30}
                        value={draftCompanyPhone}
                        onChange={(e) => setDraftCompanyPhone(e.target.value)}
                        className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[14px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-bold text-[#6c757d] mb-1">
                        حد التنبيه لنفاد المخزن
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={draftLowStock}
                        onChange={(e) => setDraftLowStock(e.target.value)}
                        className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[14px] font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-[13px] font-bold text-[#4b5563] dark:text-[#9ca3af] mb-2">
                      العملة الافتراضية
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {CURRENCY_OPTIONS.map((opt) => {
                        const active = draftCurrency === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => setDraftCurrency(opt.code)}
                            className={`py-2.5 px-3 rounded-xl text-[13px] font-bold border ${
                              active
                                ? 'bg-[#162a28] text-[#d9c39e] border-[#d9c39e]'
                                : 'bg-white dark:bg-[#171a21] text-[#162a28] dark:text-white border-[#e5dfd3] dark:border-[#262b35]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[14px] font-bold">
                      إظهار رمز العملة بجانب الأرقام
                    </span>
                    <input
                      type="checkbox"
                      checked={draftShowCurrencySymbol}
                      onChange={(e) => setDraftShowCurrencySymbol(e.target.checked)}
                      className="w-5 h-5 accent-[#162a28]"
                    />
                  </label>

                  {renderSaveActions(async () => {
                    await updateSettings({
                      ownerName: draftOwnerName,
                      shopName: draftShopName,
                      companyPhone: draftCompanyPhone,
                      lowStockThreshold: Math.max(0, Number(draftLowStock) || 0),
                      currency: draftCurrency,
                      showCurrencySymbol: draftShowCurrencySymbol,
                    });
                    showToast('تم حفظ بيانات الشركة والعملة بنجاح');
                    setActiveModal(null);
                  }, 'حفظ بيانات الشركة')}
                </div>
              )}

              {/* 2.5 قوالب الفواتير والطباعة وشعار المحل */}
              {activeModal === 'templates' && (
                <div className="space-y-4">
                  {/* Print Layout Selector */}
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 space-y-2.5 border border-[#e5dfd3] dark:border-[#262b35]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="m-0 text-[13px] font-extrabold text-[#162a28] dark:text-white">
                        قالب طباعة الفواتير والكشوفات (PDF)
                      </p>
                      <button
                        type="button"
                        onClick={openSamplePreview}
                        className="px-2.5 py-1.5 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] text-[#162a28] dark:text-[#d9c39e] text-[12px] font-extrabold flex items-center gap-1 border border-[#e5dfd3] dark:border-[#2d333f]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        معاينة
                      </button>
                    </div>

                    <div className="space-y-2">
                      {INVOICE_TEMPLATES.map((tpl) => {
                        const selected = draftTemplate === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setDraftTemplate(tpl.id)}
                            className={`w-full text-start rounded-2xl p-3 border transition-colors flex items-center gap-3 ${
                              selected
                                ? 'border-[#162a28] dark:border-[#d9c39e] bg-[#faf8f4] dark:bg-[#20242c]'
                                : 'border-[#e5dfd3] dark:border-[#2d333f] bg-white dark:bg-[#171a21]'
                            }`}
                          >
                            {/* Miniature layout preview */}
                            <div
                              aria-hidden="true"
                              className="w-14 h-16 rounded-lg border border-[#d6cfc2] bg-white overflow-hidden shrink-0 flex flex-col"
                            >
                              {tpl.id === 'classic' && (
                                <>
                                  <div className="h-4 bg-[#162a28] border-b-2 border-[#d9c39e] px-1 flex items-center justify-between">
                                    <span className="w-2.5 h-2.5 rounded-sm bg-[#d9c39e]" />
                                    <span className="w-4 h-1 rounded-full bg-white/70" />
                                  </div>
                                  <div className="p-1 space-y-1 flex-1">
                                    <div className="h-2 bg-[#faf8f4] border border-[#e5dfd3] rounded-xs" />
                                    <div className="h-1.5 bg-[#162a28]/80 rounded-xs" />
                                    <div className="h-1 bg-[#e5dfd3] rounded-xs" />
                                    <div className="h-1 bg-[#f5f2eb] rounded-xs" />
                                  </div>
                                </>
                              )}
                              {tpl.id === 'minimal' && (
                                <>
                                  <div className="h-1 bg-[#162a28]" />
                                  <div className="h-3.5 bg-white border-b border-[#e5dfd3] px-1 flex items-center justify-between">
                                    <span className="w-3 h-1 rounded-full bg-[#162a28]" />
                                    <span className="w-2.5 h-2 rounded-xs border border-[#162a28]" />
                                  </div>
                                  <div className="p-1 space-y-1 flex-1">
                                    <div className="h-1.5 bg-[#f4f1ea] border-b border-[#162a28] rounded-xs" />
                                    <div className="h-1 bg-[#ece7dd] rounded-xs" />
                                    <div className="h-1 bg-[#ece7dd] rounded-xs" />
                                  </div>
                                </>
                              )}
                              {tpl.id === 'executive' && (
                                <>
                                  <div className="h-1 bg-[#162a28]" />
                                  <div className="p-1 flex gap-1 bg-[#faf8f4] border-b border-[#d9c39e]">
                                    <span className="flex-1 h-3 bg-white border border-[#d9c39e] rounded-xs" />
                                    <span className="w-4 h-3 bg-[#162a28] rounded-xs" />
                                  </div>
                                  <div className="p-1 space-y-1 flex-1">
                                    <div className="h-1.5 bg-[#1e3a37] rounded-xs" />
                                    <div className="h-1 bg-[#e5dfd3] rounded-xs" />
                                    <div className="mt-1 flex justify-between">
                                      <span className="w-3 h-0.5 bg-[#6c757d]" />
                                      <span className="w-3 h-0.5 bg-[#6c757d]" />
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="text-[13.5px] font-extrabold text-[#162a28] dark:text-white flex items-center gap-1.5">
                                <span>{tpl.name}</span>
                              </div>
                              <div className="text-[11.5px] text-[#6c757d] dark:text-[#9ca3af] mt-0.5 leading-snug">
                                {tpl.desc}
                              </div>
                            </div>

                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-[#162a28] text-[#d9c39e]'
                                  : 'bg-[#f3efe6] dark:bg-[#2a303c] text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Business Logo Section */}
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 space-y-3 border border-[#e5dfd3] dark:border-[#262b35]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="m-0 text-[13px] font-extrabold text-[#162a28] dark:text-white">
                        شعار المحل في الفواتير
                      </p>
                      {draftLogo && (
                        <button
                          type="button"
                          onClick={() => setDraftLogo('')}
                          className="text-[11.5px] font-bold text-[#c43b3b] flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          إزالة الشعار
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-16 h-16 rounded-2xl border border-dashed border-[#d6cfc2] dark:border-[#343b4a] bg-[#faf8f4] dark:bg-[#20242c] flex items-center justify-center overflow-hidden shrink-0">
                        {draftLogo ? (
                          <img
                            src={draftLogo}
                            alt="شعار المحل"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <ImagePlus className="w-6 h-6 text-[#9ca3af]" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <p className="m-0 text-[12px] text-[#6c757d] leading-snug">
                          يظهر الشعار تلقائياً في رأس فواتير وكشوفات PDF المصدّرة.
                        </p>
                        <button
                          type="button"
                          onClick={() => logoInputRef.current?.click()}
                          className="px-3 py-2 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] text-[12.5px] font-extrabold text-[#162a28] dark:text-white inline-flex items-center gap-1.5"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          رفع صورة شعار من الجهاز
                        </button>
                      </div>
                    </div>

                    {/* AI Logo Generator */}
                    <div className="pt-2.5 border-t border-[#e5dfd3] dark:border-[#262b35] space-y-2.5">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-[#162a28] dark:text-[#d9c39e]">
                        <Sparkles className="w-4 h-4 text-[#b69158]" />
                        <span>أو صمم شعاراً بالذكاء الاصطناعي</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {LOGO_STYLE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setLogoStyle(preset)}
                            className={`px-2.5 py-1 rounded-xl text-[11.5px] font-bold border ${
                              logoStyle === preset
                                ? 'bg-[#162a28] text-[#d9c39e] border-[#162a28]'
                                : 'bg-[#f9f7f2] dark:bg-[#20242c] text-[#4b5563] dark:text-[#d1d5db] border-[#e5dfd3] dark:border-[#2d333f]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <input
                        type="text"
                        maxLength={140}
                        placeholder="وصف اختياري للشعار (مثال: تجارة أحذية، سنبلة وميزان)"
                        value={logoPrompt}
                        onChange={(e) => setLogoPrompt(e.target.value)}
                        className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13px]"
                      />

                      {logoError && (
                        <p className="m-0 text-[12px] font-bold text-[#c43b3b]">
                          {logoError}
                        </p>
                      )}

                      <button
                        type="button"
                        disabled={generatingLogo}
                        onClick={() => void handleGenerateLogo()}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13.5px] flex items-center justify-center gap-2 disabled:opacity-55"
                      >
                        <Sparkles className="w-4 h-4" />
                        {generatingLogo
                          ? 'جاري تصميم الشعار بالذكاء الاصطناعي...'
                          : 'توليد شعار بالذكاء الاصطناعي'}
                      </button>
                    </div>
                  </div>

                  {/* Custom Invoice Footer */}
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 space-y-2 border border-[#e5dfd3] dark:border-[#262b35]">
                    <label className="block text-[12.5px] font-bold text-[#6c757d]">
                      نص تذييل مخصص للفواتير والكشوفات (اختياري)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      placeholder="مثال: شكراً لتعاملكم معنا · يرجى مراجعة الحساب خلال 3 أيام"
                      value={draftFooter}
                      onChange={(e) => setDraftFooter(e.target.value)}
                      className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13px]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={openSamplePreview}
                    className="w-full py-2.5 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[#162a28] dark:text-[#d9c39e] font-extrabold text-[13.5px] flex items-center justify-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    معاينة تجريبية لشكل الفاتورة قبل الحفظ
                  </button>

                  {renderSaveActions(async () => {
                    setBusinessLogo(draftLogo);
                    await updateSettings({
                      invoiceTemplate: draftTemplate,
                      invoiceFooter: draftFooter,
                    });
                    showToast('تم حفظ قالب الفواتير والشعار بنجاح');
                    setActiveModal(null);
                  }, 'حفظ القالب والشعار')}
                </div>
              )}

              {/* 3. الرمز والبصمة */}
              {activeModal === 'security' && (
                <div className="space-y-3">
                  <label className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-[14.5px] font-extrabold">
                        تفعيل قفل التطبيق برمز الدخول
                      </div>
                      <div className="text-[12px] text-[#6c757d]">
                        يطلب الرمز أو البصمة عند فتح التطبيق
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftPinEnabled}
                      onChange={(e) => setDraftPinEnabled(e.target.checked)}
                      className="w-5 h-5 accent-[#148358]"
                    />
                  </label>

                  <label className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-[14.5px] font-extrabold">
                        فتح بالبصمة
                      </div>
                      <div className="text-[12px] text-[#6c757d]">
                        إظهار زر البصمة في شاشة القفل
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftBioEnabled}
                      onChange={(e) => setDraftBioEnabled(e.target.checked)}
                      className="w-5 h-5 accent-[#b69158]"
                    />
                  </label>

                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-2">
                    <label className="block text-[13px] font-bold text-[#6c757d]">
                      رمز الدخول (4 أرقام)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={draftPinCode}
                      onChange={(e) =>
                        setDraftPinCode(
                          e.target.value.replace(/\D/g, '').slice(0, 4)
                        )
                      }
                      className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[16px] font-extrabold tracking-[0.4em] text-center tabular-nums"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (draftPinCode.length !== 4) {
                        showToast('يجب أن يتكون الرمز من 4 أرقام');
                        return;
                      }
                      updateSecurityPrefs({
                        pinEnabled: true,
                        biometricEnabled: draftBioEnabled,
                        pinCode: draftPinCode,
                      });
                      setActiveModal(null);
                      lockApp();
                    }}
                    className="w-full py-2.5 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[#162a28] dark:text-[#d9c39e] font-extrabold text-[13.5px] flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4" />
                    حفظ وقفل التطبيق الآن
                  </button>

                  {renderSaveActions(() => {
                    if (draftPinCode.length !== 4) {
                      showToast('يجب أن يتكون الرمز من 4 أرقام');
                      return;
                    }
                    updateSecurityPrefs({
                      pinEnabled: draftPinEnabled,
                      biometricEnabled: draftBioEnabled,
                      pinCode: draftPinCode,
                    });
                    showToast('تم حفظ إعدادات الرمز والبصمة بنجاح');
                    setActiveModal(null);
                  }, 'حفظ إعدادات الأمان')}
                </div>
              )}

              {/* 4. صندوق أول المدة */}
              {activeModal === 'opening' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSaving(true);
                    try {
                      await updateSettings({
                        cashOpening: Number(cashOpen) || 0,
                        bankOpening: Number(bankOpen) || 0,
                        walletOpening: Number(walletOpen) || 0,
                        jawwalOpening: Number(jawwalOpen) || 0,
                      });
                      showToast('تم حفظ أرصدة أول المدة');
                      setActiveModal(null);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 space-y-3 border border-[#e5dfd3] dark:border-[#262b35]">
                    {[
                      { label: 'رصيد نقدي افتتاحي', val: cashOpen, set: setCashOpen },
                      { label: 'رصيد بنك افتتاحي', val: bankOpen, set: setBankOpen },
                      { label: 'رصيد محفظة افتتاحي', val: walletOpen, set: setWalletOpen },
                      { label: 'رصيد جوال بي افتتاحي', val: jawwalOpen, set: setJawwalOpen },
                    ].map((f) => (
                      <div key={f.label}>
                        <label className="block text-[12.5px] font-bold text-[#6c757d] mb-1">
                          {f.label}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={f.val}
                          onChange={(e) => f.set(e.target.value)}
                          className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[14.5px] font-bold tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 py-3 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[15px] flex items-center justify-center gap-2 disabled:opacity-55"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'جاري الحفظ...' : 'حفظ أرصدة أول المدة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="py-3 px-4 rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[#6c757d] font-bold text-[14px]"
                    >
                      إلغاء
                    </button>
                  </div>
                </form>
              )}

              {/* 5. المستلمون */}
              {activeModal === 'receivers' && (
                <div className="space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!recName.trim()) return;
                      setDraftReceivers((prev) => [
                        ...prev,
                        {
                          id: generateId('rec'),
                          name: recName.trim(),
                          role: recRole.trim() || 'مستلم نقدية',
                        },
                      ]);
                      setRecName('');
                      setRecRole('');
                    }}
                    className="bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] space-y-2"
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        placeholder="اسم المستلم"
                        value={recName}
                        onChange={(e) => setRecName(e.target.value)}
                        className="flex-1 rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13.5px]"
                      />
                      <input
                        type="text"
                        placeholder="الصفة"
                        value={recRole}
                        onChange={(e) => setRecRole(e.target.value)}
                        className="w-28 rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13.5px]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2 rounded-xl bg-[#2b5d8a] text-white font-bold text-[13.5px] flex items-center justify-center gap-1"
                    >
                      <Plus className="w-4 h-4" />
                      إدراج في القائمة
                    </button>
                  </form>

                  <div className="space-y-2">
                    {draftReceivers.map((r) => (
                      <div
                        key={r.id}
                        className="bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] flex items-center justify-between"
                      >
                        <div>
                          <div className="text-[14px] font-extrabold">{r.name}</div>
                          <div className="text-[12px] text-[#6c757d]">{r.role}</div>
                        </div>
                        {draftReceivers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftReceivers((prev) =>
                                prev.filter((x) => x.id !== r.id)
                              )
                            }
                            className="p-2 rounded-xl bg-[#fbeeee] dark:bg-[#2a1717] text-[#c43b3b]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {renderSaveActions(() => {
                    updateSecurityPrefs({ receivers: draftReceivers });
                    showToast('تم حفظ قائمة المستلمين بنجاح');
                    setActiveModal(null);
                  }, 'حفظ قائمة المستلمين')}
                </div>
              )}

              {/* 6. ترتيب الرئيسية */}
              {activeModal === 'homeLayout' && (
                <div className="space-y-3">
                  <p className="m-0 text-[13px] text-[#6c757d] font-medium">
                    رتّب الأقسام أو أخفها ثم اضغط حفظ لتطبيق التعديلات:
                  </p>

                  <div className="space-y-2">
                    {draftOrderList.map((secId, idx) => {
                      const meta = HOME_SECTION_META.find((m) => m.id === secId);
                      if (!meta) return null;
                      const isHidden = draftHiddenSet.has(secId);
                      return (
                        <div
                          key={secId}
                          className={`bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] flex items-center justify-between gap-2 ${
                            isHidden ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[14px] font-extrabold truncate">
                              {meta.label}
                            </div>
                            <div className="text-[11.5px] text-[#6c757d] truncate">
                              {meta.description}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveDraftSection(idx, -1)}
                              aria-label="تحريك للأعلى"
                              className="w-8 h-8 rounded-lg bg-[#f3efe6] dark:bg-[#20242c] flex items-center justify-center disabled:opacity-30"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draftOrderList.length - 1}
                              onClick={() => moveDraftSection(idx, 1)}
                              aria-label="تحريك للأسفل"
                              className="w-8 h-8 rounded-lg bg-[#f3efe6] dark:bg-[#20242c] flex items-center justify-center disabled:opacity-30"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleDraftSectionVisibility(secId)}
                              aria-label={isHidden ? 'إظهار' : 'إخفاء'}
                              className={`px-2.5 h-8 rounded-lg flex items-center gap-1 text-[12px] font-bold ${
                                isHidden
                                  ? 'bg-[#fbeeee] dark:bg-[#2a1717] text-[#c43b3b]'
                                  : 'bg-[#e6f5ee] dark:bg-[#162b22] text-[#148358]'
                              }`}
                            >
                              {isHidden ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  مخفي
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  ظاهر
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setDraftOrderList(DEFAULT_HOME_ORDER);
                      setDraftHiddenSet(new Set());
                    }}
                    className="w-full py-2.5 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[13px] font-bold flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    إظهار الكل واستعادة الترتيب الافتراضي
                  </button>

                  {renderSaveActions(async () => {
                    await updateSettings({
                      homeOrder: draftOrderList.join(','),
                      hiddenSections: Array.from(draftHiddenSet).join(','),
                    });
                    showToast('تم حفظ ترتيب الواجهة الرئيسية بنجاح');
                    setActiveModal(null);
                  }, 'حفظ ترتيب الرئيسية')}
                </div>
              )}

              {/* 7. النسخ الاحتياطي (التصدير والاستيراد) */}
              {activeModal === 'backup' && (
                <div className="space-y-3">
                  {pendingExportName !== null ? (
                    <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border-2 border-[#d9c39e] space-y-2.5">
                      <p className="m-0 text-[13.5px] font-extrabold text-[#162a28] dark:text-white">
                        تحديد مكان واسم حفظ النسخة الاحتياطية
                      </p>
                      <div className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] p-2.5 text-[11.5px] text-[#52605d] dark:text-[#cbd5e1] leading-relaxed">
                        <strong className="block text-[#162a28] dark:text-[#d9c39e]">
                          مسار مجلد التنزيلات في جهازك:
                        </strong>
                        {getDownloadsFolderHint()}
                      </div>
                      <label className="block text-[11.5px] font-bold text-[#6c757d]">
                        اسم الملف:
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={pendingExportName}
                        onChange={(e) => setPendingExportName(e.target.value)}
                        className="w-full rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13px] font-bold"
                      />
                      <div className="space-y-2">
                        {canShareFilePayload(
                          normalizeBackupFileName(pendingExportName),
                          'application/json'
                        ) && (
                          <button
                            type="button"
                            onClick={() => void confirmMobileFolderExport()}
                            className="w-full py-2.5 px-3 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13px] flex items-center justify-center gap-1.5"
                          >
                            <Download className="w-4 h-4" />
                            اختيار مجلد آخر / حفظ في الملفات (جوال)
                          </button>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={confirmFallbackExport}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-[#6b4c8c] text-white font-extrabold text-[13px] flex items-center justify-center gap-1.5"
                          >
                            <Download className="w-4 h-4" />
                            حفظ في مجلد التنزيلات
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingExportName(null)}
                            className="py-2.5 px-4 rounded-xl bg-[#f3efe6] dark:bg-[#20242c] font-bold text-[13px]"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void exportBackup()}
                      className="w-full py-3.5 px-4 rounded-2xl bg-[#6b4c8c] text-white font-extrabold text-[14.5px] flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Download className="w-5 h-5" />
                      تصدير نسخة احتياطية وتحديد مكان الحفظ
                    </button>
                  )}

                  {pendingImportRaw ? (
                    <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#d9c39e] space-y-2.5">
                      <p className="m-0 text-[13px] font-extrabold text-[#162a28] dark:text-white">
                        تم اختيار ملف النسخة الاحتياطية. هل تريد تأكيد الاستيراد
                        وحفظ البيانات؟
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await importStateJson(pendingImportRaw);
                            setPendingImportRaw(null);
                            setActiveModal(null);
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13.5px] flex items-center justify-center gap-1.5"
                        >
                          <Save className="w-4 h-4" />
                          تأكيد وحفظ
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingImportRaw(null)}
                          className="py-2.5 px-4 rounded-xl bg-[#f3efe6] dark:bg-[#20242c] font-bold text-[13px]"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-3.5 px-4 rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#2d333f] text-[#162a28] dark:text-white font-extrabold text-[14.5px] flex items-center justify-center gap-2"
                    >
                      <Upload className="w-5 h-5 text-[#6b4c8c]" />
                      استيراد نسخة احتياطية (JSON)
                    </button>
                  )}

                  {confirmDemoReset ? (
                    <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e8c6c6] dark:border-[#5e2a2a] space-y-2.5">
                      <p className="m-0 text-[13px] font-extrabold text-[#c43b3b]">
                        سيتم استبدال البيانات المحلية الحالية بالبيانات التجريبية.
                        هل أنت متأكد؟
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await resetToDemo();
                            setConfirmDemoReset(false);
                            setActiveModal(null);
                          }}
                          className="flex-1 py-2.5 rounded-xl bg-[#c43b3b] text-white font-extrabold text-[13.5px]"
                        >
                          تأكيد الاستعادة
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDemoReset(false)}
                          className="py-2.5 px-4 rounded-xl bg-[#f3efe6] dark:bg-[#20242c] font-bold text-[13px]"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDemoReset(true)}
                      className="w-full py-3 px-4 rounded-2xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] text-[#6c757d] font-bold text-[13.5px] flex items-center justify-center gap-2"
                    >
                      <RotateCcw className="w-4 h-4" />
                      استعادة البيانات التجريبية الافتراضية
                    </button>
                  )}
                </div>
              )}

              {/* 8. المستخدمون */}
              {activeModal === 'users' && (
                <div className="space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!staffName.trim() || staffPin.length !== 4) {
                        showToast('أدخل الاسم ورمز مكون من 4 أرقام');
                        return;
                      }
                      setDraftStaffUsers((prev) => [
                        ...prev,
                        {
                          id: generateId('staff'),
                          name: staffName.trim(),
                          role: staffRole,
                          pin: staffPin,
                          canEditInventory: staffRole === 'owner',
                          canViewProfit: staffRole === 'owner',
                          canDeleteRecords: staffRole === 'owner',
                        },
                      ]);
                      setStaffName('');
                      setStaffPin('');
                    }}
                    className="bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] space-y-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        placeholder="اسم المستخدم"
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        className="rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13.5px]"
                      />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="رمز 4 أرقام"
                        value={staffPin}
                        onChange={(e) =>
                          setStaffPin(
                            e.target.value.replace(/\D/g, '').slice(0, 4)
                          )
                        }
                        className="rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13.5px] tabular-nums"
                      />
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={staffRole}
                        onChange={(e) =>
                          setStaffRole(e.target.value as 'owner' | 'cashier')
                        }
                        className="flex-1 rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[13.5px] font-bold"
                      >
                        <option value="cashier">كاشير</option>
                        <option value="owner">مدير</option>
                      </select>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-[#a34054] text-white font-bold text-[13.5px]"
                      >
                        إدراج
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {draftStaffUsers.map((u) => (
                      <div
                        key={u.id}
                        className="bg-white dark:bg-[#171a21] rounded-2xl p-3.5 border border-[#e5dfd3] dark:border-[#262b35] flex items-center justify-between"
                      >
                        <div>
                          <div className="text-[14px] font-extrabold">{u.name}</div>
                          <div className="text-[12px] text-[#6c757d]">
                            {u.role === 'owner' ? 'مدير كامل الصلاحيات' : 'كاشير'} · رمز: ****
                          </div>
                        </div>
                        {draftStaffUsers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftStaffUsers((prev) =>
                                prev.filter((x) => x.id !== u.id)
                              )
                            }
                            className="p-2 rounded-xl bg-[#fbeeee] dark:bg-[#2a1717] text-[#c43b3b]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {renderSaveActions(() => {
                    updateSecurityPrefs({ staffUsers: draftStaffUsers });
                    showToast('تم حفظ قائمة المستخدمين بنجاح');
                    setActiveModal(null);
                  }, 'حفظ المستخدمين')}
                </div>
              )}

              {/* 9. نسخة الهاتف وتثبيت APK */}
              {activeModal === 'installApp' && (
                <div className="space-y-3">
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-3">
                    <div className="flex items-center gap-3">
                      <img
                        src="/pwa-192x192.png"
                        alt="أيقونة دفتر الجملة"
                        className="w-14 h-14 rounded-2xl border border-[#e5dfd3] shrink-0"
                      />
                      <div>
                        <h4 className="m-0 text-[15px] font-extrabold text-[#162a28] dark:text-white">
                          تثبيت دفتر الجملة على الهاتف (PWA)
                        </h4>
                        <p className="m-0 text-[12px] text-[#6c757d] mt-0.5 leading-snug">
                          يعمل كتطبيق أندرويد مستقل بملء الشاشة ويدعم العمل بدون إنترنت.
                        </p>
                      </div>
                    </div>

                    {isInstalled ? (
                      <div className="rounded-xl bg-[#e6f5ee] dark:bg-[#162b22] text-[#148358] px-3 py-2.5 text-[13px] font-extrabold text-center">
                        التطبيق مثبّت ويعمل حالياً بوضع التطبيق المستقل
                      </div>
                    ) : isInstallable || isIOS ? (
                      <PWAInstallButton />
                    ) : (
                      <div className="rounded-xl bg-[#f9f7f2] dark:bg-[#20242c] border border-[#e5dfd3] dark:border-[#2d333f] p-3 text-[12.5px] text-[#4b5563] dark:text-[#d1d5db] space-y-1.5 leading-relaxed">
                        <div className="font-extrabold text-[#162a28] dark:text-white">
                          التثبيت المباشر على أندرويد (Chrome):
                        </div>
                        <p className="m-0">
                          1. افتح التطبيق في متصفح Chrome على هاتفك.
                          <br />
                          2. اضغط على القائمة (⋮) ثم اختر{' '}
                          <strong>تثبيت التطبيق</strong> أو{' '}
                          <strong>إضافة إلى الشاشة الرئيسية</strong>.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-2.5">
                    <div className="text-[13.5px] font-extrabold text-[#162a28] dark:text-white">
                      تصدير ملف APK للتثبيت أو المتجر
                    </div>
                    <p className="m-0 text-[12px] text-[#6c757d] leading-relaxed">
                      بما أن هذه البيئة سحابية بدون حزمة Android SDK لتجميع ملف{' '}
                      <span dir="ltr">.apk</span> مباشرة، تم تجهيز التطبيق بالكامل
                      بمعايير PWA الرسمية. يمكنك تحويله إلى ملف{' '}
                      <span dir="ltr">APK</span> موقّع فوراً عبر موقع{' '}
                      <strong dir="ltr">PWABuilder.com</strong> بلصق رابط التطبيق:
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        dir="ltr"
                        value={appUrl}
                        className="flex-1 rounded-xl border border-[#e5dfd3] dark:border-[#2d333f] bg-[#f9f7f2] dark:bg-[#20242c] px-3 py-2 text-[12px] font-bold"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(appUrl);
                            showToast('تم نسخ رابط التطبيق');
                          } catch {
                            showToast('انسخ الرابط يدوياً من الحقل');
                          }
                        }}
                        className="px-3 py-2 rounded-xl bg-[#162a28] text-[#d9c39e] text-[12px] font-extrabold flex items-center gap-1 shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        نسخ
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 10. تفريغ البيانات */}
              {activeModal === 'wipe' && (
                <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e8c6c6] dark:border-[#5e2a2a] space-y-3 text-center">
                  <div className="w-14 h-14 rounded-full bg-[#fbeeee] dark:bg-[#2a1717] text-[#c43b3b] mx-auto flex items-center justify-center">
                    <Eraser className="w-7 h-7" />
                  </div>
                  <h4 className="m-0 text-[16px] font-extrabold text-[#c43b3b]">
                    تفريغ جميع البيانات
                  </h4>
                  <p className="m-0 text-[13px] text-[#6c757d] leading-relaxed">
                    سيتم حذف جميع المبيعات والمشتريات والأصناف والزبائن والتجار
                    والمصاريف وتصفير الأرصدة الافتتاحية بشكل نهائي
                    {user ? ' (من الجهاز ومن السحابة)' : ''}.
                  </p>

                  {wipeStep === 1 ? (
                    <button
                      type="button"
                      onClick={() => setWipeStep(2)}
                      className="w-full py-3 rounded-2xl bg-[#c43b3b] text-white font-extrabold text-[14.5px]"
                    >
                      متابعة لتفريغ البيانات
                    </button>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <p className="m-0 text-[12.5px] font-extrabold text-[#c43b3b]">
                        هل أنت متأكد تماماً؟ لا يمكن التراجع بعد التأكيد!
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={wiping}
                          onClick={async () => {
                            setWiping(true);
                            try {
                              await wipeAllData();
                              setActiveModal(null);
                            } finally {
                              setWiping(false);
                            }
                          }}
                          className="flex-1 py-3 rounded-2xl bg-[#a52c2c] text-white font-extrabold text-[14px] disabled:opacity-50"
                        >
                          {wiping ? 'جاري التفريغ...' : 'نعم، تفريغ الكل'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveModal(null)}
                          className="flex-1 py-3 rounded-2xl bg-[#f3efe6] dark:bg-[#20242c] text-[#162a28] dark:text-white font-bold text-[14px]"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 11. الحساب والمزامنة */}
              {activeModal === 'account' && (
                <div className="space-y-3">
                  <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold text-[#162a28] dark:text-white flex items-center gap-1.5">
                        {isOnline ? (
                          <Cloud className="w-4 h-4 text-[#148358]" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-[#c48a28]" />
                        )}
                        {isOnline ? 'الاتصال متوفر' : 'وضع العمل بدون إنترنت'}
                      </span>
                      <span
                        className={`text-[11.5px] font-bold px-2.5 py-0.5 rounded-full ${
                          isOnline
                            ? 'bg-[#e6f5ee] text-[#148358] dark:bg-[#162b22]'
                            : 'bg-[#fdf3e3] text-[#a36f14] dark:bg-[#2a2112]'
                        }`}
                      >
                        {isOnline ? 'متصل' : 'محلي'}
                      </span>
                    </div>
                    <p className="m-0 text-[12px] text-[#6c757d] leading-relaxed">
                      جميع العمليات والفواتير تُحفظ فوراً على جهازك وتعمل بدون إنترنت، وتتم المزامنة تلقائياً مع السحابة فور توفر الاتصال.
                    </p>
                    {pendingSyncCount > 0 && (
                      <div className="rounded-xl bg-[#fdf3e3] dark:bg-[#2a2112] border border-[#e8d5b3] dark:border-[#5b4722] px-3 py-2 text-[12px] font-bold text-[#916010] dark:text-[#e5bf79]">
                        توجد {pendingSyncCount} عملية محفوظة محلياً بانتظار المزامنة عند توفر الإنترنت
                      </div>
                    )}
                    {lastSyncedAt && (
                      <div className="text-[11.5px] text-[#6c757d]">
                        آخر مزامنة: {new Date(lastSyncedAt).toLocaleString('ar-EG')}
                      </div>
                    )}
                  </div>

                  {user ? (
                    <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-3">
                      <div>
                        <div className="text-[13px] font-bold text-[#148358]">
                          مربوط بحساب السحابة (Firestore)
                        </div>
                        <div className="text-[14px] font-extrabold mt-0.5">
                          {user.displayName || state.settings.shopName}
                        </div>
                        <div className="text-[12.5px] text-[#6c757d]">
                          {user.email}
                        </div>
                        {cloudSyncing && (
                          <div className="text-[12px] text-[#b69158] mt-1">
                            جاري مزامنة البيانات...
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={cloudSyncing || !isOnline}
                        onClick={() => void syncNow()}
                        className="w-full py-2.5 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13.5px] flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-4 h-4 ${cloudSyncing ? 'animate-spin' : ''}`} />
                        {cloudSyncing
                          ? 'جاري المزامنة...'
                          : isOnline
                            ? 'مزامنة البيانات الآن'
                            : 'بانتظار توفر الإنترنت للمزامنة'}
                      </button>

                      {confirmSignOut ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await signOutGoogle();
                              setConfirmSignOut(false);
                              setActiveModal(null);
                            }}
                            className="flex-1 py-2.5 rounded-xl bg-[#c43b3b] text-white font-extrabold text-[13.5px]"
                          >
                            تأكيد تسجيل الخروج
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmSignOut(false)}
                            className="py-2.5 px-4 rounded-xl bg-[#f3efe6] dark:bg-[#20242c] font-bold text-[13px]"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmSignOut(true)}
                          className="w-full py-2.5 rounded-xl bg-[#fbeeee] dark:bg-[#2a1717] text-[#c43b3b] font-bold text-[13.5px] flex items-center justify-center gap-2"
                        >
                          <LogOut className="w-4 h-4" />
                          تسجيل الخروج
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-[#171a21] rounded-2xl p-4 border border-[#e5dfd3] dark:border-[#262b35] space-y-3 text-center">
                      <Cloud className="w-10 h-10 text-[#d9c39e] mx-auto" />
                      <p className="m-0 text-[13.5px] text-[#6c757d]">
                        اربط الدفتر بحساب Google لحفظ جميع فواتيرك وأرصدتك
                        ومزامنتها تلقائياً عبر أجهزتك.
                      </p>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => void signInWithGoogle()}
                        className="w-full py-3 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[14.5px] flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        <Cloud className="w-4 h-4" />
                        {isOnline
                          ? 'تسجيل الدخول بحساب Google'
                          : 'سجّل الدخول عند توفر الإنترنت'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <PdfPreviewModal
        data={samplePdfData}
        onClose={() => setSamplePdfData(null)}
        overrideTemplate={draftTemplate}
        overrideLogo={draftLogo}
        overrideFooter={draftFooter}
      />
    </div>
  );
};
