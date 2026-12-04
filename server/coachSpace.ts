import { Router } from 'express';
import { db } from './db.js';
import {
  generateCoachCode,
  getSafeUserById,
  requireRole,
  type AuthedRequest,
} from './auth.js';
import { computeUserRank } from './scoring.js';

export const coachSpaceRouter = Router();

coachSpaceRouter.use(requireRole('coach', 'admin'));

interface TemplateExerciseInput {
  name?: string;
  equipment_type?: string;
  sets_count?: number;
  rep_min?: number;
  rep_max?: number;
  rep_unit?: string;
  target_rest_seconds?: number;
  default_weight?: number;
  coach_note?: string;
  muscle_group?: string;
}

interface NormalizedTemplateExercise {
  name: string;
  equipment_type: string;
  sets_count: number;
  rep_min: number;
  rep_max: number;
  rep_unit: string;
  target_rest_seconds: number;
  default_weight: number;
  coach_note: string;
  muscle_group: string;
}

const VALID_EQUIPMENT_TYPES = new Set(['barbell', 'dumbbell_1', 'dumbbell_2', 'kettlebell', 'plate']);

function normalizeTemplateExercises(raw: unknown): NormalizedTemplateExercise[] {
  if (!Array.isArray(raw)) return [];
  const result: NormalizedTemplateExercise[] = [];
  for (const item of raw as TemplateExerciseInput[]) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').trim();
    if (!name) continue;
    const eqType =
      typeof item.equipment_type === 'string' && VALID_EQUIPMENT_TYPES.has(item.equipment_type)
        ? item.equipment_type
        : 'barbell';
    const setsCount = Math.max(1, Math.min(30, Math.round(Number(item.sets_count) || 3)));
    const repMin = Math.max(1, Math.min(200, Math.round(Number(item.rep_min) || 8)));
    const repMax = Math.max(repMin, Math.min(200, Math.round(Number(item.rep_max) || repMin)));
    const repUnit = String(item.rep_unit || 'reps').trim() || 'reps';
    const restSec = Math.max(0, Math.min(900, Math.round(Number(item.target_rest_seconds) || 90)));
    const defaultWeight = Math.max(0, Number.isFinite(Number(item.default_weight)) ? Number(item.default_weight) : 10);
    const coachNote = String(item.coach_note || '').trim();
    const muscleGroup = String(item.muscle_group || '').trim();

    result.push({
      name,
      equipment_type: eqType,
      sets_count: setsCount,
      rep_min: repMin,
      rep_max: repMax,
      rep_unit: repUnit,
      target_rest_seconds: restSec,
      default_weight: defaultWeight,
      coach_note: coachNote,
      muscle_group: muscleGroup,
    });
  }
  return result;
}

function parseTemplateExercisesJson(rawJson: string): NormalizedTemplateExercise[] {
  try {
    const parsed = JSON.parse(rawJson);
    return normalizeTemplateExercises(parsed);
  } catch {
    return [];
  }
}

