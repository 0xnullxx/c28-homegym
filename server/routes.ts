import { Router } from 'express';
import { db, resetUserDataToDefaults, seedSampleWorkoutsForUser, seedUserDefaults } from './db.js';
import {
  clearAllUserSessions,
  clearSession,
  createSession,
  generateCoachCode,
  getSafeUserById,
  hashPassword,
  requireAuth,
  requireRole,
  resolveSessionUser,
  verifyPassword,
  type AuthedRequest,
  type UserRole,
} from './auth.js';
import { computeLeaderboard, computeUserRank } from './scoring.js';
import { answerCoachQuestion, buildCoachInsights, type CoachChatMessage } from './coach.js';
import { adminRouter, getAnnouncement } from './admin.js';
import { coachSpaceRouter } from './coachSpace.js';
import { billingRouter, consumeAiQuota, getPlanCapabilities } from './billing.js';
import { passwordResetRouter, rateLimitAuth } from './security.js';

export const apiRouter = Router();

// --- Health (public) ---
apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Auth (public, rate-limited) ---
apiRouter.use('/auth', rateLimitAuth, passwordResetRouter);

apiRouter.get('/auth/me', (req: AuthedRequest, res) => {
  const user = resolveSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Non connecté' });
    return;
  }
  res.json({ user });
});

apiRouter.post('/auth/register', (req, res) => {
  const {
    email,
    username,
    password,
    weekly_goal = 3,
    body_weight = null,
    experience_level = 'Intermédiaire',
    main_goal = 'Prise de muscle',
    avatar_color = '#F97316',
    terms_accepted = false,
    email_notifications = true,
    marketing_opt_in = false,
    leaderboard_opt_in = true,
  } = req.body as {
    email?: string;
    username?: string;
    password?: string;
    weekly_goal?: number;
    body_weight?: number | null;
    experience_level?: string;
    main_goal?: string;
    avatar_color?: string;
    terms_accepted?: boolean;
    email_notifications?: boolean;
    marketing_opt_in?: boolean;
    leaderboard_opt_in?: boolean;
  };

  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanName = (username || '').trim();
  const rawPass = password || '';

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Adresse email invalide' });
    return;
  }
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Le pseudo doit contenir au moins 2 caractères' });
    return;
  }
  if (rawPass.length < 6) {
    res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères' });
    return;
  }
  if (!terms_accepted) {
    res.status(400).json({ error: 'Vous devez accepter les CGU et la Politique de confidentialité pour créer un compte.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    res.status(409).json({ error: 'Un compte existe déjà avec cette adresse email' });
    return;
  }

  const passwordHash = hashPassword(rawPass);
  const createdAt = new Date().toISOString();
  const goal = Math.min(7, Math.max(1, Number(weekly_goal) || 3));
  const cleanWeight = body_weight != null && Number(body_weight) > 0 ? Number(body_weight) : null;

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  // First account ever becomes admin; all subsequent public signups start as 'user' (admin promotes coaches)
  const assignedRole: UserRole = userCount === 0 ? 'admin' : 'user';

  const info = db
    .prepare(
      `INSERT INTO users (
        email, username, password_hash, role, weekly_goal, body_weight,
        experience_level, main_goal, avatar_color, leaderboard_opt_in,
        email_notifications, marketing_opt_in, terms_accepted_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanEmail,
      cleanName,
      passwordHash,
      assignedRole,
      goal,
      cleanWeight,
      experience_level || 'Intermédiaire',
      main_goal || 'Prise de muscle',
      avatar_color || '#F97316',
      leaderboard_opt_in ? 1 : 0,
      email_notifications ? 1 : 0,
      marketing_opt_in ? 1 : 0,
      createdAt,
      createdAt
    );

  const userId = Number(info.lastInsertRowid);
  if (assignedRole === 'admin') {
    db.prepare('UPDATE users SET coach_code = ? WHERE id = ?').run(generateCoachCode(userId), userId);
  }
  seedUserDefaults(userId);
  createSession(userId, res, assignedRole, true);

  const user = getSafeUserById(userId);
  res.status(201).json({ user });
});

apiRouter.post('/auth/login', (req, res) => {
  const { email, password, remember_me = true } = req.body as {
    email?: string;
    password?: string;
    remember_me?: boolean;
  };
  const cleanEmail = (email || '').trim().toLowerCase();
  const rawPass = password || '';

  const row = db
    .prepare('SELECT id, role, password_hash, is_suspended FROM users WHERE email = ?')
    .get(cleanEmail) as { id: number; role: UserRole; password_hash: string; is_suspended: number } | undefined;

  if (!row || !verifyPassword(rawPass, row.password_hash)) {
    res.status(401).json({ error: 'Email ou mot de passe incorrect' });
    return;
  }
  if (row.is_suspended) {
    res.status(403).json({ error: 'Ce compte est suspendu. Contactez un administrateur.' });
    return;
  }

  createSession(row.id, res, row.role, Boolean(remember_me));
  const user = getSafeUserById(row.id);
  res.json({ user });
});

apiRouter.post('/auth/logout', (req: AuthedRequest, res) => {
  clearSession(req, res);
  res.json({ ok: true });
});

apiRouter.post('/auth/logout-all', requireAuth, (req: AuthedRequest, res) => {
  clearAllUserSessions(req.user!.id, res);
  res.json({ ok: true });
});

// --- All routes below require authentication ---
apiRouter.use(requireAuth);

// --- Profile ---
apiRouter.put('/profile', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const {
    username,
    email,
    weekly_goal,
    body_weight,
    experience_level,
    main_goal,
    avatar_color,
    leaderboard_opt_in,
    email_notifications,
    marketing_opt_in,
  } = req.body as {
    username?: string;
    email?: string;
    weekly_goal?: number;
    body_weight?: number | null;
    experience_level?: string;
    main_goal?: string;
    avatar_color?: string;
    leaderboard_opt_in?: number | boolean;
    email_notifications?: number | boolean;
    marketing_opt_in?: number | boolean;
  };

  const cleanEmail = email !== undefined ? email.trim().toLowerCase() : undefined;
  const cleanName = username !== undefined ? username.trim() : undefined;
  const toOptInt = (v: number | boolean | undefined) =>
    v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) ? 1 : 0;
  const optInVal = toOptInt(leaderboard_opt_in);
  const emailNotifVal = toOptInt(email_notifications);
  const marketingVal = toOptInt(marketing_opt_in);

  if (cleanEmail !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Adresse email invalide' });
    return;
  }
  if (cleanName !== undefined && cleanName.length < 2) {
    res.status(400).json({ error: 'Le pseudo doit contenir au moins 2 caractères' });
    return;
  }

  try {
    db.prepare(
      `UPDATE users
       SET username = COALESCE(?, username),
           email = COALESCE(?, email),
           weekly_goal = COALESCE(?, weekly_goal),
           body_weight = ?,
           experience_level = COALESCE(?, experience_level),
           main_goal = COALESCE(?, main_goal),
           avatar_color = COALESCE(?, avatar_color),
           leaderboard_opt_in = COALESCE(?, leaderboard_opt_in),
           email_notifications = COALESCE(?, email_notifications),
           marketing_opt_in = COALESCE(?, marketing_opt_in)
       WHERE id = ?`
    ).run(
      cleanName ?? null,
      cleanEmail ?? null,
      weekly_goal !== undefined ? Math.min(7, Math.max(1, Number(weekly_goal) || 3)) : null,
      body_weight === undefined ? req.user!.body_weight : body_weight === null || body_weight === ('' as unknown) ? null : Number(body_weight),
      experience_level ?? null,
      main_goal ?? null,
      avatar_color ?? null,
      optInVal,
      emailNotifVal,
      marketingVal,
      userId
    );
    const updated = getSafeUserById(userId);
    res.json({ user: updated });
  } catch {
    res.status(409).json({ error: 'Cette adresse email est déjà utilisée' });
  }
});

apiRouter.put('/profile/password', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const { current_password, new_password } = req.body as {
    current_password?: string;
    new_password?: string;
  };
  if (!new_password || new_password.length < 6) {
    res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
    | { password_hash: string }
    | undefined;
  if (!row || !verifyPassword(current_password || '', row.password_hash)) {
    res.status(401).json({ error: 'Mot de passe actuel incorrect' });
    return;
  }
  const nextHash = hashPassword(new_password);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, userId);
  res.json({ ok: true });
});

apiRouter.delete('/profile', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  clearSession(req, res);
  res.json({ ok: true });
});

// --- Equipment ---
apiRouter.get('/equipment', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const rows = db
    .prepare(
      `SELECT id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes
       FROM equipment WHERE user_id = ? ORDER BY row_id ASC`
    )
    .all(userId) as Array<Record<string, unknown>>;
  const parsed = rows.map((r) => ({
    ...r,
    allowed_plates: r.allowed_plates ? JSON.parse(String(r.allowed_plates)) : null,
  }));
  res.json(parsed);
});

apiRouter.post('/equipment', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const {
    id,
    name,
    type,
    empty_weight,
    max_weight_warning = null,
    max_weight_danger = null,
    max_weight_per_side = null,
    allowed_plates = null,
    notes = '',
  } = req.body as {
    id?: string;
    name?: string;
    type?: string;
    empty_weight?: number;
    max_weight_warning?: number | null;
    max_weight_danger?: number | null;
    max_weight_per_side?: number | null;
    allowed_plates?: number[] | null;
    notes?: string;
  };

  const validType = type === 'barbell' || type === 'dumbbell' || type === 'kettlebell' ? type : null;
  const eqId = id || validType;
  if (!validType || !eqId || !name?.trim()) {
    res.status(400).json({ error: 'Type et nom requis' });
    return;
  }

  try {
    db.prepare(
      `INSERT INTO equipment (user_id, id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      eqId,
      name.trim(),
      validType,
      Number(empty_weight) || 0,
      max_weight_warning ?? null,
      max_weight_danger ?? null,
      max_weight_per_side ?? null,
      allowed_plates ? JSON.stringify(allowed_plates) : null,
      notes || ''
    );
    const created = db
      .prepare(
        `SELECT id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes
         FROM equipment WHERE user_id = ? AND id = ?`
      )
      .get(userId, eqId) as Record<string, unknown>;
    res.status(201).json({
      ...created,
      allowed_plates: created.allowed_plates ? JSON.parse(String(created.allowed_plates)) : null,
    });
  } catch {
    res.status(409).json({ error: 'Cet agrès est déjà dans votre inventaire' });
  }
});

