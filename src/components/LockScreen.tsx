import React, { useState } from 'react';
import { Delete, Fingerprint, LogOut, ReceiptText } from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';

export const LockScreen: React.FC = () => {
  const {
    state,
    security,
    unlockWithPin,
    unlockWithBiometric,
    forgotPinAndReset,
  } = useLedger();
  const [pin, setPin] = useState('');
  const [errorShake, setErrorShake] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleDigit = (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      const ok = unlockWithPin(next);
      if (!ok) {
        setErrorShake(true);
        setTimeout(() => {
          setPin('');
          setErrorShake(false);
        }, 420);
      }
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-gradient-to-b from-[#f5f2eb] via-[#f9f7f2] to-[#ebe5d9] dark:from-[#0e1014] dark:via-[#12161c] dark:to-[#171c22] flex flex-col items-center justify-center px-6 py-8 overflow-y-auto"
    >
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        {/* Emblem */}
        <div className="w-20 h-20 rounded-3xl bg-[#162a28] border-2 border-[#d9c39e] shadow-md flex items-center justify-center mb-4">
          <ReceiptText className="w-9 h-9 text-[#d9c39e]" strokeWidth={2} />
        </div>

        <h1 className="m-0 text-[20px] font-extrabold text-[#162a28] dark:text-white">
          {state.settings.shopName}
        </h1>
        <h2 className="m-0 text-[22px] font-extrabold text-[#162a28] dark:text-[#d9c39e] mt-3">
          أدخل رمز الدخول
        </h2>
        {security.biometricEnabled && (
          <p className="m-0 text-[13.5px] font-medium text-[#6c757d] dark:text-[#9ca3af] mt-1">
            أو افتح بالبصمة
          </p>
        )}

        {/* 4 PIN Dots */}
        <div
          className={`flex items-center justify-center gap-4 my-6 ${
            errorShake ? 'animate-shake' : ''
          }`}
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-colors ${
                  errorShake
                    ? 'bg-[#c43b3b]'
                    : filled
                      ? 'bg-[#162a28] dark:bg-[#d9c39e]'
                      : 'bg-[#d5cec0] dark:bg-[#2c3340]'
                }`}
              />
            );
          })}
        </div>

        {/* Numeric Keypad */}
        <div dir="ltr" className="grid grid-cols-3 gap-3.5 w-full max-w-[280px]">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="h-14 rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] shadow-sm text-[21px] font-extrabold text-[#162a28] dark:text-white active:scale-95 transition-transform tabular-nums"
            >
              {k}
            </button>
          ))}

          <div aria-hidden="true" />

          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] shadow-sm text-[21px] font-extrabold text-[#162a28] dark:text-white active:scale-95 transition-transform tabular-nums"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            aria-label="حذف رقم"
            className="h-14 rounded-2xl flex items-center justify-center text-[#52605d] dark:text-[#cbd5e1] active:scale-95 transition-transform"
          >
            <Delete className="w-6 h-6" />
          </button>
        </div>

        {/* Biometric Unlock Button */}
        {security.biometricEnabled && (
          <div className="mt-7 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => void unlockWithBiometric()}
              aria-label="فتح بالبصمة"
              className="w-16 h-16 rounded-2xl bg-[#d9c39e] text-[#162a28] border border-[#c2a475]/50 shadow-[0_8px_20px_-4px_rgba(194,164,117,0.45)] flex items-center justify-center active:scale-95 transition-transform"
            >
              <Fingerprint className="w-8 h-8" strokeWidth={2} />
            </button>
            <span className="text-[14px] font-extrabold text-[#162a28] dark:text-[#d9c39e]">
              فتح بالبصمة
            </span>
          </div>
        )}

        {/* Forgot PIN / Sign out */}
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="mt-6 flex items-center gap-1.5 text-[13px] font-bold text-[#6c757d] dark:text-[#9ca3af] hover:text-[#162a28] dark:hover:text-white"
          >
            <span>نسيت الرمز؟ تسجيل الخروج</span>
            <LogOut className="w-4 h-4" />
          </button>
        ) : (
          <div className="mt-5 bg-white dark:bg-[#171a21] rounded-2xl p-3 shadow-sm border border-[#e5dfd3] dark:border-[#262b35] space-y-2 w-full">
            <p className="m-0 text-[12.5px] font-bold text-[#162a28] dark:text-[#e5e7eb]">
              سيتم إلغاء رمز الدخول وإعادة تعيينه إلى (1234). هل تريد المتابعة؟
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void forgotPinAndReset()}
                className="flex-1 py-2 rounded-xl bg-[#c43b3b] text-white text-[12.5px] font-bold"
              >
                تأكيد
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 py-2 rounded-xl bg-[#f5f2eb] dark:bg-[#232833] text-[#162a28] dark:text-white text-[12.5px] font-bold"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
