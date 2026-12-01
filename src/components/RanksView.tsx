import React, { useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Crown,
  Dumbbell,
  Eye,
  EyeOff,
  Flame,
  Info,
  RefreshCw,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import type { LeaderboardEntry, RankSummary, RankTierId, UserProfile } from '../types';
import { formatNumberFr } from '../lib/format';

interface RanksViewProps {
  rank: RankSummary | null;
  leaderboard: LeaderboardEntry[];
  user: UserProfile;
  onToggleOptIn: (optIn: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
}

type LevelFilter = 'all' | 'debutant' | 'intermediaire' | 'avance';

interface TierDefinition {
  id: RankTierId;
  label: string;
  minScore: number;
  color: string;
}

const TIER_LADDER: TierDefinition[] = [
  { id: 'bronze', label: 'Bronze', minScore: 0, color: '#CD7F32' },
  { id: 'argent', label: 'Argent', minScore: 250, color: '#CBD5E1' },
  { id: 'or', label: 'Or', minScore: 600, color: '#F59E0B' },
  { id: 'platine', label: 'Platine', minScore: 1100, color: '#38BDF8' },
  { id: 'diamant', label: 'Diamant', minScore: 1800, color: '#A855F7' },
  { id: 'maitre', label: 'Maître', minScore: 2600, color: '#F97316' },
];

const LEVEL_FILTERS: { id: LevelFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'debutant', label: 'Débutant' },
  { id: 'intermediaire', label: 'Intermédiaire' },
  { id: 'avance', label: 'Avancé' },
];

function normalizeLevel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function formatExperienceLabel(raw: string): string {
  const norm = normalizeLevel(raw);
  if (norm === 'debutant') return 'Débutant';
  if (norm === 'intermediaire') return 'Intermédiaire';
  if (norm === 'avance') return 'Avancé';
  return raw || 'Intermédiaire';
}

function getInitials(username: string): string {
  const parts = username.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function TierIcon({ tierId, color, className }: { tierId: RankTierId; color: string; className?: string }) {
  const style = { color };
  if (tierId === 'maitre' || tierId === 'diamant') {
    return <Crown className={className} style={style} />;
  }
  if (tierId === 'platine' || tierId === 'or') {
    return <Trophy className={className} style={style} />;
  }
  return <Award className={className} style={style} />;
}

export const RanksView: React.FC<RanksViewProps> = ({
  rank,
  leaderboard,
  user,
  onToggleOptIn,
  onRefresh,
}) => {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [togglingOptIn, setTogglingOptIn] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  const isOptedIn = user.leaderboard_opt_in !== 0;

  const filteredLeaderboard = useMemo(() => {
    if (levelFilter === 'all') return leaderboard;
    return leaderboard.filter((entry) => normalizeLevel(entry.experience_level) === levelFilter);
  }, [leaderboard, levelFilter]);

  const currentTierIndex = useMemo(() => {
    if (!rank) return 0;
    const idx = TIER_LADDER.findIndex((t) => t.id === rank.tier_id);
    return idx >= 0 ? idx : 0;
  }, [rank]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleOptIn = async () => {
    if (togglingOptIn) return;
    setTogglingOptIn(true);
    try {
      await onToggleOptIn(!isOptedIn);
    } finally {
      setTogglingOptIn(false);
    }
  };

  const clampedProgress = Math.max(0, Math.min(100, rank?.progress_pct ?? 0));

  return (
    <div className="grid grid-cols-1 gap-4 pb-6 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Hero Rank Card + Tier Ladder */}
      <div className="flex flex-col gap-4 lg:col-span-6">
        {/* Hero Rank Card */}
        <section className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border bg-surface-container-high"
                style={{
                  borderColor: rank ? `${rank.tier_color}66` : '#27272A',
                  backgroundColor: rank ? `${rank.tier_color}1A` : '#1C1C21',
                }}
              >
                {rank ? (
                  <TierIcon tierId={rank.tier_id} color={rank.tier_color} className="h-7 w-7" />
                ) : (
                  <Trophy className="h-7 w-7 text-on-surface-variant" />
                )}
              </div>

              <div className="min-w-0">
                <div className="font-label text-[11px] font-semibold tracking-wider text-on-surface-variant uppercase">
                  Rang Athlétique
                </div>
                <h1
                  className="font-headline text-2xl font-extrabold tracking-tight"
                  style={{ color: rank?.tier_color || '#F4F4F5' }}
                >
                  {rank ? rank.tier_label : 'Chargement…'}
                </h1>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-xl font-bold text-on-surface tabular-nums">
                    {rank ? formatNumberFr(Math.round(rank.total_score), 0) : '—'}
                  </span>
                  <span className="font-label text-xs font-medium text-on-surface-variant">pts</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              aria-label="Actualiser le rang"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface-container-high text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin text-primary' : ''}`} />
            </button>
          </div>

          {/* Progress bar toward next tier */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-outline bg-surface p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-label font-medium text-on-surface-variant">
                {rank?.next_tier_label
                  ? `Prochain palier : ${rank.next_tier_label}`
                  : rank
                    ? 'Palier maximal atteint'
                    : 'Calcul de la progression…'}
              </span>
              <span className="font-mono font-bold text-on-surface tabular-nums">
                {rank ? `${formatNumberFr(clampedProgress, 0)}%` : '—'}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-container-high">
              <div
                className="h-full rounded-full transition-all duration-500 ease-out"
                style={{
                  width: `${clampedProgress}%`,
                  backgroundColor: rank?.tier_color || '#F97316',
                }}
              />
            </div>
            {rank?.next_tier_label && rank.next_tier_min_score !== null && (
              <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-variant tabular-nums">
                <span>{Math.round(rank.total_score)} pts</span>
                <span>
                  Encore {Math.max(0, Math.round(rank.next_tier_min_score - rank.total_score))} pts pour{' '}
                  {rank.next_tier_label}
                </span>
              </div>
            )}
          </div>

          {/* 3 Pillar Cards */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {/* Force relative */}
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-outline bg-surface-container-high p-3">
              <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
                <Dumbbell className="h-3.5 w-3.5 text-primary" />
                Force relative
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-on-surface tabular-nums">
                  {rank ? Math.round(rank.pillars.force) : '—'}
                  <span className="ml-1 font-label text-[11px] font-normal text-on-surface-variant">pts</span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-on-surface-variant tabular-nums">
                  1RM max :{' '}
                  <span className="font-semibold text-on-surface">
                    {rank ? `${formatNumberFr(rank.metrics.best_relative_1rm, 2)}× PDC` : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Régularité */}
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-outline bg-surface-container-high p-3">
              <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
                <Flame className="h-3.5 w-3.5 text-warning" />
                Régularité
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-on-surface tabular-nums">
                  {rank ? Math.round(rank.pillars.consistency) : '—'}
                  <span className="ml-1 font-label text-[11px] font-normal text-on-surface-variant">pts</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-on-surface-variant tabular-nums">
                  <span>
                    <strong className="text-on-surface">{rank ? rank.metrics.weekly_streak : 0}</strong> sem.
                  </span>
                  <span>•</span>
                  <span>
                    <strong className="text-on-surface">{rank ? rank.metrics.completed_sessions : 0}</strong> séances
                  </span>
                </div>
              </div>
            </div>

            {/* Progression */}
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-outline bg-surface-container-high p-3">
              <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
                <TrendingUp className="h-3.5 w-3.5 text-secondary" />
                Progression
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-on-surface tabular-nums">
                  {rank ? Math.round(rank.pillars.progression) : '—'}
                  <span className="ml-1 font-label text-[11px] font-normal text-on-surface-variant">pts</span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-on-surface-variant tabular-nums">
                  Paliers prêts :{' '}
                  <span className="font-semibold text-secondary">
                    {rank ? rank.metrics.ready_progressions : 0}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tier Ladder Strip */}
        <section className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-label text-xs font-semibold tracking-wider text-on-surface-variant uppercase">
              Échelle des rangs
            </h2>
            <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
              6 paliers
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TIER_LADDER.map((tier, idx) => {
              const isCurrent = rank?.tier_id === tier.id;
              const isUnlocked = rank ? idx <= currentTierIndex : false;

              return (
                <div
                  key={tier.id}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                    isCurrent
                      ? 'bg-surface-container-high'
                      : isUnlocked
                        ? 'border-outline bg-surface'
                        : 'border-outline/60 bg-surface/60 opacity-60'
                  }`}
                  style={
                    isCurrent
                      ? {
                          borderColor: tier.color,
                          backgroundColor: `${tier.color}18`,
                        }
                      : undefined
                  }
                >
                  <TierIcon tierId={tier.id} color={tier.color} className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div
                      className="truncate font-title text-xs font-bold"
                      style={{ color: isCurrent ? tier.color : '#F4F4F5' }}
                    >
                      {tier.label}
                    </div>
                    <div className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                      {tier.minScore} pts
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* How Score & Weights Work Card */}
        <section className="rounded-2xl border border-outline bg-surface-container p-4">
          <button
            type="button"
            onClick={() => setShowHowItWorks((v) => !v)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-primary" />
              <span className="font-title text-sm font-semibold text-on-surface">
                Comment fonctionnent les points &amp; les poids ?
              </span>
            </div>
            {showHowItWorks ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-on-surface-variant" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-on-surface-variant" />
            )}
          </button>

          {showHowItWorks && (
            <div className="mt-3 space-y-2.5 border-t border-outline pt-3 text-xs text-on-surface-variant">
              <div className="rounded-xl border border-outline bg-surface p-3">
                <div className="font-label font-semibold text-on-surface">
                  1. Force relative (max 1 400 pts)
                </div>
                <p className="mt-1 leading-relaxed">
                  Basée sur ton meilleur <strong className="text-on-surface">1RM estimé (Epley)</strong> divisé par ton{' '}
                  <strong className="text-on-surface">poids corporel</strong> ({user.body_weight ? `${formatNumberFr(user.body_weight)} kg` : '75 kg par défaut — modifiable dans Mon Profil'}) × 350.
                  <br />
                  <span className="text-primary">Astuce poids :</span> pour les exercices à <strong className="text-on-surface">2 haltères simultanés</strong>, tu saisis le poids d'un haltère et le calcul additionne automatiquement les deux (×2).
                </p>
              </div>

              <div className="rounded-xl border border-outline bg-surface p-3">
                <div className="font-label font-semibold text-on-surface">2. Régularité</div>
                <p className="mt-1 leading-relaxed">
                  <strong className="font-mono text-secondary">+25 pts</strong> par séance terminée et{' '}
                  <strong className="font-mono text-secondary">+80 pts</strong> par semaine consécutive (streak) où ton objectif ({user.weekly_goal} séances / sem) est atteint.
                </p>
              </div>

              <div className="rounded-xl border border-outline bg-surface p-3">
                <div className="font-label font-semibold text-on-surface">3. Progression</div>
                <p className="mt-1 leading-relaxed">
                  <strong className="font-mono text-primary">+60 pts</strong> par exercice prêt à monter en charge (double progression validée) et{' '}
                  <strong className="font-mono text-primary">+45 pts</strong> à chaque record 1RM (PR) battu d'une séance à l'autre.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Global Leaderboard Card */}
      <section className="flex flex-col gap-3.5 rounded-2xl border border-outline bg-surface-container p-4 sm:p-5 lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h2 className="font-headline text-base font-bold text-on-surface">
              Classement global
            </h2>
            <span className="rounded-full border border-outline bg-surface-container-high px-2 py-0.5 font-mono text-[11px] font-semibold text-on-surface-variant tabular-nums">
              {filteredLeaderboard.length}
            </span>
          </div>
        </div>

        {/* Privacy Opt-In Toggle */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-outline bg-surface p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {isOptedIn ? (
              <Eye className="h-4 w-4 shrink-0 text-secondary" />
            ) : (
              <EyeOff className="h-4 w-4 shrink-0 text-on-surface-variant" />
            )}
            <div className="min-w-0">
              <div className="font-body text-xs font-semibold text-on-surface">
                Apparaître dans le classement
              </div>
              <div className="font-body text-[11px] text-on-surface-variant">
                {isOptedIn
                  ? 'Votre pseudo et score sont visibles par les athlètes.'
                  : 'Mode privé actif — vous êtes masqué du classement.'}
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isOptedIn}
            disabled={togglingOptIn}
            onClick={handleToggleOptIn}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:opacity-50 ${
              isOptedIn
                ? 'border-primary bg-primary'
                : 'border-outline-variant bg-surface-container-high'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-surface transition-transform duration-150 ${
                isOptedIn ? 'translate-x-5.5 bg-on-primary' : 'translate-x-1 bg-on-surface-variant'
              }`}
            />
          </button>
        </div>

        {/* Level Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {LEVEL_FILTERS.map((filter) => {
            const active = levelFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setLevelFilter(filter.id)}
                className={`min-h-[34px] rounded-xl border px-3 font-label text-xs font-semibold transition-colors ${
                  active
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-outline bg-surface-container-high text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        {/* Ranked List */}
        {filteredLeaderboard.length === 0 ? (
          <div className="rounded-xl border border-dashed border-outline bg-surface py-10 text-center font-body text-xs text-on-surface-variant">
            Aucun athlète trouvé pour ce filtre.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {filteredLeaderboard.map((entry, idx) => {
              const displayRank = levelFilter === 'all' ? entry.rank : idx + 1;
              const isTop3 = displayRank <= 3;
              const medalColor =
                displayRank === 1
                  ? '#F59E0B'
                  : displayRank === 2
                    ? '#CBD5E1'
                    : displayRank === 3
                      ? '#CD7F32'
                      : undefined;

              return (
                <div
                  key={entry.user_id}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                    entry.is_me
                      ? 'border-primary bg-primary-container/50'
                      : 'border-outline bg-surface-container-high'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {/* Position / Medal */}
                    <div className="flex w-7 shrink-0 items-center justify-center">
                      {isTop3 ? (
                        <Trophy className="h-4 w-4" style={{ color: medalColor }} />
                      ) : (
                        <span className="font-mono text-xs font-bold text-on-surface-variant tabular-nums">
                          #{displayRank}
                        </span>
                      )}
                    </div>

                    {/* Avatar Initials */}
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-headline text-xs font-extrabold text-on-primary"
                      style={{ backgroundColor: entry.avatar_color || '#F97316' }}
                    >
                      {getInitials(entry.username)}
                    </div>

                    {/* Username & Tier */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-title text-sm font-semibold text-on-surface">
                          {entry.username}
                        </span>
                        {entry.is_me && (
                          <span className="shrink-0 rounded-md bg-primary px-1.5 py-0.5 font-label text-[10px] font-bold text-on-primary uppercase">
                            Vous
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-label text-[10px] font-bold"
                          style={{
                            color: entry.tier_color,
                            borderColor: `${entry.tier_color}55`,
                            backgroundColor: `${entry.tier_color}1A`,
                          }}
                        >
                          {entry.tier_label}
                        </span>
                        <span className="font-body text-on-surface-variant">
                          {formatExperienceLabel(entry.experience_level)}
                        </span>
                        <span className="font-mono text-on-surface-variant tabular-nums">
                          • {entry.weekly_sessions}/sem
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Score */}
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-sm font-bold text-on-surface tabular-nums">
                      {formatNumberFr(Math.round(entry.total_score), 0)}
                    </div>
                    <div className="font-label text-[10px] font-medium text-on-surface-variant uppercase">
                      pts
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
