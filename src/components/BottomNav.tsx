import React from 'react';
import { BarChart3, Calculator, Dumbbell, Trophy } from 'lucide-react';

export type TabId = 'workouts' | 'calculator' | 'stats' | 'ranks' | 'settings' | 'profile';

interface BottomNavProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  hasActiveSession?: boolean;
  readyCount?: number;
}

const TABS: Array<{ id: Exclude<TabId, 'settings' | 'profile'>; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'workouts', label: 'Séances', icon: Dumbbell },
  { id: 'calculator', label: 'Calculateur', icon: Calculator },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'ranks', label: 'Rangs', icon: Trophy },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  hasActiveSession,
  readyCount = 0,
}) => {
  return (
    <nav
      aria-label="Navigation principale"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-outline bg-surface-container"
    >
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-3 py-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-md transition-colors duration-150 ${
                active ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <div className="relative">
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.9]'}`} />
                {tab.id === 'workouts' && hasActiveSession && (
                  <span className="absolute -top-1 -right-2 h-2.5 w-2.5 rounded-full bg-secondary ring-2 ring-surface-container" />
                )}
                {tab.id === 'stats' && readyCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-secondary px-1 font-mono text-[10px] font-bold text-on-secondary tabular-nums">
                    {readyCount}
                  </span>
                )}
              </div>
              <span className="font-label text-xs font-semibold tracking-wide">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
