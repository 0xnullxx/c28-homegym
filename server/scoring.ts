import { db } from './db.js';

export type RankTierId = 'bronze' | 'argent' | 'or' | 'platine' | 'diamant' | 'maitre';

export interface RankSummary {
  tier_id: RankTierId;
  tier_label: string;
  tier_color: string;
  total_score: number;
  next_tier_label: string | null;
  next_tier_min_score: number | null;
  progress_pct: number;
  pillars: {
    force: number;
    consistency: number;
    progression: number;
  };
  metrics: {
    best_relative_1rm: number;
    weekly_streak: number;
    completed_sessions: number;
    ready_progressions: number;
  };
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  username: string;
  avatar_color: string;
  experience_level: string;
  tier_id: RankTierId;
  tier_label: string;
  tier_color: string;
  total_score: number;
  weekly_sessions: number;
  total_sessions: number;
  is_me: boolean;
}

interface TierDefinition {
  id: RankTierId;
  label: string;
  minScore: number;
  color: string;
}

export const RANK_TIERS: TierDefinition[] = [
  { id: 'bronze', label: 'Bronze', minScore: 0, color: '#CD7F32' },
  { id: 'argent', label: 'Argent', minScore: 250, color: '#94A3B8' },
  { id: 'or', label: 'Or', minScore: 600, color: '#F59E0B' },
  { id: 'platine', label: 'Platine', minScore: 1100, color: '#38BDF8' },
  { id: 'diamant', label: 'Diamant', minScore: 1800, color: '#A855F7' },
  { id: 'maitre', label: 'Maître', minScore: 2600, color: '#F97316' },
];

function getIsoWeekMondayKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

