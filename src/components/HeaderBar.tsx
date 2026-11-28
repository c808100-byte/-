import React from 'react';
import {
  Cloud,
  CloudOff,
  Lock,
  ReceiptText,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderBarProps {
  shopName: string;
  isSettingsActive: boolean;
  onToggleSettings: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  shopName,
  isSettingsActive,
  onToggleSettings,
}) => {
  const {
    lockApp,
    updateSecurityPrefs,
    security,
    showToast,
    user,
    cloudSyncing,
    isOnline,
    pendingSyncCount,
    syncNow,
  } = useLedger();

  const handleLockClick = () => {
    if (!security.pinEnabled) {
      updateSecurityPrefs({ pinEnabled: true });
      showToast('تم تفعيل رمز الدخول (الرمز الافتراضي: 1234)');
    }
    lockApp();
  };

  const syncStatus = (() => {
    if (cloudSyncing) {
      return {
        label: 'جاري المزامنة...',
        tone: 'bg-[#213b38] text-[#f2e7d3] border-[#d9c39e]/45',
        dot: 'bg-[#d9c39e] animate-pulse',
        Icon: RefreshCw,
        spin: true,
      };
    }
    if (!isOnline) {
      return {
        label:
          pendingSyncCount > 0
            ? `محلياً (${pendingSyncCount}) · بانتظار الاتصال`
            : 'محلياً · بانتظار الاتصال',
        tone: 'bg-[#3b2c1a] text-[#fcd38d] border-[#d9a441]/55',
        dot: 'bg-[#f59e0b]',
        Icon: CloudOff,
        spin: false,
      };
    }
    if (!user) {
      return {
        label: 'مخزن محلياً · بدون حساب سحابي',
        tone: 'bg-[#213b38] text-[#d9c39e] border-[#2e4f4b]',
        dot: 'bg-[#94a3b8]',
        Icon: CloudOff,
        spin: false,
      };
    }
    if (pendingSyncCount > 0) {
      return {
        label: `مخزن محلياً (${pendingSyncCount}) · بانتظار المزامنة`,
        tone: 'bg-[#3b2c1a] text-[#fcd38d] border-[#d9a441]/55',
        dot: 'bg-[#f59e0b]',
        Icon: Cloud,
        spin: false,
      };
    }
    return {
      label: 'متزامن مع السحابة',
      tone: 'bg-[#133529] text-[#8ce0b3] border-[#1f6b4e]',
      dot: 'bg-[#2fbf71]',
      Icon: Cloud,
      spin: false,
    };
  })();

  const SyncIcon = syncStatus.Icon;

  return (
    <header className="sticky top-0 z-30 no-print">
      <div className="bg-[#162a28] dark:bg-[#111918] text-white border-b-2 border-[#d9c39e] shadow-[0_4px_18px_-8px_rgba(22,42,40,0.45)]">
        <div className="max-w-lg lg:max-w-5xl mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          {/* Right side: Architectural Rounded-Square Badge + Company Name + Sync Status */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#d9c39e] border border-[#f2e7d3]/40 flex items-center justify-center shrink-0 shadow-sm">
              <ReceiptText className="w-5 h-5 text-[#162a28]" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <h1 className="m-0 text-[16px] sm:text-[18px] font-extrabold text-white truncate leading-tight">
                {shopName}
              </h1>
              <button
                type="button"
                onClick={() => void syncNow()}
                title="حالة المزامنة — اضغط للمزامنة الآن"
                className={`mt-0.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10.5px] font-bold max-w-full transition-colors active:scale-95 ${syncStatus.tone}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncStatus.dot}`} />
                <SyncIcon
                  className={`w-3 h-3 shrink-0 ${syncStatus.spin ? 'animate-spin' : ''}`}
                  strokeWidth={2.2}
                />
                <span className="truncate">{syncStatus.label}</span>
              </button>
            </div>
          </div>

          {/* Left side: Crisp Install + Settings + Lock Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={onToggleSettings}
              aria-label="الإعدادات"
              className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all active:scale-95 ${
                isSettingsActive
                  ? 'bg-[#d9c39e] text-[#162a28] border-[#d9c39e]'
                  : 'bg-[#213b38] text-[#f5f2eb] border-[#2e4f4b] hover:bg-[#2a4945]'
              }`}
            >
              <Settings className="w-4 h-4" strokeWidth={2.1} />
            </button>

            <button
              type="button"
              onClick={handleLockClick}
              aria-label="قفل التطبيق"
              className="w-9 h-9 rounded-xl bg-[#d9c39e]/15 hover:bg-[#d9c39e]/25 border border-[#d9c39e]/45 text-[#d9c39e] flex items-center justify-center transition-all active:scale-95"
            >
              <Lock className="w-4 h-4" strokeWidth={2.1} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
