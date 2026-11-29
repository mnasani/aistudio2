import { Router } from 'express';
import { z } from 'zod';
import {
  adjustCustomerLoyaltyPoints,
  appendOrderTrackingEvent,
  computeVariantPricing,
  db,
  getAppSettings,
  getColorPalette,
  getDefaultEtaForOrder,
  getDefaultLocationForStatus,
  getOrderTrackingDetails,
  getProductRatingStatsMap,
  getProductReviewsSummary,
  getProductVariants,
  getProductVariantsMap,
  getSeoGlobalConfig,
  getSeoPages,
  getSizeGroups,
  getStorefrontAds,
  mapProductRow,
  upsertCustomerStats,
  validateCouponForSubtotal,
} from '../db.ts';
import { optionalCustomerAuth } from '../customerAuth.ts';
import { createAdminNotification } from '../adminNotifications.ts';

export const storeRouter = Router();

const onlineOrderSchema = z.object({
  customerName: z.string().trim().min(2, 'يرجى إدخال الاسم الكامل').max(120),
  phone: z.string().trim().min(6, 'يرجى إدخال رقم هاتف صحيح').max(30),
  address: z.string().trim().min(4, 'يرجى إدخال العنوان التفصيلي').max(300),
  deliveryZone: z.enum(['city', 'suburb', 'province']),
  couponCode: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        variantId: z.number().int().positive().nullable().optional(),
        qty: z.number().int().positive().max(100),
      })
    )
    .min(1, 'سلة التسوق فارغة'),
});

const validateCouponSchema = z.object({
  code: z.string().trim().min(1, 'يرجى إدخال كود الكوبون').max(40),
  subtotal: z.number().min(0).max(1_000_000),
});

// Public catalog (omit internal wholesale cost from storefront API, include product ratings & variants)
storeRouter.get('/products', (_req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY id DESC').all() as Record<string, unknown>[];
  const ratingMap = getProductRatingStatsMap();
  const variantsMap = getProductVariantsMap();
  const products = rows.map((row) => {
    const mapped = mapProductRow(row);
    const stats = ratingMap.get(mapped.id) ?? { avgRating: 0, ratingCount: 0 };
    const variants = variantsMap.get(mapped.id) ?? [];
    return {
      ...mapped,
      cost: 0,
      avgRating: stats.avgRating,
      ratingCount: stats.ratingCount,
      variants,
    };
  });
  res.json({ products });
});

// Public Size Groups & Color Palette catalog (for Size Guide & Storefront filters)
storeRouter.get('/attributes', (_req, res) => {
  res.json({
    sizeGroups: getSizeGroups(),
    colors: getColorPalette(),
  });
});

// Product Reviews & Average Rating Summary (public + customer purchase eligibility check)
storeRouter.get('/products/:productId/reviews', optionalCustomerAuth, (req, res) => {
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
  const summary = getProductReviewsSummary(productId, req.customer?.id ?? null);
  res.json(summary);
});

storeRouter.get('/settings', (_req, res) => {
  res.json({ settings: getAppSettings() });
});

storeRouter.get('/seo', (_req, res) => {
  res.json({
    global: getSeoGlobalConfig(),
    pages: getSeoPages(),
  });
});

// Active storefront ads for Hero Slider & fixed homepage ad zones
storeRouter.get('/ads', (_req, res) => {
  res.json({ ads: getStorefrontAds(true) });
});

// Public coupon validation (returns only validity + discount preview, no internal metrics)
storeRouter.post('/coupons/validate', (req, res) => {
  const parsed = validateCouponSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الكوبون غير صالحة' });
    return;
  }

  const check = validateCouponForSubtotal(parsed.data.code, parsed.data.subtotal);
  if (!check.valid || !check.coupon) {
    res.status(400).json({ error: check.error || 'كوبون غير صالح' });
    return;
  }

  res.json({
    coupon: {
      code: check.coupon.code,
      discountType: check.coupon.discountType,
      discountValue: check.coupon.discountValue,
      discountAmount: check.coupon.discountAmount,
      minOrder: check.coupon.minOrder,
    },
  });
});