function shiftWeekKey(mondayKey: string, deltaWeeks: number): string {
  const d = new Date(`${mondayKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaWeeks * 7);
  return d.toISOString().slice(0, 10);
}

function computeWeeklyStreak(finishedDates: string[], weeklyGoal: number): number {
  if (finishedDates.length === 0) return 0;
  const goal = Math.max(1, weeklyGoal || 3);
  const countByWeek = new Map<string, number>();

  for (const iso of finishedDates) {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) continue;
    const key = getIsoWeekMondayKey(dt);
    countByWeek.set(key, (countByWeek.get(key) || 0) + 1);
  }

  const currentWeekKey = getIsoWeekMondayKey(new Date());
  let cursor = currentWeekKey;

  // If the current week hasn't reached the weekly goal yet, evaluate the active streak starting from last week
  if ((countByWeek.get(cursor) || 0) < goal) {
    cursor = shiftWeekKey(cursor, -1);
  }

  let streak = 0;
  while ((countByWeek.get(cursor) || 0) >= goal) {
    streak += 1;
    cursor = shiftWeekKey(cursor, -1);
    if (streak > 260) break;
  }

  return streak;
}

function resolveTier(totalScore: number): {
  tier: TierDefinition;
  nextTier: TierDefinition | null;
  progressPct: number;
} {
  let tierIndex = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (totalScore >= RANK_TIERS[i].minScore) {
      tierIndex = i;
    }
  }
  const tier = RANK_TIERS[tierIndex];
  const nextTier = tierIndex < RANK_TIERS.length - 1 ? RANK_TIERS[tierIndex + 1] : null;

  if (!nextTier) {
    return { tier, nextTier: null, progressPct: 100 };
  }

  const span = Math.max(1, nextTier.minScore - tier.minScore);
  const pct = Math.max(0, Math.min(100, Math.round(((totalScore - tier.minScore) / span) * 100)));
  return { tier, nextTier, progressPct: pct };
}

export function computeUserRank(userId: number): RankSummary {
  const user = db
    .prepare('SELECT id, weekly_goal, body_weight FROM users WHERE id = ?')
    .get(userId) as { id: number; weekly_goal: number; body_weight: number | null } | undefined;

  const bodyWeight = user?.body_weight && user.body_weight > 0 ? user.body_weight : 75;
  const weeklyGoal = user?.weekly_goal && user.weekly_goal > 0 ? user.weekly_goal : 3;

  const completedSessions = db
    .prepare(
      `SELECT id, started_at, finished_at
       FROM sessions
       WHERE user_id = ? AND finished_at IS NOT NULL
       ORDER BY started_at ASC`
    )
    .all(userId) as Array<{ id: number; started_at: string; finished_at: string }>;

  const allSets = db
    .prepare(
      `SELECT ss.session_id, ss.workout_exercise_id, ss.exercise_name, ss.equipment_type, ss.weight, ss.reps, s.started_at
       FROM session_sets ss
       JOIN sessions s ON s.id = ss.session_id
       WHERE s.user_id = ? AND s.finished_at IS NOT NULL
       ORDER BY s.started_at ASC, ss.set_number ASC`
    )
    .all(userId) as Array<{
      session_id: number;
      workout_exercise_id: number | null;
      exercise_name: string;
      equipment_type: string;
      weight: number;
      reps: number;
      started_at: string;
    }>;

  const workoutExercises = db
    .prepare(
      `SELECT we.id, we.name, we.sets_count, we.rep_max
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = ?`
    )
    .all(userId) as Array<{
      id: number;
      name: string;
      sets_count: number;
      rep_max: number;
    }>;

  // 1. Force pillar: best relative Epley 1RM
  let maxEpley1RM = 0;
  const exerciseSessionBest1RM = new Map<string, Map<number, number>>();
  const setsByExKeyDesc = new Map<string, Array<{ session_id: number; reps: number }>>();

  for (const s of allSets) {
    const effectiveWeight = s.equipment_type === 'dumbbell_2' ? s.weight * 2 : s.weight;
    const est1RM = s.reps <= 1 ? effectiveWeight : effectiveWeight * (1 + s.reps / 30);
    if (est1RM > maxEpley1RM) {
      maxEpley1RM = est1RM;
    }

    if (!exerciseSessionBest1RM.has(s.exercise_name)) {
      exerciseSessionBest1RM.set(s.exercise_name, new Map<number, number>());
    }
    const perSession = exerciseSessionBest1RM.get(s.exercise_name)!;
    const prevBest = perSession.get(s.session_id) ?? 0;
    if (est1RM > prevBest) {
      perSession.set(s.session_id, est1RM);
    }
  }

  // Group sets by exercise key in descending session order for double-progression readiness
  for (let i = allSets.length - 1; i >= 0; i--) {
    const s = allSets[i];
    const keys = new Set<string>([`name:${s.exercise_name}`]);
    if (s.workout_exercise_id) keys.add(`id:${s.workout_exercise_id}`);
    for (const key of keys) {
      if (!setsByExKeyDesc.has(key)) setsByExKeyDesc.set(key, []);
      setsByExKeyDesc.get(key)!.push({ session_id: s.session_id, reps: s.reps });
    }
  }

  let readyProgressions = 0;
  for (const ex of workoutExercises) {
    const history = setsByExKeyDesc.get(`id:${ex.id}`) || setsByExKeyDesc.get(`name:${ex.name}`) || [];
    if (history.length === 0) continue;
    const latestSessionId = history[0].session_id;
    const latestSets = history.filter((h) => h.session_id === latestSessionId);
    const setsCount = Math.max(1, ex.sets_count || 1);
    const repMax = Math.max(1, ex.rep_max || 1);
    if (latestSets.length >= setsCount && latestSets.every((st) => st.reps >= repMax)) {
      readyProgressions += 1;
    }
  }

  // Count distinct PR improvements across sessions
  let prImprovements = 0;
  for (const perSession of exerciseSessionBest1RM.values()) {
    let runningBest: number | null = null;
    for (const session1RM of perSession.values()) {
      if (runningBest === null) {
        runningBest = session1RM;
      } else if (session1RM > runningBest + 0.05) {
        prImprovements += 1;
        runningBest = session1RM;
      }
    }
  }

  const bestRelative1RM = maxEpley1RM > 0 ? Math.round((maxEpley1RM / bodyWeight) * 100) / 100 : 0;
  const forceScore = Math.round(Math.min(1400, bestRelative1RM * 350));

  // 2. Consistency pillar: completed sessions * 25 + weekly streak * 80
  const weeklyStreak = computeWeeklyStreak(
    completedSessions.map((s) => s.finished_at || s.started_at),
    weeklyGoal
  );
  const consistencyScore = Math.round(completedSessions.length * 25 + weeklyStreak * 80);

  // 3. Progression pillar: ready double progressions * 60 + distinct PR improvements * 45
  const progressionScore = Math.round(readyProgressions * 60 + prImprovements * 45);

  const totalScore = Math.round(forceScore + consistencyScore + progressionScore);
  const { tier, nextTier, progressPct } = resolveTier(totalScore);

  return {
    tier_id: tier.id,
    tier_label: tier.label,
    tier_color: tier.color,
    total_score: totalScore,
    next_tier_label: nextTier ? nextTier.label : null,
    next_tier_min_score: nextTier ? nextTier.minScore : null,
    progress_pct: progressPct,
    pillars: {
      force: forceScore,
      consistency: consistencyScore,
      progression: progressionScore,
    },
    metrics: {
      best_relative_1rm: bestRelative1RM,
      weekly_streak: weeklyStreak,
      completed_sessions: completedSessions.length,
      ready_progressions: readyProgressions,
    },
  };
}

export function computeLeaderboard(currentUserId: number): LeaderboardEntry[] {
  const users = db
    .prepare(
      `SELECT id, username, avatar_color, experience_level
       FROM users
       WHERE leaderboard_opt_in = 1 AND is_suspended = 0 AND leaderboard_banned = 0`
    )
    .all( ) as Array<{
      id: number;
      username: string;
      avatar_color: string;
      experience_level: string;
    }>;

  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const weeklyRows = db
    .prepare(
      `SELECT user_id, COUNT(*) as cnt
       FROM sessions
       WHERE finished_at IS NOT NULL AND finished_at >= ?
       GROUP BY user_id`
    )
    .all(sevenDaysAgoIso) as Array<{ user_id: number; cnt: number }>;

  const weeklyCountMap = new Map<number, number>();
  for (const row of weeklyRows) {
    weeklyCountMap.set(row.user_id, row.cnt);
  }

  const entries = users.map((u) => {
    const rankSummary = computeUserRank(u.id);
    return {
      rank: 0,
      user_id: u.id,
      username: u.username,
      avatar_color: u.avatar_color,
      experience_level: u.experience_level,
      tier_id: rankSummary.tier_id,
      tier_label: rankSummary.tier_label,
      tier_color: rankSummary.tier_color,
      total_score: rankSummary.total_score,
      weekly_sessions: weeklyCountMap.get(u.id) || 0,
      total_sessions: rankSummary.metrics.completed_sessions,
      is_me: u.id === currentUserId,
    };
  });

  entries.sort((a, b) => {
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    if (b.total_sessions !== a.total_sessions) return b.total_sessions - a.total_sessions;
    if (b.weekly_sessions !== a.weekly_sessions) return b.weekly_sessions - a.weekly_sessions;
    return a.username.localeCompare(b.username, 'fr');
  });

  return entries.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}
