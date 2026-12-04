import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { db, dbPath } from './db.js';
import {
  generateCoachCode,
  getSafeUserById,
  hashPassword,
  requireRole,
  type AuthedRequest,
  type UserPlan,
  type UserRole,
} from './auth.js';
import { computeUserRank, RANK_TIERS } from './scoring.js';
import { promoAdminRouter } from './promoCodes.js';

export const adminRouter = Router();

export interface AnnouncementConfig {
  enabled: boolean;
  message: string;
  level: 'info' | 'success' | 'warning';
  expires_at: string | null;
  updated_at: string | null;
}

export function getAnnouncement(): AnnouncementConfig {
  const row = db
    .prepare("SELECT value, updated_at FROM app_settings WHERE key = 'global_announcement'")
    .get() as { value: string; updated_at: string } | undefined;
  if (!row) {
    return { enabled: false, message: '', level: 'info', expires_at: null, updated_at: null };
  }
  try {
    const parsed = JSON.parse(row.value) as Partial<AnnouncementConfig>;
    const expiresAt = typeof parsed.expires_at === 'string' && parsed.expires_at ? parsed.expires_at : null;
    const isExpired = expiresAt ? Date.now() > new Date(expiresAt).getTime() : false;
    return {
      enabled: Boolean(parsed.enabled) && !isExpired,
      message: String(parsed.message || ''),
      level: parsed.level === 'warning' || parsed.level === 'success' ? parsed.level : 'info',
      expires_at: expiresAt,
      updated_at: row.updated_at,
    };
  } catch {
    return { enabled: false, message: '', level: 'info', expires_at: null, updated_at: null };
  }
}

