import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  adjustCustomerLoyaltyPoints,
  db,
  getAppSettings,
  getCatalogPreferenceOptions,
  getCustomerPreferences,
  getDefaultEtaForOrder,
  getDefaultLocationForStatus,
  getOrderTrackingDetails,
  getProductReviewsSummary,
  getRecommendedProductsForCustomer,
  hasCustomerPurchasedProduct,
  mapProductRow,
  upsertCustomerPreferences,
} from '../db.ts';
import { hashPassword, verifyPassword } from '../auth.ts';
import {
  createCustomerSession,
  mapCustomerAccountRow,
  requireCustomerAuth,
  revokeCustomerSession,
} from '../customerAuth.ts';

export const customerRouter = Router();

// Simple in-memory rate limit per IP for login/register brute-force defense
const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkCustomerAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = authRateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    authRateBuckets.set(ip, { count: 1, resetAt: now + 10 * 60_000 });
    return true;
  }
  if (bucket.count >= 25) {
    return false;
  }
  bucket.count += 1;
  return true;
}

const registerSchema = z.object({
  name: z.string().trim().min(2, 'يرجى إدخال الاسم الكامل').max(120),
  email: z.string().trim().email('يرجى إدخال بريد إلكتروني صحيح').max(160),
  phone: z.string().trim().min(6, 'يرجى إدخال رقم هاتف صحيح').max(30),
  password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل').max(128),
  city: z.string().trim().max(80).optional().default(''),
  deliveryZone: z.enum(['city', 'suburb', 'province']).optional().default('city'),
  address: z.string().trim().max(260).optional().default(''),
  emailOptIn: z.boolean().optional().default(true),
  guestWishlist: z.array(z.number().int().positive()).max(100).optional().default([]),
});

const loginSchema = z.object({
  email: z.string().trim().email('يرجى إدخال بريد إلكتروني صحيح').max(160),
  password: z.string().min(1, 'يرجى إدخال كلمة المرور').max(128),
  guestWishlist: z.array(z.number().int().positive()).max(100).optional().default([]),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, 'يرجى إدخال الاسم الكامل').max(120),
  phone: z.string().trim().min(6, 'يرجى إدخال رقم هاتف صحيح').max(30),
  city: z.string().trim().max(80).default(''),
  deliveryZone: z.enum(['city', 'suburb', 'province']).default('city'),
  address: z.string().trim().max(260).default(''),
  shippingNotes: z.string().trim().max(260).default(''),
  emailOptIn: z.boolean(),
});

function mergeWishlistIds(customerId: number, productIds: number[]): number[] {
  if (productIds.length > 0) {
    const validProdStmt = db.prepare('SELECT id FROM products WHERE id = ?');
    const insertWish = db.prepare(
      'INSERT OR IGNORE INTO customer_wishlist (customer_id, product_id) VALUES (?, ?)'
    );
    db.transaction(() => {
      for (const pid of productIds) {
        if (validProdStmt.get(pid)) {
          insertWish.run(customerId, pid);
        }
      }
    })();
  }
  const rows = db
    .prepare('SELECT product_id FROM customer_wishlist WHERE customer_id = ? ORDER BY created_at DESC')
    .all(customerId) as { product_id: number }[];
  return rows.map((r) => r.product_id);
}

function recordVisitStart(customerId: number): string {
  const sessionKey = crypto.randomBytes(12).toString('hex');
  db.transaction(() => {
    db.prepare(
      'INSERT INTO customer_visits (customer_id, session_key, duration_seconds, pages_viewed, last_path) VALUES (?, ?, 0, 1, ?)'
    ).run(customerId, sessionKey, '/');
    db.prepare(
      "UPDATE customers SET visit_count = visit_count + 1, last_visit_at = datetime('now') WHERE id = ?"
    ).run(customerId);
  })();
  return sessionKey;
}

