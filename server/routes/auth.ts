import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.ts';
import {
  ALL_PERMISSION_KEYS,
  getDefaultPermissionsForRole,
  parsePermissionsJson,
} from '../../shared/permissions.ts';
import {
  createSession,
  hashPassword,
  isEnvPasscodeConfigured,
  needsFirstRunSetup,
  requireAuth,
  revokeSession,
  timingSafeStringCompare,
  verifyPassword,
} from '../auth.ts';

export const authRouter = Router();

const setupAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'يرجى إدخال الاسم الكامل').max(80),
  username: z
    .string()
    .trim()
    .min(3, 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'اسم المستخدم يقبل أحرف إنجليزية وأرقام فقط'),
  password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل').max(128),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'يرجى إدخال اسم المستخدم').max(60),
  password: z.string().min(1, 'يرجى إدخال كلمة المرور').max(128),
});

authRouter.get('/status', (_req, res) => {
  res.json({
    needsSetup: needsFirstRunSetup(),
    envPasscodeConfigured: isEnvPasscodeConfigured(),
  });
});

// One-time first-run admin setup (atomically locks once claimed or when ADMIN_PASSCODE is set)
authRouter.post('/setup-admin', (req, res) => {
  if (!needsFirstRunSetup()) {
    res.status(403).json({ error: 'تم إعداد حساب المدير مسبقاً' });
    return;
  }

  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات غير صالحة' });
    return;
  }

  const { fullName, username, password } = parsed.data;
  const passwordHash = hashPassword(password);
  const adminPermissions = getDefaultPermissionsForRole('مدير النظام');

  try {
    const created = db.transaction(() => {
      if (!needsFirstRunSetup()) {
        throw new Error('ALREADY_CLAIMED');
      }
      const info = db
        .prepare(`
          INSERT INTO users (full_name, username, password_hash, role, permissions_json, is_active)
          VALUES (?, ?, ?, 'مدير النظام', ?, 1)
        `)
        .run(fullName, username, passwordHash, JSON.stringify(adminPermissions));

      return {
        id: Number(info.lastInsertRowid),
        fullName,
        username,
        role: 'مدير النظام' as const,
        permissions: adminPermissions,
        isActive: true,
      };
    })();

    const token = createSession(created);
    res.status(201).json({ token, user: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
      res.status(403).json({ error: 'تم إعداد حساب المدير مسبقاً' });
      return;
    }
    res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل' });
  }
});

authRouter.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الدخول غير صالحة' });
    return;
  }

  const { username, password } = parsed.data;

  // Server-configured ADMIN_PASSCODE overrides fallback admin credentials when set
  if (isEnvPasscodeConfigured() && username.toLowerCase() === 'admin') {
    const envPass = process.env.ADMIN_PASSCODE!.trim();
    if (timingSafeStringCompare(password, envPass)) {
      const dbAdmin = db
        .prepare("SELECT id, full_name, username, role, permissions_json, is_active FROM users WHERE LOWER(username) = 'admin' LIMIT 1")
        .get() as
        | {
            id: number;
            full_name: string;
            username: string;
            role: string;
            permissions_json: string;
            is_active: number;
          }
        | undefined;

      const user = dbAdmin
        ? {
            id: dbAdmin.id,
            fullName: dbAdmin.full_name,
            username: dbAdmin.username,
            role: dbAdmin.role,
            permissions: [...ALL_PERMISSION_KEYS],
            isActive: true,
          }
        : {
            id: 0,
            fullName: 'المدير العام',
            username: 'admin',
            role: 'مدير النظام',
            permissions: [...ALL_PERMISSION_KEYS],
            isActive: true,
          };

      const token = createSession(user);
      res.json({ token, user });
      return;
    }
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    return;
  }

  const userRow = db
    .prepare(
      'SELECT id, full_name, username, password_hash, role, permissions_json, is_active FROM users WHERE username = ? LIMIT 1'
    )
    .get(username) as
    | {
        id: number;
        full_name: string;
        username: string;
        password_hash: string;
        role: string;
        permissions_json: string;
        is_active: number;
      }
    | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    return;
  }

  if (userRow.is_active !== 1) {
    res.status(403).json({ error: 'هذا الحساب موقوف مؤقتاً من قِبل مدير النظام' });
    return;
  }

  const user = {
    id: userRow.id,
    fullName: userRow.full_name,
    username: userRow.username,
    role: userRow.role,
    permissions: parsePermissionsJson(userRow.permissions_json, userRow.role),
    isActive: true,
  };
  const token = createSession(user);
  res.json({ token, user });
});

// Active accounts list for the Switch User modal (does not expose granular permission matrices)
authRouter.get('/switchable-users', requireAuth, (_req, res) => {
  const rows = db
    .prepare('SELECT id, full_name, username, role FROM users WHERE is_active = 1 ORDER BY id ASC')
    .all() as { id: number; full_name: string; username: string; role: string }[];

  res.json({
    users: rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      username: r.username,
      role: r.role,
    })),
  });
});

authRouter.post('/switch', requireAuth, (req, res) => {
  const schema = z.object({
    userId: z.number().int().positive(),
    password: z.string().min(1, 'يرجى إدخال كلمة المرور').max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات غير صالحة' });
    return;
  }

  const { userId, password } = parsed.data;
  const targetRow = db
    .prepare(
      'SELECT id, full_name, username, password_hash, role, permissions_json, is_active FROM users WHERE id = ? LIMIT 1'
    )
    .get(userId) as
    | {
        id: number;
        full_name: string;
        username: string;
        password_hash: string;
        role: string;
        permissions_json: string;
        is_active: number;
      }
    | undefined;

  if (!targetRow) {
    res.status(404).json({ error: 'المستخدم غير موجود' });
    return;
  }

  if (targetRow.is_active !== 1) {
    res.status(403).json({ error: 'هذا الحساب موقوف مؤقتاً من قِبل مدير النظام' });
    return;
  }

  let valid = false;
  if (isEnvPasscodeConfigured() && targetRow.username.toLowerCase() === 'admin') {
    valid = timingSafeStringCompare(password, process.env.ADMIN_PASSCODE!.trim());
  } else {
    valid = verifyPassword(password, targetRow.password_hash);
  }

  if (!valid) {
    res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
    return;
  }

  if (req.sessionToken) {
    revokeSession(req.sessionToken);
  }

  const user = {
    id: targetRow.id,
    fullName: targetRow.full_name,
    username: targetRow.username,
    role: targetRow.role,
    permissions: parsePermissionsJson(targetRow.permissions_json, targetRow.role),
    isActive: true,
  };
  const token = createSession(user);
  res.json({ token, user });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.post('/logout', requireAuth, (req, res) => {
  if (req.sessionToken) {
    revokeSession(req.sessionToken);
  }
  res.json({ ok: true });
});
