import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Dumbbell,
  Flame,
  Info,
  Play,
  Plus,
  Sparkles,
  Timer,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type {
  CoachInsightsResponse,
  LeaderboardEntry,
  RankSummary,
  Session,
  StatsOverview,
  UserProfile,
  Workout,
} from '../types';
import { formatKg, formatNumberFr, formatRestShort, formatShortDate } from '../lib/format';
import type { DesktopTabId } from './DesktopShell';

export interface DesktopDashboardProps {
  user: UserProfile;
  workouts: Workout[];
  sessions: Session[];
  stats: StatsOverview | null;
  rank: RankSummary | null;
  leaderboard: LeaderboardEntry[];
  coachInsights: CoachInsightsResponse | null;
  activeSession: Session | null;
  onNavigate: (tab: DesktopTabId) => void;
  onQuickStartWorkout: (workout: Workout) => Promise<void>;
}

interface HeatmapCell {
  dateKey: string;
  label: string;
  sessionsCount: number;
  tonnage: number;
  level: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
  isToday: boolean;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatLongDayFr(date: Date): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(date);
  } catch {
    return toLocalDateKey(date);
  }
}

const HEATMAP_LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-surface-container-high border-outline/70',
  1: 'bg-[#F97316]/25 border-[#F97316]/35',
  2: 'bg-[#F97316]/50 border-[#F97316]/55',
  3: 'bg-[#F97316]/75 border-[#F97316]/80',
  4: 'bg-primary border-primary',
};

const WEEKDAY_LABELS = ['Lun', '', 'Mer', '', 'Ven', '', 'Dim'];