storeRouter.post('/orders', optionalCustomerAuth, (req, res) => {
  const parsed = onlineOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الطلب غير مكتملة' });
    return;
  }

  const { customerName, phone, address, deliveryZone, couponCode, notes, items } = parsed.data;
  const settings = getAppSettings();
  const zoneFee =
    deliveryZone === 'city'
      ? settings.deliveryFeeCity
      : deliveryZone === 'suburb'
      ? settings.deliveryFeeSuburb
      : settings.deliveryFeeProvince;

  try {
    const createdOrder = db.transaction(() => {
      const resolvedItems: {
        productId: number;
        variantId: number | null;
        code: string;
        name: string;
        category: string;
        size: string;
        color: string;
        price: number;
        cost: number;
        qty: number;
      }[] = [];

      let subtotal = 0;

      for (const reqItem of items) {
        const prodRow = db
          .prepare('SELECT * FROM products WHERE id = ?')
          .get(reqItem.productId) as Record<string, unknown> | undefined;

        if (!prodRow) {
          throw new Error('أحد المنتجات المختارة غير موجود');
        }
        const prod = mapProductRow(prodRow);
        const prodVariants = getProductVariants(prod.id);

        let chosenVariant = null as (typeof prodVariants)[number] | null;
        if (prodVariants.length > 0) {
          if (reqItem.variantId) {
            chosenVariant = prodVariants.find((v) => v.id === reqItem.variantId) ?? null;
            if (!chosenVariant) {
              throw new Error(`الخيار المحدد من "${prod.name}" غير موجود`);
            }
          } else {
            chosenVariant = prodVariants.find((v) => v.stock >= reqItem.qty) ?? prodVariants[0];
          }
          if (chosenVariant.stock < reqItem.qty) {
            throw new Error(
              `الكمية المتوفرة من "${prod.name}" (${chosenVariant.size} · ${chosenVariant.color}) هي ${chosenVariant.stock} فقط`
            );
          }
        } else if (prod.stock < reqItem.qty) {
          throw new Error(`الكمية المتوفرة من "${prod.name}" هي ${prod.stock} فقط`);
        }

        const { effectivePrice } = computeVariantPricing(
          prod.price,
          prod.badge,
          prod.discountPercent,
          chosenVariant
        );

        subtotal += effectivePrice * reqItem.qty;
        resolvedItems.push({
          productId: prod.id,
          variantId: chosenVariant ? chosenVariant.id : null,
          code: prod.code,
          name: prod.name,
          category: prod.category,
          size: chosenVariant ? chosenVariant.size : prod.size,
          color: chosenVariant ? chosenVariant.color : prod.color,
          price: effectivePrice,
          cost: prod.cost,
          qty: reqItem.qty,
        });
      }

      subtotal = Number(subtotal.toFixed(2));

      let appliedDiscount = 0;
      let appliedCouponCode = '';
      if (couponCode) {
        const check = validateCouponForSubtotal(couponCode, subtotal);
        if (!check.valid || !check.coupon) {
          throw new Error(check.error || 'كود الكوبون غير صالح');
        }
        appliedDiscount = check.coupon.discountAmount;
        appliedCouponCode = check.coupon.code;
        db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(check.coupon.id);
      }

      const netSubtotal = Number(Math.max(0, subtotal - appliedDiscount).toFixed(2));
      const freeEligible = settings.freeDeliveryMinOrder > 0 && netSubtotal >= settings.freeDeliveryMinOrder;
      const deliveryFee = freeEligible ? 0 : Number(zoneFee.toFixed(2));
      const total = Number((netSubtotal + deliveryFee).toFixed(2));
      const orderId = 'ORD-' + Math.floor(1000 + Math.random() * 9000);
      const dateStr = new Date().toLocaleString('ar-EG');

      const linkedCustomerId = req.customer?.id ?? null;
      const initialLocation = getDefaultLocationForStatus('قيد الانتظار', address, deliveryZone);
      const initialEta = getDefaultEtaForOrder('قيد الانتظار', deliveryZone);

      db.prepare(`
        INSERT INTO online_orders (
          id, date, customer_name, phone, address, subtotal, discount, coupon_code,
          delivery_zone, delivery_fee, total, driver, driver_id, customer_id, status, notes,
          current_location, estimated_delivery, last_tracking_update
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'غير معين', NULL, ?, 'قيد الانتظار', ?, ?, ?, ?)
      `).run(
        orderId,
        dateStr,
        customerName,
        phone,
        address,
        subtotal,
        appliedDiscount,
        appliedCouponCode,
        deliveryZone,
        deliveryFee,
        total,
        linkedCustomerId,
        notes,
        initialLocation,
        initialEta,
        dateStr
      );

      appendOrderTrackingEvent(
        orderId,
        'قيد الانتظار',
        initialLocation,
        'تم استلام طلبك بنجاح وتأكيد حجز القطع في المستودع',
        'النظام',
        initialEta
      );

      const insertItem = db.prepare(`
        INSERT INTO online_order_items (order_id, product_id, variant_id, code, name, category, size, color, price, cost, qty)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const updateVariantStock = db.prepare(
        'UPDATE product_variants SET stock = MAX(0, stock - ?) WHERE id = ?'
      );
      const updateStock = db.prepare(`
        UPDATE products SET stock = MAX(0, stock - ?), sold_count = sold_count + ? WHERE id = ?
      `);

      for (const item of resolvedItems) {
        insertItem.run(
          orderId,
          item.productId,
          item.variantId,
          item.code,
          item.name,
          item.category,
          item.size,
          item.color,
          item.price,
          item.cost,
          item.qty
        );
        if (item.variantId) {
          updateVariantStock.run(item.qty, item.variantId);
        }
        updateStock.run(item.qty, item.qty, item.productId);
      }

      let resolvedCustomerId = linkedCustomerId;
      if (linkedCustomerId) {
        const nowStr = new Date().toLocaleString('ar-EG');
        db.prepare(`
          UPDATE customers
          SET orders_count = orders_count + 1,
              total_spent = MAX(0, total_spent + ?),
              last_order_date = ?,
              delivery_zone = ?,
              address = CASE WHEN ? != '' THEN ? ELSE address END,
              phone = CASE WHEN ? != '' THEN ? ELSE phone END
          WHERE id = ?
        `).run(total, nowStr, deliveryZone, address, address, phone, phone, linkedCustomerId);
      } else {
        resolvedCustomerId = upsertCustomerStats(customerName, phone, address, total);
        if (resolvedCustomerId) {
          db.prepare('UPDATE online_orders SET customer_id = ? WHERE id = ?').run(resolvedCustomerId, orderId);
        }
      }

      // Earn loyalty points for registered customer accounts on online orders
      if (resolvedCustomerId && settings.loyaltyPointsPerCurrency > 0 && netSubtotal > 0) {
        const earnedPoints = Math.floor(netSubtotal * settings.loyaltyPointsPerCurrency);
        if (earnedPoints > 0) {
          adjustCustomerLoyaltyPoints(
            resolvedCustomerId,
            earnedPoints,
            `نقاط مكتسبة من الطلب الإلكتروني ${orderId}`,
            orderId
          );
        }
      }

      return {
        id: orderId,
        date: dateStr,
        customerName,
        phone,
        address,
        items: resolvedItems,
        subtotal,
        discount: appliedDiscount,
        couponCode: appliedCouponCode,
        deliveryZone,
        deliveryFee,
        total,
        driver: 'غير معين',
        driverId: null,
        status: 'قيد الانتظار' as const,
        notes,
        currentLocation: initialLocation,
        estimatedDelivery: initialEta,
        lastTrackingUpdate: dateStr,
        createdAt: new Date().toISOString(),
      };
    })();

    const totalQty = createdOrder.items.reduce((sum, item) => sum + item.qty, 0);
    const settings = getAppSettings();
    const notesSuffix = createdOrder.notes ? ` · ملاحظة: ${createdOrder.notes}` : '';
    createAdminNotification({
      type: 'new_order',
      severity: 'high',
      title: `طلب جديد #${createdOrder.id}`,
      message: `العميل ${createdOrder.customerName} — ${totalQty} ${totalQty === 1 ? 'قطعة' : 'قطع'} بقيمة ${createdOrder.total.toFixed(2)} ${settings.currency} (بانتظار التأكيد وتعيين سائق)${notesSuffix}`,
      orderId: createdOrder.id,
      orderStatus: createdOrder.status,
      meta: {
        customerName: createdOrder.customerName,
        phone: createdOrder.phone,
        total: createdOrder.total,
        itemsCount: totalQty,
        deliveryZone: createdOrder.deliveryZone,
        hasNotes: Boolean(createdOrder.notes),
      },
      order: createdOrder as unknown as Record<string, unknown>,
    });

    res.status(201).json({ order: createdOrder });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'تعذر إرسال الطلب';
    res.status(400).json({ error: message });
  }
});