export function recordAuditLog(adminId: number, adminName: string, action: string, targetInfo: string): void {
  db.prepare(
    'INSERT INTO audit_logs (admin_id, admin_name, action, target_info, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(adminId, adminName, action, targetInfo, new Date().toISOString());
}

// All routes in adminRouter require admin role
adminRouter.use(requireRole('admin'));
adminRouter.use('/promos', promoAdminRouter);

adminRouter.get('/overview', (_req: AuthedRequest, res) => {
  const users = db
    .prepare(
      `SELECT id, email, username, role, plan, is_suspended, leaderboard_banned, coach_code,
              weekly_goal, body_weight, experience_level, avatar_color, leaderboard_opt_in, created_at
       FROM users ORDER BY id ASC`
    )
    .all() as Array<{
      id: number;
      email: string;
      username: string;
      role: UserRole;
      plan: UserPlan;
      is_suspended: number;
      leaderboard_banned: number;
      coach_code: string | null;
      weekly_goal: number;
      body_weight: number | null;
      experience_level: string;
      avatar_color: string;
      leaderboard_opt_in: number;
      created_at: string;
    }>;

  const now = Date.now();
  const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  const platformSessions = (
    db.prepare('SELECT COUNT(*) as c FROM sessions WHERE finished_at IS NOT NULL').get() as { c: number }
  ).c;
  const platformTonnage = Math.round(
    (
      db.prepare('SELECT COALESCE(SUM(total_tonnage), 0) as t FROM sessions WHERE finished_at IS NOT NULL').get() as {
        t: number;
      }
    ).t
  );
  const coachLinks = (db.prepare('SELECT COUNT(*) as c FROM coach_athletes').get() as { c: number }).c;

  const active7d = (
    db
      .prepare('SELECT COUNT(DISTINCT user_id) as c FROM sessions WHERE finished_at IS NOT NULL AND started_at >= ?')
      .get(sevenDaysAgo) as { c: number }
  ).c;
  const active30d = (
    db
      .prepare('SELECT COUNT(DISTINCT user_id) as c FROM sessions WHERE finished_at IS NOT NULL AND started_at >= ?')
      .get(thirtyDaysAgo) as { c: number }
  ).c;

  // Build 6 buckets of 5 days over last 30 days for activity chart
  const recentSessions = db
    .prepare('SELECT started_at FROM sessions WHERE finished_at IS NOT NULL AND started_at >= ?')
    .all(thirtyDaysAgo) as Array<{ started_at: string }>;

  const activity30d: Array<{ label: string; sessions: number; signups: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const bucketEnd = now - i * 5 * 24 * 60 * 60 * 1000;
    const bucketStart = bucketEnd - 5 * 24 * 60 * 60 * 1000;
    const endDt = new Date(bucketEnd);
    const label = `${String(endDt.getDate()).padStart(2, '0')}/${String(endDt.getMonth() + 1).padStart(2, '0')}`;
    const sessCount = recentSessions.filter((s) => {
      const t = new Date(s.started_at).getTime();
      return t >= bucketStart && t <= bucketEnd;
    }).length;
    const signupCount = users.filter((u) => {
      const t = new Date(u.created_at).getTime();
      return t >= bucketStart && t <= bucketEnd;
    }).length;
    activity30d.push({ label, sessions: sessCount, signups: signupCount });
  }

  const rankCounts = new Map<string, number>();
  for (const t of RANK_TIERS) rankCounts.set(t.id, 0);

  const enrichedUsers = users.map((u) => {
    const rank = computeUserRank(u.id);
    rankCounts.set(rank.tier_id, (rankCounts.get(rank.tier_id) || 0) + 1);
    const agg = db
      .prepare(
        `SELECT COUNT(*) as sessions_count, MAX(finished_at) as last_session_at
         FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL`
      )
      .get(u.id) as { sessions_count: number; last_session_at: string | null };
    const workoutsCount = (
      db.prepare('SELECT COUNT(*) as c FROM workouts WHERE user_id = ?').get(u.id) as { c: number }
    ).c;

    return {
      ...u,
      tier_label: rank.tier_label,
      tier_color: rank.tier_color,
      total_score: rank.total_score,
      sessions_count: agg.sessions_count,
      last_session_at: agg.last_session_at,
      workouts_count: workoutsCount,
    };
  });

  const rankDistribution = RANK_TIERS.map((t) => ({
    tier_id: t.id,
    label: t.label,
    color: t.color,
    count: rankCounts.get(t.id) || 0,
  }));

  const planDistribution = [
    { plan: 'free', label: 'Gratuit', count: users.filter((u) => (u.plan || 'free') === 'free').length },
    { plan: 'pro', label: 'Pro', count: users.filter((u) => u.plan === 'pro').length },
    { plan: 'coach_pro', label: 'Coach Pro', count: users.filter((u) => u.plan === 'coach_pro').length },
    { plan: 'vip', label: 'VIP / Beta', count: users.filter((u) => u.plan === 'vip').length },
  ];

  let dbSizeBytes = 0;
  try {
    dbSizeBytes = fs.statSync(dbPath).size;
  } catch {
    dbSizeBytes = 0;
  }
  const activeAuthSessions = (
    db.prepare('SELECT COUNT(*) as c FROM auth_sessions WHERE expires_at > ?').get(new Date().toISOString()) as {
      c: number;
    }
  ).c;

  res.json({
    summary: {
      total_users: users.length,
      admins_count: users.filter((u) => u.role === 'admin').length,
      coaches_count: users.filter((u) => u.role === 'coach').length,
      athletes_count: users.filter((u) => u.role === 'user').length,
      active_7d: active7d,
      active_30d: active30d,
      pro_users: users.filter((u) => u.plan && u.plan !== 'free').length,
      suspended_users: users.filter((u) => u.is_suspended === 1).length,
      total_sessions: platformSessions,
      total_tonnage: platformTonnage,
      coach_links: coachLinks,
    },
    charts: {
      activity_30d: activity30d,
      rank_distribution: rankDistribution,
      plan_distribution: planDistribution,
    },
    system: {
      db_size_bytes: dbSizeBytes,
      active_auth_sessions: activeAuthSessions,
      coach_ai_mode: process.env.GEMINI_API_KEY ? 'gemini' : 'local-engine',
      uptime_seconds: Math.round(process.uptime()),
      node_version: process.version,
    },
    announcement: getAnnouncement(),
    users: enrichedUsers,
  });
});

adminRouter.get('/users/:id/detail', (req: AuthedRequest, res) => {
  const userId = Number(req.params.id);
  const user = getSafeUserById(userId);
  if (!user) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  const rank = computeUserRank(userId);
  const equipment = db
    .prepare('SELECT id, name, type, empty_weight FROM equipment WHERE user_id = ?')
    .all(userId);
  const platesCount = (
    db.prepare('SELECT COALESCE(SUM(quantity), 0) as c FROM plates WHERE user_id = ?').get(userId) as { c: number }
  ).c;
  const workouts = db
    .prepare('SELECT id, name, subtitle FROM workouts WHERE user_id = ? ORDER BY sort_order ASC, id ASC')
    .all(userId);
  const recentSessions = db
    .prepare(
      `SELECT id, workout_name, started_at, finished_at, duration_seconds, avg_rest_seconds, total_tonnage
       FROM sessions WHERE user_id = ? AND finished_at IS NOT NULL
       ORDER BY started_at DESC LIMIT 8`
    )
    .all(userId);
  const coach = db
    .prepare(
      `SELECT u.id, u.username, u.coach_code
       FROM coach_athletes ca JOIN users u ON u.id = ca.coach_id
       WHERE ca.athlete_id = ? LIMIT 1`
    )
    .get(userId) || null;

  res.json({
    user,
    rank,
    equipment,
    plates_count: platesCount,
    workouts,
    recent_sessions: recentSessions,
    coach,
  });
});

adminRouter.put('/users/:id/role', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const nextRole = req.body?.role as UserRole;
  if (nextRole !== 'user' && nextRole !== 'coach' && nextRole !== 'admin') {
    res.status(400).json({ error: 'Rôle invalide (user, coach, admin)' });
    return;
  }
  if (targetId === req.user!.id && nextRole !== 'admin') {
    res.status(400).json({ error: 'Vous ne pouvez pas retirer votre propre rôle administrateur' });
    return;
  }
  const target = getSafeUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, targetId);
  if ((nextRole === 'coach' || nextRole === 'admin') && !target.coach_code) {
    db.prepare('UPDATE users SET coach_code = ? WHERE id = ?').run(generateCoachCode(targetId), targetId);
  }
  recordAuditLog(req.user!.id, req.user!.username, 'CHANGE_ROLE', `${target.username} (${target.role} → ${nextRole})`);
  res.json({ user: getSafeUserById(targetId) });
});