function hasAthleteAccess(req: AuthedRequest, athleteId: number): boolean {
  if (req.user!.role === 'admin') return true;
  const link = db
    .prepare('SELECT id FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
    .get(req.user!.id, athleteId);
  return Boolean(link);
}

// --- Overview ---
coachSpaceRouter.get('/overview', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  let coachCode = req.user!.coach_code;
  if (!coachCode) {
    coachCode = generateCoachCode(coachId);
    db.prepare('UPDATE users SET coach_code = ? WHERE id = ?').run(coachCode, coachId);
  }

  const athletes = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.avatar_color, u.experience_level, u.weekly_goal, u.body_weight, ca.created_at as linked_at
       FROM coach_athletes ca
       JOIN users u ON u.id = ca.athlete_id
       WHERE ca.coach_id = ?
       ORDER BY ca.created_at DESC`
    )
    .all(coachId) as Array<{
      id: number;
      username: string;
      email: string;
      avatar_color: string;
      experience_level: string;
      weekly_goal: number;
      body_weight: number | null;
      linked_at: string;
    }>;

  const nowMs = Date.now();
  const sevenDaysAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();

  const enriched = athletes.map((a) => {
    const rank = computeUserRank(a.id);
    const agg = db
      .prepare(
        `SELECT COUNT(*) as total_sessions,
                COALESCE(SUM(total_tonnage), 0) as total_tonnage,
                MAX(finished_at) as last_session_at
         FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL`
      )
      .get(a.id) as { total_sessions: number; total_tonnage: number; last_session_at: string | null };

    const weekly = (
      db
        .prepare('SELECT COUNT(*) as c FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL AND started_at >= ?')
        .get(a.id, sevenDaysAgo) as { c: number }
    ).c;

    const workoutsCount = (
      db.prepare('SELECT COUNT(*) as c FROM workouts WHERE user_id = ?').get(a.id) as { c: number }
    ).c;

    let daysSinceLastSession: number | null = null;
    if (agg.last_session_at) {
      const lastMs = new Date(agg.last_session_at).getTime();
      if (!Number.isNaN(lastMs)) {
        daysSinceLastSession = Math.max(0, Math.floor((nowMs - lastMs) / (24 * 60 * 60 * 1000)));
      }
    }
    const isInactive7d = daysSinceLastSession === null || daysSinceLastSession >= 7;

    return {
      ...a,
      tier_label: rank.tier_label,
      tier_color: rank.tier_color,
      total_score: rank.total_score,
      weekly_sessions: weekly,
      total_sessions: agg.total_sessions,
      total_tonnage: Math.round(agg.total_tonnage),
      last_session_at: agg.last_session_at,
      days_since_last_session: daysSinceLastSession,
      is_inactive_7d: isInactive7d,
      ready_progressions_count: rank.metrics.ready_progressions,
      workouts_count: workoutsCount,
    };
  });

  res.json({
    coach_code: coachCode,
    athletes_count: enriched.length,
    athletes: enriched,
  });
});

// --- Templates CRUD ---
coachSpaceRouter.get('/templates', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const rows = db
    .prepare(
      `SELECT id, name, subtitle, exercises_json, created_at
       FROM coach_templates
       WHERE coach_id = ?
       ORDER BY created_at DESC, id DESC`
    )
    .all(coachId) as Array<{
      id: number;
      name: string;
      subtitle: string;
      exercises_json: string;
      created_at: string;
    }>;

  const templates = rows.map((r) => ({
    id: r.id,
    name: r.name,
    subtitle: r.subtitle || '',
    exercises: parseTemplateExercisesJson(r.exercises_json),
    created_at: r.created_at,
  }));

  res.json(templates);
});

coachSpaceRouter.post('/templates', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const { name, subtitle = '', exercises = [] } = req.body as {
    name?: string;
    subtitle?: string;
    exercises?: TemplateExerciseInput[];
  };

  if (!name?.trim()) {
    res.status(400).json({ error: 'Nom du modèle requis' });
    return;
  }

  const normalizedExercises = normalizeTemplateExercises(exercises);
  const nowIso = new Date().toISOString();

  const info = db
    .prepare(
      `INSERT INTO coach_templates (coach_id, name, subtitle, exercises_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(coachId, name.trim(), String(subtitle || '').trim(), JSON.stringify(normalizedExercises), nowIso);

  res.status(201).json({
    id: Number(info.lastInsertRowid),
    name: name.trim(),
    subtitle: String(subtitle || '').trim(),
    exercises: normalizedExercises,
    created_at: nowIso,
  });
});

coachSpaceRouter.delete('/templates/:templateId', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const templateId = Number(req.params.templateId);
  db.prepare('DELETE FROM coach_templates WHERE id = ? AND coach_id = ?').run(templateId, coachId);
  res.json({ ok: true });
});

// --- Athlete Detail ---
coachSpaceRouter.get('/athletes/:athleteId', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }

  const athlete = getSafeUserById(athleteId);
  if (!athlete) {
    res.status(404).json({ error: 'Élève introuvable' });
    return;
  }

  const rank = computeUserRank(athleteId);
  const recentSessions = db
    .prepare(
      `SELECT id, workout_name, started_at, finished_at, duration_seconds, avg_rest_seconds, total_tonnage
       FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL
       ORDER BY started_at DESC LIMIT 8`
    )
    .all(athleteId);

  const workoutsRaw = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE user_id = ? ORDER BY sort_order ASC, id ASC')
    .all(athleteId) as Array<Record<string, unknown>>;

  const allExercises = db
    .prepare(
      `SELECT we.* FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = ?
       ORDER BY we.sort_order ASC, we.id ASC`
    )
    .all(athleteId) as Array<Record<string, unknown>>;

  const workouts = workoutsRaw.map((w) => ({
    ...w,
    exercises: allExercises.filter((ex) => ex.workout_id === w.id),
  }));

  const equipmentRows = db
    .prepare(
      `SELECT id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes
       FROM equipment WHERE user_id = ? ORDER BY row_id ASC`
    )
    .all(athleteId) as Array<Record<string, unknown>>;
  const equipment = equipmentRows.map((r) => ({
    ...r,
    allowed_plates: r.allowed_plates ? JSON.parse(String(r.allowed_plates)) : null,
  }));

  const plates = db
    .prepare('SELECT id, weight, quantity, color FROM plates WHERE user_id = ? ORDER BY weight DESC')
    .all(athleteId);

  const feedback = db
    .prepare(
      `SELECT id, message, sender_role, created_at FROM coach_feedback
       WHERE coach_id = ? AND athlete_id = ?
       ORDER BY created_at DESC LIMIT 30`
    )
    .all(coachId, athleteId);

  res.json({ athlete, rank, equipment, plates, recent_sessions: recentSessions, workouts, feedback });
});

