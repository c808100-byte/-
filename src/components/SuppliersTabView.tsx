import React, { useState } from 'react';
import { PartiesView } from './PartiesView';
import { PurchasesView } from './PurchasesView';

export const SuppliersTabView: React.FC = () => {
  const [subTab, setSubTab] = useState<'suppliers' | 'purchases'>('suppliers');

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] p-1.5 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => setSubTab('suppliers')}
          className={`flex-1 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors ${
            subTab === 'suppliers'
              ? 'bg-[#162a28] text-[#d9c39e]'
              : 'text-[#6c757d] dark:text-[#9ca3af]'
          }`}
        >
          حسابات التجار
        </button>
        <button
          type="button"
          onClick={() => setSubTab('purchases')}
          className={`flex-1 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors ${
            subTab === 'purchases'
              ? 'bg-[#d9c39e] text-[#162a28]'
              : 'text-[#6c757d] dark:text-[#9ca3af]'
          }`}
        >
          فواتير الشراء من تاجر
        </button>
      </div>

      {subTab === 'suppliers' ? (
        <PartiesView mode="suppliers" />
      ) : (
        <PurchasesView />
      )}
    </div>
  );
};
