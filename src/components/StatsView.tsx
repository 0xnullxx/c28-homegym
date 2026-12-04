import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Calendar, ChevronDown, ChevronUp, Clock, Dumbbell, Timer, Trash2, TrendingUp } from 'lucide-react';
import type { Session, StatsOverview } from '../types';
import { formatDateFr, formatDuration, formatKg, formatNumberFr, formatRestShort, formatShortDate } from '../lib/format';
import { api } from '../lib/api';
import { MUSCLE_GROUPS, inferMuscleGroup, type MuscleGroup } from '../lib/exerciseCatalog';

interface StatsViewProps {
  stats: StatsOverview | null;
  sessions: Session[];
  onRefresh: () => Promise<void>;
}

type MetricKey = 'est_1rm' | 'max_weight' | 'tonnage';

export const StatsView: React.FC<StatsViewProps> = ({ stats, sessions, onRefresh }) => {
  const [selectedExercise, setSelectedExercise] = useState<string>('');
  const [metric, setMetric] = useState<MetricKey>('est_1rm');
  const [expandedSessionId, setExpandedSessionId] = useState<number | null>(null);

  const completedSessions = useMemo(
    () => sessions.filter((s) => Boolean(s.finished_at)),
    [sessions]
  );

  const readyExercises = useMemo(
    () => (stats?.exercises || []).filter((e) => e.ready_to_progress),
    [stats]
  );

  const activeExerciseName = useMemo(() => {
    if (selectedExercise) return selectedExercise;
    const withData = stats?.exercises.find((e) => e.points.length > 0);
    return withData?.name || stats?.exercises[0]?.name || '';
  }, [selectedExercise, stats]);

  const activeExerciseStat = useMemo(
    () => stats?.exercises.find((e) => e.name === activeExerciseName) || null,
    [stats, activeExerciseName]
  );

  const chartData = useMemo(() => {
    if (!activeExerciseStat) return [];
    return activeExerciseStat.points.map((p) => ({
      ...p,
      label: formatShortDate(p.date),
    }));
  }, [activeExerciseStat]);

  const progressionDeltaPct = useMemo(() => {
    if (!activeExerciseStat || activeExerciseStat.points.length < 2) return null;
    const first = activeExerciseStat.points[0][metric];
    const last = activeExerciseStat.points[activeExerciseStat.points.length - 1][metric];
    if (!first || first <= 0) return null;
    return ((last - first) / first) * 100;
  }, [activeExerciseStat, metric]);

  const weeklyMuscleVolume = useMemo(() => {
    const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const counts: Record<MuscleGroup, number> = {
      Pectoraux: 0,
      Dos: 0,
      Jambes: 0,
      Épaules: 0,
      Bras: 0,
      'Abdos / Core': 0,
    };

    for (const session of completedSessions) {
      const ts = new Date(session.finished_at || session.started_at).getTime();
      if (!Number.isFinite(ts) || ts < cutoffMs) continue;
      for (const s of session.sets) {
        const group = inferMuscleGroup(s.exercise_name);
        counts[group] += 1;
      }
    }

    return MUSCLE_GROUPS.map((group) => ({
      group,
      shortLabel: group === 'Abdos / Core' ? 'Core' : group,
      sets: counts[group],
    }));
  }, [completedSessions]);

  const totalWeeklySets = useMemo(
    () => weeklyMuscleVolume.reduce((acc, item) => acc + item.sets, 0),
    [weeklyMuscleVolume]
  );

  const handleDeleteSession = async (id: number) => {
    if (!window.confirm("Supprimer cette séance de l'historique ?")) return;
    await api.deleteSession(id);
    await onRefresh();
  };

  return (
    <div className="flex flex-col gap-4 pb-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-outline bg-surface-container p-3.5">
          <div className="flex items-center gap-1 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
            <Calendar className="h-3.5 w-3.5 text-primary" />
            Séances
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-on-surface tabular-nums">
            {stats?.summary.total_sessions ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-outline bg-surface-container p-3.5">
          <div className="flex items-center gap-1 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
            <Dumbbell className="h-3.5 w-3.5 text-secondary" />
            Tonnage
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-on-surface tabular-nums">
            {formatNumberFr((stats?.summary.total_tonnage ?? 0) / 1000, 1)} t
          </div>
        </div>
        <div className="rounded-2xl border border-outline bg-surface-container p-3.5">
          <div className="flex items-center gap-1 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
            <Timer className="h-3.5 w-3.5 text-primary" />
            Repos moy.
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-on-surface tabular-nums">
            {formatRestShort(stats?.summary.global_avg_rest)}
          </div>
        </div>
      </div>

      {/* Double Progression Readiness Card */}
      {readyExercises.length > 0 && (
        <section className="flex flex-col gap-2.5 rounded-2xl border border-secondary/40 bg-secondary-container p-4">
          <div className="flex items-center gap-2 font-headline text-sm font-bold text-on-secondary-container">
            <TrendingUp className="h-4 w-4" />
            Double Progression — Prêt à monter ({readyExercises.length})
          </div>
          <div className="flex flex-col gap-2">
            {readyExercises.map((ex) => (
              <div
                key={ex.name}
                className="flex items-center justify-between gap-2 rounded-xl border border-secondary/20 bg-surface/60 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-on-surface">{ex.name}</div>
                  <div className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                    {ex.sets_count} × {ex.rep_max} validées à {formatKg(ex.latest_max_weight)}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 font-label text-[11px] font-bold text-on-secondary">
                  +1 ou +2 kg
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Stitch Performance Area Chart Card (1RM, Max Weight & Tonnage) */}
      <article className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-4">
        <header className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-title text-base font-semibold text-on-surface">
              Progression 1RM &amp; Tonnage
            </h2>
            <p className="font-body text-xs text-on-surface-variant">
              {activeExerciseName || 'Sélectionnez un exercice'}
            </p>
          </div>
          {activeExerciseStat && activeExerciseStat.points.length > 0 && (
            <div className="flex shrink-0 flex-col items-end">
              <span className="font-mono text-base font-bold text-primary tabular-nums">
                {formatKg(
                  metric === 'est_1rm'
                    ? activeExerciseStat.latest_1rm
                    : metric === 'max_weight'
                      ? activeExerciseStat.latest_max_weight
                      : activeExerciseStat.points[activeExerciseStat.points.length - 1].tonnage
                )}
              </span>
              {progressionDeltaPct !== null && (
                <span className="font-mono text-xs font-semibold text-secondary tabular-nums">
                  {progressionDeltaPct >= 0 ? '+' : ''}
                  {formatNumberFr(progressionDeltaPct, 1)}%
                </span>
              )}
            </div>
          )}
        </header>

        <select
          value={activeExerciseName}
          onChange={(e) => setSelectedExercise(e.target.value)}
          className="h-11 w-full rounded-xl border border-outline bg-surface-container-high px-3 font-body text-sm font-medium text-on-surface focus:border-primary focus:outline-none"
        >
          {(stats?.exercises || []).map((ex) => (
            <option key={ex.name} value={ex.name}>
              {ex.name} {ex.points.length > 0 ? `(${ex.points.length} séances)` : ''}
            </option>
          ))}
        </select>

        {/* Metric Switcher */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-outline bg-surface p-1">
          {[
            { id: 'est_1rm' as MetricKey, label: '1RM Epley' },
            { id: 'max_weight' as MetricKey, label: 'Charge max' },
            { id: 'tonnage' as MetricKey, label: 'Tonnage' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMetric(m.id)}
              className={`min-h-[36px] rounded-lg font-label text-xs font-semibold transition-colors duration-150 ${
                metric === m.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {activeExerciseStat && activeExerciseStat.points.length > 0 ? (
          <div className="h-52 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="c28OrangeArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F97316" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#F97316" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" stroke="#A1A1AA" fontSize={11} tickLine={false} axisLine={false} />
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
                  formatter={(value: number) => [
                    `${formatNumberFr(value, 1)} kg`,
                    metric === 'est_1rm' ? '1RM Epley' : metric === 'max_weight' ? 'Charge max' : 'Tonnage',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey={metric}
                  stroke="#F97316"
                  strokeWidth={2.5}
                  fill="url(#c28OrangeArea)"
                  dot={{ r: 3.5, fill: '#141417', stroke: '#F97316', strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: '#F97316', stroke: '#09090B', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-outline bg-surface py-10 text-center text-xs text-on-surface-variant">
            Terminez au moins une séance avec cet exercice pour afficher sa courbe de progression.
          </div>
        )}
      </article>

      {/* Weekly Muscle Volume Card (Last 7 Days) */}
      <article className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-4">
        <header className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="flex items-center gap-1.5 font-title text-base font-semibold text-on-surface">
              <BarChart3 className="h-4 w-4 text-primary" />
              Volume hebdomadaire par groupe musculaire
            </h2>
            <p className="font-body text-xs text-on-surface-variant">
              Séries validées sur les 7 derniers jours
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full border border-primary/40 bg-primary-container px-2.5 py-1 font-mono text-xs font-semibold text-on-primary-container tabular-nums">
            {totalWeeklySets} {totalWeeklySets > 1 ? 'séries' : 'série'}
          </span>
        </header>

        {totalWeeklySets > 0 ? (
          <div className="h-52 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyMuscleVolume} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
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
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: '#1C1C21' }}
                  contentStyle={{
                    backgroundColor: '#09090B',
                    borderColor: '#27272A',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.group || ''}
                  formatter={(value: number) => [`${value} ${value > 1 ? 'séries' : 'série'}`, 'Volume 7j']}
                />
                <Bar dataKey="sets" fill="#F97316" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-outline bg-surface py-8 text-center text-xs text-on-surface-variant">
            Aucune série terminée au cours des 7 derniers jours.
          </div>
        )}
      </article>

      {/* Completed Sessions History */}
      <section className="flex flex-col gap-2.5">
        <h2 className="font-label text-xs font-semibold tracking-wider text-on-surface-variant uppercase">
          Historique des séances ({completedSessions.length})
        </h2>

        {completedSessions.length === 0 ? (
          <div className="rounded-2xl border border-outline bg-surface-container p-6 text-center text-xs text-on-surface-variant">
            Aucune séance terminée pour le moment. Lancez une séance depuis l'onglet « Séances ».
          </div>
        ) : (
          completedSessions.map((session) => {
            const expanded = expandedSessionId === session.id;
            return (
              <article
                key={session.id}
                className="rounded-2xl border border-outline bg-surface-container p-4"
              >
                <button
                  type="button"
                  onClick={() => setExpandedSessionId(expanded ? null : session.id)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="truncate font-title text-sm font-semibold text-on-surface">
                      {session.workout_name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-xs text-on-surface-variant tabular-nums">
                      <span>{formatDateFr(session.started_at)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(session.duration_seconds)}
                      </span>
                      <span className="text-primary">{Math.round(session.total_tonnage)} kg</span>
                      <span className="text-secondary">
                        Repos {formatRestShort(session.avg_rest_seconds)}
                      </span>
                    </div>
                  </div>
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-on-surface-variant" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-on-surface-variant" />
                  )}
                </button>

                {expanded && (
                  <div className="mt-3 flex flex-col gap-1.5 border-t border-outline pt-3">
                    {session.sets.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl bg-surface-container-high px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-on-surface">{s.exercise_name}</span>
                          <span className="ml-1.5 font-mono text-on-surface-variant">#{s.set_number}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                          <span className="font-semibold text-on-surface">
                            {formatKg(s.weight)} × {s.reps}
                          </span>
                          {s.actual_rest_seconds != null && (
                            <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-secondary">
                              {formatRestShort(s.actual_rest_seconds)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(session.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-error/40 bg-error-container px-2.5 py-1.5 font-label text-xs font-semibold text-on-error-container"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Supprimer
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};
