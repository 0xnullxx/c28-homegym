import { db } from './db.js';
import { computeUserRank, type RankSummary } from './scoring.js';

export interface CoachInsight {
  id: string;
  category: 'progression' | 'fatigue' | 'balance' | 'consistency' | 'tip';
  severity: 'success' | 'info' | 'warning';
  title: string;
  description: string;
  action_label?: string;
}

export interface CoachInsightsResponse {
  summary: string;
  readiness_score: number;
  insights: CoachInsight[];
  quick_prompts: string[];
}

export interface CoachChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CoachChatResponse {
  reply: string;
  mode: 'gemini' | 'local-engine';
  suggestions: string[];
}

interface UserSnapshot {
  username: string;
  weekly_goal: number;
  body_weight: number | null;
  experience_level: string;
  equipment: Array<{ id: string; name: string; type: string; empty_weight: number }>;
  plates: Array<{ weight: number; quantity: number }>;
  totalPlateKg: number;
  minPlateWeight: number | null;
  workouts: Array<{
    id: number;
    name: string;
    subtitle: string;
    exercises: Array<{
      id: number;
      name: string;
      equipment_type: string;
      sets_count: number;
      rep_min: number;
      rep_max: number;
      target_rest_seconds: number;
      default_weight: number;
      last_weight: number | null;
      ready_to_progress: boolean;
    }>;
  }>;
  recentSessions: Array<{
    id: number;
    workout_name: string;
    started_at: string;
    finished_at: string;
    duration_seconds: number;
    avg_rest_seconds: number;
    total_tonnage: number;
    sets_count: number;
  }>;
  readyExercises: Array<{
    name: string;
    workout_name: string;
    last_weight: number;
    rep_max: number;
    sets_count: number;
    equipment_type: string;
  }>;
  restAnalysis: {
    sampleCount: number;
    avgActualRest: number;
    avgTargetRest: number;
    avgDriftSeconds: number;
    overRestRatio: number;
  };
  balance: {
    pushCount: number;
    pullCount: number;
    legsCount: number;
  };
  sessionsLast7Days: number;
  daysSinceLastSession: number | null;
  rank: RankSummary;
}

const PUSH_KEYWORDS = [
  'développé',
  'developpe',
  'couché',
  'couche',
  'incliné',
  'incline',
  'militaire',
  'pompe',
  'dips',
  'triceps',
  'barre au front',
  'élévation',
  'elevation',
  'bench',
  'press',
  'push',
  'pec',
];

const PULL_KEYWORDS = [
  'rowing',
  'tirage',
  'traction',
  'oiseau',
  'curl',
  'biceps',
  'pull',
  'row',
  'chin',
  'shrug',
  'dos',
];

const LEGS_KEYWORDS = [
  'squat',
  'fente',
  'soulevé',
  'souleve',
  'rdl',
  'roumain',
  'swing',
  'mollet',
  'jambe',
  'hip',
  'leg',
  'glute',
];

function formatFr(value: number, decimals = 1): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(decimals).replace('.', ',');
}

function classifyExercise(name: string): 'push' | 'pull' | 'legs' | 'other' {
  const lower = name.toLowerCase();
  if (LEGS_KEYWORDS.some((k) => lower.includes(k))) return 'legs';
  if (PULL_KEYWORDS.some((k) => lower.includes(k))) return 'pull';
  if (PUSH_KEYWORDS.some((k) => lower.includes(k))) return 'push';
  return 'other';
}

