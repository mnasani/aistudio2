import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import {
  ALL_PERMISSION_KEYS,
  parsePermissionsJson,
  userHasAnyPermission,
  userHasPermission,
  type PermissionKey,
} from '../shared/permissions.ts';

export interface AuthenticatedUser {
  id: number;
  username: string;
  fullName: string;
  role: string;
  permissions: PermissionKey[];
  isActive: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionToken?: string;
    }
  }
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function timingSafeStringCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

export function hasAnyAdminAccount(): boolean {
  const row = db
    .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'مدير النظام' AND is_active = 1")
    .get() as { c: number };
  return row.c > 0;
}

export function needsFirstRunSetup(): boolean {
  return !isEnvPasscodeConfigured() && !hasAnyAdminAccount();
}

export function createSession(user: Pick<AuthenticatedUser, 'id' | 'username' | 'fullName' | 'role'>): string {
  // Clean expired sessions opportunistically
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare(`
    INSERT INTO sessions (token, user_id, username, full_name, role, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, user.id, user.username, user.fullName, user.role, expiresAt);
  return token;
}

export function revokeSession(token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function revokeSessionsForUser(userId: number): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function getSessionUser(token: string): AuthenticatedUser | null {
  const row = db
    .prepare('SELECT user_id, username, full_name, role, expires_at FROM sessions WHERE token = ?')
    .get(token) as
    | { user_id: number; username: string; full_name: string; role: string; expires_at: number }
    | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  // Env ADMIN_PASSCODE virtual admin session (id = 0)
  if (row.user_id === 0) {
    return {
      id: 0,
      username: row.username,
      fullName: row.full_name,
      role: 'مدير النظام',
      permissions: [...ALL_PERMISSION_KEYS],
      isActive: true,
    };
  }

  // Always resolve live permissions & active status from SQLite so revocations apply immediately
  const liveUser = db
    .prepare('SELECT id, username, full_name, role, permissions_json, is_active FROM users WHERE id = ? LIMIT 1')
    .get(row.user_id) as
    | {
        id: number;
        username: string;
        full_name: string;
        role: string;
        permissions_json: string;
        is_active: number;
      }
    | undefined;

  if (!liveUser || liveUser.is_active !== 1) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return {
    id: liveUser.id,
    username: liveUser.username,
    fullName: liveUser.full_name,
    role: liveUser.role,
    permissions: parsePermissionsJson(liveUser.permissions_json, liveUser.role),
    isActive: true,
  };
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
    return;
  }
  const user = getSessionUser(token);
  if (!user) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة أو تم تعطيل الحساب، يرجى تسجيل الدخول مجدداً' });
    return;
  }
  req.user = user;
  req.sessionToken = token;
  next();
}

export function requireRoles(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'غير مصرح' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء' });
      return;
    }
    next();
  };
}

export function requirePermissions(...required: PermissionKey[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'غير مصرح' });
      return;
    }
    const allowed = required.every((perm) => userHasPermission(req.user, perm));
    if (!allowed) {
      res.status(403).json({ error: 'حسابك لا يملك الصلاحية المطلوبة لتنفيذ هذا الإجراء' });
      return;
    }
    next();
  };
}

export function requireAnyPermission(...allowedList: PermissionKey[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'غير مصرح' });
      return;
    }
    if (!userHasAnyPermission(req.user, allowedList)) {
      res.status(403).json({ error: 'حسابك لا يملك الصلاحية المطلوبة للوصول إلى هذا القسم' });
      return;
    }
    next();
  };
}
