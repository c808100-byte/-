import React, { useEffect, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpensesView } from './components/ExpensesView';
import { HeaderBar } from './components/HeaderBar';
import { HomeView } from './components/HomeView';
import { InventoryView } from './components/InventoryView';
import { LockScreen } from './components/LockScreen';
import { PartiesView } from './components/PartiesView';
import { PurchasesView } from './components/PurchasesView';
import { ReportsView } from './components/ReportsView';
import { SellSheet } from './components/SellSheet';
import { SettingsView } from './components/SettingsView';
import { StatementsView } from './components/StatementsView';
import { SuppliersTabView } from './components/SuppliersTabView';
import { LedgerProvider, useLedger } from './store/useLedgerStore';
import { TabId } from './types';
import { isClickSoundMuted, playKeyboardClickSound } from './utils/clickSound';

function AppShell() {
  const { state, isLocked, toastMessage } = useLedger();
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [sellOpen, setSellOpen] = useState(false);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button, a, select, input[type="checkbox"], input[type="radio"], [role="button"]'
      );
      if (!interactive) return;
      if (
        interactive.hasAttribute('disabled') ||
        (interactive as HTMLButtonElement).disabled
      ) {
        return;
      }
      if (interactive.closest('[data-sound-toggle="true"]')) {
        return;
      }
      if (!isClickSoundMuted()) {
        playKeyboardClickSound();
      }
    };
    window.addEventListener('click', handleClick, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener('click', handleClick, {
        capture: true,
      });
    };
  }, []);

  if (isLocked) {
    return (
      <>
        <LockScreen />
        {toastMessage && (
          <div
            role="status"
            className="fixed left-1/2 -translate-x-1/2 bottom-8 z-[60] bg-[#162a28] text-white border border-[#d9c39e]/60 px-4 py-2.5 rounded-2xl text-[13px] font-bold shadow-lg max-w-[90vw] text-center"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#f5f2eb] dark:bg-[#0e1014] text-[#162a28] dark:text-[#f3f4f6] transition-colors"
    >
      <HeaderBar
        shopName={state.settings.shopName}
        isSettingsActive={activeTab === 'settings'}
        onToggleSettings={() =>
          setActiveTab((prev) => (prev === 'settings' ? 'home' : 'settings'))
        }
      />

      <main className="max-w-lg lg:max-w-5xl mx-auto px-3.5 pt-4 pb-24">
        {activeTab === 'home' && (
          <HomeView
            onNavigate={setActiveTab}
            onOpenSell={() => setSellOpen(true)}
          />
        )}
        {activeTab === 'customers' && <PartiesView mode="customers" />}
        {activeTab === 'suppliers' && <SuppliersTabView />}
        {activeTab === 'inventory' && (
          <InventoryView onBackHome={() => setActiveTab('home')} />
        )}
        {activeTab === 'purchases' && (
          <PurchasesView onBackHome={() => setActiveTab('home')} />
        )}
        {activeTab === 'expenses' && <ExpensesView />}
        {activeTab === 'statements' && <StatementsView />}
        {activeTab === 'reports' && <ReportsView />}
        {activeTab === 'settings' && (
          <SettingsView onBackHome={() => setActiveTab('home')} />
        )}
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      <SellSheet open={sellOpen} onClose={() => setSellOpen(false)} />

      {toastMessage && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-24 z-50 bg-[#162a28] text-white border border-[#d9c39e]/60 px-4 py-2.5 rounded-2xl text-[13px] font-bold shadow-lg max-w-[90vw] text-center"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LedgerProvider>
        <AppShell />
      </LedgerProvider>
    </ErrorBoundary>
  );
}