function gatherUserTrainingContext(userId: number): UserSnapshot {
  const user = db
    .prepare('SELECT username, weekly_goal, body_weight, experience_level FROM users WHERE id = ?')
    .get(userId) as
    | { username: string; weekly_goal: number; body_weight: number | null; experience_level: string }
    | undefined;

  const equipment = db
    .prepare('SELECT id, name, type, empty_weight FROM equipment WHERE user_id = ? ORDER BY row_id ASC')
    .all(userId) as Array<{ id: string; name: string; type: string; empty_weight: number }>;

  const plates = db
    .prepare('SELECT weight, quantity FROM plates WHERE user_id = ? ORDER BY weight DESC')
    .all(userId) as Array<{ weight: number; quantity: number }>;

  const totalPlateKg = plates.reduce((acc, p) => acc + p.weight * p.quantity, 0);
  const availablePlates = plates.filter((p) => p.quantity >= 2);
  const minPlateWeight =
    availablePlates.length > 0 ? Math.min(...availablePlates.map((p) => p.weight)) : null;

  const workoutsRaw = db
    .prepare('SELECT id, name, subtitle FROM workouts WHERE user_id = ? ORDER BY sort_order ASC, id ASC')
    .all(userId) as Array<{ id: number; name: string; subtitle: string }>;

  const exercisesRaw = db
    .prepare(
      `SELECT we.id, we.workout_id, we.name, we.equipment_type, we.sets_count, we.rep_min, we.rep_max,
              we.target_rest_seconds, we.default_weight
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = ?
       ORDER BY we.sort_order ASC, we.id ASC`
    )
    .all(userId) as Array<{
      id: number;
      workout_id: number;
      name: string;
      equipment_type: string;
      sets_count: number;
      rep_min: number;
      rep_max: number;
      target_rest_seconds: number;
      default_weight: number;
    }>;

  const recentSessionsRaw = db
    .prepare(
      `SELECT id, workout_name, started_at, finished_at, duration_seconds, avg_rest_seconds, total_tonnage
       FROM sessions
       WHERE user_id = ? AND finished_at IS NOT NULL
       ORDER BY started_at DESC
       LIMIT 10`
    )
    .all(userId) as Array<{
      id: number;
      workout_name: string;
      started_at: string;
      finished_at: string;
      duration_seconds: number;
      avg_rest_seconds: number;
      total_tonnage: number;
    }>;

  const recentSessionIds = recentSessionsRaw.map((s) => s.id);
  const recentSets =
    recentSessionIds.length > 0
      ? (db
          .prepare(
            `SELECT ss.session_id, ss.workout_exercise_id, ss.exercise_name, ss.equipment_type,
                    ss.weight, ss.reps, ss.target_rest_seconds, ss.actual_rest_seconds
             FROM session_sets ss
             JOIN sessions s ON s.id = ss.session_id
             WHERE s.user_id = ? AND s.finished_at IS NOT NULL
             ORDER BY s.started_at DESC, ss.set_number ASC`
          )
          .all(userId) as Array<{
            session_id: number;
            workout_exercise_id: number | null;
            exercise_name: string;
            equipment_type: string;
            weight: number;
            reps: number;
            target_rest_seconds: number;
            actual_rest_seconds: number | null;
          }>)
      : [];

  const recentSetCountMap = new Map<number, number>();
  const recentSessionIdSet = new Set(recentSessionIds);
  const setsByExKey = new Map<string, Array<{ session_id: number; weight: number; reps: number }>>();

  let restSampleCount = 0;
  let totalActualRest = 0;
  let totalTargetRest = 0;
  let overRestCount = 0;

  for (const s of recentSets) {
    if (recentSessionIdSet.has(s.session_id)) {
      recentSetCountMap.set(s.session_id, (recentSetCountMap.get(s.session_id) || 0) + 1);
      if (typeof s.actual_rest_seconds === 'number' && s.actual_rest_seconds > 0 && s.target_rest_seconds > 0) {
        restSampleCount += 1;
        totalActualRest += s.actual_rest_seconds;
        totalTargetRest += s.target_rest_seconds;
        if (s.actual_rest_seconds - s.target_rest_seconds > 25) {
          overRestCount += 1;
        }
      }
    }

    const keys = new Set<string>([`name:${s.exercise_name}`]);
    if (s.workout_exercise_id) keys.add(`id:${s.workout_exercise_id}`);
    for (const key of keys) {
      if (!setsByExKey.has(key)) setsByExKey.set(key, []);
      setsByExKey.get(key)!.push({ session_id: s.session_id, weight: s.weight, reps: s.reps });
    }
  }

  const readyExercises: UserSnapshot['readyExercises'] = [];
  let pushCount = 0;
  let pullCount = 0;
  let legsCount = 0;

  const workouts = workoutsRaw.map((w) => {
    const wExercises = exercisesRaw
      .filter((e) => e.workout_id === w.id)
      .map((ex) => {
        const cls = classifyExercise(ex.name);
        if (cls === 'push') pushCount += ex.sets_count;
        else if (cls === 'pull') pullCount += ex.sets_count;
        else if (cls === 'legs') legsCount += ex.sets_count;

        const history = setsByExKey.get(`id:${ex.id}`) || setsByExKey.get(`name:${ex.name}`) || [];
        let ready = false;
        let lastWeight: number | null = null;
        if (history.length > 0) {
          const lastSid = history[0].session_id;
          const lastSets = history.filter((h) => h.session_id === lastSid);
          lastWeight = lastSets[0]?.weight ?? null;
          if (lastSets.length >= Math.max(1, ex.sets_count) && lastSets.every((st) => st.reps >= ex.rep_max)) {
            ready = true;
            readyExercises.push({
              name: ex.name,
              workout_name: w.name,
              last_weight: lastWeight ?? ex.default_weight,
              rep_max: ex.rep_max,
              sets_count: ex.sets_count,
              equipment_type: ex.equipment_type,
            });
          }
        }
        return {
          ...ex,
          last_weight: lastWeight,
          ready_to_progress: ready,
        };
      });

    return {
      ...w,
      exercises: wExercises,
    };
  });

  // If no workouts defined yet, infer push/pull/legs from recent sets
  if (pushCount === 0 && pullCount === 0 && legsCount === 0 && recentSets.length > 0) {
    for (const s of recentSets) {
      if (!recentSessionIdSet.has(s.session_id)) continue;
      const cls = classifyExercise(s.exercise_name);
      if (cls === 'push') pushCount += 1;
      else if (cls === 'pull') pullCount += 1;
      else if (cls === 'legs') legsCount += 1;
    }
  }

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const sessionsLast7Days = recentSessionsRaw.filter(
    (s) => new Date(s.finished_at || s.started_at).getTime() >= sevenDaysAgo
  ).length;

  const daysSinceLastSession =
    recentSessionsRaw.length > 0
      ? Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(recentSessionsRaw[0].finished_at || recentSessionsRaw[0].started_at).getTime()) /
              (24 * 60 * 60 * 1000)
          )
        )
      : null;

  const avgActualRest = restSampleCount > 0 ? Math.round(totalActualRest / restSampleCount) : 0;
  const avgTargetRest = restSampleCount > 0 ? Math.round(totalTargetRest / restSampleCount) : 0;

  return {
    username: user?.username || 'Athlète',
    weekly_goal: user?.weekly_goal || 3,
    body_weight: user?.body_weight ?? null,
    experience_level: user?.experience_level || 'Intermédiaire',
    equipment,
    plates,
    totalPlateKg,
    minPlateWeight,
    workouts,
    recentSessions: recentSessionsRaw.map((s) => ({
      ...s,
      sets_count: recentSetCountMap.get(s.id) || 0,
    })),
    readyExercises,
    restAnalysis: {
      sampleCount: restSampleCount,
      avgActualRest,
      avgTargetRest,
      avgDriftSeconds: restSampleCount > 0 ? avgActualRest - avgTargetRest : 0,
      overRestRatio: restSampleCount > 0 ? overRestCount / restSampleCount : 0,
    },
    balance: {
      pushCount,
      pullCount,
      legsCount,
    },
    sessionsLast7Days,
    daysSinceLastSession,
    rank: computeUserRank(userId),
  };
}

