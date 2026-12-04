import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { requireRole, type AuthedRequest } from './auth.js';
import { db } from './db.js';

export type PromoPlanScope = 'all' | 'pro' | 'coach_pro';

export interface PromoCodeRow {
  id: number;
  code: string;
  label: string;
  discount_pct: number;
  applies_to_plan: PromoPlanScope;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: number;
  created_by: number | null;
  created_at: string;
}

export interface PromoRedemptionRow {
  id: number;
  promo_code_id: number;
  code: string;
  user_id: number;
  username: string;
  email: string;
  plan: string;
  discount_pct: number;
  created_at: string;
}

export type PromoValidationResult =
  | { valid: true; promo: PromoCodeRow }
  | { valid: false; error: string; status: 400 | 404 };

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomSegment(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function generateRandomPromoCode(prefix = 'C28'): string {
  const cleanPrefix =
    String(prefix || 'C28')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'C28';

  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = `${cleanPrefix}-${randomSegment(4)}-${randomSegment(2)}`;
    const existing = db.prepare('SELECT id FROM promo_codes WHERE code = ?').get(candidate) as
      | { id: number }
      | undefined;
    if (!existing) return candidate;
  }
  return `${cleanPrefix}-${randomSegment(6)}`;
}

export function initPromoTables(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS promo_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      discount_pct INTEGER NOT NULL CHECK(discount_pct >= 1 AND discount_pct <= 100),
      applies_to_plan TEXT NOT NULL DEFAULT 'all',
      max_uses INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      promo_code_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      plan TEXT NOT NULL,
      discount_pct INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_promo_codes_code ON promo_codes(code);
    CREATE INDEX IF NOT EXISTS idx_promo_redemptions_code ON promo_redemptions(promo_code_id);
    CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user ON promo_redemptions(user_id);
  `);

  const now = new Date().toISOString();
  const seed = db.prepare(`
    INSERT OR IGNORE INTO promo_codes (
      code, label, discount_pct, applies_to_plan, max_uses, used_count, expires_at, is_active, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, 0, NULL, 1, NULL, ?)
  `);

  seed.run('BIENVENUE10', 'Offre de bienvenue (−10 %)', 10, 'all', null, now);
  seed.run('ADMINLOANN100', 'Accès offert (−100 %)', 100, 'all', null, now);
}

// Ensure tables and seed codes exist immediately when imported
initPromoTables();

function isPromoExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const trimmed = expiresAt.trim();
  if (!trimmed) return false;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? Date.parse(`${trimmed}T23:59:59.999Z`)
    : Date.parse(trimmed);
  if (Number.isNaN(parsed)) return false;
  return Date.now() > parsed;
}

export function validatePromoCodeForPlan(
  rawCode: string,
  plan: 'pro' | 'coach_pro'
): PromoValidationResult {
  const normalized = String(rawCode || '')
    .trim()
    .toUpperCase();

  if (!normalized) {
    return { valid: false, error: 'Veuillez saisir un code promo.', status: 400 };
  }

  const promo = db
    .prepare('SELECT * FROM promo_codes WHERE code = ?')
    .get(normalized) as PromoCodeRow | undefined;

  if (!promo) {
    return { valid: false, error: 'Code promo invalide ou introuvable.', status: 404 };
  }

  if (promo.is_active !== 1) {
    return { valid: false, error: 'Ce code promo est actuellement désactivé.', status: 400 };
  }

  if (isPromoExpired(promo.expires_at)) {
    return { valid: false, error: 'Ce code promo a expiré.', status: 400 };
  }

  if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
    return {
      valid: false,
      error: "Ce code promo a atteint sa limite maximale d'utilisations.",
      status: 400,
    };
  }

  if (promo.applies_to_plan !== 'all' && promo.applies_to_plan !== plan) {
    const targetLabel = promo.applies_to_plan === 'coach_pro' ? 'Coach Pro' : 'Athlète Pro';
    return {
      valid: false,
      error: `Ce code promo est valable uniquement pour le plan ${targetLabel}.`,
      status: 400,
    };
  }

  return { valid: true, promo };
}

export function recordPromoRedemption(
  promoId: number,
  userId: number,
  plan: string,
  discountPct: number
): void {
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?').run(promoId);
    db.prepare(
      `INSERT INTO promo_redemptions (promo_code_id, user_id, plan, discount_pct, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(promoId, userId, plan, discountPct, now);
  });
  tx();
}

