import React from 'react';
import {
  BarChart3,
  Calculator,
  Dumbbell,
  Flame,
  LayoutDashboard,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Trophy,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import type { RankSummary, UserProfile } from '../types';

export type DesktopTabId =
  | 'admin'
  | 'coach-space'
  | 'dashboard'
  | 'workouts'
  | 'calculator'
  | 'stats'
  | 'ranks'
  | 'coach'
  | 'settings'
  | 'profile';

export interface DesktopShellProps {
  user: UserProfile;
  rank: RankSummary | null;
  activeTab: DesktopTabId;
  onTabChange: (tab: DesktopTabId) => void;
  hasActiveSession: boolean;
  readyCount: number;
  weeklySessionsCount: number;
  offlineError: boolean;
  onSwitchToMobilePreview: () => void;
  children: React.ReactNode;
}

interface NavItemConfig {
  id: DesktopTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'workouts', label: 'Séances & Studio', icon: Dumbbell },
  { id: 'calculator', label: 'Calculateur 28 mm', icon: Calculator },
  { id: 'stats', label: 'Statistiques', icon: BarChart3 },
  { id: 'ranks', label: 'Rangs & Classement', icon: Trophy },
  { id: 'coach', label: 'Coach IA', icon: Sparkles },
];

const SECONDARY_NAV: NavItemConfig[] = [
  { id: 'settings', label: 'Mon Matériel', icon: Sliders },
  { id: 'profile', label: 'Mon Profil', icon: User },
];

const TAB_TITLES: Record<DesktopTabId, { title: string; subtitle: string }> = {
  admin: {
    title: 'Panneau Administrateur',
    subtitle: 'Gestion globale des comptes, rôles et statistiques plateforme',
  },
  'coach-space': {
    title: 'Espace Coach — Mes Élèves',
    subtitle: 'Code d’invitation, suivi 1RM, consignes et assignation de séances',
  },
  dashboard: {
    title: 'Command Center',
    subtitle: "Vue d'ensemble de votre entraînement C28",
  },
  workouts: {
    title: 'Séances & Studio',
    subtitle: 'Planifiez vos programmes et enregistrez vos séries',
  },
  calculator: {
    title: 'Calculateur 28 mm',
    subtitle: 'Répartition optimale des disques sur votre matériel',
  },
  stats: {
    title: 'Statistiques',
    subtitle: 'Courbes 1RM, tonnage cumulé et historique complet',
  },
  ranks: {
    title: 'Rangs & Classement',
    subtitle: 'Piliers de force, régularité et classement communautaire',
  },
  coach: {
    title: 'Coach IA',
    subtitle: 'Analyses personnalisées et conseils de progression',
  },
  settings: {
    title: 'Mon Matériel',
    subtitle: 'Inventaire de barres, haltères et disques 28 mm',
  },
  profile: {
    title: 'Mon Profil',
    subtitle: 'Objectifs hebdomadaires, mensurations et préférences',
  },
};