apiRouter.delete('/equipment/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM equipment WHERE user_id = ? AND id = ?').run(req.user!.id, req.params.id);
  res.json({ ok: true });
});

apiRouter.put('/equipment/:id', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const { name, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes } =
    req.body;
  const result = db
    .prepare(
      `UPDATE equipment
       SET name = COALESCE(?, name),
           empty_weight = COALESCE(?, empty_weight),
           max_weight_warning = ?,
           max_weight_danger = ?,
           max_weight_per_side = ?,
           allowed_plates = ?,
           notes = COALESCE(?, notes)
       WHERE user_id = ? AND id = ?`
    )
    .run(
      name ?? null,
      empty_weight ?? null,
      max_weight_warning === undefined ? null : max_weight_warning,
      max_weight_danger === undefined ? null : max_weight_danger,
      max_weight_per_side === undefined ? null : max_weight_per_side,
      allowed_plates ? JSON.stringify(allowed_plates) : null,
      notes ?? null,
      userId,
      id
    );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Agrès introuvable' });
    return;
  }
  const updated = db
    .prepare(
      `SELECT id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes
       FROM equipment WHERE user_id = ? AND id = ?`
    )
    .get(userId, id) as Record<string, unknown>;
  res.json({
    ...updated,
    allowed_plates: updated.allowed_plates ? JSON.parse(String(updated.allowed_plates)) : null,
  });
});