adminRouter.put('/users/:id/plan', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const nextPlan = req.body?.plan as UserPlan;
  if (!['free', 'pro', 'coach_pro', 'vip'].includes(nextPlan)) {
    res.status(400).json({ error: 'Plan invalide' });
    return;
  }
  const target = getSafeUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  db.prepare('UPDATE users SET plan = ? WHERE id = ?').run(nextPlan, targetId);
  recordAuditLog(req.user!.id, req.user!.username, 'CHANGE_PLAN', `${target.username} (${target.plan} → ${nextPlan})`);
  res.json({ user: getSafeUserById(targetId) });
});

adminRouter.put('/users/:id/status', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const { is_suspended, leaderboard_banned } = req.body as {
    is_suspended?: boolean;
    leaderboard_banned?: boolean;
  };
  const target = getSafeUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  if (is_suspended !== undefined) {
    if (targetId === req.user!.id && is_suspended) {
      res.status(400).json({ error: 'Impossible de suspendre votre propre compte' });
      return;
    }
    db.prepare('UPDATE users SET is_suspended = ? WHERE id = ?').run(is_suspended ? 1 : 0, targetId);
    if (is_suspended) {
      db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(targetId);
    }
    recordAuditLog(
      req.user!.id,
      req.user!.username,
      is_suspended ? 'SUSPEND_USER' : 'UNSUSPEND_USER',
      `${target.username} (${target.email})`
    );
  }
  if (leaderboard_banned !== undefined) {
    db.prepare('UPDATE users SET leaderboard_banned = ? WHERE id = ?').run(leaderboard_banned ? 1 : 0, targetId);
    recordAuditLog(
      req.user!.id,
      req.user!.username,
      leaderboard_banned ? 'BAN_LEADERBOARD' : 'UNBAN_LEADERBOARD',
      `${target.username}`
    );
  }
  res.json({ user: getSafeUserById(targetId) });
});

adminRouter.post('/users/:id/reset-password', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const target = getSafeUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  const tempPassword = `C28-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const hash = hashPassword(tempPassword);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, targetId);
  db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(targetId);
  recordAuditLog(req.user!.id, req.user!.username, 'RESET_PASSWORD', `${target.username} (${target.email})`);
  res.json({ temp_password: tempPassword });
});

adminRouter.delete('/users/:id', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user!.id) {
    res.status(400).json({ error: 'Impossible de supprimer votre propre compte depuis le panneau admin' });
    return;
  }
  const target = getSafeUserById(targetId);
  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  if (target) {
    recordAuditLog(req.user!.id, req.user!.username, 'DELETE_USER', `${target.username} (${target.email})`);
  }
  res.json({ ok: true });
});

adminRouter.put('/announcement', (req: AuthedRequest, res) => {
  const enabled = Boolean(req.body?.enabled);
  const message = String(req.body?.message || '').trim();
  const level = req.body?.level === 'warning' || req.body?.level === 'success' ? req.body.level : 'info';
  const durationHours = req.body?.duration_hours;
  let expiresAt: string | null = null;
  if (typeof durationHours === 'number' && durationHours > 0) {
    expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
  } else if (typeof req.body?.expires_at === 'string' && req.body.expires_at) {
    expiresAt = req.body.expires_at;
  }
  const updatedAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('global_announcement', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(JSON.stringify({ enabled, message, level, expires_at: expiresAt }), updatedAt);

  recordAuditLog(
    req.user!.id,
    req.user!.username,
    enabled ? 'PUBLISH_ANNOUNCEMENT' : 'DISABLE_ANNOUNCEMENT',
    message ? `${message.slice(0, 70)}${expiresAt ? ` (expire ${expiresAt.slice(0, 10)})` : ' (permanente)'}` : '(vide)'
  );
  res.json(getAnnouncement());
});

adminRouter.get('/audit-logs', (_req: AuthedRequest, res) => {
  const logs = db
    .prepare('SELECT id, admin_id, admin_name, action, target_info, created_at FROM audit_logs ORDER BY id DESC LIMIT 60')
    .all();
  res.json(logs);
});

adminRouter.get('/db-backup', (req: AuthedRequest, res) => {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // Ignore checkpoint warning if busy
  }
  recordAuditLog(req.user!.id, req.user!.username, 'DOWNLOAD_DB_BACKUP', 'muscu.db');
  const dateStr = new Date().toISOString().slice(0, 10);
  res.download(dbPath, `c28-full-db-${dateStr}.db`);
});