// Order Tracking (registered customer: Order ID with strict ownership check; guest: Order ID + matching Phone)
storeRouter.get('/orders/track', optionalCustomerAuth, (req, res) => {
  const orderId = String(req.query.orderId || '').trim().toUpperCase();
  const phone = String(req.query.phone || '').trim();

  if (!orderId) {
    res.status(400).json({ error: 'يرجى إدخال رقم الطلب للبحث' });
    return;
  }

  let orderRow: Record<string, unknown> | undefined;

  if (req.customer && !phone) {
    const custPhone = req.customer.phone.trim();
    orderRow = db
      .prepare(
        "SELECT * FROM online_orders WHERE UPPER(id) = ? AND (customer_id = ? OR (? != '' AND phone = ?))"
      )
      .get(orderId, req.customer.id, custPhone, custPhone) as Record<string, unknown> | undefined;

    if (!orderRow) {
      res.status(404).json({ error: 'لم يتم العثور على طلب بهذا الرقم ضمن طلبات حسابك' });
      return;
    }
  } else {
    if (!phone) {
      res.status(400).json({ error: 'يرجى تسجيل الدخول أو إدخال رقم الهاتف المسجل للتحقق من الطلب' });
      return;
    }

    orderRow = db
      .prepare('SELECT * FROM online_orders WHERE UPPER(id) = ? AND phone = ?')
      .get(orderId, phone) as Record<string, unknown> | undefined;

    if (!orderRow) {
      res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لرقم الطلب ورقم الهاتف' });
      return;
    }
  }

  res.json({ order: getOrderTrackingDetails(orderRow) });
});