// --- Plates ---
apiRouter.get('/plates', (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT id, weight, quantity, color FROM plates WHERE user_id = ? ORDER BY weight DESC')
    .all(req.user!.id);
  res.json(rows);
});

apiRouter.post('/plates', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const { weight, quantity, color } = req.body;
  if (typeof weight !== 'number' || weight <= 0) {
    res.status(400).json({ error: 'Poids invalide' });
    return;
  }
  try {
    const info = db
      .prepare('INSERT INTO plates (user_id, weight, quantity, color) VALUES (?, ?, ?, ?)')
      .run(userId, weight, Math.max(0, Number(quantity) || 0), color || '#10B981');
    const created = db
      .prepare('SELECT id, weight, quantity, color FROM plates WHERE id = ?')
      .get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch {
    res.status(409).json({ error: 'Un disque de ce poids existe déjà' });
  }
});

apiRouter.put('/plates/:id', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const { weight, quantity, color } = req.body;
  const result = db
    .prepare(
      `UPDATE plates
       SET weight = COALESCE(?, weight),
           quantity = COALESCE(?, quantity),
           color = COALESCE(?, color)
       WHERE id = ? AND user_id = ?`
    )
    .run(weight ?? null, quantity ?? null, color ?? null, id, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Disque introuvable' });
    return;
  }
  const updated = db.prepare('SELECT id, weight, quantity, color FROM plates WHERE id = ?').get(id);
  res.json(updated);
});