export const DesktopDashboard: React.FC<DesktopDashboardProps> = ({
  user,
  workouts,
  sessions,
  stats,
  rank,
  leaderboard,
  coachInsights,
  activeSession,
  onNavigate,
  onQuickStartWorkout,
}) => {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>('');
  const [startingWorkoutId, setStartingWorkoutId] = useState<number | null>(null);

  const completedSessions = useMemo(
    () => sessions.filter((s) => Boolean(s.finished_at)),
    [sessions]
  );

  const weeklySessionsCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return completedSessions.filter((s) => new Date(s.started_at).getTime() >= sevenDaysAgo).length;
  }, [completedSessions]);

  const weeklyGoalPct = useMemo(() => {
    const goal = Math.max(1, user.weekly_goal || 1);
    return Math.min(100, Math.round((weeklySessionsCount / goal) * 100));
  }, [weeklySessionsCount, user.weekly_goal]);

  // Build 12-week (84-day) GitHub-style activity heatmap
  const { heatmapWeeks, heatmapTotalSessions } = useMemo(() => {
    const byDay = new Map<string, { count: number; tonnage: number }>();

    for (const s of sessions) {
      const dt = new Date(s.started_at);
      if (Number.isNaN(dt.getTime())) continue;
      const key = toLocalDateKey(dt);
      const prev = byDay.get(key) || { count: 0, tonnage: 0 };
      prev.count += 1;
      prev.tonnage += s.total_tonnage || 0;
      byDay.set(key, prev);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = toLocalDateKey(today);
    const todayDow = (today.getDay() + 6) % 7; // 0 = Mon .. 6 = Sun

    const startDate = new Date(today);
    startDate.setDate(today.getDate() - (11 * 7 + todayDow));

    let maxTonnage = 0;
    const rawCells: Array<{
      date: Date;
      dateKey: string;
      count: number;
      tonnage: number;
      isFuture: boolean;
      isToday: boolean;
    }> = [];

    let totalInWindow = 0;

    for (let i = 0; i < 84; i += 1) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const dateKey = toLocalDateKey(d);
      const isFuture = d.getTime() > today.getTime();
      const entry = !isFuture ? byDay.get(dateKey) : undefined;
      const count = entry?.count ?? 0;
      const tonnage = entry?.tonnage ?? 0;
      if (tonnage > maxTonnage) maxTonnage = tonnage;
      totalInWindow += count;
      rawCells.push({
        date: d,
        dateKey,
        count,
        tonnage,
        isFuture,
        isToday: dateKey === todayKey,
      });
    }

    const weeks: HeatmapCell[][] = [];
    for (let w = 0; w < 12; w += 1) {
      const col: HeatmapCell[] = [];
      for (let d = 0; d < 7; d += 1) {
        const item = rawCells[w * 7 + d];
        let level: 0 | 1 | 2 | 3 | 4 = 0;
        if (item.count > 0) {
          if (maxTonnage > 0 && item.tonnage > 0) {
            const ratio = item.tonnage / maxTonnage;
            if (ratio >= 0.75 || item.count >= 2) level = 4;
            else if (ratio >= 0.5) level = 3;
            else if (ratio >= 0.25) level = 2;
            else level = 1;
          } else {
            level = item.count >= 2 ? 4 : 2;
          }
        }
        col.push({
          dateKey: item.dateKey,
          label: formatLongDayFr(item.date),
          sessionsCount: item.count,
          tonnage: item.tonnage,
          level,
          isFuture: item.isFuture,
          isToday: item.isToday,
        });
      }
      weeks.push(col);
    }

    return { heatmapWeeks: weeks, heatmapTotalSessions: totalInWindow };
  }, [sessions]);

  // Top exercises with data for the 1RM AreaChart
  const exercisesWithData = useMemo(
    () =>
      (stats?.exercises || [])
        .filter((e) => e.points.length > 0)
        .sort((a, b) => b.points.length - a.points.length || b.latest_1rm - a.latest_1rm),
    [stats]
  );

  const activeExercise = useMemo(() => {
    if (selectedExerciseName) {
      const found = exercisesWithData.find((e) => e.name === selectedExerciseName);
      if (found) return found;
    }
    return exercisesWithData[0] || null;
  }, [exercisesWithData, selectedExerciseName]);

  const chartData = useMemo(() => {
    if (!activeExercise) return [];
    return activeExercise.points.map((p) => ({
      ...p,
      label: formatShortDate(p.date),
    }));
  }, [activeExercise]);

  const exerciseDeltaPct = useMemo(() => {
    if (!activeExercise || activeExercise.points.length < 2) return null;
    const first = activeExercise.points[0].est_1rm;
    const last = activeExercise.points[activeExercise.points.length - 1].est_1rm;
    if (!first || first <= 0) return null;
    return ((last - first) / first) * 100;
  }, [activeExercise]);

  const readyExercises = useMemo(
    () => (stats?.exercises || []).filter((e) => e.ready_to_progress),
    [stats]
  );

  const topInsights = useMemo(
    () => (coachInsights?.insights || []).slice(0, 3),
    [coachInsights]
  );

  const topLeaderboard = useMemo(() => leaderboard.slice(0, 5), [leaderboard]);

  const todayFormatted = useMemo(() => formatLongDayFr(new Date()), []);

  const handleQuickStart = async (workout: Workout) => {
    if (startingWorkoutId !== null) return;
    setStartingWorkoutId(workout.id);
    try {
      await onQuickStartWorkout(workout);
    } finally {
      setStartingWorkoutId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Welcome Banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-outline bg-surface-container p-6">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface">
              Bonjour {user.username}
            </h2>
            {activeSession && (
              <button
                type="button"
                onClick={() => onNavigate('workouts')}
                className="inline-flex items-center gap-2 rounded-full border border-secondary/40 bg-secondary-container px-3 py-1 font-label text-xs font-semibold text-on-secondary-container transition-colors hover:border-secondary"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-secondary" />
                Reprendre : {activeSession.workout_name}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <p className="font-body text-sm text-on-surface-variant">
            <span className="capitalize">{todayFormatted}</span>
            {coachInsights?.summary ? ` · ${coachInsights.summary}` : ' · Prêt pour votre prochaine séance C28.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('workouts')}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-label text-sm font-bold text-on-primary transition-opacity hover:opacity-90"
          >
            <Dumbbell className="h-4 w-4" />
            {activeSession ? 'Reprendre la séance' : 'Nouvelle séance'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('coach')}
            className="inline-flex items-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 py-2.5 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary hover:text-primary"
          >
            <Sparkles className="h-4 w-4 text-primary" />
            Ouvrir le Coach IA
          </button>
        </div>
      </section>

      {/* Top 4 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Rang C28 */}
        <button
          type="button"
          onClick={() => onNavigate('ranks')}
          className="flex flex-col justify-between gap-3 rounded-2xl border border-outline bg-surface-container p-4 text-left transition-colors hover:border-outline-variant"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold tracking-wide text-on-surface-variant uppercase">
              <Trophy className="h-3.5 w-3.5 text-primary" />
              Rang C28
            </span>
            <span className="font-mono text-xs font-semibold text-on-surface-variant tabular-nums">
              {rank ? `${rank.total_score} pts` : '—'}
            </span>
          </div>
          <div>
            <div
              className="font-headline text-2xl font-bold"
              style={{ color: rank?.tier_color || '#F4F4F5' }}
            >
              {rank?.tier_label || 'Non classé'}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(4, rank?.progress_pct ?? 0))}%`,
                  backgroundColor: rank?.tier_color || '#F97316',
                }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-on-surface-variant tabular-nums">
              <span>{rank ? `${Math.round(rank.progress_pct)}%` : '0%'}</span>
              <span>
                {rank?.next_tier_label
                  ? `Prochain : ${rank.next_tier_label}`
                  : 'Palier maximal'}
              </span>
            </div>
          </div>
        </button>

        {/* KPI 2: Séances cette semaine */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-outline bg-surface-container p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold tracking-wide text-on-surface-variant uppercase">
              <Flame className="h-3.5 w-3.5 text-primary" />
              Cette semaine
            </span>
            <span className="font-mono text-xs text-on-surface-variant tabular-nums">
              {stats?.summary.total_sessions ?? completedSessions.length} au total
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold text-on-surface tabular-nums">
              <span>{weeklySessionsCount}</span>
              <span className="text-base font-medium text-on-surface-variant">
                / {user.weekly_goal}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  weeklySessionsCount >= user.weekly_goal ? 'bg-secondary' : 'bg-primary'
                }`}
                style={{ width: `${weeklyGoalPct}%` }}
              />
            </div>
            <div className="mt-1.5 font-body text-[11px] text-on-surface-variant">
              {weeklySessionsCount >= user.weekly_goal
                ? 'Objectif hebdomadaire atteint !'
                : `${Math.max(0, user.weekly_goal - weeklySessionsCount)} séance(s) restante(s)`}
            </div>
          </div>
        </div>

        {/* KPI 3: Tonnage total */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-outline bg-surface-container p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold tracking-wide text-on-surface-variant uppercase">
              <Dumbbell className="h-3.5 w-3.5 text-secondary" />
              Tonnage total
            </span>
            <Calendar className="h-3.5 w-3.5 text-on-surface-variant" />
          </div>
          <div>
            <div className="font-mono text-2xl font-bold text-on-surface tabular-nums">
              {formatNumberFr((stats?.summary.total_tonnage ?? 0) / 1000, 1)} t
            </div>
            <div className="mt-2 font-mono text-xs text-on-surface-variant tabular-nums">
              {formatKg(Math.round(stats?.summary.total_tonnage ?? 0))} soulevés
            </div>
          </div>
        </div>

        {/* KPI 4: Repos moyen réel + Readiness Coach */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-outline bg-surface-container p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold tracking-wide text-on-surface-variant uppercase">
              <Timer className="h-3.5 w-3.5 text-primary" />
              Repos &amp; Readiness
            </span>
            <Activity className="h-3.5 w-3.5 text-secondary" />
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="font-mono text-2xl font-bold text-on-surface tabular-nums">
                {formatRestShort(stats?.summary.global_avg_rest)}
              </div>
              <div className="mt-1 font-body text-[11px] text-on-surface-variant">
                Repos moyen réel
              </div>
            </div>
            <div className="rounded-xl border border-outline bg-surface-container-high px-3 py-1.5 text-right">
              <div className="font-label text-[10px] font-semibold tracking-wide text-on-surface-variant uppercase">
                Readiness
              </div>
              <div className="font-mono text-base font-bold text-secondary tabular-nums">
                {coachInsights ? `${coachInsights.readiness_score}/100` : '—'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Middle Row: 7 cols (Heatmap + 1RM Chart) / 5 cols (Coach IA + Double Progression) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Column (7 cols) */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* 12-Week Activity Heatmap */}
          <article className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-5">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-title text-base font-semibold text-on-surface">
                  Activité des 12 dernières semaines
                </h3>
                <p className="font-body text-xs text-on-surface-variant">
                  {hoveredCell ? (
                    <span className="text-on-surface">
                      <span className="capitalize">{hoveredCell.label}</span> —{' '}
                      <span className="font-mono tabular-nums">
                        {hoveredCell.sessionsCount > 0
                          ? `${hoveredCell.sessionsCount} séance(s) · ${formatKg(Math.round(hoveredCell.tonnage))}`
                          : 'Repos'}
                      </span>
                    </span>
                  ) : (
                    <span>
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {heatmapTotalSessions}
                      </span>{' '}
                      séance(s) enregistrée(s) sur 84 jours
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1.5 font-label text-[11px] text-on-surface-variant">
                <span>Moins</span>
                {([0, 1, 2, 3, 4] as const).map((lvl) => (
                  <span
                    key={lvl}
                    className={`h-3 w-3 rounded-[3px] border ${HEATMAP_LEVEL_CLASSES[lvl]}`}
                  />
                ))}
                <span>Plus</span>
              </div>
            </header>

            <div className="flex items-start gap-2 overflow-x-auto pb-1">
              <div className="grid shrink-0 grid-rows-7 gap-1.5 pt-0.5 font-mono text-[10px] text-on-surface-variant">
                {WEEKDAY_LABELS.map((dayLabel, idx) => (
                  <span key={idx} className="flex h-4 items-center">
                    {dayLabel}
                  </span>
                ))}
              </div>

              <div className="grid flex-1 grid-cols-12 gap-1.5">
                {heatmapWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                    {week.map((cell) => {
                      const tooltipText = cell.isFuture
                        ? `${cell.label} (à venir)`
                        : `${cell.label} : ${
                            cell.sessionsCount > 0
                              ? `${cell.sessionsCount} séance(s), ${formatKg(Math.round(cell.tonnage))}`
                              : 'Aucune séance'
                          }`;

                      return (
                        <button
                          key={cell.dateKey}
                          type="button"
                          disabled={cell.isFuture}
                          title={tooltipText}
                          aria-label={tooltipText}
                          onMouseEnter={() => !cell.isFuture && setHoveredCell(cell)}
                          onMouseLeave={() => setHoveredCell(null)}
                          onFocus={() => !cell.isFuture && setHoveredCell(cell)}
                          onBlur={() => setHoveredCell(null)}
                          className={`h-4 w-full rounded-[4px] border transition-colors ${
                            cell.isFuture
                              ? 'cursor-default border-outline/30 bg-surface/40'
                              : `${HEATMAP_LEVEL_CLASSES[cell.level]} hover:border-on-surface`
                          } ${cell.isToday ? 'ring-1 ring-on-surface' : ''}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </article>

          {/* Progression 1RM AreaChart */}
          <article className="flex flex-1 flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-title text-base font-semibold text-on-surface">
                  Progression 1RM estimé
                </h3>
                <p className="font-body text-xs text-on-surface-variant">
                  {activeExercise
                    ? `${activeExercise.name} · ${activeExercise.points.length} séance(s)`
                    : 'Formule Epley sur vos séries validées'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                {exercisesWithData.length > 1 && (
                  <select
                    value={activeExercise?.name || ''}
                    onChange={(e) => setSelectedExerciseName(e.target.value)}
                    aria-label="Choisir un exercice"
                    className="h-9 max-w-[200px] rounded-xl border border-outline bg-surface-container-high px-2.5 font-body text-xs font-medium text-on-surface focus:border-primary focus:outline-none"
                  >
                    {exercisesWithData.map((ex) => (
                      <option key={ex.name} value={ex.name}>
                        {ex.name}
                      </option>
                    ))}
                  </select>
                )}

                {activeExercise && (
                  <div className="text-right">
                    <div className="font-mono text-base font-bold text-primary tabular-nums">
                      {formatKg(activeExercise.latest_1rm)}
                    </div>
                    {exerciseDeltaPct !== null && (
                      <div
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          exerciseDeltaPct >= 0 ? 'text-secondary' : 'text-error'
                        }`}
                      >
                        {exerciseDeltaPct >= 0 ? '+' : ''}
                        {formatNumberFr(exerciseDeltaPct, 1)}%
                      </div>
                    )}
                  </div>
                )}
              </div>
            </header>

            {activeExercise && chartData.length > 0 ? (
              <div className="h-56 w-full pt-1">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="c28Desktop1RM" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F97316" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#F97316" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="#A1A1AA"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#A1A1AA"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#09090B',
                        borderColor: '#27272A',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      formatter={(value: number) => [`${formatNumberFr(value, 1)} kg`, '1RM Epley']}
                    />
                    <Area
                      type="monotone"
                      dataKey="est_1rm"
                      stroke="#F97316"
                      strokeWidth={2.5}
                      fill="url(#c28Desktop1RM)"
                      dot={{ r: 3.5, fill: '#141417', stroke: '#F97316', strokeWidth: 2 }}
                      activeDot={{ r: 5, fill: '#F97316', stroke: '#09090B', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-outline bg-surface px-6 py-12 text-center">
                <TrendingUp className="h-6 w-6 text-on-surface-variant" />
                <p className="font-body text-xs text-on-surface-variant">
                  Terminez votre première séance pour visualiser votre courbe de progression 1RM.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('workouts')}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-outline bg-surface-container-high px-3 py-1.5 font-label text-xs font-semibold text-on-surface hover:border-primary"
                >
                  Lancer une séance
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </article>
        </div>

        {/* Right Column (5 cols) */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Coach IA — Synthèse du jour */}
          <article className="flex flex-col gap-3.5 rounded-2xl border border-outline bg-surface-container p-5">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="font-title text-base font-semibold text-on-surface">
                  Coach IA — Synthèse du jour
                </h3>
              </div>
              {coachInsights && (
                <span className="rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-mono text-xs font-bold text-on-secondary-container tabular-nums">
                  {coachInsights.readiness_score}/100
                </span>
              )}
            </header>

            {topInsights.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                {topInsights.map((insight) => {
                  const isSuccess = insight.severity === 'success';
                  const isWarning = insight.severity === 'warning';
                  const borderClass = isSuccess
                    ? 'border-secondary/30 bg-secondary-container/50'
                    : isWarning
                      ? 'border-warning/30 bg-warning-container/50'
                      : 'border-outline bg-surface-container-high';
                  const Icon = isSuccess
                    ? CheckCircle2
                    : isWarning
                      ? AlertTriangle
                      : Info;
                  const iconColor = isSuccess
                    ? 'text-secondary'
                    : isWarning
                      ? 'text-warning'
                      : 'text-primary';

                  return (
                    <div
                      key={insight.id}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 ${borderClass}`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                      <div className="min-w-0">
                        <div className="font-title text-xs font-semibold text-on-surface">
                          {insight.title}
                        </div>
                        <p className="mt-0.5 font-body text-xs leading-relaxed text-on-surface-variant">
                          {insight.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-outline bg-surface p-5 text-center font-body text-xs text-on-surface-variant">
                Aucune analyse disponible pour l&apos;instant. Enregistrez vos séries pour activer les recommandations du Coach IA.
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('coach')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary-container px-4 py-2.5 font-label text-xs font-bold text-on-primary-container transition-colors hover:border-primary"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Discuter avec le Coach IA
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>

          {/* Double Progression Ready */}
          <article className="flex flex-1 flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-5">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-secondary" />
                <h3 className="font-title text-base font-semibold text-on-surface">
                  Double Progression Ready
                </h3>
              </div>
              {readyExercises.length > 0 && (
                <span className="rounded-full bg-secondary-container px-2.5 py-0.5 font-mono text-xs font-bold text-on-secondary-container tabular-nums">
                  {readyExercises.length}
                </span>
              )}
            </header>

            {readyExercises.length > 0 ? (
              <div className="flex flex-col gap-2">
                {readyExercises.slice(0, 5).map((ex) => (
                  <div
                    key={ex.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-secondary/30 bg-secondary-container/40 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-title text-xs font-semibold text-on-surface">
                        {ex.name}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-on-surface-variant tabular-nums">
                        {ex.sets_count} × {ex.rep_max} validées à {formatKg(ex.latest_max_weight)}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 font-label text-[11px] font-bold text-on-secondary">
                      +1 ou +2 kg
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-outline bg-surface p-5 text-center font-body text-xs text-on-surface-variant">
                Validez toutes vos séries au haut de la fourchette de répétitions pour débloquer une hausse de charge.
              </div>
            )}
          </article>
        </div>
      </section>

      {/* Bottom Row: 7 cols (Quick Start Workouts) / 5 cols (Top 5 Leaderboard) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Vos Séances — Démarrage rapide */}
        <article className="flex flex-col gap-3.5 rounded-2xl border border-outline bg-surface-container p-5 lg:col-span-7">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-title text-base font-semibold text-on-surface">
                Vos Séances — Démarrage rapide
              </h3>
              <p className="font-body text-xs text-on-surface-variant">
                Lancez un programme en un clic avec pré-remplissage des dernières charges
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workouts')}
              className="inline-flex shrink-0 items-center gap-1 font-label text-xs font-semibold text-primary hover:underline"
            >
              Gérer
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </header>

          {workouts.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {workouts.map((workout) => {
                const readyInWorkout = workout.exercises.filter((e) => e.ready_to_progress).length;
                const isStarting = startingWorkoutId === workout.id;

                return (
                  <div
                    key={workout.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-outline bg-surface-container-high p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="truncate font-title text-sm font-semibold text-on-surface">
                          {workout.name}
                        </h4>
                        {readyInWorkout > 0 && (
                          <span className="shrink-0 rounded-full bg-secondary-container px-2 py-0.5 font-mono text-[10px] font-bold text-on-secondary-container">
                            +{readyInWorkout} prêt
                          </span>
                        )}
                      </div>
                      {workout.subtitle && (
                        <p className="mt-0.5 truncate font-body text-xs text-on-surface-variant">
                          {workout.subtitle}
                        </p>
                      )}
                      <div className="mt-2 font-mono text-[11px] text-on-surface-variant tabular-nums">
                        {workout.exercises.length} exercice{workout.exercises.length > 1 ? 's' : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={startingWorkoutId !== null}
                      onClick={() => handleQuickStart(workout)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 font-label text-xs font-bold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {isStarting ? 'Démarrage…' : 'Démarrer'}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-outline bg-surface px-6 py-10 text-center">
              <Dumbbell className="h-6 w-6 text-on-surface-variant" />
              <p className="font-body text-xs text-on-surface-variant">
                Vous n&apos;avez pas encore créé de séance personnalisée.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('workouts')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 font-label text-xs font-bold text-on-primary"
              >
                <Plus className="h-4 w-4" />
                Créer ma première séance
              </button>
            </div>
          )}
        </article>

        {/* Top 5 Classement C28 */}
        <article className="flex flex-col justify-between gap-3.5 rounded-2xl border border-outline bg-surface-container p-5 lg:col-span-5">
          <div className="flex flex-col gap-3.5">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-primary" />
                <h3 className="font-title text-base font-semibold text-on-surface">
                  Top 5 Classement C28
                </h3>
              </div>
              <span className="font-mono text-[11px] text-on-surface-variant">
                Score global
              </span>
            </header>

            {topLeaderboard.length > 0 ? (
              <div className="flex flex-col gap-2">
                {topLeaderboard.map((entry) => {
                  const initials = entry.username
                    .split(/\s+/)
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();

                  return (
                    <div
                      key={entry.user_id}
                      className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${
                        entry.is_me
                          ? 'border-primary/40 bg-primary-container/50'
                          : 'border-outline bg-surface-container-high'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`w-6 shrink-0 font-mono text-xs font-bold tabular-nums ${
                            entry.rank === 1
                              ? 'text-primary'
                              : entry.rank <= 3
                                ? 'text-on-surface'
                                : 'text-on-surface-variant'
                          }`}
                        >
                          #{entry.rank}
                        </span>
                        <div
                          style={{ backgroundColor: entry.avatar_color || '#F97316' }}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-headline text-[10px] font-extrabold text-on-primary"
                        >
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-title text-xs font-semibold text-on-surface">
                              {entry.username}
                            </span>
                            {entry.is_me && (
                              <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 font-label text-[9px] font-bold text-on-primary uppercase">
                                Vous
                              </span>
                            )}
                          </div>
                          <span
                            className="font-label text-[11px] font-semibold"
                            style={{ color: entry.tier_color || '#A1A1AA' }}
                          >
                            {entry.tier_label}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right font-mono text-xs font-bold text-on-surface tabular-nums">
                        {entry.total_score} <span className="text-[10px] font-normal text-on-surface-variant">pts</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-outline bg-surface p-6 text-center font-body text-xs text-on-surface-variant">
                Aucun athlète classé pour le moment.
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ranks')}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 py-2.5 font-label text-xs font-semibold text-on-surface transition-colors hover:border-primary hover:text-primary"
          >
            Voir le classement complet
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>
      </section>
    </div>
  );
};