// --- Athlete Feedback ---
coachSpaceRouter.post('/athletes/:athleteId/feedback', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Message requis' });
    return;
  }
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO coach_feedback (coach_id, athlete_id, message, sender_role, created_at)
       VALUES (?, ?, ?, 'coach', ?)`
    )
    .run(coachId, athleteId, message, nowIso);

  res.status(201).json({
    id: Number(info.lastInsertRowid),
    message,
    sender_role: 'coach' as const,
    created_at: nowIso,
  });
});

// --- Assign Template to Athlete ---
coachSpaceRouter.post('/athletes/:athleteId/assign-template/:templateId', (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const templateId = Number(req.params.templateId);

  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }

  const template = db
    .prepare('SELECT id, name, subtitle, exercises_json FROM coach_templates WHERE id = ? AND coach_id = ?')
    .get(templateId, coachId) as
    | { id: number; name: string; subtitle: string; exercises_json: string }
    | undefined;

  if (!template) {
    res.status(404).json({ error: 'Modèle introuvable' });
    return;
  }

  const exercises = parseTemplateExercisesJson(template.exercises_json);

  const createdWorkoutId = db.transaction(() => {
    const maxOrder = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM workouts WHERE user_id = ?').get(athleteId) as {
        m: number;
      }
    ).m;

    const wInfo = db
      .prepare('INSERT INTO workouts (user_id, name, subtitle, sort_order) VALUES (?, ?, ?, ?)')
      .run(
        athleteId,
        template.name,
        template.subtitle || 'Assignée depuis un modèle coach',
        maxOrder + 1
      );
    const workoutId = Number(wInfo.lastInsertRowid);

    const insertEx = db.prepare(
      `INSERT INTO workout_exercises (
        workout_id, name, equipment_type, sets_count, rep_min, rep_max, rep_unit,
        target_rest_seconds, default_weight, sort_order, coach_note, muscle_group
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    exercises.forEach((ex, idx) => {
      insertEx.run(
        workoutId,
        ex.name,
        ex.equipment_type,
        ex.sets_count,
        ex.rep_min,
        ex.rep_max,
        ex.rep_unit,
        ex.target_rest_seconds,
        ex.default_weight,
        idx + 1,
        ex.coach_note,
        ex.muscle_group
      );
    });

    return workoutId;
  })();

  const createdWorkout = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE id = ?')
    .get(createdWorkoutId) as Record<string, unknown>;

  const createdExercises = db
    .prepare('SELECT * FROM workout_exercises WHERE workout_id = ? ORDER BY sort_order ASC, id ASC')
    .all(createdWorkoutId);

  res.status(201).json({ ...createdWorkout, exercises: createdExercises });
});

// --- Athlete Workouts CRUD ---
coachSpaceRouter.post('/athletes/:athleteId/workouts', (req: AuthedRequest, res) => {
  const athleteId = Number(req.params.athleteId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  const { name, subtitle = 'Assignée par votre coach' } = req.body as { name?: string; subtitle?: string };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Nom de séance requis' });
    return;
  }
  const maxOrder = (
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM workouts WHERE user_id = ?').get(athleteId) as {
      m: number;
    }
  ).m;
  const info = db
    .prepare('INSERT INTO workouts (user_id, name, subtitle, sort_order) VALUES (?, ?, ?, ?)')
    .run(athleteId, name.trim(), subtitle.trim(), maxOrder + 1);
  const created = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE id = ?')
    .get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({ ...created, exercises: [] });
});