apiRouter.delete('/plates/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM plates WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

// --- Workouts & Exercises ---
apiRouter.get('/workouts', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const workouts = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE user_id = ? ORDER BY sort_order ASC, id ASC')
    .all(userId) as Array<Record<string, unknown>>;

  const exercises = db
    .prepare(
      `SELECT we.*
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = ?
       ORDER BY we.sort_order ASC, we.id ASC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const completedSessions = db
    .prepare('SELECT id, started_at FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY started_at DESC')
    .all(userId) as Array<{ id: number; started_at: string }>;

  const allSets = db
    .prepare(
      `SELECT ss.*, s.finished_at
       FROM session_sets ss
       JOIN sessions s ON s.id = ss.session_id
       WHERE s.user_id = ? AND s.finished_at IS NOT NULL
       ORDER BY s.started_at DESC, ss.set_number ASC`
    )
    .all(userId) as Array<{
      session_id: number;
      workout_exercise_id: number | null;
      exercise_name: string;
      weight: number;
      reps: number;
    }>;

  const setsByExKey = new Map<string, Array<{ session_id: number; weight: number; reps: number }>>();
  for (const s of allSets) {
    const key = s.workout_exercise_id ? `id:${s.workout_exercise_id}` : `name:${s.exercise_name}`;
    if (!setsByExKey.has(key)) setsByExKey.set(key, []);
    setsByExKey.get(key)!.push(s);
    const nameKey = `name:${s.exercise_name}`;
    if (nameKey !== key) {
      if (!setsByExKey.has(nameKey)) setsByExKey.set(nameKey, []);
      setsByExKey.get(nameKey)!.push(s);
    }
  }

  const enrichedExercises: Array<Record<string, unknown>> = exercises.map((ex) => {
    const history = setsByExKey.get(`id:${ex.id}`) || setsByExKey.get(`name:${ex.name}`) || [];
    let readyToProgress = false;
    let lastWeight: number | null = null;
    let lastSets: Array<{ weight: number; reps: number }> = [];
    if (history.length > 0 && completedSessions.length > 0) {
      const lastSessionId = history[0].session_id;
      const lastSessionSets = history.filter((h) => h.session_id === lastSessionId);
      lastWeight = lastSessionSets[0]?.weight ?? null;
      lastSets = lastSessionSets.map((s) => ({ weight: s.weight, reps: s.reps }));
      const setsCount = Number(ex.sets_count) || 1;
      const repMax = Number(ex.rep_max) || 1;
      if (lastSessionSets.length >= setsCount && lastSessionSets.every((s) => s.reps >= repMax)) {
        readyToProgress = true;
      }
    }
    return {
      ...ex,
      last_weight: lastWeight,
      last_sets: lastSets,
      ready_to_progress: readyToProgress,
    };
  });

  const result = workouts.map((w) => ({
    ...w,
    exercises: enrichedExercises.filter((e) => e.workout_id === w.id),
  }));

  res.json(result);
});

apiRouter.post('/workouts/load-templates', (req: AuthedRequest, res) => {
  seedSampleWorkoutsForUser(req.user!.id);
  res.status(201).json({ ok: true });
});

apiRouter.post('/workouts', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const caps = getPlanCapabilities(req.user!.plan || 'free', req.user!.role);
  if (caps.max_workouts !== null) {
    const currentCount = (
      db.prepare('SELECT COUNT(*) as c FROM workouts WHERE user_id = ?').get(userId) as { c: number }
    ).c;
    if (currentCount >= caps.max_workouts) {
      res.status(403).json({
        error: `Limite de ${caps.max_workouts} séances atteinte sur le plan Gratuit. Passez Athlète Pro pour créer des séances illimitées.`,
        upgrade_required: true,
      });
      return;
    }
  }
  const { name, subtitle } = req.body;
  if (!name?.trim()) {
    res.status(400).json({ error: 'Nom requis' });
    return;
  }
  const maxOrder = (
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM workouts WHERE user_id = ?').get(userId) as { m: number }
  ).m;
  const info = db
    .prepare('INSERT INTO workouts (user_id, name, subtitle, sort_order) VALUES (?, ?, ?, ?)')
    .run(userId, name.trim(), subtitle?.trim() || '', maxOrder + 1);
  const created = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE id = ?')
    .get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({ ...created, exercises: [] });
});

apiRouter.put('/workouts/:id', (req: AuthedRequest, res) => {
  const { id } = req.params;
  const { name, subtitle } = req.body;
  db.prepare(
    'UPDATE workouts SET name = COALESCE(?, name), subtitle = COALESCE(?, subtitle) WHERE id = ? AND user_id = ?'
  ).run(name ?? null, subtitle ?? null, id, req.user!.id);
  const updated = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE id = ? AND user_id = ?')
    .get(id, req.user!.id);
  res.json(updated);
});

apiRouter.delete('/workouts/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM workouts WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

apiRouter.post('/workouts/:id/exercises', (req: AuthedRequest, res) => {
  const workoutId = Number(req.params.id);
  const owned = db
    .prepare('SELECT id FROM workouts WHERE id = ? AND user_id = ?')
    .get(workoutId, req.user!.id);
  if (!owned) {
    res.status(404).json({ error: 'Séance introuvable' });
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
    muscle_group = '',
    coach_note = '',
  } = req.body;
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
        target_rest_seconds, default_weight, muscle_group, coach_note, sort_order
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
      String(muscle_group || ''),
      String(coach_note || ''),
      maxOrder + 1
    );
  const created = db.prepare('SELECT * FROM workout_exercises WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

apiRouter.put('/workout-exercises/:id', (req: AuthedRequest, res) => {
  const { id } = req.params;
  const owned = db
    .prepare(
      `SELECT we.id FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE we.id = ? AND w.user_id = ?`
    )
    .get(id, req.user!.id);
  if (!owned) {
    res.status(404).json({ error: 'Exercice introuvable' });
    return;
  }
  const {
    name,
    equipment_type,
    sets_count,
    rep_min,
    rep_max,
    rep_unit,
    target_rest_seconds,
    default_weight,
    muscle_group,
    coach_note,
  } = req.body;
  db.prepare(
    `UPDATE workout_exercises
     SET name = COALESCE(?, name),
         equipment_type = COALESCE(?, equipment_type),
         sets_count = COALESCE(?, sets_count),
         rep_min = COALESCE(?, rep_min),
         rep_max = COALESCE(?, rep_max),
         rep_unit = COALESCE(?, rep_unit),
         target_rest_seconds = COALESCE(?, target_rest_seconds),
         default_weight = COALESCE(?, default_weight),
         muscle_group = COALESCE(?, muscle_group),
         coach_note = COALESCE(?, coach_note)
     WHERE id = ?`
  ).run(
    name ?? null,
    equipment_type ?? null,
    sets_count ?? null,
    rep_min ?? null,
    rep_max ?? null,
    rep_unit ?? null,
    target_rest_seconds ?? null,
    default_weight ?? null,
    muscle_group ?? null,
    coach_note ?? null,
    id
  );
  const updated = db.prepare('SELECT * FROM workout_exercises WHERE id = ?').get(id);
  res.json(updated);
});

apiRouter.delete('/workout-exercises/:id', (req: AuthedRequest, res) => {
  db.prepare(
    `DELETE FROM workout_exercises
     WHERE id = ? AND workout_id IN (SELECT id FROM workouts WHERE user_id = ?)`
  ).run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

apiRouter.put('/workouts/:id/reorder', (req: AuthedRequest, res) => {
  const workoutId = Number(req.params.id);
  const owned = db
    .prepare('SELECT id FROM workouts WHERE id = ? AND user_id = ?')
    .get(workoutId, req.user!.id);
  if (!owned) {
    res.status(404).json({ error: 'Séance introuvable' });
    return;
  }
  const { exerciseIds } = req.body as { exerciseIds: number[] };
  if (!Array.isArray(exerciseIds)) {
    res.status(400).json({ error: 'exerciseIds doit être un tableau' });
    return;
  }
  const stmt = db.prepare('UPDATE workout_exercises SET sort_order = ? WHERE id = ? AND workout_id = ?');
  const tx = db.transaction(() => {
    exerciseIds.forEach((exId, idx) => {
      stmt.run(idx + 1, exId, workoutId);
    });
  });
  tx();
  res.json({ ok: true });
});

// --- Sessions & Sets ---
function computeSessionAggregates(sessionId: number) {
  const sets = db
    .prepare('SELECT * FROM session_sets WHERE session_id = ? ORDER BY id ASC')
    .all(sessionId) as Array<{
      weight: number;
      reps: number;
      equipment_type: string;
      actual_rest_seconds: number | null;
    }>;

  let totalTonnage = 0;
  const rests: number[] = [];
  for (const s of sets) {
    const mult = s.equipment_type === 'dumbbell_2' ? 2 : 1;
    totalTonnage += s.weight * s.reps * mult;
    if (typeof s.actual_rest_seconds === 'number' && s.actual_rest_seconds > 0) {
      rests.push(s.actual_rest_seconds);
    }
  }
  const avgRest = rests.length > 0 ? rests.reduce((a, b) => a + b, 0) / rests.length : 0;
  db.prepare('UPDATE sessions SET total_tonnage = ?, avg_rest_seconds = ? WHERE id = ?').run(
    Math.round(totalTonnage * 10) / 10,
    Math.round(avgRest * 10) / 10,
    sessionId
  );
  return { totalTonnage, avgRest };
}

apiRouter.get('/sessions', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const sessions = db
    .prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY started_at DESC')
    .all(userId) as Array<Record<string, unknown>>;
  const sets = db
    .prepare(
      `SELECT ss.* FROM session_sets ss
       JOIN sessions s ON s.id = ss.session_id
       WHERE s.user_id = ?
       ORDER BY ss.id ASC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const setsBySession = new Map<number, Array<Record<string, unknown>>>();
  for (const s of sets) {
    const sid = Number(s.session_id);
    if (!setsBySession.has(sid)) setsBySession.set(sid, []);
    setsBySession.get(sid)!.push(s);
  }

  res.json(
    sessions.map((s) => ({
      ...s,
      sets: setsBySession.get(Number(s.id)) || [],
    }))
  );
});

apiRouter.get('/sessions/active', (req: AuthedRequest, res) => {
  const active = db
    .prepare('SELECT * FROM sessions WHERE user_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1')
    .get(req.user!.id) as Record<string, unknown> | undefined;
  if (!active) {
    res.json(null);
    return;
  }
  const sets = db.prepare('SELECT * FROM session_sets WHERE session_id = ? ORDER BY id ASC').all(active.id);
  res.json({ ...active, sets });
});

apiRouter.post('/sessions', (req: AuthedRequest, res) => {
  const { workout_id, workout_name } = req.body;
  const startedAt = new Date().toISOString();
  const info = db
    .prepare('INSERT INTO sessions (user_id, workout_id, workout_name, started_at) VALUES (?, ?, ?, ?)')
    .run(req.user!.id, workout_id ?? null, workout_name || 'Séance libre', startedAt);
  const created = db.prepare('SELECT * FROM sessions WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({ ...created, sets: [] });
});

apiRouter.put('/sessions/:id', (req: AuthedRequest, res) => {
  const sessionId = Number(req.params.id);
  const { finish, notes } = req.body;
  const session = db
    .prepare('SELECT * FROM sessions WHERE id = ? AND user_id = ?')
    .get(sessionId, req.user!.id) as { id: number; started_at: string; finished_at: string | null } | undefined;
  if (!session) {
    res.status(404).json({ error: 'Séance introuvable' });
    return;
  }

  computeSessionAggregates(sessionId);

  if (finish) {
    const finishedAt = new Date().toISOString();
    const durationSec = Math.max(
      1,
      Math.round((new Date(finishedAt).getTime() - new Date(session.started_at).getTime()) / 1000)
    );
    db.prepare('UPDATE sessions SET finished_at = ?, duration_seconds = ?, notes = COALESCE(?, notes) WHERE id = ?').run(
      finishedAt,
      durationSec,
      notes ?? null,
      sessionId
    );
  } else if (notes !== undefined) {
    db.prepare('UPDATE sessions SET notes = ? WHERE id = ?').run(notes, sessionId);
  }

  const updated = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown>;
  const sets = db.prepare('SELECT * FROM session_sets WHERE session_id = ? ORDER BY id ASC').all(sessionId);
  res.json({ ...updated, sets });
});

apiRouter.delete('/sessions/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

apiRouter.post('/sessions/:id/sets', (req: AuthedRequest, res) => {
  const sessionId = Number(req.params.id);
  const owned = db
    .prepare('SELECT id FROM sessions WHERE id = ? AND user_id = ?')
    .get(sessionId, req.user!.id);
  if (!owned) {
    res.status(404).json({ error: 'Séance introuvable' });
    return;
  }
  const {
    workout_exercise_id,
    exercise_name,
    equipment_type = 'barbell',
    set_number,
    weight,
    reps,
    target_rest_seconds = 90,
    actual_rest_seconds = null,
  } = req.body;

  const completedAt = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO session_sets (
        session_id, workout_exercise_id, exercise_name, equipment_type,
        set_number, weight, reps, target_rest_seconds, actual_rest_seconds, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      sessionId,
      workout_exercise_id ?? null,
      exercise_name,
      equipment_type,
      Number(set_number),
      Number(weight),
      Number(reps),
      Number(target_rest_seconds),
      actual_rest_seconds !== null && actual_rest_seconds !== undefined ? Number(actual_rest_seconds) : null,
      completedAt
    );

  if (workout_exercise_id && typeof weight === 'number' && weight > 0) {
    db.prepare(
      `UPDATE workout_exercises SET default_weight = ?
       WHERE id = ? AND workout_id IN (SELECT id FROM workouts WHERE user_id = ?)`
    ).run(weight, workout_exercise_id, req.user!.id);
  }

  computeSessionAggregates(sessionId);
  const created = db.prepare('SELECT * FROM session_sets WHERE id = ?').get(info.lastInsertRowid);
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
  res.status(201).json({ set: created, session });
});

apiRouter.delete('/session-sets/:id', (req: AuthedRequest, res) => {
  const existing = db
    .prepare(
      `SELECT ss.session_id FROM session_sets ss
       JOIN sessions s ON s.id = ss.session_id
       WHERE ss.id = ? AND s.user_id = ?`
    )
    .get(req.params.id, req.user!.id) as { session_id: number } | undefined;
  if (existing) {
    db.prepare('DELETE FROM session_sets WHERE id = ?').run(req.params.id);
    computeSessionAggregates(existing.session_id);
  }
  res.json({ ok: true });
});

// --- Stats & Double Progression ---
apiRouter.get('/stats/overview', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const exercises = db
    .prepare(
      `SELECT we.*, w.name as workout_name
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = ?
       ORDER BY w.sort_order ASC, we.sort_order ASC`
    )
    .all(userId) as Array<{
      id: number;
      workout_id: number;
      workout_name: string;
      name: string;
      equipment_type: string;
      sets_count: number;
      rep_min: number;
      rep_max: number;
      default_weight: number;
    }>;

  const completedSessions = db
    .prepare('SELECT * FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY started_at ASC')
    .all(userId) as Array<{
      id: number;
      workout_name: string;
      started_at: string;
      finished_at: string;
      duration_seconds: number;
      avg_rest_seconds: number;
      total_tonnage: number;
    }>;

  const sets = db
    .prepare(
      `SELECT ss.*, s.started_at, s.workout_name
       FROM session_sets ss
       JOIN sessions s ON s.id = ss.session_id
       WHERE s.user_id = ? AND s.finished_at IS NOT NULL
       ORDER BY s.started_at ASC, ss.set_number ASC`
    )
    .all(userId) as Array<{
      id: number;
      session_id: number;
      workout_exercise_id: number | null;
      exercise_name: string;
      equipment_type: string;
      set_number: number;
      weight: number;
      reps: number;
      actual_rest_seconds: number | null;
      started_at: string;
    }>;

  const exerciseNames = Array.from(
    new Set([...exercises.map((e) => e.name), ...sets.map((s) => s.exercise_name)])
  );

  const exerciseStats = exerciseNames.map((exName) => {
    const template = exercises.find((e) => e.name === exName);
    const exSets = sets.filter((s) => s.exercise_name === exName);

    const bySession = new Map<number, typeof exSets>();
    for (const s of exSets) {
      if (!bySession.has(s.session_id)) bySession.set(s.session_id, []);
      bySession.get(s.session_id)!.push(s);
    }

    const points = Array.from(bySession.entries()).map(([sessionId, sSets]) => {
      const maxWeight = Math.max(...sSets.map((s) => s.weight));
      const mult = sSets[0]?.equipment_type === 'dumbbell_2' ? 2 : 1;
      const tonnage = Math.round(sSets.reduce((acc, s) => acc + s.weight * s.reps * mult, 0) * 10) / 10;
      const est1RM =
        Math.round(
          Math.max(...sSets.map((s) => (s.reps <= 1 ? s.weight : s.weight * (1 + s.reps / 30)))) * 10
        ) / 10;
      const rests = sSets
        .map((s) => s.actual_rest_seconds)
        .filter((r): r is number => typeof r === 'number' && r > 0);
      const avgRest = rests.length > 0 ? Math.round(rests.reduce((a, b) => a + b, 0) / rests.length) : null;
      return {
        session_id: sessionId,
        date: sSets[0].started_at,
        max_weight: maxWeight,
        tonnage,
        est_1rm: est1RM,
        sets_count: sSets.length,
        min_reps: Math.min(...sSets.map((s) => s.reps)),
        avg_rest: avgRest,
      };
    });

    let readyToProgress = false;
    if (template && points.length > 0) {
      const lastPoint = points[points.length - 1];
      if (lastPoint.sets_count >= template.sets_count && lastPoint.min_reps >= template.rep_max) {
        readyToProgress = true;
      }
    }

    return {
      name: exName,
      workout_name: template?.workout_name || 'Autre',
      sets_count: template?.sets_count || 3,
      rep_min: template?.rep_min || 8,
      rep_max: template?.rep_max || 12,
      ready_to_progress: readyToProgress,
      latest_max_weight: points.length > 0 ? points[points.length - 1].max_weight : template?.default_weight ?? 0,
      latest_1rm: points.length > 0 ? points[points.length - 1].est_1rm : 0,
      points,
    };
  });

  const totalSessions = completedSessions.length;
  const totalTonnage = Math.round(completedSessions.reduce((a, s) => a + (s.total_tonnage || 0), 0));
  const sessionsWithRest = completedSessions.filter((s) => (s.avg_rest_seconds || 0) > 0);
  const globalAvgRest =
    sessionsWithRest.length > 0
      ? Math.round(sessionsWithRest.reduce((a, s) => a + s.avg_rest_seconds, 0) / sessionsWithRest.length)
      : 0;

  res.json({
    summary: {
      total_sessions: totalSessions,
      total_tonnage: totalTonnage,
      global_avg_rest: globalAvgRest,
      ready_count: exerciseStats.filter((e) => e.ready_to_progress).length,
    },
    exercises: exerciseStats,
  });
});

// --- Backup Export / Import / Reset (strictly scoped to current user) ---
apiRouter.get('/backup/export', (req: AuthedRequest, res) => {
  const caps = getPlanCapabilities(req.user!.plan || 'free', req.user!.role);
  if (!caps.can_export_json) {
    res.status(403).json({
      error: "L'export JSON intégral est réservé aux membres Athlète Pro & Coach Pro.",
      upgrade_required: true,
    });
    return;
  }
  const userId = req.user!.id;
  const payload = {
    version: 2,
    exported_at: new Date().toISOString(),
    user: {
      username: req.user!.username,
      weekly_goal: req.user!.weekly_goal,
    },
    data: {
      equipment: db
        .prepare(
          'SELECT id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes FROM equipment WHERE user_id = ?'
        )
        .all(userId),
      plates: db.prepare('SELECT weight, quantity, color FROM plates WHERE user_id = ?').all(userId),
      workouts: db.prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE user_id = ?').all(userId),
      workout_exercises: db
        .prepare(
          `SELECT we.* FROM workout_exercises we
           JOIN workouts w ON w.id = we.workout_id
           WHERE w.user_id = ?`
        )
        .all(userId),
      sessions: db.prepare('SELECT * FROM sessions WHERE user_id = ?').all(userId),
      session_sets: db
        .prepare(
          `SELECT ss.* FROM session_sets ss
           JOIN sessions s ON s.id = ss.session_id
           WHERE s.user_id = ?`
        )
        .all(userId),
    },
  };
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="c28-homegym-backup-${new Date().toISOString().slice(0, 10)}.json"`
  );
  res.json(payload);
});

apiRouter.post('/backup/import', (req: AuthedRequest, res) => {
  const caps = getPlanCapabilities(req.user!.plan || 'free', req.user!.role);
  if (!caps.can_export_json) {
    res.status(403).json({
      error: "L'import de sauvegarde JSON est réservé aux membres Athlète Pro & Coach Pro.",
      upgrade_required: true,
    });
    return;
  }
  const userId = req.user!.id;
  const data = req.body?.data;
  if (!data || !Array.isArray(data.equipment) || !Array.isArray(data.plates)) {
    res.status(400).json({ error: 'Format de sauvegarde JSON invalide' });
    return;
  }

  try {
    const tx = db.transaction(() => {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM workouts WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM plates WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM equipment WHERE user_id = ?').run(userId);

      const insEq = db.prepare(`
        INSERT INTO equipment (user_id, id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of data.equipment) {
        insEq.run(
          userId,
          row.id,
          row.name,
          row.type,
          row.empty_weight,
          row.max_weight_warning ?? null,
          row.max_weight_danger ?? null,
          row.max_weight_per_side ?? null,
          typeof row.allowed_plates === 'string'
            ? row.allowed_plates
            : row.allowed_plates
              ? JSON.stringify(row.allowed_plates)
              : null,
          row.notes ?? ''
        );
      }

      const insPlate = db.prepare('INSERT INTO plates (user_id, weight, quantity, color) VALUES (?, ?, ?, ?)');
      for (const row of data.plates) {
        insPlate.run(userId, row.weight, row.quantity, row.color || '#71717A');
      }

      const workoutIdMap = new Map<number, number>();
      const insWorkout = db.prepare('INSERT INTO workouts (user_id, name, subtitle, sort_order) VALUES (?, ?, ?, ?)');
      for (const row of data.workouts || []) {
        const newId = Number(insWorkout.run(userId, row.name, row.subtitle ?? '', row.sort_order ?? 0).lastInsertRowid);
        workoutIdMap.set(Number(row.id), newId);
      }

      const exIdMap = new Map<number, number>();
      const insEx = db.prepare(`
        INSERT INTO workout_exercises (workout_id, name, equipment_type, sets_count, rep_min, rep_max, rep_unit, target_rest_seconds, default_weight, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of data.workout_exercises || []) {
        const mappedWorkoutId = workoutIdMap.get(Number(row.workout_id));
        if (!mappedWorkoutId) continue;
        const newExId = Number(
          insEx.run(
            mappedWorkoutId,
            row.name,
            row.equipment_type ?? 'barbell',
            row.sets_count ?? 3,
            row.rep_min ?? 8,
            row.rep_max ?? 12,
            row.rep_unit ?? 'reps',
            row.target_rest_seconds ?? 90,
            row.default_weight ?? 10,
            row.sort_order ?? 0
          ).lastInsertRowid
        );
        exIdMap.set(Number(row.id), newExId);
      }

      const sessionIdMap = new Map<number, number>();
      const insSession = db.prepare(`
        INSERT INTO sessions (user_id, workout_id, workout_name, started_at, finished_at, duration_seconds, avg_rest_seconds, total_tonnage, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of data.sessions || []) {
        const newSid = Number(
          insSession.run(
            userId,
            row.workout_id ? workoutIdMap.get(Number(row.workout_id)) ?? null : null,
            row.workout_name,
            row.started_at,
            row.finished_at ?? null,
            row.duration_seconds ?? 0,
            row.avg_rest_seconds ?? 0,
            row.total_tonnage ?? 0,
            row.notes ?? ''
          ).lastInsertRowid
        );
        sessionIdMap.set(Number(row.id), newSid);
      }

      const insSet = db.prepare(`
        INSERT INTO session_sets (session_id, workout_exercise_id, exercise_name, equipment_type, set_number, weight, reps, target_rest_seconds, actual_rest_seconds, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of data.session_sets || []) {
        const mappedSid = sessionIdMap.get(Number(row.session_id));
        if (!mappedSid) continue;
        insSet.run(
          mappedSid,
          row.workout_exercise_id ? exIdMap.get(Number(row.workout_exercise_id)) ?? null : null,
          row.exercise_name,
          row.equipment_type ?? 'barbell',
          row.set_number,
          row.weight,
          row.reps,
          row.target_rest_seconds ?? 90,
          row.actual_rest_seconds ?? null,
          row.completed_at
        );
      }
    });

    tx();
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: "Erreur lors de l'import", details: String(err) });
  }
});

apiRouter.post('/backup/reset', (req: AuthedRequest, res) => {
  resetUserDataToDefaults(req.user!.id);
  res.json({ ok: true });
});

// --- Athlete <-> Coach link ---
apiRouter.get('/profile/my-coach', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const link = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.avatar_color, u.coach_code, ca.created_at as linked_at
       FROM coach_athletes ca
       JOIN users u ON u.id = ca.coach_id
       WHERE ca.athlete_id = ?
       ORDER BY ca.created_at DESC LIMIT 1`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!link) {
    res.json({ coach: null, feedback: [] });
    return;
  }

  const feedback = db
    .prepare(
      `SELECT cf.id, cf.message, cf.sender_role, cf.created_at, u.username as coach_name
       FROM coach_feedback cf
       JOIN users u ON u.id = cf.coach_id
       WHERE cf.athlete_id = ?
       ORDER BY cf.created_at DESC LIMIT 20`
    )
    .all(userId);

  res.json({ coach: link, feedback });
});

apiRouter.post('/profile/coach-reply', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Message requis' });
    return;
  }
  const link = db
    .prepare('SELECT coach_id FROM coach_athletes WHERE athlete_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(userId) as { coach_id: number } | undefined;
  if (!link) {
    res.status(404).json({ error: 'Aucun coach rattaché à votre compte' });
    return;
  }
  const createdAt = new Date().toISOString();
  const info = db
    .prepare(
      "INSERT INTO coach_feedback (coach_id, athlete_id, message, sender_role, created_at) VALUES (?, ?, ?, 'athlete', ?)"
    )
    .run(link.coach_id, userId, message, createdAt);
  res.status(201).json({
    id: Number(info.lastInsertRowid),
    message,
    sender_role: 'athlete',
    created_at: createdAt,
  });
});

apiRouter.post('/profile/join-coach', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const code = String(req.body?.coach_code || '').replace(/\s+/g, '').toUpperCase();
  if (!code) {
    res.status(400).json({ error: 'Code coach requis' });
    return;
  }
  const coach = db
    .prepare("SELECT id, username FROM users WHERE UPPER(REPLACE(coach_code, ' ', '')) = ? AND role IN ('coach', 'admin')")
    .get(code) as { id: number; username: string } | undefined;

  if (!coach) {
    res.status(404).json({ error: 'Aucun coach trouvé avec ce code' });
    return;
  }
  if (coach.id === userId) {
    res.status(400).json({ error: 'Vous ne pouvez pas rejoindre votre propre espace coach' });
    return;
  }

  db.prepare(
    `INSERT OR REPLACE INTO coach_athletes (coach_id, athlete_id, status, created_at)
     VALUES (?, ?, 'active', ?)`
  ).run(coach.id, userId, new Date().toISOString());

  res.json({ ok: true, coach_name: coach.username });
});

// --- Coach Space APIs (mounted from server/coachSpace.ts) ---
apiRouter.use('/coach-space', coachSpaceRouter);

// --- Billing & Quotas APIs (mounted from server/billing.ts) ---
apiRouter.use('/billing', billingRouter);

// --- Legacy inline coach-space routes removed (handled by coachSpaceRouter above) ---
apiRouter.get('/coach-space/overview', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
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

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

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

    return {
      ...a,
      tier_label: rank.tier_label,
      tier_color: rank.tier_color,
      total_score: rank.total_score,
      weekly_sessions: weekly,
      total_sessions: agg.total_sessions,
      total_tonnage: Math.round(agg.total_tonnage),
      last_session_at: agg.last_session_at,
      workouts_count: workoutsCount,
    };
  });

  res.json({
    coach_code: coachCode,
    athletes_count: enriched.length,
    athletes: enriched,
  });
});