function logPromoAudit(adminId: number, adminName: string, action: string, targetInfo: string): void {
  try {
    db.prepare(
      'INSERT INTO audit_logs (admin_id, admin_name, action, target_info, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(adminId, adminName, action, targetInfo, new Date().toISOString());
  } catch {
    // Do not fail promo mutations if audit log insertion fails
  }
}

function parsePlanScope(value: unknown): PromoPlanScope | null {
  if (value === undefined || value === null || value === '') return 'all';
  if (value === 'all' || value === 'pro' || value === 'coach_pro') return value;
  return null;
}

function parseMaxUses(value: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 1000000) {
    return { ok: false, error: "La limite d'utilisations doit être un entier positif (ou vide pour illimité)." };
  }
  return { ok: true, value: n };
}

function parseExpiresAt(value: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  const str = String(value).trim();
  if (!str) return { ok: true, value: null };
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(str) ? Date.parse(`${str}T23:59:59.999Z`) : Date.parse(str);
  if (Number.isNaN(ts)) {
    return { ok: false, error: "Format de date d'expiration invalide." };
  }
  return { ok: true, value: str };
}

export const promoAdminRouter = Router();
promoAdminRouter.use(requireRole('admin'));

promoAdminRouter.get('/', (_req: AuthedRequest, res: Response) => {
  const codes = db
    .prepare('SELECT * FROM promo_codes ORDER BY created_at DESC, id DESC')
    .all() as PromoCodeRow[];

  const totalCodes = codes.length;
  const activeCodes = codes.filter(
    (c) =>
      c.is_active === 1 &&
      !isPromoExpired(c.expires_at) &&
      (c.max_uses === null || c.used_count < c.max_uses)
  ).length;
  const free100Codes = codes.filter((c) => c.discount_pct === 100 && c.is_active === 1).length;
  const totalRedemptions = codes.reduce((acc, c) => acc + (c.used_count || 0), 0);

  const recentRedemptions = db
    .prepare(
      `SELECT
         r.id,
         r.promo_code_id,
         COALESCE(p.code, 'CODE SUPPRIMÉ') AS code,
         r.user_id,
         COALESCE(u.username, 'Utilisateur supprimé') AS username,
         COALESCE(u.email, '—') AS email,
         r.plan,
         r.discount_pct,
         r.created_at
       FROM promo_redemptions r
       LEFT JOIN promo_codes p ON p.id = r.promo_code_id
       LEFT JOIN users u ON u.id = r.user_id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 30`
    )
    .all() as PromoRedemptionRow[];

  res.json({
    kpis: {
      total_codes: totalCodes,
      active_codes: activeCodes,
      total_redemptions: totalRedemptions,
      free_100_codes: free100Codes,
    },
    codes,
    recent_redemptions: recentRedemptions,
  });
});