export function buildCoachInsights(userId: number): CoachInsightsResponse {
  const ctx = gatherUserTrainingContext(userId);
  const insights: CoachInsight[] = [];

  // Readiness score calculation (0..100)
  let readiness = ctx.recentSessions.length === 0 ? 84 : 78;
  if (ctx.daysSinceLastSession !== null) {
    if (ctx.daysSinceLastSession === 0) readiness -= 10;
    else if (ctx.daysSinceLastSession >= 1 && ctx.daysSinceLastSession <= 2) readiness += 9;
    else if (ctx.daysSinceLastSession >= 3 && ctx.daysSinceLastSession <= 5) readiness += 4;
    else if (ctx.daysSinceLastSession > 7) readiness -= 6;
  }
  if (ctx.restAnalysis.sampleCount >= 4) {
    if (ctx.restAnalysis.avgDriftSeconds > 25) readiness -= 14;
    else if (ctx.restAnalysis.avgDriftSeconds > 12) readiness -= 6;
    else if (Math.abs(ctx.restAnalysis.avgDriftSeconds) <= 12) readiness += 6;
  }
  if (ctx.sessionsLast7Days >= ctx.weekly_goal) {
    readiness += 5;
  }
  readiness = Math.max(25, Math.min(98, Math.round(readiness)));

  // 1. Progression insight
  if (ctx.readyExercises.length > 0) {
    const names = ctx.readyExercises
      .slice(0, 3)
      .map((e) => `${e.name} (${formatFr(e.last_weight)} kg)`)
      .join(', ');
    const increment = ctx.minPlateWeight ? ctx.minPlateWeight * 2 : 2;
    insights.push({
      id: 'double-progression-ready',
      category: 'progression',
      severity: 'success',
      title: `${ctx.readyExercises.length} exercice${ctx.readyExercises.length > 1 ? 's prêts' : ' prêt'} à progresser`,
      description: `Double progression validée sur ${names}. Passe au palier supérieur (+${formatFr(increment)} kg) dès ta prochaine séance.`,
      action_label: 'Augmenter la charge',
    });
  } else if (ctx.workouts.length > 0) {
    insights.push({
      id: 'double-progression-build',
      category: 'progression',
      severity: 'info',
      title: 'Construis ta double progression',
      description:
        'Valide le haut de ta fourchette de répétitions sur toutes tes séries avant de charger davantage pour sécuriser tes gains.',
      action_label: 'Voir mes séances',
    });
  }

  // 2. Rest time & fatigue insight
  if (ctx.restAnalysis.sampleCount >= 3) {
    const drift = ctx.restAnalysis.avgDriftSeconds;
    if (drift > 20) {
      insights.push({
        id: 'rest-drift-warning',
        category: 'fatigue',
        severity: 'warning',
        title: `Temps de repos en dérive (+${drift} s)`,
        description: `Ton repos réel moyen (${ctx.restAnalysis.avgActualRest} s) dépasse la cible (${ctx.restAnalysis.avgTargetRest} s). Signe possible de fatigue nerveuse : envisage +15 s de repos cible ou une semaine d'allègement.`,
        action_label: 'Surveiller la récup',
      });
    } else if (drift < -20) {
      insights.push({
        id: 'rest-short-info',
        category: 'fatigue',
        severity: 'info',
        title: `Repos courts (${ctx.restAnalysis.avgActualRest} s vs ${ctx.restAnalysis.avgTargetRest} s)`,
        description:
          'Tu reprends plus vite que prévu. Si tes performances plafonnent sur les dernières séries, prends le repos complet pour maximiser le recrutement musculaire.',
      });
    } else {
      insights.push({
        id: 'rest-discipline-ok',
        category: 'fatigue',
        severity: 'success',
        title: 'Discipline de repos maîtrisée',
        description: `Repos réel moyen de ${ctx.restAnalysis.avgActualRest} s pour une cible de ${ctx.restAnalysis.avgTargetRest} s. Excellente gestion de la densité de séance.`,
      });
    }
  }

  // 3. Push / Pull balance insight
  if (ctx.balance.pushCount > 0 || ctx.balance.pullCount > 0) {
    const push = ctx.balance.pushCount;
    const pull = ctx.balance.pullCount;
    if (push > 0 && pull === 0) {
      insights.push({
        id: 'balance-missing-pull',
        category: 'balance',
        severity: 'warning',
        title: 'Aucun mouvement de tirage détecté',
        description: `Ton programme compte ${push} séries de poussée sans tirage équilibrant. Ajoute du rowing barre ou haltères pour protéger tes épaules.`,
        action_label: 'Équilibrer le programme',
      });
    } else if (push > pull * 1.5 && push - pull >= 3) {
      insights.push({
        id: 'balance-push-dominant',
        category: 'balance',
        severity: 'warning',
        title: 'Volume orienté poussée',
        description: `Ratio actuel : ${push} séries poussée vs ${pull} séries tirage. Ajoute 2 à 3 séries de rowing ou d'oiseau pour une posture solide.`,
      });
    } else if (pull > push * 1.5 && pull - push >= 3) {
      insights.push({
        id: 'balance-pull-dominant',
        category: 'balance',
        severity: 'info',
        title: 'Volume orienté tirage',
        description: `Ratio actuel : ${pull} séries tirage vs ${push} séries poussée. Excellent pour la posture ; tu peux ajouter un peu de développé si tu vises la force pectorale.`,
      });
    } else if (push >= 3 && pull >= 3) {
      insights.push({
        id: 'balance-good',
        category: 'balance',
        severity: 'success',
        title: 'Équilibre poussée / tirage solide',
        description: `Volume équilibré (${push} séries poussée / ${pull} séries tirage${ctx.balance.legsCount > 0 ? ` / ${ctx.balance.legsCount} jambes` : ''}). Bon ratio pour progresser durablement.`,
      });
    }
  }

  // 4. Weekly consistency & rank insight
  if (ctx.sessionsLast7Days >= ctx.weekly_goal) {
    insights.push({
      id: 'weekly-goal-hit',
      category: 'consistency',
      severity: 'success',
      title: `Objectif hebdo atteint (${ctx.sessionsLast7Days}/${ctx.weekly_goal})`,
      description: `Bravo ${ctx.username} ! Ta régularité nourrit ton rang ${ctx.rank.tier_label} (${ctx.rank.total_score} pts${ctx.rank.metrics.weekly_streak > 0 ? `, série de ${ctx.rank.metrics.weekly_streak} sem.` : ''}).`,
    });
  } else {
    const remaining = Math.max(1, ctx.weekly_goal - ctx.sessionsLast7Days);
    insights.push({
      id: 'weekly-goal-pending',
      category: 'consistency',
      severity: ctx.daysSinceLastSession !== null && ctx.daysSinceLastSession >= 5 ? 'warning' : 'info',
      title: `${remaining} séance${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''} cette semaine`,
      description: `Tu es à ${ctx.sessionsLast7Days}/${ctx.weekly_goal} séances sur les 7 derniers jours. Compléter ton objectif hebdo rapporte un bonus régularité (+80 pts par semaine de série).`,
      action_label: 'Lancer une séance',
    });
  }

  // 5. Equipment / Rank tip
  if (ctx.equipment.length === 0 || ctx.plates.length === 0) {
    insights.push({
      id: 'setup-homegym-tip',
      category: 'tip',
      severity: 'info',
      title: 'Configure ton inventaire HomeGym',
      description:
        'Renseigne tes barres, haltères et disques dans Mon Matériel pour activer les calculs précis de charge et les recommandations de paliers.',
      action_label: 'Configurer le matériel',
    });
  } else if (ctx.rank.next_tier_label && ctx.rank.next_tier_min_score !== null) {
    const ptsNeeded = Math.max(1, ctx.rank.next_tier_min_score - ctx.rank.total_score);
    insights.push({
      id: 'next-rank-tip',
      category: 'tip',
      severity: 'info',
      title: `Cap sur le rang ${ctx.rank.next_tier_label} (-${ptsNeeded} pts)`,
      description: `Avec ${formatFr(ctx.totalPlateKg, 0)} kg de disques disponibles${ctx.minPlateWeight ? ` (micro-palier de ${formatFr(ctx.minPlateWeight * 2)} kg)` : ''}, chaque séance validée et chaque PR te rapprochent du palier suivant.`,
    });
  }

  const summary =
    ctx.recentSessions.length === 0
      ? `Bienvenue ${ctx.username} ! Tu es actuellement rang ${ctx.rank.tier_label} (${ctx.rank.total_score} pts). Lance ta première séance pour débloquer ton suivi de fatigue, tes courbes 1RM et ta double progression.`
      : `${ctx.username}, tu es rang ${ctx.rank.tier_label} (${ctx.rank.total_score} pts) avec ${ctx.sessionsLast7Days}/${ctx.weekly_goal} séance(s) cette semaine${ctx.readyExercises.length > 0 ? ` et ${ctx.readyExercises.length} exercice(s) prêts à monter en charge` : ''}. Indice de préparation estimé à ${readiness}/100.`;

  return {
    summary,
    readiness_score: readiness,
    insights: insights.slice(0, 6),
    quick_prompts: [
      'Analyse ma dernière séance en détail',
      'Comment passer au rang supérieur rapidement ?',
      'Mes temps de repos montrent-ils de la fatigue ?',
      'Comment optimiser mes charges avec mon matériel ?',
    ],
  };
}