apiRouter.get('/coach-space/athletes/:athleteId', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const link = db
    .prepare('SELECT id FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
    .get(coachId, athleteId);
  if (!link && req.user!.role !== 'admin') {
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
      `SELECT id, message, created_at FROM coach_feedback
       WHERE coach_id = ? AND athlete_id = ?
       ORDER BY created_at DESC LIMIT 15`
    )
    .all(coachId, athleteId);

  res.json({ athlete, rank, equipment, plates, recent_sessions: recentSessions, workouts, feedback });
});

apiRouter.post('/coach-space/athletes/:athleteId/feedback', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Message requis' });
    return;
  }
  const info = db
    .prepare('INSERT INTO coach_feedback (coach_id, athlete_id, message, created_at) VALUES (?, ?, ?, ?)')
    .run(coachId, athleteId, message, new Date().toISOString());
  const created = db.prepare('SELECT id, message, created_at FROM coach_feedback WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

apiRouter.post('/coach-space/athletes/:athleteId/workouts', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const link = db
    .prepare('SELECT id FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
    .get(coachId, athleteId);
  if (!link && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  const { name, subtitle = 'Assignée par votre coach' } = req.body as { name?: string; subtitle?: string };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Nom de séance requis' });
    return;
  }
  const maxOrder = (
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM workouts WHERE user_id = ?').get(athleteId) as { m: number }
  ).m;
  const info = db
    .prepare('INSERT INTO workouts (user_id, name, subtitle, sort_order) VALUES (?, ?, ?, ?)')
    .run(athleteId, name.trim(), subtitle.trim(), maxOrder + 1);
  const created = db
    .prepare('SELECT id, name, subtitle, sort_order FROM workouts WHERE id = ?')
    .get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({ ...created, exercises: [] });
});

apiRouter.delete('/coach-space/athletes/:athleteId/workouts/:workoutId', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const workoutId = Number(req.params.workoutId);
  const link = db
    .prepare('SELECT id FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
    .get(coachId, athleteId);
  if (!link && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  db.prepare('DELETE FROM workouts WHERE id = ? AND user_id = ?').run(workoutId, athleteId);
  res.json({ ok: true });
});

apiRouter.post('/coach-space/athletes/:athleteId/workouts/:workoutId/exercises', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const workoutId = Number(req.params.workoutId);
  const link = db
    .prepare('SELECT id FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
    .get(coachId, athleteId);
  if (!link && req.user!.role !== 'admin') {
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
    muscle_group = '',
    coach_note = '',
  } = req.body;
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
        target_rest_seconds, default_weight, muscle_group, coach_note, sort_order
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
      String(muscle_group || ''),
      String(coach_note || ''),
      maxOrder + 1
    );
  const created = db.prepare('SELECT * FROM workout_exercises WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

apiRouter.delete('/coach-space/athletes/:athleteId/exercises/:exerciseId', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  const coachId = req.user!.id;
  const athleteId = Number(req.params.athleteId);
  const exerciseId = Number(req.params.exerciseId);
  const link = db
    .prepare('SELECT id FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
    .get(coachId, athleteId);
  if (!link && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Élève non rattaché à votre espace coach' });
    return;
  }
  db.prepare(
    `DELETE FROM workout_exercises
     WHERE id = ? AND workout_id IN (SELECT id FROM workouts WHERE user_id = ?)`
  ).run(exerciseId, athleteId);
  res.json({ ok: true });
});

apiRouter.delete('/coach-space/athletes/:athleteId', requireRole('coach', 'admin'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?').run(
    req.user!.id,
    Number(req.params.athleteId)
  );
  res.json({ ok: true });
});

// --- Global Announcement (any authenticated user) ---
apiRouter.get('/announcement', (_req: AuthedRequest, res) => {
  res.json(getAnnouncement());
});

// --- Admin APIs (mounted from server/admin.ts) ---
apiRouter.use('/admin', adminRouter);

// --- Ranks & Leaderboard ---
apiRouter.get('/ranks/me', (req: AuthedRequest, res) => {
  res.json(computeUserRank(req.user!.id));
});

apiRouter.get('/ranks/leaderboard', (req: AuthedRequest, res) => {
  res.json(computeLeaderboard(req.user!.id));
});

// --- Coach IA ---
apiRouter.get('/coach/insights', (req: AuthedRequest, res) => {
  res.json(buildCoachInsights(req.user!.id));
});

apiRouter.post('/coach/chat', async (req: AuthedRequest, res) => {
  const { message, history } = req.body as {
    message?: string;
    history?: CoachChatMessage[];
  };
  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'Message requis' });
    return;
  }

  if (req.user!.role !== 'admin') {
    const quota = consumeAiQuota(req.user!.id, req.user!.plan || 'free');
    if (!quota.allowed) {
      res.status(429).json({
        error: `Quota mensuel Coach IA atteint (${quota.used}/${quota.limit} messages sur le plan Gratuit). Passez au plan Pro pour un accès illimité.`,
        upgrade_required: true,
      });
      return;
    }
  }

  const safeHistory = Array.isArray(history)
    ? history.filter(
        (m): m is CoachChatMessage =>
          Boolean(m) &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string'
      )
    : undefined;

  const result = await answerCoachQuestion(req.user!.id, message, safeHistory);
  res.json(result);
});
