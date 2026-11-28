import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLedger } from '../store/useLedgerStore';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { showToast } = useLedger();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={async () => {
          const accepted = await install();
          if (accepted) {
            showToast('تم تثبيت التطبيق على جهازك بنجاح');
          }
        }}
        aria-label="تثبيت التطبيق"
        className={
          compact
            ? 'h-9 px-2.5 rounded-xl bg-[#148358] text-white border border-[#148358] flex items-center gap-1.5 text-[12px] font-extrabold active:scale-95 transition-transform'
            : 'w-full py-3 px-4 rounded-2xl bg-[#148358] text-white font-extrabold text-[14.5px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'تثبيت' : 'تثبيت التطبيق على الهاتف الآن'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="تثبيت على آيفون"
          className={
            compact
              ? 'h-9 px-2.5 rounded-xl bg-[#213b38] text-[#d9c39e] border border-[#2e4f4b] flex items-center gap-1 text-[11.5px] font-extrabold active:scale-95 transition-transform'
              : 'w-full py-3 px-4 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[14px] flex items-center justify-center gap-2'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>{compact ? 'تثبيت' : 'تثبيت التطبيق على آيفون / آيباد'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="خطوات التثبيت على iOS"
          >
            <div className="bg-white dark:bg-[#171a21] w-full max-w-sm rounded-3xl p-5 border-t-[3px] border-[#d9c39e] shadow-xl space-y-3 text-right">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-[16px] font-extrabold text-[#162a28] dark:text-white">
                  تثبيت دفتر الجملة على آيفون
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-8 h-8 rounded-xl bg-[#f5f2eb] dark:bg-[#20242c] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="m-0 pr-5 space-y-2 text-[13.5px] text-[#4b5563] dark:text-[#d1d5db] leading-relaxed">
                <li className="flex items-center gap-1.5">
                  <span>1. اضغط على زر المشاركة</span>
                  <Share className="w-4 h-4 text-[#2b5d8a] inline" />
                  <span>في شريط سفاري السفلي.</span>
                </li>
                <li>
                  2. مرر للأسفل واختر{' '}
                  <strong className="text-[#162a28] dark:text-white">
                    إضافة إلى الشاشة الرئيسية
                  </strong>
                  .
                </li>
                <li>3. اضغط إضافة ليظهر التطبيق كأيقونة مستقلة.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13.5px]"
              >
                فهمت
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
