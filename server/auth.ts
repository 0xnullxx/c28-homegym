import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.js';

export const SESSION_COOKIE_NAME = 'c28_session';
const SAFE_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getSessionTtlSeconds(role: UserRole, rememberMe: boolean): { dbTtlSec: number; cookieMaxAge: number | null } {
  if (role === 'admin') {
    const sec = 4 * 60 * 60; // 4 heures
    return { dbTtlSec: sec, cookieMaxAge: sec };
  }
  if (role === 'coach') {
    const sec = 24 * 60 * 60; // 24 heures
    return { dbTtlSec: sec, cookieMaxAge: sec };
  }
  if (!rememberMe) {
    // Cookie de session (expire à la fermeture du navigateur), TTL serveur 12h
    return { dbTtlSec: 12 * 60 * 60, cookieMaxAge: null };
  }
  const sec = 30 * 24 * 60 * 60; // 30 jours pour athlète PWA
  return { dbTtlSec: sec, cookieMaxAge: sec };
}

export type UserRole = 'user' | 'coach' | 'admin';
export type UserPlan = 'free' | 'pro' | 'coach_pro' | 'vip';

export interface SafeUser {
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
  main_goal: string;
  avatar_color: string;
  leaderboard_opt_in: number;
  email_notifications: number;
  marketing_opt_in: number;
  terms_accepted_at: string | null;
  created_at: string;
}

export function generateCoachCode(userId: number): string {
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += SAFE_CODE_CHARS[bytes[i] % SAFE_CODE_CHARS.length];
  }
  return `C28-${String(userId).padStart(2, '0')}${suffix}`;
}

export interface AuthedRequest extends Request {
  user?: SafeUser;
  sessionToken?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function createSession(userId: number, res: Response, role: UserRole = 'user', rememberMe = true): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const { dbTtlSec, cookieMaxAge } = getSessionTtlSeconds(role, rememberMe);
  const expires = new Date(now.getTime() + dbTtlSec * 1000);
  db.prepare('INSERT INTO auth_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    now.toISOString(),
    expires.toISOString()
  );

  const maxAgePart = cookieMaxAge !== null ? `; Max-Age=${cookieMaxAge}` : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${maxAgePart}`
  );
  return token;
}

export function clearAllUserSessions(userId: number, res: Response): void {
  db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(userId);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function clearSession(req: AuthedRequest, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (token) {
    db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
  }
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function getSafeUserById(userId: number): SafeUser | null {
  const row = db
    .prepare(
      `SELECT id, email, username, role, plan, is_suspended, leaderboard_banned, coach_code, weekly_goal, body_weight, experience_level, main_goal, avatar_color, leaderboard_opt_in, email_notifications, marketing_opt_in, terms_accepted_at, created_at
       FROM users WHERE id = ?`
    )
    .get(userId) as SafeUser | undefined;
  return row ?? null;
}

export function resolveSessionUser(req: AuthedRequest): SafeUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT u.id, u.email, u.username, u.role, u.plan, u.is_suspended, u.leaderboard_banned, u.coach_code, u.weekly_goal, u.body_weight, u.experience_level, u.main_goal, u.avatar_color, u.leaderboard_opt_in, u.email_notifications, u.marketing_opt_in, u.terms_accepted_at, u.created_at, s.expires_at
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as (SafeUser & { expires_at: string }) | undefined;

  if (!row) return null;
  if (row.is_suspended) {
    db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
    return null;
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
    return null;
  }

  req.sessionToken = token;
  const { expires_at: _exp, ...safeUser } = row;
  req.user = safeUser;
  return safeUser;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = resolveSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentification requise' });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentification requise' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Accès réservé à un rôle supérieur' });
      return;
    }
    next();
  };
}
