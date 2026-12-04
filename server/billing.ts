import { Router, type Response } from 'express';
import {
  generateCoachCode,
  getSafeUserById,
  requireAuth,
  requireRole,
  type AuthedRequest,
  type UserPlan,
} from './auth.js';
import { db } from './db.js';

export interface PlanConfigEntry {
  label: string;
  price_eur: number;
  ai_monthly_limit: number | null;
}

export const PLAN_CONFIG: Record<UserPlan, PlanConfigEntry> = {
  free: {
    label: 'Gratuit',
    price_eur: 0,
    ai_monthly_limit: 5,
  },
  pro: {
    label: 'Athlète Pro',
    price_eur: 4.99,
    ai_monthly_limit: null,
  },
  coach_pro: {
    label: 'Coach Pro',
    price_eur: 19.99,
    ai_monthly_limit: null,
  },
  vip: {
    label: 'VIP',
    price_eur: 0,
    ai_monthly_limit: null,
  },
};

export interface AiQuotaStatus {
  used: number;
  limit: number | null;
  remaining: number | null;
}

export interface ConsumeAiQuotaResult extends AiQuotaStatus {
  allowed: boolean;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getUserAiQuota(userId: number, plan: UserPlan): AiQuotaStatus {
  const monthKey = getCurrentMonthKey();
  const row = db
    .prepare('SELECT count FROM ai_usage WHERE user_id = ? AND month_key = ?')
    .get(userId, monthKey) as { count: number } | undefined;

  const used = row?.count ?? 0;
  const config = PLAN_CONFIG[plan] ?? PLAN_CONFIG.free;
  const limit = config.ai_monthly_limit;
  const remaining = limit !== null ? Math.max(0, limit - used) : null;

  return { used, limit, remaining };
}

export function consumeAiQuota(userId: number, plan: UserPlan): ConsumeAiQuotaResult {
  const monthKey = getCurrentMonthKey();
  const { used, limit } = getUserAiQuota(userId, plan);

  if (limit !== null && used >= limit) {
    return {
      allowed: false,
      used,
      limit,
      remaining: 0,
    };
  }

  db.prepare(
    `INSERT INTO ai_usage (user_id, month_key, count)
     VALUES (?, ?, 1)
     ON CONFLICT(user_id, month_key) DO UPDATE SET count = count + 1`
  ).run(userId, monthKey);

  const nextUsed = used + 1;
  return {
    allowed: true,
    used: nextUsed,
    limit,
    remaining: limit !== null ? Math.max(0, limit - nextUsed) : null,
  };
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface PlanCapabilities {
  max_workouts: number | null; // null = unlimited
  ai_messages_per_month: number | null; // null = unlimited
  can_export_json: boolean;
  has_coach_space: boolean;
}

export function getPlanCapabilities(plan: UserPlan, role: string): PlanCapabilities {
  // Admins always have full unlimited access
  if (role === 'admin' || plan === 'vip' || plan === 'coach_pro') {
    return {
      max_workouts: null,
      ai_messages_per_month: null,
      can_export_json: true,
      has_coach_space: role === 'admin' || role === 'coach' || plan === 'coach_pro',
    };
  }
  if (plan === 'pro') {
    return {
      max_workouts: null,
      ai_messages_per_month: null,
      can_export_json: true,
      has_coach_space: role === 'coach',
    };
  }
  // Free plan rules
  return {
    max_workouts: 3,
    ai_messages_per_month: 5,
    can_export_json: false,
    has_coach_space: role === 'coach',
  };
}

export const billingRouter = Router();
billingRouter.use(requireAuth);

billingRouter.get('/status', (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const freshUser = getSafeUserById(userId) ?? req.user!;
  const plan: UserPlan = (freshUser.plan && freshUser.plan in PLAN_CONFIG ? freshUser.plan : 'free') as UserPlan;
  const config = PLAN_CONFIG[plan];
  const limits = getPlanCapabilities(plan, freshUser.role);
  const baseQuota = getUserAiQuota(userId, plan);
  const aiQuota =
    freshUser.role === 'admin'
      ? { used: baseQuota.used, limit: null, remaining: null }
      : baseQuota;
  const workoutsCount = (
    db.prepare('SELECT COUNT(*) as c FROM workouts WHERE user_id = ?').get(userId) as { c: number }
  ).c;

  res.json({
    plan,
    plan_label: config.label,
    ai_quota: aiQuota,
    limits,
    usage: {
      workouts_count: workoutsCount,
    },
    stripe_configured: Boolean(process.env.STRIPE_SECRET_KEY),
  });
});

billingRouter.post('/checkout', async (req: AuthedRequest, res: Response) => {
  const userId = req.user!.id;
  const freshUser = getSafeUserById(userId) ?? req.user!;
  const requestedPlan = (req.body as { plan?: unknown } | undefined)?.plan;

  if (requestedPlan !== 'pro' && requestedPlan !== 'coach_pro') {
    res.status(400).json({ error: 'Plan invalide (pro ou coach_pro attendu).' });
    return;
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const stripePriceId =
    requestedPlan === 'pro'
      ? process.env.STRIPE_PRICE_PRO?.trim()
      : process.env.STRIPE_PRICE_COACH?.trim();

  if (stripeSecretKey && stripePriceId) {
    try {
      const origin =
        (typeof req.headers.origin === 'string' && req.headers.origin) ||
        `${req.protocol}://${req.get('host') || 'localhost:5173'}`;

      const params = new URLSearchParams({
        mode: 'subscription',
        'line_items[0][price]': stripePriceId,
        'line_items[0][quantity]': '1',
        customer_email: freshUser.email,
        client_reference_id: String(userId),
        'metadata[user_id]': String(userId),
        'metadata[plan]': requestedPlan,
        success_url: `${origin}/?billing=success&plan=${requestedPlan}`,
        cancel_url: `${origin}/?billing=cancel`,
      });

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const payload = (await stripeRes.json()) as { url?: string; error?: { message?: string } };
      if (!stripeRes.ok || !payload.url) {
        res.status(502).json({
          error: payload.error?.message || 'Erreur lors de la création de la session Stripe Checkout.',
        });
        return;
      }

      res.json({
        mode: 'stripe' as const,
        checkout_url: payload.url,
      });
      return;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Impossible de contacter Stripe.',
      });
      return;
    }
  }

  // Self-hosted / sandbox mode without Stripe keys: upgrade directly in SQLite
  if (requestedPlan === 'coach_pro') {
    const coachCode = freshUser.coach_code || generateCoachCode(userId);
    if (freshUser.role === 'user') {
      db.prepare("UPDATE users SET plan = ?, role = 'coach', coach_code = ? WHERE id = ?").run(
        requestedPlan,
        coachCode,
        userId
      );
    } else {
      db.prepare('UPDATE users SET plan = ?, coach_code = COALESCE(coach_code, ?) WHERE id = ?').run(
        requestedPlan,
        coachCode,
        userId
      );
    }
  } else {
    db.prepare('UPDATE users SET plan = ? WHERE id = ?').run(requestedPlan, userId);
  }

  res.json({
    mode: 'demo' as const,
    user: getSafeUserById(userId),
    message: 'Mode démo actif (STRIPE_SECRET_KEY non configuré) — Plan activé immédiatement !',
  });
});

billingRouter.get('/admin-metrics', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const planRows = db
    .prepare('SELECT plan, COUNT(*) AS count FROM users GROUP BY plan')
    .all() as Array<{ plan: string | null; count: number }>;

  let totalUsers = 0;
  let proCount = 0;
  let coachProCount = 0;

  for (const row of planRows) {
    totalUsers += row.count;
    if (row.plan === 'pro') proCount += row.count;
    if (row.plan === 'coach_pro') coachProCount += row.count;
  }

  const paidUsers = proCount + coachProCount;
  const mrrEur = Number(
    (proCount * PLAN_CONFIG.pro.price_eur + coachProCount * PLAN_CONFIG.coach_pro.price_eur).toFixed(2)
  );
  const arrEur = Number((mrrEur * 12).toFixed(2));
  const conversionRatePct = totalUsers > 0 ? Number(((paidUsers / totalUsers) * 100).toFixed(1)) : 0;

  const monthKey = getCurrentMonthKey();
  const aiRow = db
    .prepare('SELECT COALESCE(SUM(count), 0) AS total FROM ai_usage WHERE month_key = ?')
    .get(monthKey) as { total: number };

  res.json({
    mrr_eur: mrrEur,
    arr_eur: arrEur,
    paid_users: paidUsers,
    conversion_rate_pct: conversionRatePct,
    ai_messages_this_month: aiRow?.total ?? 0,
    stripe_configured: Boolean(process.env.STRIPE_SECRET_KEY),
  });
});

billingRouter.get('/admin-export-csv', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT
         u.id,
         u.username,
         u.email,
         u.role,
         u.plan,
         u.weekly_goal,
         u.body_weight,
         u.experience_level,
         (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.finished_at IS NOT NULL) AS sessions_count,
         u.created_at
       FROM users u
       ORDER BY u.id ASC`
    )
    .all() as Array<{
    id: number;
    username: string;
    email: string;
    role: string;
    plan: string;
    weekly_goal: number;
    body_weight: number | null;
    experience_level: string;
    sessions_count: number;
    created_at: string;
  }>;

  const headers = [
    'id',
    'username',
    'email',
    'role',
    'plan',
    'weekly_goal',
    'body_weight',
    'experience_level',
    'sessions_count',
    'created_at',
  ];

  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.id,
        r.username,
        r.email,
        r.role,
        r.plan,
        r.weekly_goal,
        r.body_weight ?? '',
        r.experience_level,
        r.sessions_count,
        r.created_at,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const today = new Date().toISOString().slice(0, 10);
  const csv = `\uFEFF${lines.join('\r\n')}\r\n`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="c28-users-${today}.csv"`);
  res.send(csv);
});