coachSpaceRouter.delete('/athletes/:athleteId/workouts/:workoutId', (req: AuthedRequest, res) => {
  const athleteId = Number(req.params.athleteId);
  const workoutId = Number(req.params.workoutId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  db.prepare('DELETE FROM workouts WHERE id = ? AND user_id = ?').run(workoutId, athleteId);
  res.json({ ok: true });
});

// --- Athlete Exercises CRUD ---
coachSpaceRouter.post('/athletes/:athleteId/workouts/:workoutId/exercises', (req: AuthedRequest, res) => {
  const athleteId = Number(req.params.athleteId);
  const workoutId = Number(req.params.workoutId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  const ownedWorkout = db
    .prepare('SELECT id FROM workouts WHERE id = ? AND user_id = ?')
    .get(workoutId, athleteId);
  if (!ownedWorkout) {
    res.status(404).json({ error: 'Séance introuvable pour cet élève' });
    return;
  }
  const {
    name,
    equipment_type = 'barbell',
    sets_count = 3,
    rep_min = 8,
    rep_max = 12,
    rep_unit = 'reps',
    target_rest_seconds = 90,
    default_weight = 10,
    coach_note = '',
    muscle_group = '',
  } = req.body as TemplateExerciseInput;

  if (!name?.trim()) {
    res.status(400).json({ error: "Nom d'exercice requis" });
    return;
  }

  const maxOrder = (
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM workout_exercises WHERE workout_id = ?').get(workoutId) as {
      m: number;
    }
  ).m;

  const info = db
    .prepare(
      `INSERT INTO workout_exercises (
        workout_id, name, equipment_type, sets_count, rep_min, rep_max, rep_unit,
        target_rest_seconds, default_weight, sort_order, coach_note, muscle_group
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      workoutId,
      name.trim(),
      equipment_type,
      Number(sets_count),
      Number(rep_min),
      Number(rep_max),
      rep_unit,
      Number(target_rest_seconds),
      Number(default_weight),
      maxOrder + 1,
      String(coach_note || '').trim(),
      String(muscle_group || '').trim()
    );

  const created = db.prepare('SELECT * FROM workout_exercises WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

coachSpaceRouter.put('/athletes/:athleteId/exercises/:exerciseId', (req: AuthedRequest, res) => {
  const athleteId = Number(req.params.athleteId);
  const exerciseId = Number(req.params.exerciseId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }

  const existing = db
    .prepare(
      `SELECT we.* FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE we.id = ? AND w.user_id = ?`
    )
    .get(exerciseId, athleteId) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Exercice introuvable pour cet élève' });
    return;
  }

  const body = req.body as TemplateExerciseInput;
  const nextName =
    typeof body.name === 'string' && body.name.trim() ? body.name.trim() : String(existing.name);
  const nextEquipment =
    typeof body.equipment_type === 'string' && VALID_EQUIPMENT_TYPES.has(body.equipment_type)
      ? body.equipment_type
      : String(existing.equipment_type);
  const nextSets =
    body.sets_count !== undefined && Number.isFinite(Number(body.sets_count))
      ? Math.max(1, Math.round(Number(body.sets_count)))
      : Number(existing.sets_count);
  const nextRepMin =
    body.rep_min !== undefined && Number.isFinite(Number(body.rep_min))
      ? Math.max(1, Math.round(Number(body.rep_min)))
      : Number(existing.rep_min);
  const nextRepMax =
    body.rep_max !== undefined && Number.isFinite(Number(body.rep_max))
      ? Math.max(nextRepMin, Math.round(Number(body.rep_max)))
      : Math.max(nextRepMin, Number(existing.rep_max));
  const nextRepUnit =
    typeof body.rep_unit === 'string' && body.rep_unit.trim()
      ? body.rep_unit.trim()
      : String(existing.rep_unit || 'reps');
  const nextRest =
    body.target_rest_seconds !== undefined && Number.isFinite(Number(body.target_rest_seconds))
      ? Math.max(0, Math.round(Number(body.target_rest_seconds)))
      : Number(existing.target_rest_seconds);
  const nextWeight =
    body.default_weight !== undefined && Number.isFinite(Number(body.default_weight))
      ? Math.max(0, Number(body.default_weight))
      : Number(existing.default_weight);
  const nextCoachNote =
    body.coach_note !== undefined ? String(body.coach_note || '').trim() : String(existing.coach_note || '');
  const nextMuscleGroup =
    body.muscle_group !== undefined
      ? String(body.muscle_group || '').trim()
      : String(existing.muscle_group || '');

  db.prepare(
    `UPDATE workout_exercises
     SET name = ?,
         equipment_type = ?,
         sets_count = ?,
         rep_min = ?,
         rep_max = ?,
         rep_unit = ?,
         target_rest_seconds = ?,
         default_weight = ?,
         coach_note = ?,
         muscle_group = ?
     WHERE id = ?`
  ).run(
    nextName,
    nextEquipment,
    nextSets,
    nextRepMin,
    nextRepMax,
    nextRepUnit,
    nextRest,
    nextWeight,
    nextCoachNote,
    nextMuscleGroup,
    exerciseId
  );

  const updated = db.prepare('SELECT * FROM workout_exercises WHERE id = ?').get(exerciseId);
  res.json(updated);
});

coachSpaceRouter.delete('/athletes/:athleteId/exercises/:exerciseId', (req: AuthedRequest, res) => {
  const athleteId = Number(req.params.athleteId);
  const exerciseId = Number(req.params.exerciseId);
  if (!hasAthleteAccess(req, athleteId)) {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  db.prepare(
    `DELETE FROM workout_exercises
     WHERE id = ? AND workout_id IN (SELECT id FROM workouts WHERE user_id = ?)`
  ).run(exerciseId, athleteId);
  res.json({ ok: true });
});

// --- Unlink Athlete ---
coachSpaceRouter.delete('/athletes/:athleteId', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?').run(
    req.user!.id,
    Number(req.params.athleteId)
  );
  res.json({ ok: true });
});