function buildContextPrompt(ctx: UserSnapshot): string {
  const eqList =
    ctx.equipment.length > 0
      ? ctx.equipment.map((e) => `${e.name} (${formatFr(e.empty_weight)} kg à vide)`).join(', ')
      : 'Aucun agrès renseigné';
  const plateList =
    ctx.plates.length > 0
      ? ctx.plates.map((p) => `${p.quantity}x${formatFr(p.weight)} kg`).join(', ')
      : 'Aucun disque renseigné';
  const recentList =
    ctx.recentSessions.length > 0
      ? ctx.recentSessions
          .slice(0, 5)
          .map(
            (s) =>
              `- ${s.started_at.slice(0, 10)} : ${s.workout_name} | ${s.sets_count} séries | tonnage ${formatFr(s.total_tonnage, 0)} kg | repos moy ${Math.round(s.avg_rest_seconds)} s | durée ${Math.round(s.duration_seconds / 60)} min`
          )
          .join('\n')
      : 'Aucune séance terminée.';
  const readyList =
    ctx.readyExercises.length > 0
      ? ctx.readyExercises.map((e) => `${e.name} (${formatFr(e.last_weight)} kg, ${e.sets_count}x${e.rep_max})`).join(', ')
      : 'Aucun actuellement';

  return [
    `Profil athlète : ${ctx.username}, niveau ${ctx.experience_level}, objectif ${ctx.weekly_goal} séances/semaine, poids de corps ${ctx.body_weight ? `${formatFr(ctx.body_weight)} kg` : 'non renseigné (75 kg par défaut)'}.`,
    `Rang actuel : ${ctx.rank.tier_label} (${ctx.rank.total_score} pts) — Force ${ctx.rank.pillars.force} pts (meilleur 1RM relatif ${formatFr(ctx.rank.metrics.best_relative_1rm, 2)}x), Régularité ${ctx.rank.pillars.consistency} pts (${ctx.rank.metrics.completed_sessions} séances, série ${ctx.rank.metrics.weekly_streak} sem.), Progression ${ctx.rank.pillars.progression} pts.`,
    ctx.rank.next_tier_label && ctx.rank.next_tier_min_score !== null
      ? `Prochain rang : ${ctx.rank.next_tier_label} à ${ctx.rank.next_tier_min_score} pts (manque ${Math.max(0, ctx.rank.next_tier_min_score - ctx.rank.total_score)} pts).`
      : 'Rang maximum atteint (Maître).',
    `Matériel : ${eqList}. Disques : ${plateList} (total ${formatFr(ctx.totalPlateKg, 0)} kg).`,
    `Programmes configurés : ${ctx.workouts.length} séance(s). Équilibre volume : ${ctx.balance.pushCount} séries poussée, ${ctx.balance.pullCount} séries tirage, ${ctx.balance.legsCount} séries jambes.`,
    `Double progression prête : ${readyList}.`,
    `Repos récents : moyenne réelle ${ctx.restAnalysis.avgActualRest} s vs cible ${ctx.restAnalysis.avgTargetRest} s (écart ${ctx.restAnalysis.avgDriftSeconds >= 0 ? '+' : ''}${ctx.restAnalysis.avgDriftSeconds} s).`,
    `Séances des 7 derniers jours : ${ctx.sessionsLast7Days}/${ctx.weekly_goal}.`,
    `Dernières séances :\n${recentList}`,
  ].join('\n');
}