export const DesktopShell: React.FC<DesktopShellProps> = ({
  user,
  rank,
  activeTab,
  onTabChange,
  hasActiveSession,
  readyCount,
  weeklySessionsCount,
  offlineError,
  onSwitchToMobilePreview,
  children,
}) => {
  const initials = user.username
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const headerMeta = TAB_TITLES[activeTab];

  const renderNavButton = (item: NavItemConfig) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onTabChange(item.id)}
        className={`group flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left font-label text-sm font-medium transition-colors duration-150 ${
          isActive
            ? 'border-primary/40 bg-primary-container text-on-primary-container'
            : 'border-transparent text-on-surface-variant hover:border-outline hover:bg-surface-container-high hover:text-on-surface'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive ? 'text-primary' : 'text-on-surface-variant group-hover:text-on-surface'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>

        {item.id === 'workouts' && hasActiveSession && (
          <span
            title="Séance en cours"
            className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center"
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-secondary opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-secondary" />
          </span>
        )}

        {item.id === 'stats' && readyCount > 0 && (
          <span className="shrink-0 rounded-full bg-secondary-container px-2 py-0.5 font-mono text-[11px] font-bold text-on-secondary-container tabular-nums">
            {readyCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex min-h-dvh bg-surface text-on-surface">
      {/* Fixed Left Sidebar */}
      <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col justify-between border-r border-outline bg-surface-container">
        {/* Top Brand + Navigation */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-16 shrink-0 items-center border-b border-outline px-4">
            <button
              type="button"
              onClick={() => onTabChange('dashboard')}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-primary">
                <img
                  src="/icons/logo.webp"
                  alt="Logo C28"
                  className="h-full w-full scale-[1.56] object-cover"
                />
              </div>
              <div className="leading-tight">
                <div className="font-headline text-base font-bold tracking-tight text-on-surface">
                  Mon HomeGym
                </div>
                <div className="font-mono text-[10px] font-semibold text-primary">
                  C28 Desktop Studio
                </div>
              </div>
            </button>
          </div>

          <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-4" aria-label="Navigation principale">
            {(user.role === 'admin' || user.role === 'coach') && (
              <>
                <div className="mb-1.5 px-3 font-label text-[10px] font-bold tracking-wider text-on-surface-variant uppercase">
                  {user.role === 'admin' ? 'Administration & Coaching' : 'Espace Coach'}
                </div>
                <div className="flex flex-col gap-1">
                  {user.role === 'admin' &&
                    renderNavButton({ id: 'admin', label: 'Panneau Admin', icon: ShieldCheck })}
                  {renderNavButton({ id: 'coach-space', label: 'Espace Coach', icon: Users })}
                </div>
                <div className="my-3.5 border-t border-outline" />
                <div className="mb-1.5 px-3 font-label text-[10px] font-bold tracking-wider text-on-surface-variant uppercase">
                  Espace Athlète
                </div>
              </>
            )}

            <div className="flex flex-col gap-1">
              {PRIMARY_NAV.map(renderNavButton)}
            </div>

            <div className="my-4 border-t border-outline" />

            <div className="flex flex-col gap-1">
              {SECONDARY_NAV.map(renderNavButton)}
            </div>
          </nav>
        </div>

        {/* Bottom User Card + Mobile Preview Toggle */}
        <div className="flex shrink-0 flex-col gap-2.5 border-t border-outline p-3">
          <button
            type="button"
            onClick={() => onTabChange('profile')}
            className="flex w-full items-center gap-2.5 rounded-xl border border-outline bg-surface-container-high p-2.5 text-left transition-colors duration-150 hover:border-outline-variant"
          >
            <div
              style={{ backgroundColor: user.avatar_color || '#F97316' }}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-headline text-xs font-extrabold text-on-primary"
            >
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-title text-sm font-semibold text-on-surface">
                  {user.username}
                </span>
                <span className="shrink-0 rounded-full border border-primary/40 bg-primary-container px-1.5 py-0.5 font-label text-[9px] font-bold text-on-primary-container uppercase">
                  {user.role === 'admin' ? 'Admin' : user.role === 'coach' ? 'Coach' : 'Athlète'}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                {rank && (
                  <span
                    className="inline-flex items-center gap-1 truncate font-label font-semibold"
                    style={{ color: rank.tier_color || '#F97316' }}
                  >
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: rank.tier_color || '#F97316' }}
                    />
                    {rank.tier_label}
                  </span>
                )}
                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-on-surface-variant tabular-nums">
                  <Flame className="h-3 w-3 fill-current text-primary" />
                  {weeklySessionsCount}/{user.weekly_goal} sem
                </span>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onSwitchToMobilePreview}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface px-3 py-2 font-label text-xs font-semibold text-on-surface-variant transition-colors duration-150 hover:border-outline-variant hover:text-on-surface"
          >
            <Smartphone className="h-3.5 w-3.5" />
            Aperçu Mobile (PWA)
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-outline bg-surface px-6 xl:px-8">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="truncate font-headline text-lg font-bold tracking-tight text-on-surface">
                {headerMeta.title}
              </h1>
              {hasActiveSession && activeTab !== 'workouts' && (
                <button
                  type="button"
                  onClick={() => onTabChange('workouts')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-1 font-label text-xs font-semibold text-on-secondary-container transition-colors hover:border-secondary"
                >
                  <span className="h-2 w-2 animate-pulse rounded-full bg-secondary" />
                  Séance en cours
                </button>
              )}
            </div>
            <p className="truncate font-body text-xs text-on-surface-variant">
              {headerMeta.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {offlineError ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning-container px-3 py-1.5 font-label text-xs font-semibold text-on-warning-container">
                <WifiOff className="h-3.5 w-3.5" />
                Hors-ligne
              </span>
            ) : (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary-container px-3 py-1.5 text-on-primary-container"
              >
                <Flame className="h-3.5 w-3.5 fill-current text-primary" />
                <span className="font-mono text-xs font-semibold tabular-nums">
                  {weeklySessionsCount} / {user.weekly_goal} sem
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={onSwitchToMobilePreview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-outline bg-surface-container px-3 py-2 font-label text-xs font-semibold text-on-surface-variant transition-colors duration-150 hover:border-outline-variant hover:text-on-surface"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Aperçu Mobile
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-6 xl:p-8">{children}</main>
      </div>
    </div>
  );
};