// 1. REGISTER
customerRouter.post('/auth/register', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkCustomerAuthRateLimit(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة جداً، يرجى الانتظار بضع دقائق ثم المحاولة مجدداً' });
    return;
  }

  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات التسجيل غير مكتملة' });
    return;
  }

  const { name, phone, password, city, deliveryZone, address, emailOptIn, guestWishlist } = parsed.data;
  const email = parsed.data.email.toLowerCase();

  const existingByEmail = db
    .prepare('SELECT id FROM customers WHERE LOWER(email) = ? LIMIT 1')
    .get(email) as { id: number } | undefined;

  if (existingByEmail) {
    res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل مسبقاً، يمكنك تسجيل الدخول مباشرة' });
    return;
  }

  const passwordHash = hashPassword(password);

  try {
    const customerId = db.transaction(() => {
      // If an existing CRM customer record matches this phone and has no account yet, upgrade & link it
      const existingByPhone = db
        .prepare("SELECT id FROM customers WHERE phone = ? AND TRIM(email) = '' LIMIT 1")
        .get(phone) as { id: number } | undefined;

      let id: number;
      if (existingByPhone) {
        id = existingByPhone.id;
        db.prepare(`
          UPDATE customers
          SET name = ?,
              email = ?,
              password_hash = ?,
              city = CASE WHEN ? != '' THEN ? ELSE city END,
              delivery_zone = ?,
              address = CASE WHEN ? != '' THEN ? ELSE address END,
              email_opt_in = ?
          WHERE id = ?
        `).run(name, email, passwordHash, city, city, deliveryZone, address, address, emailOptIn ? 1 : 0, id);
      } else {
        const info = db
          .prepare(`
            INSERT INTO customers (name, email, phone, password_hash, city, delivery_zone, address, email_opt_in)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(name, email, phone, passwordHash, city, deliveryZone, address, emailOptIn ? 1 : 0);
        id = Number(info.lastInsertRowid);
      }

      // Link any prior online orders matching this phone to the newly registered customer
      db.prepare('UPDATE online_orders SET customer_id = ? WHERE phone = ? AND customer_id IS NULL').run(
        id,
        phone
      );

      // Welcome bonus: 25 loyalty points for joining Modana Club
      adjustCustomerLoyaltyPoints(id, 25, 'مكافأة ترحيبية عند إنشاء حساب عميل جديد', null);

      return id;
    })();

    const token = createCustomerSession(customerId);
    const visitKey = recordVisitStart(customerId);
    const wishlistIds = mergeWishlistIds(customerId, guestWishlist);
    const freshRow = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<
      string,
      unknown
    >;

    res.status(201).json({
      token,
      visitKey,
      customer: mapCustomerAccountRow(freshRow),
      wishlistIds,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إنشاء الحساب حالياً' });
  }
});

// 2. LOGIN
customerRouter.post('/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkCustomerAuthRateLimit(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة جداً، يرجى الانتظار بضع دقائق ثم المحاولة مجدداً' });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الدخول غير صالحة' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const row = db
    .prepare('SELECT * FROM customers WHERE LOWER(email) = ? LIMIT 1')
    .get(email) as Record<string, unknown> | undefined;

  const storedHash = row ? String(row.password_hash ?? '') : '';
  if (!row || !storedHash || !verifyPassword(parsed.data.password, storedHash)) {
    res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
    return;
  }

  const customerId = Number(row.id);
  const token = createCustomerSession(customerId);
  const visitKey = recordVisitStart(customerId);
  const wishlistIds = mergeWishlistIds(customerId, parsed.data.guestWishlist);
  const freshRow = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<
    string,
    unknown
  >;

  res.json({
    token,
    visitKey,
    customer: mapCustomerAccountRow(freshRow),
    wishlistIds,
  });
});

// 3. LOGOUT
customerRouter.post('/auth/logout', requireCustomerAuth, (req, res) => {
  if (req.customerSessionToken) {
    revokeCustomerSession(req.customerSessionToken);
  }
  res.json({ ok: true });
});

// 4. CURRENT CUSTOMER PROFILE
customerRouter.get('/me', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  const wishlistRows = db
    .prepare('SELECT product_id FROM customer_wishlist WHERE customer_id = ? ORDER BY created_at DESC')
    .all(customerId) as { product_id: number }[];
  res.json({
    customer: req.customer,
    wishlistIds: wishlistRows.map((r) => r.product_id),
  });
});

// 5. UPDATE SHIPPING PROFILE & EMAIL SUBSCRIPTION PREFERENCE
customerRouter.put('/profile', requireCustomerAuth, (req, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الملف الشخصي غير صالحة' });
    return;
  }

  const customerId = req.customer!.id;
  const { name, phone, city, deliveryZone, address, shippingNotes, emailOptIn } = parsed.data;

  db.prepare(`
    UPDATE customers
    SET name = ?, phone = ?, city = ?, delivery_zone = ?, address = ?, shipping_notes = ?, email_opt_in = ?
    WHERE id = ?
  `).run(name, phone, city, deliveryZone, address, shippingNotes, emailOptIn ? 1 : 0, customerId);

  const freshRow = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<
    string,
    unknown
  >;

  res.json({ customer: mapCustomerAccountRow(freshRow) });
});

// 6. VISIT DURATION HEARTBEAT & HISTORY
const heartbeatSchema = z.object({
  visitKey: z.string().trim().min(4).max(64),
  deltaSeconds: z.number().int().min(0).max(60),
  path: z.string().trim().max(160).optional().default('/'),
  pageChanged: z.boolean().optional().default(false),
});

customerRouter.post('/visits/heartbeat', requireCustomerAuth, (req, res) => {
  const parsed = heartbeatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false });
    return;
  }

  const customerId = req.customer!.id;
  const { visitKey, deltaSeconds, path: rawPath, pageChanged } = parsed.data;
  const cleanPath = rawPath.startsWith('/') ? rawPath.slice(0, 160) : '/';

  const existing = db
    .prepare('SELECT id FROM customer_visits WHERE customer_id = ? AND session_key = ? LIMIT 1')
    .get(customerId, visitKey) as { id: number } | undefined;

  db.transaction(() => {
    if (existing) {
      db.prepare(`
        UPDATE customer_visits
        SET duration_seconds = duration_seconds + ?,
            pages_viewed = pages_viewed + ?,
            last_path = ?,
            last_active_at = datetime('now')
        WHERE id = ?
      `).run(deltaSeconds, pageChanged ? 1 : 0, cleanPath, existing.id);
    } else {
      db.prepare(`
        INSERT INTO customer_visits (customer_id, session_key, duration_seconds, pages_viewed, last_path)
        VALUES (?, ?, ?, 1, ?)
      `).run(customerId, visitKey, deltaSeconds, cleanPath);
      db.prepare('UPDATE customers SET visit_count = visit_count + 1 WHERE id = ?').run(customerId);
    }

    db.prepare(`
      UPDATE customers
      SET total_visit_seconds = total_visit_seconds + ?,
          last_visit_at = datetime('now')
      WHERE id = ?
    `).run(deltaSeconds, customerId);
  })();

  const updated = db
    .prepare('SELECT total_visit_seconds, visit_count, last_visit_at FROM customers WHERE id = ?')
    .get(customerId) as { total_visit_seconds: number; visit_count: number; last_visit_at: string | null };

  res.json({
    ok: true,
    totalVisitSeconds: updated.total_visit_seconds,
    visitCount: updated.visit_count,
    lastVisitAt: updated.last_visit_at,
  });
});

customerRouter.get('/visits', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  const visits = db
    .prepare(`
      SELECT id, started_at, last_active_at, duration_seconds, pages_viewed, last_path
      FROM customer_visits
      WHERE customer_id = ?
      ORDER BY id DESC
      LIMIT 20
    `)
    .all(customerId) as {
    id: number;
    started_at: string;
    last_active_at: string;
    duration_seconds: number;
    pages_viewed: number;
    last_path: string;
  }[];

  res.json({
    totalVisitSeconds: req.customer!.totalVisitSeconds,
    visitCount: req.customer!.visitCount,
    lastVisitAt: req.customer!.lastVisitAt,
    visits: visits.map((v) => ({
      id: v.id,
      startedAt: v.started_at,
      lastActiveAt: v.last_active_at,
      durationSeconds: v.duration_seconds,
      pagesViewed: v.pages_viewed,
      lastPath: v.last_path,
    })),
  });
});

// 7. SYNCED WISHLIST
customerRouter.get('/wishlist', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  const rows = db
    .prepare(`
      SELECT p.*
      FROM customer_wishlist w
      JOIN products p ON p.id = w.product_id
      WHERE w.customer_id = ?
      ORDER BY w.created_at DESC
    `)
    .all(customerId) as Record<string, unknown>[];

  const products = rows.map((r) => ({ ...mapProductRow(r), cost: 0 }));
  res.json({
    products,
    wishlistIds: products.map((p) => p.id),
  });
});

customerRouter.post('/wishlist/:productId', requireCustomerAuth, (req, res) => {
  const productId = Number(req.params.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'معرف المنتج غير صالح' });
    return;
  }
  const prod = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!prod) {
    res.status(404).json({ error: 'المنتج غير موجود' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO customer_wishlist (customer_id, product_id) VALUES (?, ?)').run(
    req.customer!.id,
    productId
  );
  const rows = db
    .prepare('SELECT product_id FROM customer_wishlist WHERE customer_id = ? ORDER BY created_at DESC')
    .all(req.customer!.id) as { product_id: number }[];
  res.json({ wishlistIds: rows.map((r) => r.product_id) });
});

customerRouter.delete('/wishlist/:productId', requireCustomerAuth, (req, res) => {
  const productId = Number(req.params.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'معرف المنتج غير صالح' });
    return;
  }
  db.prepare('DELETE FROM customer_wishlist WHERE customer_id = ? AND product_id = ?').run(
    req.customer!.id,
    productId
  );
  const rows = db
    .prepare('SELECT product_id FROM customer_wishlist WHERE customer_id = ? ORDER BY created_at DESC')
    .all(req.customer!.id) as { product_id: number }[];
  res.json({ wishlistIds: rows.map((r) => r.product_id) });
});

customerRouter.delete('/wishlist', requireCustomerAuth, (req, res) => {
  db.prepare('DELETE FROM customer_wishlist WHERE customer_id = ?').run(req.customer!.id);
  res.json({ wishlistIds: [] });
});

// 8. CUSTOMER ORDERS & POS PURCHASES
customerRouter.get('/orders', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  const phone = req.customer!.phone.trim();

  const orderRows = db
    .prepare(`
      SELECT * FROM online_orders
      WHERE customer_id = ? OR (? != '' AND phone = ?)
      ORDER BY created_at DESC, id DESC
    `)
    .all(customerId, phone, phone) as Record<string, unknown>[];

  const onlineOrders = orderRows.map((o) => {
    const items = db
      .prepare('SELECT * FROM online_order_items WHERE order_id = ?')
      .all(o.id) as Record<string, unknown>[];
    return {
      id: String(o.id),
      date: String(o.date),
      customerName: String(o.customer_name),
      phone: String(o.phone),
      address: String(o.address),
      subtotal: Number(o.subtotal),
      discount: Number(o.discount ?? 0),
      couponCode: String(o.coupon_code ?? ''),
      deliveryZone: String(o.delivery_zone ?? 'city') as 'city' | 'suburb' | 'province',
      deliveryFee: Number(o.delivery_fee),
      total: Number(o.total),
      driver: String(o.driver),
      status: String(o.status),
      notes: String(o.notes ?? ''),
      currentLocation:
        String(o.current_location ?? '').trim() ||
        getDefaultLocationForStatus(String(o.status), String(o.address ?? ''), String(o.delivery_zone ?? 'city')),
      estimatedDelivery:
        String(o.estimated_delivery ?? '').trim() ||
        getDefaultEtaForOrder(String(o.status), String(o.delivery_zone ?? 'city')),
      lastTrackingUpdate: String(o.last_tracking_update ?? '').trim() || String(o.date ?? ''),
      items: items.map((i) => ({
        productId: Number(i.product_id),
        code: String(i.code),
        name: String(i.name),
        category: String(i.category),
        size: String(i.size),
        color: String(i.color),
        price: Number(i.price),
        cost: 0,
        qty: Number(i.qty),
      })),
    };
  });

  const invoiceRows = db
    .prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY created_at DESC, id DESC')
    .all(customerId) as Record<string, unknown>[];

  const storeInvoices = invoiceRows.map((inv) => {
    const items = db
      .prepare('SELECT * FROM invoice_items WHERE invoice_id = ?')
      .all(inv.id) as Record<string, unknown>[];
    return {
      id: String(inv.id),
      date: String(inv.date),
      rawDate: String(inv.raw_date),
      customer: String(inv.customer),
      paymentMethod: String(inv.payment_method),
      subtotal: Number(inv.subtotal),
      discount: Number(inv.discount ?? 0),
      total: Number(inv.total),
      returnedAmount: Number(inv.returned_amount ?? 0),
      status: String(inv.status),
      couponCode: String(inv.coupon_code ?? ''),
      loyaltyPointsUsed: Number(inv.loyalty_points_used ?? 0),
      loyaltyPointsEarned: Number(inv.loyalty_points_earned ?? 0),
      items: items.map((i) => ({
        productId: Number(i.product_id),
        code: String(i.code),
        name: String(i.name),
        category: String(i.category),
        size: String(i.size),
        color: String(i.color),
        price: Number(i.price),
        cost: 0,
        qty: Number(i.qty),
      })),
    };
  });

  res.json({ onlineOrders, storeInvoices });
});

// 8B. AUTHENTICATED CUSTOMER ORDER TRACKING (BY ORDER ID WITH STRICT OWNERSHIP CHECK)
customerRouter.get('/orders/:orderId/track', requireCustomerAuth, (req, res) => {
  const orderId = String(req.params.orderId || '').trim().toUpperCase();
  if (!orderId || orderId.length > 40) {
    res.status(400).json({ error: 'يرجى إدخال رقم طلب صحيح' });
    return;
  }

  const customerId = req.customer!.id;
  const phone = req.customer!.phone.trim();

  const orderRow = db
    .prepare(
      "SELECT * FROM online_orders WHERE UPPER(id) = ? AND (customer_id = ? OR (? != '' AND phone = ?))"
    )
    .get(orderId, customerId, phone, phone) as Record<string, unknown> | undefined;

  if (!orderRow) {
    res.status(404).json({ error: 'لم يتم العثور على طلب بهذا الرقم ضمن طلبات حسابك' });
    return;
  }

  res.json({ order: getOrderTrackingDetails(orderRow) });
});

// 9. CUSTOMER LOYALTY POINTS & LOGS
customerRouter.get('/loyalty', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  const settings = getAppSettings();
  const logs = db
    .prepare('SELECT * FROM loyalty_logs WHERE customer_id = ? ORDER BY id DESC LIMIT 50')
    .all(customerId) as Record<string, unknown>[];

  res.json({
    loyaltyPoints: req.customer!.loyaltyPoints,
    lifetimePoints: req.customer!.lifetimePoints,
    pointsPerCurrency: settings.loyaltyPointsPerCurrency,
    redeemRate: settings.loyaltyRedeemRate,
    monetaryValue: Number((req.customer!.loyaltyPoints * settings.loyaltyRedeemRate).toFixed(2)),
    currency: settings.currency,
    logs: logs.map((r) => ({
      id: Number(r.id),
      customerId: Number(r.customer_id),
      delta: Number(r.delta),
      reason: String(r.reason),
      referenceId: r.reference_id ? String(r.reference_id) : null,
      createdAt: String(r.created_at),
    })),
  });
});

// 10. PERSONALIZED RECOMMENDATIONS, PREFERENCES, FEEDBACK & BROWSING HISTORY
const preferencesSchema = z.object({
  preferredCategories: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  preferredSizes: z.array(z.string().trim().min(1).max(20)).max(16).default([]),
  preferredColors: z.array(z.string().trim().min(1).max(40)).max(16).default([]),
  minPrice: z.number().min(0).max(100_000).default(0),
  maxPrice: z.number().min(0).max(100_000).default(0),
  preferDiscounts: z.boolean().default(false),
});

const feedbackSchema = z.object({
  productId: z.number().int().positive(),
  feedback: z.enum(['like', 'dismiss', 'clear']),
});

const clearHistorySchema = z.object({
  clearViews: z.boolean().optional().default(false),
  clearSearches: z.boolean().optional().default(false),
  resetDismissed: z.boolean().optional().default(false),
});

customerRouter.get('/recommendations', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  const rawLimit = Number(req.query.limit ?? 12);
  const limit = Number.isFinite(rawLimit) ? Math.min(24, Math.max(1, Math.floor(rawLimit))) : 12;
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;

  const { recommendations, topCategories, preferences, browsingSummary } =
    getRecommendedProductsForCustomer(customerId, limit, categoryFilter);
  const catalogOptions = getCatalogPreferenceOptions();

  const emailRows = db
    .prepare(`
      SELECT id, recipient_email, subject, message_intro, recommended_products_json, delivery_status, created_at
      FROM customer_email_campaigns
      WHERE customer_id = ?
      ORDER BY id DESC
      LIMIT 15
    `)
    .all(customerId) as Record<string, unknown>[];

  const emails = emailRows.map((r) => {
    let products: unknown[] = [];
    try {
      products = JSON.parse(String(r.recommended_products_json || '[]'));
    } catch {
      products = [];
    }
    return {
      id: Number(r.id),
      recipientEmail: String(r.recipient_email),
      subject: String(r.subject),
      messageIntro: String(r.message_intro),
      products,
      deliveryStatus: String(r.delivery_status),
      createdAt: String(r.created_at),
    };
  });

  res.json({
    recommendations,
    topCategories,
    preferences,
    browsingSummary,
    catalogOptions,
    emailOptIn: req.customer!.emailOptIn,
    emails,
  });
});

customerRouter.get('/preferences', requireCustomerAuth, (req, res) => {
  const customerId = req.customer!.id;
  res.json({
    preferences: getCustomerPreferences(customerId),
    catalogOptions: getCatalogPreferenceOptions(),
  });
});

customerRouter.put('/preferences', requireCustomerAuth, (req, res) => {
  const parsed = preferencesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات التفضيلات غير صالحة' });
    return;
  }

  const customerId = req.customer!.id;
  const preferences = upsertCustomerPreferences(customerId, parsed.data);
  const { recommendations, topCategories, browsingSummary } = getRecommendedProductsForCustomer(
    customerId,
    12
  );

  res.json({
    preferences,
    recommendations,
    topCategories,
    browsingSummary,
  });
});

customerRouter.post('/recommendations/feedback', requireCustomerAuth, (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات التقييم غير صالحة' });
    return;
  }

  const customerId = req.customer!.id;
  const { productId, feedback } = parsed.data;

  const prod = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!prod) {
    res.status(404).json({ error: 'المنتج غير موجود' });
    return;
  }

  if (feedback === 'clear') {
    db.prepare('DELETE FROM customer_recommendation_feedback WHERE customer_id = ? AND product_id = ?').run(
      customerId,
      productId
    );
  } else {
    db.prepare(`
      INSERT INTO customer_recommendation_feedback (customer_id, product_id, feedback, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(customer_id, product_id) DO UPDATE SET
        feedback = excluded.feedback,
        updated_at = datetime('now')
    `).run(customerId, productId, feedback);
  }

  const { recommendations, topCategories, browsingSummary } = getRecommendedProductsForCustomer(
    customerId,
    12
  );
  res.json({ ok: true, recommendations, topCategories, browsingSummary });
});

customerRouter.delete('/browsing-history', requireCustomerAuth, (req, res) => {
  const parsed = clearHistorySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'طلب غير صالح' });
    return;
  }

  const customerId = req.customer!.id;
  const { clearViews, clearSearches, resetDismissed } = parsed.data;

  db.transaction(() => {
    if (clearViews) {
      db.prepare('UPDATE product_views SET customer_id = NULL WHERE customer_id = ?').run(customerId);
    }
    if (clearSearches) {
      db.prepare('UPDATE product_searches SET customer_id = NULL WHERE customer_id = ?').run(customerId);
    }
    if (resetDismissed) {
      db.prepare("DELETE FROM customer_recommendation_feedback WHERE customer_id = ? AND feedback = 'dismiss'").run(
        customerId
      );
    }
  })();

  const { recommendations, topCategories, browsingSummary } = getRecommendedProductsForCustomer(
    customerId,
    12
  );
  res.json({ ok: true, recommendations, topCategories, browsingSummary });
});

// 11. VERIFIED PURCHASE PRODUCT RATINGS & REVIEWS
const reviewSchema = z.object({
  rating: z.number().int().min(1, 'اختر تقييماً بين 1 و 5 نجوم').max(5, 'اختر تقييماً بين 1 و 5 نجوم'),
  comment: z.string().trim().max(600, 'التعليق طويل جداً (الحد الأقصى 600 حرف)').optional().default(''),
});

customerRouter.post('/products/:productId/reviews', requireCustomerAuth, (req, res) => {
  const productId = Number(req.params.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'معرف المنتج غير صالح' });
    return;
  }

  const parsed = reviewSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات التقييم غير صالحة' });
    return;
  }

  const prod = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!prod) {
    res.status(404).json({ error: 'المنتج غير موجود' });
    return;
  }

  const customerId = req.customer!.id;
  if (!hasCustomerPurchasedProduct(customerId, productId)) {
    res.status(403).json({
      error: 'يمكنك تقييم هذا المنتج بعد شرائه فقط لضمان مصداقية تقييمات المشترين',
    });
    return;
  }

  db.prepare(`
    INSERT INTO product_reviews (product_id, customer_id, rating, comment, verified_purchase, updated_at)
    VALUES (?, ?, ?, ?, 1, datetime('now'))
    ON CONFLICT(product_id, customer_id) DO UPDATE SET
      rating = excluded.rating,
      comment = excluded.comment,
      updated_at = datetime('now')
  `).run(productId, customerId, parsed.data.rating, parsed.data.comment);

  const summary = getProductReviewsSummary(productId, customerId);
  res.json(summary);
});

customerRouter.delete('/products/:productId/reviews', requireCustomerAuth, (req, res) => {
  const productId = Number(req.params.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'معرف المنتج غير صالح' });
    return;
  }

  const customerId = req.customer!.id;
  db.prepare('DELETE FROM product_reviews WHERE product_id = ? AND customer_id = ?').run(
    productId,
    customerId
  );

  const summary = getProductReviewsSummary(productId, customerId);
  res.json(summary);
});