function buildLocalCoachReply(ctx: UserSnapshot, message: string): { reply: string; suggestions: string[] } {
  const q = message.toLowerCase();

  // 1. Last session analysis
  if (q.includes('dernière séance') || q.includes('derniere seance') || q.includes('tonnage') || q.includes('historique')) {
    if (ctx.recentSessions.length === 0) {
      return {
        reply: `Tu n'as pas encore terminé de séance enregistrée, ${ctx.username}. Dès que tu valides ta première séance dans l'onglet Séance, je pourrai analyser ton tonnage, tes temps de repos réels et tes exercices prêts à monter en charge.`,
        suggestions: [
          'Comment optimiser mes charges avec mon matériel ?',
          'Comment passer au rang supérieur rapidement ?',
          'Quel équilibre poussée / tirage viser ?',
        ],
      };
    }
    const last = ctx.recentSessions[0];
    const prev = ctx.recentSessions[1];
    const durationMin = Math.max(1, Math.round(last.duration_seconds / 60));
    const tonnageCompare = prev
      ? last.total_tonnage >= prev.total_tonnage
        ? `C'est +${formatFr(last.total_tonnage - prev.total_tonnage, 0)} kg par rapport à la séance précédente (${prev.workout_name}).`
        : `Le tonnage est inférieur de ${formatFr(prev.total_tonnage - last.total_tonnage, 0)} kg par rapport à ${prev.workout_name} (normal si ce n'est pas le même groupe musculaire).`
      : 'Belle base de référence pour suivre ta progression sur les prochaines semaines.';

    const readyNote =
      ctx.readyExercises.length > 0
        ? ` Bonne nouvelle : ${ctx.readyExercises.slice(0, 2).map((e) => e.name).join(' et ')} sont prêts à passer au palier supérieur.`
        : ' Continue à viser le haut de ta fourchette de reps sur chaque série pour déclencher la double progression.';

    return {
      reply: `Ta dernière séance (${last.workout_name}, le ${last.started_at.slice(0, 10)}) a duré ${durationMin} min avec ${last.sets_count} séries validées pour un tonnage total de ${formatFr(last.total_tonnage, 0)} kg et un repos moyen de ${Math.round(last.avg_rest_seconds)} s.\n\n${tonnageCompare}${readyNote}`,
      suggestions: [
        'Mes temps de repos montrent-ils de la fatigue ?',
        'Comment passer au rang supérieur rapidement ?',
        'Comment optimiser mes charges avec mon matériel ?',
      ],
    };
  }

  // 2. Rank & score progression
  if (q.includes('rang') || q.includes('score') || q.includes('classement') || q.includes('point') || q.includes('niveau')) {
    const r = ctx.rank;
    const nextPart =
      r.next_tier_label && r.next_tier_min_score !== null
        ? `Il te manque ${Math.max(1, r.next_tier_min_score - r.total_score)} pts pour atteindre le rang ${r.next_tier_label} (${r.next_tier_min_score} pts).`
        : 'Tu as atteint le sommet du classement avec le rang Maître !';

    const fastestLevers = [
      `• Régularité (${r.pillars.consistency} pts) : +25 pts par séance terminée et +80 pts par semaine de série consécutive en validant ton objectif (${ctx.sessionsLast7Days}/${ctx.weekly_goal} cette semaine).`,
      `• Progression (${r.pillars.progression} pts) : +60 pts par exercice prêt en double progression (${r.metrics.ready_progressions} actuellement) et +45 pts à chaque nouveau record 1RM battu.`,
      `• Force relative (${r.pillars.force} pts) : basé sur ton meilleur 1RM estimé rapporté au poids de corps (${formatFr(r.metrics.best_relative_1rm, 2)}x BW).`,
    ].join('\n');

    return {
      reply: `Tu es actuellement rang ${r.tier_label} avec ${r.total_score} pts. ${nextPart}\n\nTes 3 leviers les plus rapides :\n${fastestLevers}`,
      suggestions: [
        'Analyse ma dernière séance en détail',
        'Comment optimiser mes charges avec mon matériel ?',
        'Mes temps de repos montrent-ils de la fatigue ?',
      ],
    };
  }

  // 3. Rest, fatigue & deload
  if (q.includes('repos') || q.includes('fatigue') || q.includes('deload') || q.includes('récup') || q.includes('recup')) {
    if (ctx.restAnalysis.sampleCount < 3) {
      return {
        reply: `Je n'ai pas encore assez de séries chronométrées (${ctx.restAnalysis.sampleCount} échantillon(s)) pour mesurer une dérive de fatigue fiable. Utilise le chrono de repos intégré en séance : dès qu'il y a un écart moyen supérieur à +20 s par rapport à ta cible, c'est un signal clair de fatigue accumulée.`,
        suggestions: [
          'Analyse ma dernière séance en détail',
          'Comment passer au rang supérieur rapidement ?',
          'Comment optimiser mes charges avec mon matériel ?',
        ],
      };
    }
    const { avgActualRest, avgTargetRest, avgDriftSeconds, overRestRatio } = ctx.restAnalysis;
    const verdict =
      avgDriftSeconds > 20
        ? `Oui, il y a un signal de fatigue : tu dépasses tes repos cibles de +${avgDriftSeconds} s en moyenne (${Math.round(overRestRatio * 100)} % des séries dépassent de plus de 25 s). Planifie 2 à 3 jours de récupération ou une semaine de deload à 70 % du volume.`
        : avgDriftSeconds < -15
          ? `Pas de fatigue détectée sur le chrono : tu prends même ${Math.abs(avgDriftSeconds)} s de moins que prévu. Assure-toi juste de garder assez de jus sur les mouvements polyarticulaires lourds.`
          : `Tes repos sont très propres (${avgActualRest} s réel vs ${avgTargetRest} s cible, écart ${avgDriftSeconds >= 0 ? '+' : ''}${avgDriftSeconds} s). Aucun signe d'overreaching nerveux pour le moment.`;

    return {
      reply: `Analyse de tes temps de repos (${ctx.restAnalysis.sampleCount} séries récentes) :\n${verdict}`,
      suggestions: [
        'Analyse ma dernière séance en détail',
        'Comment optimiser mes charges avec mon matériel ?',
        'Comment passer au rang supérieur rapidement ?',
      ],
    };
  }

  // 4. Equipment, plates & load optimization
  if (
    q.includes('matériel') ||
    q.includes('materiel') ||
    q.includes('charge') ||
    q.includes('disque') ||
    q.includes('poids') ||
    q.includes('barre') ||
    q.includes('haltère') ||
    q.includes('haltere') ||
    q.includes('kettlebell')
  ) {
    if (ctx.equipment.length === 0 && ctx.plates.length === 0) {
      return {
        reply: `Ton inventaire matériel est encore vide. Ajoute tes barres, haltères et disques dans l'onglet Matériel : je pourrai alors te proposer des paliers exacts (ex. +1 kg ou +2 kg) adaptés à tes disques disponibles.`,
        suggestions: [
          'Comment structurer un programme équilibré ?',
          'Comment passer au rang supérieur rapidement ?',
          'Analyse ma dernière séance en détail',
        ],
      };
    }
    const microStep = ctx.minPlateWeight ? formatFr(ctx.minPlateWeight * 2) : '2';
    const readyHint =
      ctx.readyExercises.length > 0
        ? `Priorité immédiate : monte de +${microStep} kg sur ${ctx.readyExercises.slice(0, 3).map((e) => e.name).join(', ')}.`
        : `Utilise des micro-incréments de +${microStep} kg dès que tu valides toutes tes séries au rep_max.`;

    return {
      reply: `Avec tes ${ctx.equipment.length} agrès et ${formatFr(ctx.totalPlateKg, 0)} kg de disques (plus petit palier symétrique : ${microStep} kg), tu as de quoi appliquer une surcharge progressive très fine.\n\n${readyHint}\nAstuce HomeGym : sur les exercices d'isolation (élévations latérales, oiseau, curl), privilégie +1 à +2 répétitions avant d'ajouter de la charge si le saut de poids dépasse 10 %.`,
      suggestions: [
        'Analyse ma dernière séance en détail',
        'Mes temps de repos montrent-ils de la fatigue ?',
        'Comment passer au rang supérieur rapidement ?',
      ],
    };
  }

  // 5. Default / general program & balance advice
  const balanceLine =
    ctx.balance.pushCount > 0 || ctx.balance.pullCount > 0
      ? `Équilibre actuel de ton programme : ${ctx.balance.pushCount} séries poussée, ${ctx.balance.pullCount} séries tirage, ${ctx.balance.legsCount} séries jambes.`
      : 'Pense à structurer au moins 2 à 3 séances équilibrées entre poussée, tirage et bas du corps.';

  return {
    reply: `Voici ton point coach, ${ctx.username} :\n• Rang ${ctx.rank.tier_label} (${ctx.rank.total_score} pts) — ${ctx.sessionsLast7Days}/${ctx.weekly_goal} séance(s) sur les 7 derniers jours.\n• ${balanceLine}\n• ${ctx.readyExercises.length > 0 ? `${ctx.readyExercises.length} exercice(s) prêts à monter en charge (${ctx.readyExercises.slice(0, 2).map((e) => e.name).join(', ')}).` : 'Concentre-toi sur la validation du rep_max sur tes exercices principaux pour déclencher la double progression.'}\n\nPose-moi une question précise sur ta dernière séance, ta fatigue, ton matériel ou ton classement pour un plan détaillé.`,
    suggestions: [
      'Analyse ma dernière séance en détail',
      'Comment passer au rang supérieur rapidement ?',
      'Mes temps de repos montrent-ils de la fatigue ?',
    ],
  };
}

