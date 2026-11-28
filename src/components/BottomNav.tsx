import React from 'react';
import {
  BarChart2,
  Home,
  Settings,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { TabId } from '../types';

interface BottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const tabs: Array<{ id: TabId; label: string; Icon: React.ElementType }> = [
    { id: 'home', label: 'الرئيسية', Icon: Home },
    { id: 'customers', label: 'الزبائن', Icon: Users },
    { id: 'suppliers', label: 'التجار', Icon: Truck },
    { id: 'expenses', label: 'المصاريف', Icon: Wallet },
    { id: 'reports', label: 'التقارير', Icon: BarChart2 },
    { id: 'settings', label: 'الإعدادات', Icon: Settings },
  ];

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="fixed inset-x-0 bottom-0 z-40 bg-white/95 dark:bg-[#15181e]/95 backdrop-blur-md border-t border-[#e5dfd3] dark:border-[#242933] pb-[env(safe-area-inset-bottom,0px)] no-print"
    >
      <div className="max-w-lg lg:max-w-4xl mx-auto px-2 py-1.5 flex items-center justify-between gap-1">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex-1 min-w-0 min-h-[50px] rounded-2xl flex flex-col items-center justify-center gap-1 py-1.5 px-1 transition-all active:scale-95 ${
                active
                  ? 'bg-[#efe4d1] dark:bg-[#2a251c] text-[#162a28] dark:text-[#e6d1ae]'
                  : 'text-[#6c757d] dark:text-[#9ca3af] hover:text-[#162a28] dark:hover:text-white'
              }`}
            >
              <Icon
                className="w-[19px] h-[19px] shrink-0"
                strokeWidth={active ? 2.4 : 1.85}
              />
              <span className="text-[10.5px] font-extrabold leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