promoAdminRouter.post('/', (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as {
    code?: string;
    prefix?: string;
    label?: string;
    discount_pct?: number | string;
    applies_to_plan?: string;
    max_uses?: number | string | null;
    expires_at?: string | null;
    is_active?: boolean | number;
  };

  const discountPct = Number(body.discount_pct);
  if (!Number.isInteger(discountPct) || discountPct < 1 || discountPct > 100) {
    res.status(400).json({ error: 'La réduction doit être un entier compris entre 1 et 100 %.' });
    return;
  }

  const appliesToPlan = parsePlanScope(body.applies_to_plan);
  if (!appliesToPlan) {
    res.status(400).json({ error: 'Plan ciblé invalide (all, pro ou coach_pro).' });
    return;
  }

  const maxUsesParsed = parseMaxUses(body.max_uses);
  if (!maxUsesParsed.ok) {
    res.status(400).json({ error: maxUsesParsed.error });
    return;
  }

  const expiresParsed = parseExpiresAt(body.expires_at);
  if (!expiresParsed.ok) {
    res.status(400).json({ error: expiresParsed.error });
    return;
  }

  const rawCode = String(body.code || '').trim().toUpperCase();
  let finalCode: string;
  if (!rawCode) {
    finalCode = generateRandomPromoCode(body.prefix);
  } else {
    if (!/^[A-Z0-9_-]{3,32}$/.test(rawCode)) {
      res.status(400).json({
        error: 'Le code doit contenir entre 3 et 32 caractères (lettres, chiffres, tirets ou underscores).',
      });
      return;
    }
    const existing = db.prepare('SELECT id FROM promo_codes WHERE code = ?').get(rawCode) as
      | { id: number }
      | undefined;
    if (existing) {
      res.status(409).json({ error: `Le code « ${rawCode} » existe déjà.` });
      return;
    }
    finalCode = rawCode;
  }

  const label =
    String(body.label || '').trim() ||
    (discountPct === 100 ? 'Accès offert (−100 %)' : `Remise −${discountPct} %`);
  const isActive = body.is_active === false || body.is_active === 0 ? 0 : 1;
  const now = new Date().toISOString();

  const result = db
    .prepare(
      `INSERT INTO promo_codes (
         code, label, discount_pct, applies_to_plan, max_uses, used_count, expires_at, is_active, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
    )
    .run(
      finalCode,
      label,
      discountPct,
      appliesToPlan,
      maxUsesParsed.value,
      expiresParsed.value,
      isActive,
      req.user!.id,
      now
    );

  const created = db
    .prepare('SELECT * FROM promo_codes WHERE id = ?')
    .get(result.lastInsertRowid) as PromoCodeRow;

  logPromoAudit(
    req.user!.id,
    req.user!.username,
    'CREATE_PROMO',
    `${created.code} (−${created.discount_pct} %, plan: ${created.applies_to_plan})`
  );

  res.status(201).json({ promo: created });
});

promoAdminRouter.post('/generate-batch', (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as {
    count?: number | string;
    prefix?: string;
    label?: string;
    discount_pct?: number | string;
    applies_to_plan?: string;
    max_uses?: number | string | null;
    expires_at?: string | null;
  };

  const count = body.count === undefined ? 5 : Number(body.count);
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    res.status(400).json({ error: 'Le nombre de codes par lot doit être compris entre 1 et 20.' });
    return;
  }

  const discountPct = Number(body.discount_pct ?? 100);
  if (!Number.isInteger(discountPct) || discountPct < 1 || discountPct > 100) {
    res.status(400).json({ error: 'La réduction doit être un entier compris entre 1 et 100 %.' });
    return;
  }

  const appliesToPlan = parsePlanScope(body.applies_to_plan);
  if (!appliesToPlan) {
    res.status(400).json({ error: 'Plan ciblé invalide (all, pro ou coach_pro).' });
    return;
  }

  const maxUsesRaw = body.max_uses === undefined ? 1 : body.max_uses;
  const maxUsesParsed = parseMaxUses(maxUsesRaw);
  if (!maxUsesParsed.ok) {
    res.status(400).json({ error: maxUsesParsed.error });
    return;
  }

  const expiresParsed = parseExpiresAt(body.expires_at);
  if (!expiresParsed.ok) {
    res.status(400).json({ error: expiresParsed.error });
    return;
  }

  const label =
    String(body.label || '').trim() ||
    (discountPct === 100
      ? 'Lot accès offert (−100 %)'
      : `Lot promo (−${discountPct} %)`);
  const now = new Date().toISOString();

  const insertStmt = db.prepare(
    `INSERT INTO promo_codes (
       code, label, discount_pct, applies_to_plan, max_uses, used_count, expires_at, is_active, created_by, created_at
     ) VALUES (?, ?, ?, ?, ?, 0, ?, 1, ?, ?)`
  );
  const selectById = db.prepare('SELECT * FROM promo_codes WHERE id = ?');

  const createdCodes = db.transaction(() => {
    const out: PromoCodeRow[] = [];
    for (let i = 0; i < count; i++) {
      const code = generateRandomPromoCode(body.prefix);
      const info = insertStmt.run(
        code,
        label,
        discountPct,
        appliesToPlan,
        maxUsesParsed.value,
        expiresParsed.value,
        req.user!.id,
        now
      );
      const row = selectById.get(info.lastInsertRowid) as PromoCodeRow;
      out.push(row);
    }
    return out;
  })();

  logPromoAudit(
    req.user!.id,
    req.user!.username,
    'BATCH_CREATE_PROMO',
    `${createdCodes.length} codes (−${discountPct} %, max: ${maxUsesParsed.value ?? '∞'})`
  );

  res.status(201).json({
    count: createdCodes.length,
    codes: createdCodes,
  });
});

promoAdminRouter.patch('/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Identifiant de code promo invalide.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) as
    | PromoCodeRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Code promo introuvable.' });
    return;
  }

  const body = (req.body || {}) as {
    is_active?: boolean | number;
    max_uses?: number | string | null;
    expires_at?: string | null;
    label?: string;
    discount_pct?: number | string;
    applies_to_plan?: string;
  };

  let nextActive = existing.is_active;
  if (body.is_active !== undefined) {
    nextActive = body.is_active === true || body.is_active === 1 ? 1 : 0;
  }

  let nextMaxUses = existing.max_uses;
  if (body.max_uses !== undefined) {
    const parsed = parseMaxUses(body.max_uses);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    nextMaxUses = parsed.value;
  }

  let nextExpiresAt = existing.expires_at;
  if (body.expires_at !== undefined) {
    const parsed = parseExpiresAt(body.expires_at);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    nextExpiresAt = parsed.value;
  }

  let nextLabel = existing.label;
  if (body.label !== undefined) {
    const trimmed = String(body.label).trim();
    if (!trimmed) {
      res.status(400).json({ error: 'Le libellé ne peut pas être vide.' });
      return;
    }
    nextLabel = trimmed;
  }

  let nextDiscountPct = existing.discount_pct;
  if (body.discount_pct !== undefined) {
    const pct = Number(body.discount_pct);
    if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
      res.status(400).json({ error: 'La réduction doit être un entier compris entre 1 et 100 %.' });
      return;
    }
    nextDiscountPct = pct;
  }

  let nextPlan = existing.applies_to_plan;
  if (body.applies_to_plan !== undefined) {
    const parsedPlan = parsePlanScope(body.applies_to_plan);
    if (!parsedPlan) {
      res.status(400).json({ error: 'Plan ciblé invalide (all, pro ou coach_pro).' });
      return;
    }
    nextPlan = parsedPlan;
  }

  db.prepare(
    `UPDATE promo_codes
     SET is_active = ?, max_uses = ?, expires_at = ?, label = ?, discount_pct = ?, applies_to_plan = ?
     WHERE id = ?`
  ).run(nextActive, nextMaxUses, nextExpiresAt, nextLabel, nextDiscountPct, nextPlan, id);

  const updated = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) as PromoCodeRow;

  logPromoAudit(
    req.user!.id,
    req.user!.username,
    'UPDATE_PROMO',
    `${updated.code} (actif: ${updated.is_active ? 'oui' : 'non'}, −${updated.discount_pct} %)`
  );

  res.json({ promo: updated });
});

promoAdminRouter.delete('/:id', (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Identifiant de code promo invalide.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) as
    | PromoCodeRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Code promo introuvable.' });
    return;
  }

  db.transaction(() => {
    db.prepare('DELETE FROM promo_redemptions WHERE promo_code_id = ?').run(id);
    db.prepare('DELETE FROM promo_codes WHERE id = ?').run(id);
  })();

  logPromoAudit(
    req.user!.id,
    req.user!.username,
    'DELETE_PROMO',
    `${existing.code} (${existing.used_count} utilisation${existing.used_count > 1 ? 's' : ''})`
  );

  res.json({ ok: true });
});
