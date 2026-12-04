import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { db } from './db.js';
import { hashPassword } from './auth.js';

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_REQUESTS = 25;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const authRateLimitMap = new Map<string, RateLimitEntry>();

export function rateLimitAuth(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  // Opportunistic cleanup to keep memory bounded
  if (authRateLimitMap.size > 5000) {
    for (const [key, entry] of authRateLimitMap.entries()) {
      if (entry.resetAt <= now) {
        authRateLimitMap.delete(key);
      }
    }
  }

  const existing = authRateLimitMap.get(ip);
  if (!existing || existing.resetAt <= now) {
    authRateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    next();
    return;
  }

  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
    return;
  }

  existing.count += 1;
  next();
}

export const passwordResetRouter = Router();

passwordResetRouter.post('/forgot-password', (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'Veuillez renseigner une adresse email valide.' });
    return;
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined;
  let devResetToken: string | undefined;

  if (user) {
    const token = `C28R-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(user.id);
      db.prepare(
        'INSERT INTO password_reset_tokens (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      ).run(token, user.id, expiresAt.toISOString(), now.toISOString());
    });
    tx();

    if (!process.env.SMTP_HOST) {
      devResetToken = token;
    }
  }

  const payload: { ok: boolean; message: string; dev_reset_token?: string } = {
    ok: true,
    message: 'Si un compte existe, un code de réinitialisation a été généré.',
  };
  if (devResetToken) {
    payload.dev_reset_token = devResetToken;
  }

  res.status(200).json(payload);
});

passwordResetRouter.post('/reset-password', (req: Request, res: Response) => {
  const token = String(req.body?.token || '').trim().toUpperCase();
  const newPassword = String(req.body?.new_password || '');

  if (!token) {
    res.status(400).json({ error: 'Code de réinitialisation requis.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
    return;
  }

  const row = db
    .prepare('SELECT token, user_id, expires_at FROM password_reset_tokens WHERE token = ?')
    .get(token) as { token: string; user_id: number; expires_at: string } | undefined;

  if (!row) {
    res.status(400).json({ error: 'Code de réinitialisation invalide ou expiré.' });
    return;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM password_reset_tokens WHERE token = ?').run(row.token);
    res.status(400).json({ error: 'Ce code a expiré. Veuillez en demander un nouveau.' });
    return;
  }

  const passwordHash = hashPassword(newPassword);
  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, row.user_id);
    db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(row.user_id);
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(row.user_id);
  });
  tx();

  res.status(200).json({ ok: true });
});
