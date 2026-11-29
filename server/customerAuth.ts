import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export interface AuthenticatedCustomer {
  id: number;
  name: string;
  email: string;
  phone: string;
  city: string;
  deliveryZone: 'city' | 'suburb' | 'province';
  address: string;
  shippingNotes: string;
  emailOptIn: boolean;
  ordersCount: number;
  totalSpent: number;
  loyaltyPoints: number;
  lifetimePoints: number;
  totalVisitSeconds: number;
  visitCount: number;
  lastVisitAt: string | null;
  lastOrderDate: string | null;
  createdAt: string;
}

declare global {
  namespace Express {
    interface Request {
      customer?: AuthenticatedCustomer;
      customerSessionToken?: string;
    }
  }
}

const CUSTOMER_SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export function mapCustomerAccountRow(row: Record<string, unknown>): AuthenticatedCustomer {
  const zoneRaw = String(row.delivery_zone ?? 'city');
  const deliveryZone: 'city' | 'suburb' | 'province' =
    zoneRaw === 'suburb' || zoneRaw === 'province' ? zoneRaw : 'city';

  return {
    id: Number(row.id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    city: String(row.city ?? ''),
    deliveryZone,
    address: String(row.address ?? ''),
    shippingNotes: String(row.shipping_notes ?? ''),
    emailOptIn: Number(row.email_opt_in ?? 1) === 1,
    ordersCount: Number(row.orders_count ?? 0),
    totalSpent: Number(row.total_spent ?? 0),
    loyaltyPoints: Number(row.loyalty_points ?? 0),
    lifetimePoints: Number(row.lifetime_points ?? 0),
    totalVisitSeconds: Number(row.total_visit_seconds ?? 0),
    visitCount: Number(row.visit_count ?? 0),
    lastVisitAt: row.last_visit_at ? String(row.last_visit_at) : null,
    lastOrderDate: row.last_order_date ? String(row.last_order_date) : null,
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
  };
}

export function createCustomerSession(customerId: number): string {
  db.prepare('DELETE FROM customer_sessions WHERE expires_at < ?').run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + CUSTOMER_SESSION_TTL_MS;
  db.prepare('INSERT INTO customer_sessions (token, customer_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    customerId,
    expiresAt
  );
  return token;
}

export function revokeCustomerSession(token: string): void {
  db.prepare('DELETE FROM customer_sessions WHERE token = ?').run(token);
}

export function getSessionCustomer(token: string): AuthenticatedCustomer | null {
  const sess = db
    .prepare('SELECT customer_id, expires_at FROM customer_sessions WHERE token = ? LIMIT 1')
    .get(token) as { customer_id: number; expires_at: number } | undefined;

  if (!sess) return null;
  if (sess.expires_at < Date.now()) {
    db.prepare('DELETE FROM customer_sessions WHERE token = ?').run(token);
    return null;
  }

  const row = db
    .prepare("SELECT * FROM customers WHERE id = ? AND TRIM(email) != '' LIMIT 1")
    .get(sess.customer_id) as Record<string, unknown> | undefined;

  if (!row) {
    db.prepare('DELETE FROM customer_sessions WHERE token = ?').run(token);
    return null;
  }

  return mapCustomerAccountRow(row);
}

export function extractCustomerToken(req: Request): string | null {
  const customHeader = req.headers['x-customer-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  return null;
}

export function requireCustomerAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractCustomerToken(req);
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول إلى حسابك أولاً' });
    return;
  }
  const customer = getSessionCustomer(token);
  if (!customer) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً' });
    return;
  }
  req.customer = customer;
  req.customerSessionToken = token;
  next();
}

export function optionalCustomerAuth(req: Request, _res: Response, next: NextFunction): void {
  const customHeader = req.headers['x-customer-token'];
  const token = typeof customHeader === 'string' ? customHeader.trim() : '';
  if (token) {
    const customer = getSessionCustomer(token);
    if (customer) {
      req.customer = customer;
      req.customerSessionToken = token;
    }
  }
  next();
}