export async function answerCoachQuestion(
  userId: number,
  message: string,
  history?: CoachChatMessage[]
): Promise<CoachChatResponse> {
  const cleanMessage = (message || '').trim();
  const ctx = gatherUserTrainingContext(userId);
  const localFallback = buildLocalCoachReply(ctx, cleanMessage);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      reply: localFallback.reply,
      mode: 'local-engine',
      suggestions: localFallback.suggestions,
    };
  }

  const contextBlock = buildContextPrompt(ctx);
  const recentHistory = (history || [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Athlète' : 'Coach'} : ${m.content}`)
    .join('\n');

  const systemPrompt = [
    'Tu es le Coach IA de "Mon HomeGym", un coach de musculation francophone précis, pragmatique et bienveillant.',
    'Réponds toujours en français, de manière concise (4 à 8 lignes max, listes courtes si utile), en t’appuyant strictement sur les vraies données de l’athlète ci-dessous.',
    'Utilise la virgule décimale française (ex: 7,8 kg) et ne mentionne jamais de données inventées.',
    '',
    '=== DONNÉES RÉELLES DE L’ATHLÈTE ===',
    contextBlock,
  ].join('\n');

  const userPrompt = recentHistory
    ? `Historique récent :\n${recentHistory}\n\nQuestion actuelle de l'athlète : ${cleanMessage}`
    : cleanMessage;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.5,
          maxOutputTokens: 450,
        },
      }),
    });

    if (!response.ok) {
      return {
        reply: localFallback.reply,
        mode: 'local-engine',
        suggestions: localFallback.suggestions,
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const replyText = payload.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!replyText) {
      return {
        reply: localFallback.reply,
        mode: 'local-engine',
        suggestions: localFallback.suggestions,
      };
    }

    return {
      reply: replyText,
      mode: 'gemini',
      suggestions: localFallback.suggestions,
    };
  } catch {
    return {
      reply: localFallback.reply,
      mode: 'local-engine',
      suggestions: localFallback.suggestions,
    };
  } finally {
    clearTimeout(timeout);
  }
}