// ---------------------------------------------------------------------------
// Storefront Product Views & Search Telemetry (for Admin Inventory Demand Report)
// ---------------------------------------------------------------------------
const trackRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkTrackRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const bucket = trackRateBuckets.get(ipKey);
  if (!bucket || now > bucket.resetAt) {
    trackRateBuckets.set(ipKey, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 60) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function normalizeSearchQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

const trackViewSchema = z.object({
  productId: z.number().int().positive(),
  source: z.enum(['quick_view', 'cart', 'wishlist']).optional().default('quick_view'),
});

storeRouter.post('/track/view', optionalCustomerAuth, (req, res) => {
  const ipKey = req.ip || 'unknown';
  if (!checkTrackRateLimit(ipKey)) {
    res.status(429).json({ ok: false });
    return;
  }

  const parsed = trackViewSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ ok: false });
    return;
  }

  const { productId, source } = parsed.data;
  const exists = db.prepare('SELECT id FROM products WHERE id = ?').get(productId) as { id: number } | undefined;
  if (!exists) {
    res.status(404).json({ ok: false });
    return;
  }

  const today = new Date().toISOString().split('T')[0];
  db.prepare('INSERT INTO product_views (product_id, source, viewed_date, customer_id) VALUES (?, ?, ?, ?)').run(
    productId,
    source,
    today,
    req.customer?.id ?? null
  );
  res.json({ ok: true });
});

const trackSearchSchema = z.object({
  query: z.string().trim().min(2).max(80),
});

storeRouter.post('/track/search', optionalCustomerAuth, (req, res) => {
  const ipKey = req.ip || 'unknown';
  if (!checkTrackRateLimit(ipKey)) {
    res.status(429).json({ ok: false });
    return;
  }

  const parsed = trackSearchSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ ok: false });
    return;
  }

  const cleanQuery = parsed.data.query;
  const normalized = normalizeSearchQuery(cleanQuery);
  if (normalized.length < 2) {
    res.json({ ok: true });
    return;
  }

  // Server-authoritative match check against current catalog
  const allProducts = db
    .prepare('SELECT id, name, code, color, category, sub_type FROM products')
    .all() as { id: number; name: string; code: string; color: string; category: string; sub_type: string }[];

  const matches = allProducts.filter((p) => {
    const hay = normalizeSearchQuery(`${p.name} ${p.code} ${p.color} ${p.category} ${p.sub_type}`);
    return hay.includes(normalized);
  });

  const today = new Date().toISOString().split('T')[0];
  const primaryMatchId = matches.length > 0 ? matches[0].id : null;

  db.prepare(
    'INSERT INTO product_searches (query, normalized_query, results_count, matched_product_id, searched_date, customer_id) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(cleanQuery, normalized, matches.length, primaryMatchId, today, req.customer?.id ?? null);

  res.json({ ok: true, resultsCount: matches.length });
});
