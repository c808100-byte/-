import React, { useRef } from 'react';
import { Contact } from 'lucide-react';
import {
  COUNTRY_DIAL_CODES,
  parseVCardText,
  pickNativeContact,
} from '../utils/contacts';
import { useLedger } from '../store/useLedgerStore';

export interface PickedContactPayload {
  name: string;
  dialCode: string;
  localNumber: string;
}

interface ContactPickerIconButtonProps {
  onContactPicked: (contact: PickedContactPayload) => void;
  compact?: boolean;
}

export const ContactPickerIconButton: React.FC<ContactPickerIconButtonProps> = ({
  onContactPicked,
  compact = false,
}) => {
  const { showToast } = useLedger();
  const vcfRef = useRef<HTMLInputElement>(null);

  const handlePickContact = async () => {
    const res = await pickNativeContact();
    if (res.status === 'picked') {
      onContactPicked(res.contact);
      showToast('تم جلب بيانات جهة الاتصال');
      return;
    }
    if (res.status === 'cancelled') return;

    showToast('اختر ملف جهة اتصال (.vcf) لاستيراد الاسم والرقم');
    vcfRef.current?.click();
  };

  const handleVcfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsed = parseVCardText(reader.result);
      if (!parsed) {
        showToast('تعذر قراءة بيانات جهة الاتصال من الملف');
        return;
      }
      onContactPicked(parsed);
      showToast('تم استيراد بيانات جهة الاتصال');
    };
    reader.readAsText(file);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handlePickContact()}
        title="جلب من جهات الاتصال"
        aria-label="جلب من جهات الاتصال"
        className={`${
          compact ? 'w-9 h-9 rounded-lg' : 'w-11 h-11 rounded-xl'
        } shrink-0 bg-[#efe4d1] dark:bg-[#2a251c] text-[#162a28] dark:text-[#e6d1ae] border border-[#d9c39e] dark:border-[#4b3e2b] flex items-center justify-center active:scale-95 transition-transform`}
      >
        <Contact className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
      </button>

      <input
        ref={vcfRef}
        type="file"
        accept=".vcf,text/vcard,text/x-vcard"
        className="hidden"
        onChange={handleVcfChange}
      />
    </>
  );
};

interface ContactPhoneInputProps {
  dialCode: string;
  localNumber: string;
  onDialCodeChange: (code: string) => void;
  onLocalNumberChange: (num: string) => void;
  onContactPicked?: (contact: PickedContactPayload) => void;
  compact?: boolean;
}

export const ContactPhoneInput: React.FC<ContactPhoneInputProps> = ({
  dialCode,
  localNumber,
  onDialCodeChange,
  onLocalNumberChange,
  compact = false,
}) => {
  const knownCodes = COUNTRY_DIAL_CODES.some((c) => c.code === dialCode);

  return (
    <div className="space-y-1.5">
      <span className="block text-[12px] font-bold text-[#6c757d] dark:text-[#9ca3af]">
        المفتاح الدولي ورقم الجوال
      </span>

      <div dir="ltr" className="flex items-center gap-2">
        <select
          value={dialCode}
          onChange={(e) => onDialCodeChange(e.target.value)}
          aria-label="المفتاح الدولي"
          className={`w-[126px] shrink-0 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] font-extrabold text-[#162a28] dark:text-white tabular-nums outline-none ${
            compact ? 'px-2 py-2 text-[12.5px]' : 'px-2.5 py-2.5 text-[13px]'
          }`}
        >
          {!knownCodes && <option value={dialCode}>{dialCode}</option>}
          {COUNTRY_DIAL_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>

        <input
          type="tel"
          inputMode="tel"
          maxLength={22}
          placeholder="599123456"
          value={localNumber}
          onChange={(e) => onLocalNumberChange(e.target.value)}
          aria-label="رقم الجوال"
          className={`flex-1 min-w-0 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] font-bold text-[#162a28] dark:text-white tabular-nums outline-none ${
            compact ? 'px-2.5 py-2 text-[13px]' : 'px-3 py-2.5 text-[14px]'
          }`}
        />
      </div>
    </div>
  );
};
