import Database from 'better-sqlite3';
import crypto from 'crypto';
import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  DATA_DIR,
  DB_FILE_PATH,
  UPLOADS_DIR,
  adjustCustomerLoyaltyPoints,
  appendOrderTrackingEvent,
  computeVariantPricing,
  db,
  getAppSettings,
  getColorPalette,
  getDatabaseStats,
  getDefaultEtaForOrder,
  getDefaultLocationForStatus,
  getProductVariants,
  getRecommendedProductsForCustomer,
  getSeoGlobalConfig,
  getSeoPages,
  getSizeGroups,
  getStorefrontAds,
  hydrateProductsWithVariants,
  mapProductRow,
  replaceProductVariants,
  sanitizeAdTargetUrl,
  sanitizeImageUrl,
  upsertCustomerStats,
  validateCouponForSubtotal,
} from '../db.ts';
import {
  hashPassword,
  requireAnyPermission,
  requireAuth,
  requirePermissions,
  revokeSessionsForUser,
} from '../auth.ts';
import {
  ALL_PERMISSION_KEYS,
  parsePermissionsJson,
  sanitizePermissions,
  userHasPermission,
} from '../../shared/permissions.ts';
import { findSectionBySlug } from '../../shared/seo.ts';
import {
  broadcastAdminOrderEvent,
  createAdminNotification,
  deleteAdminNotification,
  listAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from '../adminNotifications.ts';

export const adminRouter = Router();
adminRouter.use(requireAuth);

const permissionKeyEnum = z.enum(ALL_PERMISSION_KEYS);

// Detect true image format by binary magic bytes (rejects SVG/HTML/executables)
function detectImageExtension(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

adminRouter.post('/upload-image', requireAnyPermission('inventory.manage', 'settings.manage'), (req, res) => {
  const schema = z.object({
    fileBase64: z.string().min(20).max(8_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'حجم الصورة كبير جداً (الحد الأقصى 5 ميجابايت) أو الملف غير صالح' });
    return;
  }

  // Strip optional data URI prefix if present
  const cleanBase64 = parsed.data.fileBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'الحد الأقصى لحجم الصورة هو 5 ميجابايت' });
    return;
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    res.status(400).json({ error: 'صيغة الصورة غير مدعومة. الصيغ المسموحة: JPG، PNG، WEBP' });
    return;
  }

  const filename = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  const destPath = path.resolve(UPLOADS_DIR, filename);
  if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'مسار غير صالح' });
    return;
  }

  fs.writeFileSync(destPath, buffer);
  res.status(201).json({ url: `/uploads/${filename}` });
});

// ---------------------------------------------------------------------------
// 1. SIZE GROUPS, COLOR PALETTE & PRODUCTS WITH VARIANTS
// ---------------------------------------------------------------------------
const sizeGroupSchema = z.object({
  name: z.string().trim().min(2, 'يرجى إدخال اسم مجموعة المقاسات').max(80),
  category: z.enum(['الكل', 'نسائي', 'رجالي', 'أطفال', 'أحذية', 'إكسسوارات']).default('الكل'),
  sizes: z.array(z.string().trim().min(1).max(30)).min(1, 'أدخل مقاساً واحداً على الأقل').max(50),
});

const colorSchema = z.object({
  name: z.string().trim().min(1, 'يرجى إدخال اسم اللون').max(40),
  hex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'كود اللون غير صالح'),
});

adminRouter.get(
  '/attributes',
  requireAnyPermission('inventory.view', 'inventory.manage', 'pos.sell'),
  (_req, res) => {
    res.json({
      sizeGroups: getSizeGroups(),
      colors: getColorPalette(),
    });
  }
);

adminRouter.post('/attributes/size-groups', requirePermissions('inventory.manage'), (req, res) => {
  const parsed = sizeGroupSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات مجموعة المقاسات غير صالحة' });
    return;
  }
  const uniqueSizes = Array.from(new Set(parsed.data.sizes.map((s) => s.trim()).filter(Boolean)));
  if (uniqueSizes.length === 0) {
    res.status(400).json({ error: 'أدخل مقاساً واحداً على الأقل' });
    return;
  }
  const key = 'sg_' + crypto.randomBytes(4).toString('hex');
  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM attribute_size_groups').get() as { m: number }).m;
  db.prepare(
    'INSERT INTO attribute_size_groups (key, name, category, sizes_json, sort_order) VALUES (?, ?, ?, ?, ?)'
  ).run(key, parsed.data.name, parsed.data.category, JSON.stringify(uniqueSizes), maxSort + 1);
  res.status(201).json({ sizeGroups: getSizeGroups() });
});

adminRouter.put('/attributes/size-groups/:id', requirePermissions('inventory.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف المجموعة غير صالح' });
    return;
  }
  const parsed = sizeGroupSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات مجموعة المقاسات غير صالحة' });
    return;
  }
  const uniqueSizes = Array.from(new Set(parsed.data.sizes.map((s) => s.trim()).filter(Boolean)));
  const info = db
    .prepare('UPDATE attribute_size_groups SET name = ?, category = ?, sizes_json = ? WHERE id = ?')
    .run(parsed.data.name, parsed.data.category, JSON.stringify(uniqueSizes), id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'المجموعة غير موجودة' });
    return;
  }
  res.json({ sizeGroups: getSizeGroups() });
});

adminRouter.delete('/attributes/size-groups/:id', requirePermissions('inventory.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف المجموعة غير صالح' });
    return;
  }
  db.prepare('DELETE FROM attribute_size_groups WHERE id = ?').run(id);
  res.json({ sizeGroups: getSizeGroups() });
});

adminRouter.post('/attributes/colors', requirePermissions('inventory.manage'), (req, res) => {
  const parsed = colorSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات اللون غير صالحة' });
    return;
  }
  try {
    const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM attribute_colors').get() as { m: number }).m;
    db.prepare('INSERT INTO attribute_colors (name, hex, sort_order) VALUES (?, ?, ?)').run(
      parsed.data.name,
      parsed.data.hex.toUpperCase(),
      maxSort + 1
    );
    res.status(201).json({ colors: getColorPalette() });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('UNIQUE') ? 'هذا اللون موجود مسبقاً' : 'تعذر إضافة اللون';
    res.status(409).json({ error: msg });
  }
});

adminRouter.put('/attributes/colors/:id', requirePermissions('inventory.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف اللون غير صالح' });
    return;
  }
  const parsed = colorSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات اللون غير صالحة' });
    return;
  }
  try {
    const info = db
      .prepare('UPDATE attribute_colors SET name = ?, hex = ? WHERE id = ?')
      .run(parsed.data.name, parsed.data.hex.toUpperCase(), id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'اللون غير موجود' });
      return;
    }
    res.json({ colors: getColorPalette() });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('UNIQUE') ? 'اسم اللون مستخدم بالفعل' : 'تعذر تعديل اللون';
    res.status(409).json({ error: msg });
  }
});

adminRouter.delete('/attributes/colors/:id', requirePermissions('inventory.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف اللون غير صالح' });
    return;
  }
  db.prepare('DELETE FROM attribute_colors WHERE id = ?').run(id);
  res.json({ colors: getColorPalette() });
});

const productVariantInputSchema = z.object({
  size: z.string().trim().min(1).max(30),
  color: z.string().trim().min(1).max(40),
  colorHex: z.string().trim().max(12).optional().default(''),
  priceDelta: z.number().min(-100_000).max(100_000).optional().default(0),
  discountPercent: z.number().min(0).max(99).optional().default(0),
  stock: z.number().int().min(0).max(100_000),
});

const productSchema = z.object({
  code: z.string().trim().min(2, 'يرجى إدخال كود القطعة').max(40),
  name: z.string().trim().min(2, 'يرجى إدخال اسم القطعة').max(140),
  category: z.enum(['نسائي', 'رجالي', 'أطفال', 'أحذية', 'إكسسوارات']),
  subType: z.string().trim().max(60).default(''),
  size: z.string().trim().min(1).max(30),
  color: z.string().trim().min(1).max(60),
  sizeGroupKey: z.string().trim().max(60).optional().default(''),
  cost: z.number().min(0).max(1_000_000),
  price: z.number().min(0.01).max(1_000_000),
  stock: z.number().int().min(0).max(100_000),
  badge: z.enum(['عادي', 'جديد', 'الأكثر مبيعاً', 'عرض']).default('عادي'),
  discountPercent: z.number().min(0).max(99).default(0),
  image: z.string().trim().max(500).optional().default(''),
  syncAccounting: z.boolean().optional().default(false),
  variants: z.array(productVariantInputSchema).max(120).optional(),
});

adminRouter.get(
  '/products',
  requireAnyPermission(
    'inventory.view',
    'inventory.manage',
    'pos.sell',
    'orders.view',
    'reports.demand',
    'reports.financial'
  ),
  (_req, res) => {
    const rows = db.prepare('SELECT * FROM products ORDER BY id DESC').all() as Record<string, unknown>[];
    res.json({ products: hydrateProductsWithVariants(rows) });
  }
);

adminRouter.post('/products', requirePermissions('inventory.manage'), (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المنتج غير صالحة' });
    return;
  }

  const data = parsed.data;
  const discountPercent = data.badge === 'عرض' ? data.discountPercent : 0;
  const safeImage = sanitizeImageUrl(data.image);
  const settings = getAppSettings();

  try {
    const product = db.transaction(() => {
      const initialStock =
        data.variants && data.variants.length > 0
          ? data.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
          : data.stock;

      const info = db
        .prepare(`
          INSERT INTO products (code, name, category, sub_type, size, color, size_group_key, cost, price, stock, sold_count, badge, discount_percent, image)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
        `)
        .run(
          data.code,
          data.name,
          data.category,
          data.subType,
          data.size,
          data.color,
          data.sizeGroupKey || '',
          data.cost,
          data.price,
          initialStock,
          data.badge,
          discountPercent,
          safeImage
        );

      const newProductId = Number(info.lastInsertRowid);
      if (data.variants && data.variants.length > 0) {
        replaceProductVariants(newProductId, data.variants);
      }

      if (data.syncAccounting && initialStock > 0 && data.cost > 0) {
        const totalExpense = Number((initialStock * data.cost).toFixed(2));
        const now = new Date();
        db.prepare(`
          INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
          VALUES (?, ?, ?, 'صادر', 'بضائع ومشتريات', ?, ?, ?)
        `).run(
          'TRX-' + Math.floor(1000 + Math.random() * 9000),
          now.toLocaleDateString('ar-EG'),
          now.toISOString().split('T')[0],
          `توريد مخزون: ${data.name} (${initialStock} قطعة × ${data.cost} ${settings.currency})`,
          totalExpense,
          data.code
        );
      }

      const row = db.prepare('SELECT * FROM products WHERE id = ?').get(newProductId) as Record<string, unknown>;
      return hydrateProductsWithVariants([row])[0];
    })();

    res.status(201).json({ product });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('UNIQUE') ? 'كود القطعة مستخدم بالفعل' : 'تعذر حفظ المنتج';
    res.status(409).json({ error: msg });
  }
});

adminRouter.put('/products/:id', requirePermissions('inventory.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف المنتج غير صالح' });
    return;
  }

  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المنتج غير صالحة' });
    return;
  }

  const existingRow = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existingRow) {
    res.status(404).json({ error: 'المنتج غير موجود' });
    return;
  }

  const existing = mapProductRow(existingRow);
  const data = parsed.data;
  const discountPercent = data.badge === 'عرض' ? data.discountPercent : 0;
  const safeImage = sanitizeImageUrl(data.image);
  const settings = getAppSettings();

  try {
    const updated = db.transaction(() => {
      const nextStock =
        data.variants !== undefined && data.variants.length > 0
          ? data.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
          : data.stock;

      db.prepare(`
        UPDATE products
        SET code = ?, name = ?, category = ?, sub_type = ?, size = ?, color = ?, size_group_key = ?, cost = ?, price = ?, stock = ?, badge = ?, discount_percent = ?, image = ?
        WHERE id = ?
      `).run(
        data.code,
        data.name,
        data.category,
        data.subType,
        data.size,
        data.color,
        data.sizeGroupKey ?? existing.sizeGroupKey ?? '',
        data.cost,
        data.price,
        nextStock,
        data.badge,
        discountPercent,
        safeImage,
        id
      );

      if (data.variants !== undefined) {
        replaceProductVariants(id, data.variants);
      }

      const addedQty = Math.max(0, nextStock - existing.stock);
      if (data.syncAccounting && addedQty > 0 && data.cost > 0) {
        const totalExpense = Number((addedQty * data.cost).toFixed(2));
        const now = new Date();
        db.prepare(`
          INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
          VALUES (?, ?, ?, 'صادر', 'بضائع ومشتريات', ?, ?, ?)
        `).run(
          'TRX-' + Math.floor(1000 + Math.random() * 9000),
          now.toLocaleDateString('ar-EG'),
          now.toISOString().split('T')[0],
          `توريد مخزون إضافي: ${data.name} (${addedQty} قطعة × ${data.cost} ${settings.currency})`,
          totalExpense,
          data.code
        );
      }

      const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>;
      return hydrateProductsWithVariants([row])[0];
    })();

    res.json({ product: updated });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('UNIQUE') ? 'كود القطعة مستخدم بالفعل' : 'تعذر تحديث المنتج';
    res.status(409).json({ error: msg });
  }
});

adminRouter.delete('/products/:id', requirePermissions('inventory.delete'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف المنتج غير صالح' });
    return;
  }
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 2. POS CHECKOUT & INVOICES (+ RETURNS/REFUNDS)
// ---------------------------------------------------------------------------
const posCheckoutSchema = z.object({
  customer: z.string().trim().max(120).optional().default(''),
  customerPhone: z.string().trim().max(30).optional().default(''),
  paymentMethod: z.enum(['نقدي (كاش)', 'بطاقة بنكية', 'تحويل بنكي']),
  discount: z.number().min(0).max(1_000_000).default(0),
  couponCode: z.string().trim().max(40).optional().default(''),
  redeemPoints: z.number().int().min(0).max(1_000_000).optional().default(0),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        variantId: z.number().int().positive().nullable().optional(),
        qty: z.number().int().positive().max(200),
      })
    )
    .min(1, 'السلة فارغة'),
});

function hydrateInvoices(invoiceRows: Record<string, unknown>[]) {
  const getItems = db.prepare(
    'SELECT id, product_id, code, name, category, size, color, price, cost, qty, returned_qty FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC'
  );
  const getReturns = db.prepare(
    'SELECT id, invoice_id, date, raw_date, amount, reason, processed_by, items_json, created_at FROM invoice_returns WHERE invoice_id = ? ORDER BY created_at DESC'
  );
  return invoiceRows.map((row) => {
    const itemsRows = getItems.all(row.id) as Record<string, unknown>[];
    const returnsRows = getReturns.all(row.id) as Record<string, unknown>[];
    return {
      id: String(row.id),
      date: String(row.date),
      rawDate: String(row.raw_date),
      customer: String(row.customer),
      customerId: row.customer_id ? Number(row.customer_id) : null,
      paymentMethod: String(row.payment_method),
      subtotal: Number(row.subtotal),
      discount: Number(row.discount),
      total: Number(row.total),
      returnedAmount: Number(row.returned_amount ?? 0),
      status: String(row.status),
      cashierName: String(row.cashier_name ?? ''),
      couponCode: String(row.coupon_code ?? ''),
      loyaltyPointsUsed: Number(row.loyalty_points_used ?? 0),
      loyaltyPointsEarned: Number(row.loyalty_points_earned ?? 0),
      items: itemsRows.map((i) => ({
        id: Number(i.id),
        productId: Number(i.product_id),
        code: String(i.code),
        name: String(i.name),
        category: String(i.category),
        size: String(i.size),
        color: String(i.color),
        price: Number(i.price),
        cost: Number(i.cost),
        qty: Number(i.qty),
        returnedQty: Number(i.returned_qty ?? 0),
      })),
      returns: returnsRows.map((r) => {
        let parsedItems: unknown[] = [];
        try {
          const parsed = JSON.parse(String(r.items_json || '[]'));
          if (Array.isArray(parsed)) parsedItems = parsed;
        } catch {
          parsedItems = [];
        }
        return {
          id: String(r.id),
          invoiceId: String(r.invoice_id),
          date: String(r.date),
          rawDate: String(r.raw_date),
          amount: Number(r.amount),
          reason: String(r.reason ?? ''),
          processedBy: String(r.processed_by ?? ''),
          items: parsedItems,
          createdAt: r.created_at ? String(r.created_at) : undefined,
        };
      }),
    };
  });
}

adminRouter.get('/invoices', requirePermissions('invoices.view'), (req, res) => {
  const dateFilter = String(req.query.date || '').trim();
  const rows = dateFilter
    ? (db.prepare('SELECT * FROM invoices WHERE raw_date = ? ORDER BY created_at DESC').all(dateFilter) as Record<
        string,
        unknown
      >[])
    : (db.prepare('SELECT * FROM invoices ORDER BY created_at DESC').all() as Record<string, unknown>[]);

  res.json({ invoices: hydrateInvoices(rows) });
});

adminRouter.post('/pos/checkout', requirePermissions('pos.sell'), (req, res) => {
  const parsed = posCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الفاتورة غير صالحة' });
    return;
  }

  const { customer, customerPhone, paymentMethod, discount, couponCode, redeemPoints, items } = parsed.data;
  if (discount > 0 && !userHasPermission(req.user, 'pos.discount')) {
    res.status(403).json({ error: 'حسابك لا يملك صلاحية تطبيق خصم يدوي على السلة' });
    return;
  }
  const finalCustomer = customer || 'عميل نقدي (المحل)';
  const cashierName = req.user?.fullName || 'الكاشير';
  const settings = getAppSettings();

  try {
    const invoice = db.transaction(() => {
      let subtotal = 0;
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

      for (const reqItem of items) {
        const prodRow = db
          .prepare('SELECT * FROM products WHERE id = ?')
          .get(reqItem.productId) as Record<string, unknown> | undefined;
        if (!prodRow) throw new Error('أحد المنتجات غير موجود');

        const prod = mapProductRow(prodRow);
        const prodVariants = getProductVariants(prod.id);
        let chosenVariant = null as (typeof prodVariants)[number] | null;

        if (prodVariants.length > 0) {
          if (reqItem.variantId) {
            chosenVariant = prodVariants.find((v) => v.id === reqItem.variantId) ?? null;
            if (!chosenVariant) throw new Error(`الخيار المحدد من "${prod.name}" غير موجود`);
          } else {
            chosenVariant = prodVariants.find((v) => v.stock >= reqItem.qty) ?? prodVariants[0];
          }
          if (chosenVariant.stock < reqItem.qty) {
            throw new Error(
              `المخزون غير كافٍ للقطعة "${prod.name}" (${chosenVariant.size} · ${chosenVariant.color}) — المتوفر: ${chosenVariant.stock}`
            );
          }
        } else if (prod.stock < reqItem.qty) {
          throw new Error(`المخزون غير كافٍ للقطعة "${prod.name}" (المتوفر: ${prod.stock})`);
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

      let couponDiscount = 0;
      let appliedCouponCode = '';
      if (couponCode) {
        const check = validateCouponForSubtotal(couponCode, subtotal);
        if (!check.valid || !check.coupon) {
          throw new Error(check.error || 'كود الكوبون غير صالح');
        }
        couponDiscount = check.coupon.discountAmount;
        appliedCouponCode = check.coupon.code;
        db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(check.coupon.id);
      }

      // Look up existing customer if loyalty points are being redeemed
      let existingCustomerForRedeem: { id: number; loyalty_points: number } | undefined;
      if (redeemPoints > 0) {
        if (finalCustomer === 'عميل نقدي (المحل)') {
          throw new Error('يجب اختيار عميل مسجل لاستبدال نقاط الولاء');
        }
        if (customerPhone) {
          existingCustomerForRedeem = db
            .prepare('SELECT id, loyalty_points FROM customers WHERE phone = ? LIMIT 1')
            .get(customerPhone) as { id: number; loyalty_points: number } | undefined;
        }
        if (!existingCustomerForRedeem) {
          existingCustomerForRedeem = db
            .prepare('SELECT id, loyalty_points FROM customers WHERE name = ? LIMIT 1')
            .get(finalCustomer) as { id: number; loyalty_points: number } | undefined;
        }
        if (!existingCustomerForRedeem) {
          throw new Error('العميل غير مسجل في برنامج نقاط الولاء');
        }
        if (existingCustomerForRedeem.loyalty_points < redeemPoints) {
          throw new Error(`رصيد النقاط غير كافٍ (المتوفر: ${existingCustomerForRedeem.loyalty_points} نقطة)`);
        }
      }

      const loyaltyDiscount =
        redeemPoints > 0 ? Number((redeemPoints * settings.loyaltyRedeemRate).toFixed(2)) : 0;

      const appliedDiscount = Number(Math.min(subtotal, discount + couponDiscount + loyaltyDiscount).toFixed(2));
      const total = Number(Math.max(0, subtotal - appliedDiscount).toFixed(2));

      const invId = 'INV-' + Math.floor(100000 + Math.random() * 900000);
      const now = new Date();
      const dateStr = now.toLocaleString('ar-EG');
      const rawDate = now.toISOString().split('T')[0];

      const customerId = upsertCustomerStats(finalCustomer, customerPhone, '', total);

      let pointsUsed = 0;
      if (redeemPoints > 0 && existingCustomerForRedeem) {
        adjustCustomerLoyaltyPoints(
          existingCustomerForRedeem.id,
          -redeemPoints,
          `استبدال نقاط في الفاتورة (${invId})`,
          invId
        );
        pointsUsed = redeemPoints;
      }

      let pointsEarned = 0;
      if (customerId && total > 0 && settings.loyaltyPointsPerCurrency > 0) {
        pointsEarned = Math.floor(total * settings.loyaltyPointsPerCurrency);
        if (pointsEarned > 0) {
          adjustCustomerLoyaltyPoints(
            customerId,
            pointsEarned,
            `نقاط مكتسبة من فاتورة مبيعات (${invId})`,
            invId
          );
        }
      }

      db.prepare(`
        INSERT INTO invoices (id, date, raw_date, customer, customer_id, payment_method, subtotal, discount, total, status, cashier_name, coupon_code, loyalty_points_used, loyalty_points_earned)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'مكتملة', ?, ?, ?, ?)
      `).run(
        invId,
        dateStr,
        rawDate,
        finalCustomer,
        customerId,
        paymentMethod,
        subtotal,
        appliedDiscount,
        total,
        cashierName,
        appliedCouponCode,
        pointsUsed,
        pointsEarned
      );

      const insertItem = db.prepare(`
        INSERT INTO invoice_items (invoice_id, product_id, variant_id, code, name, category, size, color, price, cost, qty)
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
          invId,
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

      db.prepare(`
        INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
        VALUES (?, ?, ?, 'وارد', 'مبيعات المحل (الكاشير)', ?, ?, ?)
      `).run(
        'TRX-' + Math.floor(1000 + Math.random() * 9000),
        now.toLocaleDateString('ar-EG'),
        rawDate,
        `فاتورة مبيعات مباشرة (${invId}) - العميل: ${finalCustomer}`,
        total,
        invId
      );

      const createdRow = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId) as Record<string, unknown>;
      return hydrateInvoices([createdRow])[0];
    })();

    res.status(201).json({ invoice });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إتمام البيع' });
  }
});

const invoiceReturnSchema = z
  .object({
    items: z
      .array(
        z.object({
          itemId: z.number().int().positive(),
          qty: z.number().int().positive().max(1000),
        })
      )
      .max(500)
      .optional(),
    reason: z.string().trim().max(240).optional().default(''),
  })
  .optional()
  .default({ reason: '' });

// Return / Refund an invoice (supports both partial item/qty returns and full returns)
adminRouter.post('/invoices/:id/return', requirePermissions('invoices.return'), (req, res) => {
  const invId = String(req.params.id || '').trim();
  if (!invId || invId.length > 60) {
    res.status(400).json({ error: 'رقم الفاتورة غير صالح' });
    return;
  }

  const parsed = invoiceReturnSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المرتجع غير صالحة' });
    return;
  }

  const processedBy = req.user?.fullName || 'الكاشير';
  const reason = parsed.data.reason || '';

  try {
    const result = db.transaction(() => {
      const invRow = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId) as
        | Record<string, unknown>
        | undefined;
      if (!invRow) {
        throw Object.assign(new Error('الفاتورة غير موجودة'), { httpStatus: 404 });
      }
      if (String(invRow.status) === 'مسترجعة') {
        throw Object.assign(new Error('تم استرجاع هذه الفاتورة بالكامل مسبقاً'), { httpStatus: 400 });
      }

      const lineRows = db
        .prepare(
          'SELECT id, product_id, code, name, size, color, price, cost, qty, returned_qty FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC'
        )
        .all(invId) as {
        id: number;
        product_id: number;
        code: string;
        name: string;
        size: string;
        color: string;
        price: number;
        cost: number;
        qty: number;
        returned_qty: number;
      }[];

      if (lineRows.length === 0) {
        throw Object.assign(new Error('لا توجد أصناف مسجلة في هذه الفاتورة'), { httpStatus: 400 });
      }

      const lineById = new Map(lineRows.map((l) => [l.id, l]));
      const requestedMap = new Map<number, number>();

      if (parsed.data.items && parsed.data.items.length > 0) {
        for (const entry of parsed.data.items) {
          requestedMap.set(entry.itemId, (requestedMap.get(entry.itemId) || 0) + entry.qty);
        }
      } else {
        // Default: return all remaining pieces (full return)
        for (const line of lineRows) {
          const remaining = Math.max(0, line.qty - (line.returned_qty || 0));
          if (remaining > 0) {
            requestedMap.set(line.id, remaining);
          }
        }
      }

      if (requestedMap.size === 0) {
        throw Object.assign(new Error('لا توجد قطع متبقية قابلة للاسترجاع في هذه الفاتورة'), { httpStatus: 400 });
      }

      const returnItemsDetail: {
        itemId: number;
        productId: number;
        code: string;
        name: string;
        size: string;
        color: string;
        qty: number;
        unitPrice: number;
      }[] = [];

      let rawGrossReturned = 0;
      let totalReturnedPiecesNow = 0;

      for (const [itemId, reqQty] of requestedMap.entries()) {
        const line = lineById.get(itemId);
        if (!line) {
          throw Object.assign(new Error('أحد الأصناف المحددة لا ينتمي لهذه الفاتورة'), { httpStatus: 400 });
        }
        const remaining = Math.max(0, line.qty - (line.returned_qty || 0));
        if (reqQty <= 0 || reqQty > remaining) {
          throw Object.assign(
            new Error(`الكمية المطلوبة للاسترجاع من "${line.name}" تتجاوز الكمية المتبقية (${remaining})`),
            { httpStatus: 400 }
          );
        }

        rawGrossReturned += line.price * reqQty;
        totalReturnedPiecesNow += reqQty;
        returnItemsDetail.push({
          itemId: line.id,
          productId: line.product_id,
          code: line.code,
          name: line.name,
          size: line.size,
          color: line.color,
          qty: reqQty,
          unitPrice: line.price,
        });
      }

      // Check whether all items on this invoice will be fully returned after this operation
      const allItemsFullyReturned = lineRows.every((line) => {
        const addQty = requestedMap.get(line.id) || 0;
        return (line.returned_qty || 0) + addQty >= line.qty;
      });

      const subtotal = Number(invRow.subtotal ?? 0);
      const total = Number(invRow.total ?? 0);
      const alreadyReturned = Number(invRow.returned_amount ?? 0);
      const remainingRefundable = Number(Math.max(0, total - alreadyReturned).toFixed(2));

      // Server-authoritative proportional refund math (factors in invoice-level discounts/coupons/loyalty)
      let refundAmount: number;
      if (allItemsFullyReturned) {
        refundAmount = remainingRefundable;
      } else {
        const netRatio = subtotal > 0 ? total / subtotal : 0;
        refundAmount = Math.min(remainingRefundable, Number((rawGrossReturned * netRatio).toFixed(2)));
      }

      const updateLineStmt = db.prepare(
        'UPDATE invoice_items SET returned_qty = returned_qty + ? WHERE id = ? AND invoice_id = ?'
      );
      const restockStmt = db.prepare(
        'UPDATE products SET stock = stock + ?, sold_count = MAX(0, sold_count - ?) WHERE id = ?'
      );

      for (const item of returnItemsDetail) {
        updateLineStmt.run(item.qty, item.itemId, invId);
        restockStmt.run(item.qty, item.qty, item.productId);
      }

      const nextReturnedAmount = Number(Math.min(total, alreadyReturned + refundAmount).toFixed(2));
      const nextStatus = allItemsFullyReturned ? 'مسترجعة' : 'مسترجعة جزئياً';

      db.prepare('UPDATE invoices SET returned_amount = ?, status = ? WHERE id = ?').run(
        nextReturnedAmount,
        nextStatus,
        invId
      );

      const now = new Date();
      const dateStr = now.toLocaleString('ar-EG');
      const rawDate = now.toISOString().split('T')[0];
      const returnId = 'RET-' + Math.floor(100000 + Math.random() * 900000);

      db.prepare(`
        INSERT INTO invoice_returns (id, invoice_id, date, raw_date, amount, reason, processed_by, items_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        returnId,
        invId,
        dateStr,
        rawDate,
        refundAmount,
        reason,
        processedBy,
        JSON.stringify(returnItemsDetail)
      );

      const returnKindLabel = allItemsFullyReturned && alreadyReturned === 0 ? 'مرتجع كلي' : 'مرتجع جزئي';
      const descParts = [
        `${returnKindLabel} للفاتورة (${invId}) - ${totalReturnedPiecesNow} قطعة - العميل: ${String(invRow.customer)}`,
      ];
      if (reason) descParts.push(`السبب: ${reason}`);

      if (refundAmount > 0) {
        db.prepare(`
          INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
          VALUES (?, ?, ?, 'صادر', 'مرتجعات مبيعات', ?, ?, ?)
        `).run(
          'TRX-' + Math.floor(1000 + Math.random() * 9000),
          now.toLocaleDateString('ar-EG'),
          rawDate,
          descParts.join(' | '),
          refundAmount,
          invId
        );
      }

      // Reconcile customer total spent & earned loyalty points proportionally
      const customerId = invRow.customer_id ? Number(invRow.customer_id) : null;
      if (customerId && refundAmount > 0) {
        db.prepare('UPDATE customers SET total_spent = MAX(0, ROUND(total_spent - ?, 2)) WHERE id = ?').run(
          refundAmount,
          customerId
        );

        const pointsEarned = Number(invRow.loyalty_points_earned ?? 0);
        if (pointsEarned > 0 && total > 0) {
          const customerRow = db
            .prepare('SELECT loyalty_points FROM customers WHERE id = ?')
            .get(customerId) as { loyalty_points: number } | undefined;
          if (customerRow && customerRow.loyalty_points > 0) {
            const proportionalDeduct = Math.round(pointsEarned * (refundAmount / total));
            const actualDeduct = Math.min(customerRow.loyalty_points, proportionalDeduct);
            if (actualDeduct > 0) {
              adjustCustomerLoyaltyPoints(
                customerId,
                -actualDeduct,
                `خصم نقاط مقابل ${returnKindLabel} للفاتورة (${invId})`,
                invId
              );
            }
          }
        }
      }

      const updatedInvRow = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId) as Record<string, unknown>;
      return {
        invoice: hydrateInvoices([updatedInvRow])[0],
        returnRecord: {
          id: returnId,
          invoiceId: invId,
          date: dateStr,
          rawDate,
          amount: refundAmount,
          reason,
          processedBy,
          items: returnItemsDetail,
        },
      };
    })();

    res.json({ ok: true, invoice: result.invoice, returnRecord: result.returnRecord });
  } catch (err) {
    const httpStatus = (err as { httpStatus?: number })?.httpStatus || 400;
    res.status(httpStatus).json({ error: err instanceof Error ? err.message : 'تعذر تنفيذ عملية المرتجع' });
  }
});

adminRouter.delete('/invoices/:id', requirePermissions('invoices.delete'), (req, res) => {
  const invId = String(req.params.id || '').trim();
  if (!invId) {
    res.status(400).json({ error: 'رقم الفاتورة غير صالح' });
    return;
  }

  const invRow = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId) as Record<string, unknown> | undefined;
  if (!invRow) {
    res.status(404).json({ error: 'الفاتورة غير موجودة' });
    return;
  }

  try {
    db.transaction(() => {
      const items = db
        .prepare('SELECT product_id, qty, returned_qty FROM invoice_items WHERE invoice_id = ?')
        .all(invId) as { product_id: number; qty: number; returned_qty: number }[];

      // Restore any unreturned quantities back to inventory
      const restoreStock = db.prepare(
        'UPDATE products SET stock = stock + ?, sold_count = MAX(0, sold_count - ?) WHERE id = ?'
      );
      for (const item of items) {
        const remainingQty = Math.max(0, Number(item.qty) - Number(item.returned_qty ?? 0));
        if (remainingQty > 0) {
          restoreStock.run(remainingQty, remainingQty, item.product_id);
        }
      }

      // Reverse associated customer spend if linked
      const customerId = invRow.customer_id ? Number(invRow.customer_id) : null;
      if (customerId) {
        const netSpent = Math.max(0, Number(invRow.total ?? 0) - Number(invRow.returned_amount ?? 0));
        db.prepare(
          'UPDATE customers SET orders_count = MAX(0, orders_count - 1), total_spent = MAX(0, ROUND(total_spent - ?, 2)) WHERE id = ?'
        ).run(netSpent, customerId);
      }

      // Remove linked financial transactions and delete invoice (cascades items & return logs)
      db.prepare('DELETE FROM transactions WHERE reference_id = ?').run(invId);
      db.prepare('DELETE FROM invoices WHERE id = ?').run(invId);
    })();

    res.json({ ok: true, id: invId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر حذف الفاتورة' });
  }
});

// ---------------------------------------------------------------------------
// 3. ONLINE ORDERS & DELIVERY
// ---------------------------------------------------------------------------
function hydrateOrders(orderRows: Record<string, unknown>[]) {
  const getItems = db.prepare(
    'SELECT product_id, code, name, category, size, color, price, cost, qty FROM online_order_items WHERE order_id = ?'
  );
  return orderRows.map((row) => {
    const itemsRows = getItems.all(row.id) as Record<string, unknown>[];
    return {
      id: String(row.id),
      date: String(row.date),
      customerName: String(row.customer_name),
      phone: String(row.phone),
      address: String(row.address),
      subtotal: Number(row.subtotal),
      discount: Number(row.discount ?? 0),
      couponCode: String(row.coupon_code ?? ''),
      deliveryZone: String(row.delivery_zone ?? 'city'),
      deliveryFee: Number(row.delivery_fee),
      total: Number(row.total),
      driver: String(row.driver),
      driverId: row.driver_id ? Number(row.driver_id) : null,
      status: String(row.status),
      notes: String(row.notes ?? ''),
      currentLocation:
        String(row.current_location ?? '').trim() ||
        getDefaultLocationForStatus(String(row.status), String(row.address ?? ''), String(row.delivery_zone ?? 'city')),
      estimatedDelivery:
        String(row.estimated_delivery ?? '').trim() ||
        getDefaultEtaForOrder(String(row.status), String(row.delivery_zone ?? 'city')),
      lastTrackingUpdate: String(row.last_tracking_update ?? '').trim() || String(row.date ?? ''),
      createdAt: String(row.created_at ?? ''),
      items: itemsRows.map((i) => ({
        productId: Number(i.product_id),
        code: String(i.code),
        name: String(i.name),
        category: String(i.category),
        size: String(i.size),
        color: String(i.color),
        price: Number(i.price),
        cost: Number(i.cost),
        qty: Number(i.qty),
      })),
    };
  });
}

adminRouter.get('/orders', requirePermissions('orders.view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM online_orders ORDER BY created_at DESC').all() as Record<string, unknown>[];
  res.json({ orders: hydrateOrders(rows) });
});

adminRouter.patch('/orders/:id', requirePermissions('orders.manage'), (req, res) => {
  const orderId = String(req.params.id || '').trim();
  const schema = z.object({
    driver: z.string().trim().max(80).optional(),
    driverId: z.number().int().positive().nullable().optional(),
    deliveryFee: z.number().min(0).max(10000).optional(),
    status: z.enum(['قيد الانتظار', 'جاري التوصيل', 'تم التسليم', 'ملغي']).optional(),
    currentLocation: z.string().trim().min(2).max(180).optional(),
    estimatedDelivery: z.string().trim().max(100).optional(),
    trackingNote: z.string().trim().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات تحديث الطلب غير صالحة' });
    return;
  }

  const orderRow = db.prepare('SELECT * FROM online_orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!orderRow) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }

  const currentStatus = String(orderRow.status);
  const { driver, driverId, deliveryFee, status, currentLocation, estimatedDelivery, trackingNote } = parsed.data;
  const settings = getAppSettings();
  const actorName = req.user?.fullName || 'فريق التوصيل';
  const orderAddress = String(orderRow.address ?? '');
  const orderZone = String(orderRow.delivery_zone ?? 'city');

  try {
    db.transaction(() => {
      const isMutable = currentStatus !== 'تم التسليم' && currentStatus !== 'ملغي';

      if (driverId !== undefined && isMutable) {
        if (driverId === null) {
          db.prepare("UPDATE online_orders SET driver = 'غير معين', driver_id = NULL WHERE id = ?").run(orderId);
        } else {
          const dRow = db
            .prepare('SELECT id, name, vehicle_type FROM drivers WHERE id = ?')
            .get(driverId) as { id: number; name: string; vehicle_type: string } | undefined;
          if (!dRow) {
            throw new Error('السائق المحدد غير موجود');
          }
          const driverLabel = `${dRow.name} (${dRow.vehicle_type})`;
          db.prepare('UPDATE online_orders SET driver = ?, driver_id = ? WHERE id = ?').run(
            driverLabel,
            dRow.id,
            orderId
          );
          if (!status && !currentLocation) {
            const loc =
              String(orderRow.current_location ?? '').trim() ||
              getDefaultLocationForStatus(currentStatus, orderAddress, orderZone);
            appendOrderTrackingEvent(
              orderId,
              currentStatus,
              loc,
              `تم تعيين المندوب ${driverLabel} لتوصيل الطلب`,
              actorName
            );
          }
        }
      } else if (driver !== undefined && isMutable) {
        db.prepare('UPDATE online_orders SET driver = ?, driver_id = NULL WHERE id = ?').run(driver, orderId);
      }

      if (deliveryFee !== undefined && isMutable) {
        const subtotal = Number(orderRow.subtotal);
        const orderDiscount = Number(orderRow.discount ?? 0);
        const nextFee = Number(deliveryFee.toFixed(2));
        const nextTotal = Number((Math.max(0, subtotal - orderDiscount) + nextFee).toFixed(2));
        db.prepare('UPDATE online_orders SET delivery_fee = ?, total = ? WHERE id = ?').run(
          nextFee,
          nextTotal,
          orderId
        );
      }

      // Direct location / ETA checkpoint update (when status is not simultaneously changing)
      if ((currentLocation !== undefined || estimatedDelivery !== undefined) && !status && isMutable) {
        const nextLoc =
          currentLocation?.trim() ||
          String(orderRow.current_location ?? '').trim() ||
          getDefaultLocationForStatus(currentStatus, orderAddress, orderZone);
        const noteText =
          trackingNote?.trim() ||
          (currentLocation ? `تم تحديث الموقع الحالي للشحنة إلى: ${nextLoc}` : 'تم تحديث الموعد المتوقع للتوصيل');
        appendOrderTrackingEvent(
          orderId,
          currentStatus,
          nextLoc,
          noteText,
          actorName,
          estimatedDelivery !== undefined ? estimatedDelivery.trim() : undefined
        );
      }

      if (status && status !== currentStatus) {
        if (!isMutable) {
          throw new Error('لا يمكن تغيير حالة طلب مكتمل أو ملغي');
        }

        const freshOrder = db.prepare('SELECT * FROM online_orders WHERE id = ?').get(orderId) as Record<string, unknown>;
        const orderItems = db
          .prepare('SELECT product_id, variant_id, code, name, category, size, color, price, cost, qty FROM online_order_items WHERE order_id = ?')
          .all(orderId) as {
          product_id: number;
          variant_id: number | null;
          code: string;
          name: string;
          category: string;
          size: string;
          color: string;
          price: number;
          cost: number;
          qty: number;
        }[];

        db.prepare('UPDATE online_orders SET status = ? WHERE id = ?').run(status, orderId);

        const nextLocation =
          currentLocation?.trim() || getDefaultLocationForStatus(status, orderAddress, orderZone);
        const nextEta =
          estimatedDelivery !== undefined
            ? estimatedDelivery.trim()
            : getDefaultEtaForOrder(status, orderZone);
        const defaultStatusNote =
          status === 'جاري التوصيل'
            ? `خرج الطلب للتوصيل مع ${String(freshOrder.driver || 'المندوب')}`
            : status === 'تم التسليم'
            ? 'تم تسليم الطلب بنجاح وتحصيل القيمة'
            : status === 'ملغي'
            ? 'تم إلغاء الطلب وإعادة القطع إلى المخزون'
            : 'تم تحديث حالة الطلب';

        appendOrderTrackingEvent(
          orderId,
          status,
          nextLocation,
          trackingNote?.trim() || defaultStatusNote,
          actorName,
          nextEta
        );

        if (status === 'ملغي') {
          const restock = db.prepare(
            'UPDATE products SET stock = stock + ?, sold_count = MAX(0, sold_count - ?) WHERE id = ?'
          );
          const restockVariant = db.prepare('UPDATE product_variants SET stock = stock + ? WHERE id = ?');
          for (const item of orderItems) {
            restock.run(item.qty, item.qty, item.product_id);
            if (item.variant_id) {
              restockVariant.run(item.qty, item.variant_id);
            }
          }
        }

        if (status === 'تم التسليم') {
          const assignedDriverId = freshOrder.driver_id ? Number(freshOrder.driver_id) : null;
          if (assignedDriverId) {
            db.prepare('UPDATE drivers SET deliveries_count = deliveries_count + 1 WHERE id = ?').run(assignedDriverId);
          }

          const invId = 'INV-' + Math.floor(100000 + Math.random() * 900000);
          const now = new Date();
          const dateStr = now.toLocaleString('ar-EG');
          const rawDate = now.toISOString().split('T')[0];

          const orderTotal = Number(freshOrder.total);
          const orderDiscount = Number(freshOrder.discount ?? 0);
          const orderCoupon = String(freshOrder.coupon_code ?? '');

          // Award loyalty points to matched customer upon delivery completion
          let matchedCustomerId: number | null = null;
          let earnedPoints = 0;
          const custPhone = String(freshOrder.phone || '').trim();
          const custName = String(freshOrder.customer_name || '').trim();
          const custRow = (custPhone
            ? db.prepare('SELECT id FROM customers WHERE phone = ? LIMIT 1').get(custPhone)
            : db.prepare('SELECT id FROM customers WHERE name = ? LIMIT 1').get(custName)) as
            | { id: number }
            | undefined;

          if (custRow && orderTotal > 0 && settings.loyaltyPointsPerCurrency > 0) {
            matchedCustomerId = custRow.id;
            earnedPoints = Math.floor(orderTotal * settings.loyaltyPointsPerCurrency);
            if (earnedPoints > 0) {
              adjustCustomerLoyaltyPoints(
                matchedCustomerId,
                earnedPoints,
                `نقاط مكتسبة من طلب توصيل (${orderId})`,
                orderId
              );
            }
          }

          db.prepare(`
            INSERT INTO invoices (id, date, raw_date, customer, customer_id, payment_method, subtotal, discount, total, status, cashier_name, coupon_code, loyalty_points_used, loyalty_points_earned)
            VALUES (?, ?, ?, ?, ?, 'توصيل - الدفع عند الاستلام', ?, ?, ?, 'مكتملة', ?, ?, 0, ?)
          `).run(
            invId,
            dateStr,
            rawDate,
            `${String(freshOrder.customer_name)} (طلب موقع #${orderId})`,
            matchedCustomerId,
            Number(freshOrder.subtotal),
            orderDiscount,
            orderTotal,
            req.user?.fullName || 'نظام التوصيل',
            orderCoupon,
            earnedPoints
          );

          const insertInvItem = db.prepare(`
            INSERT INTO invoice_items (invoice_id, product_id, code, name, category, size, color, price, cost, qty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (const item of orderItems) {
            insertInvItem.run(
              invId,
              item.product_id,
              item.code,
              item.name,
              item.category,
              item.size,
              item.color,
              item.price,
              item.cost,
              item.qty
            );
          }

          db.prepare(`
            INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
            VALUES (?, ?, ?, 'وارد', 'مبيعات التوصيل والموقع', ?, ?, ?)
          `).run(
            'TRX-' + Math.floor(1000 + Math.random() * 9000),
            now.toLocaleDateString('ar-EG'),
            rawDate,
            `تحصيل طلب موقع (${orderId}) - الزبون: ${String(freshOrder.customer_name)}`,
            orderTotal,
            orderId
          );
        }
      }
    })();

    const updated = db.prepare('SELECT * FROM online_orders WHERE id = ?').get(orderId) as Record<string, unknown>;
    const hydratedOrder = hydrateOrders([updated])[0];

    // Broadcast live order update to all connected admin sessions
    broadcastAdminOrderEvent('order:updated', hydratedOrder as unknown as Record<string, unknown>);

    const driverUnassigned =
      !hydratedOrder.driverId && (!hydratedOrder.driver || hydratedOrder.driver === 'غير معين');

    // Emit attention notifications for order statuses that require immediate follow-up
    if (status === 'ملغي' && currentStatus !== 'ملغي') {
      createAdminNotification({
        type: 'order_attention',
        severity: 'critical',
        title: `إلغاء الطلب #${hydratedOrder.id}`,
        message: `تم إلغاء طلب ${hydratedOrder.customerName} (${hydratedOrder.total.toFixed(2)} ${settings.currency}) بواسطة ${actorName} وإعادة القطع للمخزون.`,
        orderId: hydratedOrder.id,
        orderStatus: hydratedOrder.status,
        meta: {
          reason: 'cancelled',
          customerName: hydratedOrder.customerName,
          total: hydratedOrder.total,
          actor: actorName,
        },
        order: hydratedOrder as unknown as Record<string, unknown>,
      });
    } else if (status === 'جاري التوصيل' && driverUnassigned) {
      createAdminNotification({
        type: 'order_attention',
        severity: 'warning',
        title: `طلب جاري توصيله بدون سائق #${hydratedOrder.id}`,
        message: `الطلب الخاص بالعميل ${hydratedOrder.customerName} تحول إلى "جاري التوصيل" دون تعيين سائق — يرجى تعيين مندوب فوراً.`,
        orderId: hydratedOrder.id,
        orderStatus: hydratedOrder.status,
        meta: {
          reason: 'missing_driver',
          customerName: hydratedOrder.customerName,
          total: hydratedOrder.total,
        },
        order: hydratedOrder as unknown as Record<string, unknown>,
      });
    } else if (
      (driverId === null || driver === 'غير معين') &&
      (hydratedOrder.status === 'قيد الانتظار' || hydratedOrder.status === 'جاري التوصيل')
    ) {
      createAdminNotification({
        type: 'order_attention',
        severity: 'warning',
        title: `طلب بحاجة إلى سائق #${hydratedOrder.id}`,
        message: `تم إزالة السائق من طلب ${hydratedOrder.customerName} (${hydratedOrder.status}) — يتطلب إعادة التعيين.`,
        orderId: hydratedOrder.id,
        orderStatus: hydratedOrder.status,
        meta: {
          reason: 'driver_unassigned',
          customerName: hydratedOrder.customerName,
          total: hydratedOrder.total,
        },
        order: hydratedOrder as unknown as Record<string, unknown>,
      });
    } else if (status === 'قيد الانتظار' && currentStatus === 'جاري التوصيل') {
      createAdminNotification({
        type: 'order_attention',
        severity: 'warning',
        title: `إعادة الطلب إلى قيد الانتظار #${hydratedOrder.id}`,
        message: `تمت إعادة طلب ${hydratedOrder.customerName} إلى حالة "قيد الانتظار" بواسطة ${actorName} — يتطلب المراجعة.`,
        orderId: hydratedOrder.id,
        orderStatus: hydratedOrder.status,
        meta: {
          reason: 'reverted_pending',
          customerName: hydratedOrder.customerName,
          total: hydratedOrder.total,
          actor: actorName,
        },
        order: hydratedOrder as unknown as Record<string, unknown>,
      });
    }

    res.json({ order: hydratedOrder });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر تحديث الطلب' });
  }
});

// ---------------------------------------------------------------------------
// 3A. ADMIN REAL-TIME NOTIFICATIONS CENTER
// ---------------------------------------------------------------------------
adminRouter.get(
  '/notifications',
  requireAnyPermission('orders.view', 'orders.manage', 'inventory.view', 'inventory.manage'),
  (req, res) => {
    const canOrders =
      req.user &&
      (userHasPermission(req.user, 'orders.view') || userHasPermission(req.user, 'orders.manage'));
    const canInventory =
      req.user &&
      (userHasPermission(req.user, 'inventory.view') || userHasPermission(req.user, 'inventory.manage'));

    const all = listAdminNotifications(80).filter((n) => {
      if (n.type === 'stock_alert') return Boolean(canInventory);
      return Boolean(canOrders);
    });
    res.json({ notifications: all });
  }
);

adminRouter.patch(
  '/notifications/:id/read',
  requireAnyPermission('orders.view', 'orders.manage', 'inventory.view', 'inventory.manage'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف الإشعار غير صالح' });
      return;
    }
    const updated = markAdminNotificationRead(id);
    if (!updated) {
      res.status(404).json({ error: 'الإشعار غير موجود' });
      return;
    }
    res.json({ notification: updated });
  }
);

adminRouter.post(
  '/notifications/read-all',
  requireAnyPermission('orders.view', 'orders.manage', 'inventory.view', 'inventory.manage'),
  (_req, res) => {
    markAllAdminNotificationsRead();
    res.json({ ok: true });
  }
);

adminRouter.delete(
  '/notifications/:id',
  requireAnyPermission('orders.view', 'orders.manage', 'inventory.view', 'inventory.manage'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف الإشعار غير صالح' });
      return;
    }
    const deleted = deleteAdminNotification(id);
    if (!deleted) {
      res.status(404).json({ error: 'الإشعار غير موجود' });
      return;
    }
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// 3B. DELIVERY DRIVERS (CAR / BIKE) & DELIVERY COST SETTINGS
// ---------------------------------------------------------------------------
const driverSchema = z.object({
  name: z.string().trim().min(2, 'يرجى إدخال اسم السائق').max(100),
  phone: z.string().trim().max(30).default(''),
  vehicleType: z.enum(['سيارة', 'دراجة']),
  plateNumber: z.string().trim().max(30).default(''),
  status: z.enum(['متاح', 'في مهمة', 'غير متاح']).default('متاح'),
});

function mapDriverRow(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    name: String(r.name),
    phone: String(r.phone ?? ''),
    vehicleType: (String(r.vehicle_type) === 'سيارة' ? 'سيارة' : 'دراجة') as 'سيارة' | 'دراجة',
    plateNumber: String(r.plate_number ?? ''),
    status: String(r.status ?? 'متاح') as 'متاح' | 'في مهمة' | 'غير متاح',
    deliveriesCount: Number(r.deliveries_count ?? 0),
    createdAt: r.created_at ? String(r.created_at) : undefined,
  };
}

adminRouter.get('/drivers', requirePermissions('orders.view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM drivers ORDER BY id DESC').all() as Record<string, unknown>[];
  res.json({ drivers: rows.map(mapDriverRow) });
});

adminRouter.post('/drivers', requirePermissions('orders.manage'), (req, res) => {
  const parsed = driverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات السائق غير صالحة' });
    return;
  }
  const { name, phone, vehicleType, plateNumber, status } = parsed.data;
  const info = db
    .prepare('INSERT INTO drivers (name, phone, vehicle_type, plate_number, status) VALUES (?, ?, ?, ?, ?)')
    .run(name, phone, vehicleType, plateNumber, status);
  const created = db.prepare('SELECT * FROM drivers WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<
    string,
    unknown
  >;
  res.status(201).json({ driver: mapDriverRow(created) });
});

adminRouter.put('/drivers/:id', requirePermissions('orders.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف السائق غير صالح' });
    return;
  }
  const parsed = driverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات السائق غير صالحة' });
    return;
  }
  const { name, phone, vehicleType, plateNumber, status } = parsed.data;
  const result = db
    .prepare('UPDATE drivers SET name = ?, phone = ?, vehicle_type = ?, plate_number = ?, status = ? WHERE id = ?')
    .run(name, phone, vehicleType, plateNumber, status, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'السائق غير موجود' });
    return;
  }
  const updated = db.prepare('SELECT * FROM drivers WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ driver: mapDriverRow(updated) });
});

adminRouter.delete('/drivers/:id', requirePermissions('orders.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف السائق غير صالح' });
    return;
  }
  db.prepare('DELETE FROM drivers WHERE id = ?').run(id);
  res.json({ ok: true });
});

adminRouter.put('/delivery/settings', requirePermissions('orders.manage'), (req, res) => {
  const schema = z.object({
    deliveryFeeCity: z.number().min(0).max(10000),
    deliveryFeeSuburb: z.number().min(0).max(10000),
    deliveryFeeProvince: z.number().min(0).max(10000),
    freeDeliveryMinOrder: z.number().min(0).max(1000000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'قيم تكلفة التوصيل غير صالحة' });
    return;
  }
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  db.transaction(() => {
    for (const [k, v] of Object.entries(parsed.data)) {
      upsert.run(k, String(v));
    }
  })();
  res.json({ settings: getAppSettings() });
});

// ---------------------------------------------------------------------------
// 3C. DISCOUNT COUPONS MANAGEMENT
// ---------------------------------------------------------------------------
const couponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'كود الكوبون يجب أن يكون حرفين على الأقل')
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'يسمح فقط بالأحرف الإنجليزية والأرقام والشرطة في كود الكوبون'),
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.number().positive('قيمة الخصم يجب أن تكون أكبر من صفر').max(100000),
  minOrder: z.number().min(0).max(1000000).default(0),
  maxUses: z.number().int().min(0).max(1000000).default(0),
  expiresAt: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'صيغة تاريخ الانتهاء غير صالحة')
    .default(''),
  active: z.boolean().default(true),
});

function mapCouponRow(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    code: String(r.code),
    discountType: (String(r.discount_type) === 'percent' ? 'percent' : 'fixed') as 'percent' | 'fixed',
    discountValue: Number(r.discount_value),
    minOrder: Number(r.min_order ?? 0),
    maxUses: Number(r.max_uses ?? 0),
    usedCount: Number(r.used_count ?? 0),
    expiresAt: String(r.expires_at ?? ''),
    active: Number(r.active) === 1,
    createdAt: r.created_at ? String(r.created_at) : undefined,
  };
}

adminRouter.get('/coupons', requireAnyPermission('coupons.manage', 'pos.sell'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM coupons ORDER BY id DESC').all() as Record<string, unknown>[];
  res.json({ coupons: rows.map(mapCouponRow) });
});

adminRouter.post('/coupons/validate', requireAnyPermission('pos.sell', 'coupons.manage'), (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(1).max(40),
    subtotal: z.number().min(0).max(1_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات التحقق من الكوبون غير صالحة' });
    return;
  }
  const check = validateCouponForSubtotal(parsed.data.code, parsed.data.subtotal);
  if (!check.valid || !check.coupon) {
    res.status(400).json({ error: check.error || 'كوبون غير صالح' });
    return;
  }
  res.json({ coupon: check.coupon });
});

adminRouter.post('/coupons', requirePermissions('coupons.manage'), (req, res) => {
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الكوبون غير صالحة' });
    return;
  }
  const data = parsed.data;
  if (data.discountType === 'percent' && data.discountValue > 100) {
    res.status(400).json({ error: 'نسبة الخصم لا يمكن أن تتجاوز 100%' });
    return;
  }
  const upperCode = data.code.toUpperCase();
  try {
    const info = db
      .prepare(
        `INSERT INTO coupons (code, discount_type, discount_value, min_order, max_uses, expires_at, active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        upperCode,
        data.discountType,
        data.discountValue,
        data.minOrder,
        data.maxUses,
        data.expiresAt,
        data.active ? 1 : 0
      );
    const created = db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<
      string,
      unknown
    >;
    res.status(201).json({ coupon: mapCouponRow(created) });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('UNIQUE') ? 'كود الكوبون مستخدم مسبقاً' : 'تعذر إنشاء الكوبون';
    res.status(409).json({ error: msg });
  }
});

adminRouter.put('/coupons/:id', requirePermissions('coupons.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف الكوبون غير صالح' });
    return;
  }
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الكوبون غير صالحة' });
    return;
  }
  const data = parsed.data;
  if (data.discountType === 'percent' && data.discountValue > 100) {
    res.status(400).json({ error: 'نسبة الخصم لا يمكن أن تتجاوز 100%' });
    return;
  }
  try {
    const result = db
      .prepare(
        `UPDATE coupons
         SET code = ?, discount_type = ?, discount_value = ?, min_order = ?, max_uses = ?, expires_at = ?, active = ?
         WHERE id = ?`
      )
      .run(
        data.code.toUpperCase(),
        data.discountType,
        data.discountValue,
        data.minOrder,
        data.maxUses,
        data.expiresAt,
        data.active ? 1 : 0,
        id
      );
    if (result.changes === 0) {
      res.status(404).json({ error: 'الكوبون غير موجود' });
      return;
    }
    const updated = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ coupon: mapCouponRow(updated) });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('UNIQUE') ? 'كود الكوبون مستخدم مسبقاً' : 'تعذر تحديث الكوبون';
    res.status(409).json({ error: msg });
  }
});

adminRouter.delete('/coupons/:id', requirePermissions('coupons.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف الكوبون غير صالح' });
    return;
  }
  db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 4. ACCOUNTING LEDGER
// ---------------------------------------------------------------------------
adminRouter.get('/transactions', requirePermissions('accounting.view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM transactions ORDER BY created_at DESC').all() as Record<string, unknown>[];
  const transactions = rows.map((r) => ({
    id: String(r.id),
    date: String(r.date),
    rawDate: String(r.raw_date),
    type: String(r.type),
    category: String(r.category),
    desc: String(r.description),
    amount: Number(r.amount),
    referenceId: r.reference_id ? String(r.reference_id) : null,
  }));
  res.json({ transactions });
});

adminRouter.post('/transactions', requirePermissions('accounting.manage'), (req, res) => {
  const schema = z.object({
    type: z.enum(['وارد', 'صادر']),
    category: z.string().trim().min(2).max(80),
    desc: z.string().trim().min(2, 'يرجى كتابة البيان').max(240),
    amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر').max(10_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات القيد غير صالحة' });
    return;
  }

  const now = new Date();
  const trx = {
    id: 'TRX-' + Math.floor(1000 + Math.random() * 9000),
    date: now.toLocaleDateString('ar-EG'),
    rawDate: now.toISOString().split('T')[0],
    type: parsed.data.type,
    category: parsed.data.category,
    desc: parsed.data.desc,
    amount: Number(parsed.data.amount.toFixed(2)),
    referenceId: null,
  };

  db.prepare(`
    INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(trx.id, trx.date, trx.rawDate, trx.type, trx.category, trx.desc, trx.amount);

  res.status(201).json({ transaction: trx });
});

// ---------------------------------------------------------------------------
// 5. CUSTOMERS CRM (NEW FEATURE)
// ---------------------------------------------------------------------------
const customerSchema = z.object({
  name: z.string().trim().min(2, 'يرجى إدخال اسم العميل').max(120),
  phone: z.string().trim().max(30).default(''),
  address: z.string().trim().max(250).default(''),
  notes: z.string().trim().max(300).default(''),
});

adminRouter.get('/customers', requireAnyPermission('customers.view', 'customers.manage', 'pos.sell'), (_req, res) => {
  const rows = db
    .prepare(`
      SELECT
        c.*,
        (SELECT COUNT(*) FROM customer_wishlist w WHERE w.customer_id = c.id) AS wishlist_count
      FROM customers c
      ORDER BY c.total_spent DESC, c.id DESC
    `)
    .all() as Record<string, unknown>[];

  res.json({
    customers: rows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      email: String(r.email ?? ''),
      hasAccount: String(r.email ?? '').trim().length > 0 && String(r.password_hash ?? '').trim().length > 0,
      emailOptIn: Number(r.email_opt_in ?? 1) === 1,
      phone: String(r.phone),
      city: String(r.city ?? ''),
      deliveryZone:
        String(r.delivery_zone ?? 'city') === 'suburb' || String(r.delivery_zone ?? 'city') === 'province'
          ? (String(r.delivery_zone) as 'suburb' | 'province')
          : ('city' as const),
      address: String(r.address),
      notes: String(r.notes),
      ordersCount: Number(r.orders_count),
      totalSpent: Number(r.total_spent),
      loyaltyPoints: Number(r.loyalty_points ?? 0),
      lifetimePoints: Number(r.lifetime_points ?? 0),
      totalVisitSeconds: Number(r.total_visit_seconds ?? 0),
      visitCount: Number(r.visit_count ?? 0),
      lastVisitAt: r.last_visit_at ? String(r.last_visit_at) : null,
      wishlistCount: Number(r.wishlist_count ?? 0),
      lastOrderDate: r.last_order_date ? String(r.last_order_date) : null,
    })),
  });
});

// Personalized recommendation preview for a specific customer
adminRouter.get(
  '/customers/:id/recommendations',
  requireAnyPermission('customers.view', 'customers.manage'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف العميل غير صالح' });
      return;
    }
    const cust = db
      .prepare('SELECT id, name, email, loyalty_points, email_opt_in FROM customers WHERE id = ? LIMIT 1')
      .get(id) as
      | { id: number; name: string; email: string; loyalty_points: number; email_opt_in: number }
      | undefined;
    if (!cust) {
      res.status(404).json({ error: 'العميل غير موجود' });
      return;
    }
    const { recommendations, topCategories } = getRecommendedProductsForCustomer(id, 4);
    res.json({
      customer: {
        id: cust.id,
        name: cust.name,
        email: cust.email,
        loyaltyPoints: cust.loyalty_points,
        emailOptIn: cust.email_opt_in === 1,
      },
      topCategories,
      recommendations,
    });
  }
);

// List sent personalized subscriber email campaigns
adminRouter.get(
  '/customers/email-campaigns',
  requireAnyPermission('customers.view', 'customers.manage'),
  (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM customer_email_campaigns ORDER BY id DESC LIMIT 60')
      .all() as Record<string, unknown>[];

    const campaigns = rows.map((r) => {
      let products: unknown[] = [];
      try {
        products = JSON.parse(String(r.recommended_products_json || '[]'));
      } catch {
        products = [];
      }
      return {
        id: Number(r.id),
        customerId: Number(r.customer_id),
        recipientEmail: String(r.recipient_email),
        recipientName: String(r.recipient_name),
        subject: String(r.subject),
        messageIntro: String(r.message_intro),
        products,
        deliveryStatus: String(r.delivery_status),
        sentBy: String(r.sent_by),
        createdAt: String(r.created_at),
      };
    });

    res.json({ campaigns });
  }
);

// Generate & deliver personalized product recommendation emails to subscriber(s)
adminRouter.post('/customers/email-campaigns/send', requirePermissions('customers.manage'), (req, res) => {
  const schema = z.object({
    customerId: z.number().int().positive().optional(),
    sendToAll: z.boolean().optional().default(false),
    subject: z.string().trim().min(3, 'يرجى إدخال عنوان الرسالة').max(140),
    messageIntro: z.string().trim().max(500).optional().default(''),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات حملة البريد غير صالحة' });
    return;
  }

  const { customerId, sendToAll, subject, messageIntro } = parsed.data;
  const settings = getAppSettings();

  let targets: { id: number; name: string; email: string; loyalty_points: number }[] = [];
  if (sendToAll) {
    targets = db
      .prepare(
        "SELECT id, name, email, loyalty_points FROM customers WHERE TRIM(email) != '' AND email_opt_in = 1 ORDER BY id DESC"
      )
      .all() as { id: number; name: string; email: string; loyalty_points: number }[];
  } else if (customerId) {
    const one = db
      .prepare(
        "SELECT id, name, email, loyalty_points FROM customers WHERE id = ? AND TRIM(email) != '' LIMIT 1"
      )
      .get(customerId) as { id: number; name: string; email: string; loyalty_points: number } | undefined;
    if (!one) {
      res.status(400).json({ error: 'هذا العميل لا يملك بريداً إلكترونياً مسجلاً' });
      return;
    }
    targets = [one];
  } else {
    res.status(400).json({ error: 'يرجى اختيار عميل مشترك أو تحديد الإرسال لجميع المشتركين' });
    return;
  }

  if (targets.length === 0) {
    res.status(400).json({ error: 'لا يوجد عملاء مشتركون في نشرة البريد الإلكتروني حالياً' });
    return;
  }

  const insertCampaign = db.prepare(`
    INSERT INTO customer_email_campaigns (
      customer_id, recipient_email, recipient_name, subject, message_intro,
      recommended_products_json, delivery_status, sent_by
    )
    VALUES (?, ?, ?, ?, ?, ?, 'delivered_inbox', ?)
  `);

  const sentBy = req.user?.fullName || 'الإدارة';
  const createdIds: number[] = [];

  db.transaction(() => {
    for (const target of targets) {
      const { recommendations } = getRecommendedProductsForCustomer(target.id, 4);
      const compactProducts = recommendations.map((rec) => {
        const effectivePrice =
          rec.product.badge === 'عرض' && rec.product.discountPercent > 0
            ? Number((rec.product.price * (1 - rec.product.discountPercent / 100)).toFixed(2))
            : rec.product.price;
        return {
          id: rec.product.id,
          code: rec.product.code,
          name: rec.product.name,
          category: rec.product.category,
          price: effectivePrice,
          originalPrice: rec.product.price,
          discountPercent: rec.product.discountPercent,
          image: rec.product.image,
          reason: rec.reason,
        };
      });

      const introText =
        messageIntro ||
        `مرحباً ${target.name}، اخترنا لك مجموعة من أحدث قطع ${settings.storeName} المناسبة لذوقك، ولديك حالياً ${target.loyalty_points} نقطة ولاء متاحة للاستفادة منها!`;

      const info = insertCampaign.run(
        target.id,
        target.email,
        target.name,
        subject,
        introText,
        JSON.stringify(compactProducts),
        sentBy
      );
      createdIds.push(Number(info.lastInsertRowid));
    }
  })();

  res.status(201).json({
    ok: true,
    sentCount: createdIds.length,
  });
});

adminRouter.post('/customers', requirePermissions('customers.manage'), (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات العميل غير صالحة' });
    return;
  }
  const { name, phone, address, notes } = parsed.data;
  const info = db
    .prepare('INSERT INTO customers (name, phone, address, notes) VALUES (?, ?, ?, ?)')
    .run(name, phone, address, notes);

  res.status(201).json({
    customer: {
      id: Number(info.lastInsertRowid),
      name,
      phone,
      address,
      notes,
      ordersCount: 0,
      totalSpent: 0,
      loyaltyPoints: 0,
      lifetimePoints: 0,
      lastOrderDate: null,
    },
  });
});

adminRouter.put('/customers/:id', requirePermissions('customers.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف العميل غير صالح' });
    return;
  }
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات العميل غير صالحة' });
    return;
  }
  const { name, phone, address, notes } = parsed.data;
  db.prepare('UPDATE customers SET name = ?, phone = ?, address = ?, notes = ? WHERE id = ?').run(
    name,
    phone,
    address,
    notes,
    id
  );
  res.json({ ok: true });
});

adminRouter.get(
  '/customers/:id/loyalty-logs',
  requireAnyPermission('customers.view', 'customers.manage', 'pos.sell'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف العميل غير صالح' });
      return;
    }
    const rows = db
      .prepare('SELECT * FROM loyalty_logs WHERE customer_id = ? ORDER BY id DESC LIMIT 50')
      .all(id) as Record<string, unknown>[];
    res.json({
      logs: rows.map((r) => ({
        id: Number(r.id),
        customerId: Number(r.customer_id),
        delta: Number(r.delta),
        reason: String(r.reason),
        referenceId: r.reference_id ? String(r.reference_id) : null,
        createdAt: String(r.created_at),
      })),
    });
  }
);

adminRouter.post('/customers/:id/points', requirePermissions('customers.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف العميل غير صالح' });
    return;
  }
  const schema = z.object({
    delta: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 100000, 'أدخل عدد نقاط صحيح غير صفري'),
    reason: z.string().trim().min(2, 'يرجى كتابة سبب التعديل').max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات تعديل النقاط غير صالحة' });
    return;
  }
  try {
    const result = db.transaction(() =>
      adjustCustomerLoyaltyPoints(id, parsed.data.delta, parsed.data.reason, null)
    )();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر تعديل النقاط' });
  }
});

adminRouter.put('/loyalty/settings', requirePermissions('settings.manage'), (req, res) => {
  const schema = z.object({
    loyaltyPointsPerCurrency: z.number().min(0).max(100),
    loyaltyRedeemRate: z.number().min(0.001).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'إعدادات نقاط الولاء غير صالحة' });
    return;
  }
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  db.transaction(() => {
    upsert.run('loyaltyPointsPerCurrency', String(parsed.data.loyaltyPointsPerCurrency));
    upsert.run('loyaltyRedeemRate', String(parsed.data.loyaltyRedeemRate));
  })();
  res.json({ settings: getAppSettings() });
});

adminRouter.delete('/customers/:id', requirePermissions('customers.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف العميل غير صالح' });
    return;
  }
  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 6. ANALYTICS & DASHBOARD
// ---------------------------------------------------------------------------
adminRouter.get('/analytics', requirePermissions('reports.financial'), (_req, res) => {
  const settings = getAppSettings();

  const revRow = db
    .prepare(
      "SELECT COALESCE(SUM(MAX(0, total - COALESCE(returned_amount, 0))), 0) as rev, COUNT(*) as cnt FROM invoices WHERE status IN ('مكتملة', 'مسترجعة جزئياً')"
    )
    .get() as { rev: number; cnt: number };

  const retRow = db
    .prepare("SELECT COUNT(*) as cnt FROM invoices WHERE status IN ('مسترجعة', 'مسترجعة جزئياً')")
    .get() as { cnt: number };

  const itemStatsRow = db
    .prepare(`
      SELECT COALESCE(SUM(MAX(0, ii.qty - COALESCE(ii.returned_qty, 0))), 0) as units,
             COALESCE(SUM(ii.cost * MAX(0, ii.qty - COALESCE(ii.returned_qty, 0))), 0) as totalCost
      FROM invoice_items ii
      INNER JOIN invoices inv ON inv.id = ii.invoice_id
      WHERE inv.status IN ('مكتملة', 'مسترجعة جزئياً')
    `)
    .get() as { units: number; totalCost: number };

  const lowStockRow = db
    .prepare('SELECT COUNT(*) as cnt FROM products WHERE stock < ?')
    .get(settings.lowStockThreshold) as { cnt: number };

  const pendingRow = db
    .prepare("SELECT COUNT(*) as cnt FROM online_orders WHERE status = 'قيد الانتظار'")
    .get() as { cnt: number };

  const trxSummary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'وارد' THEN amount ELSE 0 END), 0) as totalIn,
        COALESCE(SUM(CASE WHEN type = 'صادر' THEN amount ELSE 0 END), 0) as totalOut
      FROM transactions
    `)
    .get() as { totalIn: number; totalOut: number };

  const categorySales = db
    .prepare(`
      SELECT ii.category as category,
             ROUND(SUM(ii.price * MAX(0, ii.qty - COALESCE(ii.returned_qty, 0))), 2) as revenue,
             SUM(MAX(0, ii.qty - COALESCE(ii.returned_qty, 0))) as units
      FROM invoice_items ii
      INNER JOIN invoices inv ON inv.id = ii.invoice_id
      WHERE inv.status IN ('مكتملة', 'مسترجعة جزئياً')
      GROUP BY ii.category
      HAVING units > 0
      ORDER BY revenue DESC
    `)
    .all() as { category: string; revenue: number; units: number }[];

  const dailySeries = db
    .prepare(`
      SELECT raw_date as date,
             ROUND(SUM(CASE WHEN type = 'وارد' THEN amount ELSE 0 END), 2) as income,
             ROUND(SUM(CASE WHEN type = 'صادر' THEN amount ELSE 0 END), 2) as expense
      FROM transactions
      GROUP BY raw_date
      ORDER BY raw_date ASC
      LIMIT 14
    `)
    .all() as { date: string; income: number; expense: number }[];

  // Daily sales (last 14 calendar days, net of partial returns)
  const dailySalesRows = db
    .prepare(`
      SELECT
        inv.raw_date as period,
        ROUND(SUM(MAX(0, inv.total - COALESCE(inv.returned_amount, 0))), 2) as revenue,
        COUNT(DISTINCT inv.id) as orders,
        COALESCE(SUM(ii_agg.units), 0) as units,
        ROUND(SUM(MAX(0, inv.total - COALESCE(inv.returned_amount, 0))) - COALESCE(SUM(ii_agg.total_cost), 0), 2) as profit
      FROM invoices inv
      LEFT JOIN (
        SELECT invoice_id,
               SUM(MAX(0, qty - COALESCE(returned_qty, 0))) as units,
               SUM(cost * MAX(0, qty - COALESCE(returned_qty, 0))) as total_cost
        FROM invoice_items
        GROUP BY invoice_id
      ) ii_agg ON ii_agg.invoice_id = inv.id
      WHERE inv.status IN ('مكتملة', 'مسترجعة جزئياً')
        AND inv.raw_date >= date('now', '-14 days')
      GROUP BY period
      ORDER BY period ASC
    `)
    .all() as { period: string; revenue: number; profit: number; orders: number; units: number }[];

  const dailySalesMap = new Map(dailySalesRows.map((r) => [r.period, r]));
  const nowDate = new Date();
  const shortDayFormatter = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' });
  const fullDayFormatter = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const dailySales: {
    date: string;
    label: string;
    fullLabel: string;
    revenue: number;
    profit: number;
    orders: number;
    units: number;
  }[] = [];

  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(nowDate);
    d.setDate(d.getDate() - offset);
    const iso = d.toISOString().split('T')[0];
    const found = dailySalesMap.get(iso);
    const label = offset === 0 ? 'اليوم' : offset === 1 ? 'أمس' : shortDayFormatter.format(d);
    dailySales.push({
      date: iso,
      label,
      fullLabel: fullDayFormatter.format(d),
      revenue: found ? Number(found.revenue) : 0,
      profit: found ? Number(found.profit) : 0,
      orders: found ? Number(found.orders) : 0,
      units: found ? Number(found.units) : 0,
    });
  }

  // Weekly sales (last 8 calendar weeks, net of partial returns)
  const weeklyRows = db
    .prepare(`
      SELECT
        strftime('%Y-W%W', inv.raw_date) as period,
        ROUND(SUM(MAX(0, inv.total - COALESCE(inv.returned_amount, 0))), 2) as revenue,
        COUNT(DISTINCT inv.id) as orders,
        COALESCE(SUM(ii_agg.units), 0) as units,
        ROUND(SUM(MAX(0, inv.total - COALESCE(inv.returned_amount, 0))) - COALESCE(SUM(ii_agg.total_cost), 0), 2) as profit
      FROM invoices inv
      LEFT JOIN (
        SELECT invoice_id,
               SUM(MAX(0, qty - COALESCE(returned_qty, 0))) as units,
               SUM(cost * MAX(0, qty - COALESCE(returned_qty, 0))) as total_cost
        FROM invoice_items
        GROUP BY invoice_id
      ) ii_agg ON ii_agg.invoice_id = inv.id
      WHERE inv.status IN ('مكتملة', 'مسترجعة جزئياً')
        AND inv.raw_date >= date('now', '-56 days')
      GROUP BY period
      ORDER BY period ASC
    `)
    .all() as { period: string; revenue: number; profit: number; orders: number; units: number }[];

  const weeklyMap = new Map(weeklyRows.map((r) => [r.period, r]));
  const weeklySales: { label: string; period: string; revenue: number; profit: number; orders: number; units: number }[] = [];
  const seenWeekPeriods = new Set<string>();
  for (let w = 7; w >= 0; w--) {
    const d = new Date(nowDate);
    d.setDate(d.getDate() - w * 7);
    const periodRow = db
      .prepare("SELECT strftime('%Y-W%W', ?) as p")
      .get(d.toISOString().split('T')[0]) as { p: string };
    const period = periodRow.p;
    if (seenWeekPeriods.has(period)) continue;
    seenWeekPeriods.add(period);
    const found = weeklyMap.get(period);
    const label = w === 0 ? 'هذا الأسبوع' : w === 1 ? 'الأسبوع الماضي' : `قبل ${w} أسابيع`;
    weeklySales.push({
      label,
      period,
      revenue: found ? Number(found.revenue) : 0,
      profit: found ? Number(found.profit) : 0,
      orders: found ? Number(found.orders) : 0,
      units: found ? Number(found.units) : 0,
    });
  }

  // Monthly sales (last 6 months, net of partial returns)
  const monthlyRows = db
    .prepare(`
      SELECT
        strftime('%Y-%m', inv.raw_date) as period,
        ROUND(SUM(MAX(0, inv.total - COALESCE(inv.returned_amount, 0))), 2) as revenue,
        COUNT(DISTINCT inv.id) as orders,
        COALESCE(SUM(ii_agg.units), 0) as units,
        ROUND(SUM(MAX(0, inv.total - COALESCE(inv.returned_amount, 0))) - COALESCE(SUM(ii_agg.total_cost), 0), 2) as profit
      FROM invoices inv
      LEFT JOIN (
        SELECT invoice_id,
               SUM(MAX(0, qty - COALESCE(returned_qty, 0))) as units,
               SUM(cost * MAX(0, qty - COALESCE(returned_qty, 0))) as total_cost
        FROM invoice_items
        GROUP BY invoice_id
      ) ii_agg ON ii_agg.invoice_id = inv.id
      WHERE inv.status IN ('مكتملة', 'مسترجعة جزئياً')
        AND inv.raw_date >= date('now', '-6 months')
      GROUP BY period
      ORDER BY period ASC
    `)
    .all() as { period: string; revenue: number; profit: number; orders: number; units: number }[];

  const monthlyMap = new Map(monthlyRows.map((r) => [r.period, r]));
  const arabicMonthFormatter = new Intl.DateTimeFormat('ar-EG', { month: 'short', year: 'numeric' });
  const monthlySales: { label: string; period: string; revenue: number; profit: number; orders: number; units: number }[] = [];
  for (let m = 5; m >= 0; m--) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - m, 1);
    const period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const found = monthlyMap.get(period);
    monthlySales.push({
      label: arabicMonthFormatter.format(d),
      period,
      revenue: found ? Number(found.revenue) : 0,
      profit: found ? Number(found.profit) : 0,
      orders: found ? Number(found.orders) : 0,
      units: found ? Number(found.units) : 0,
    });
  }

  const todayEntry = dailySales[dailySales.length - 1];
  const yesterdayEntry = dailySales[dailySales.length - 2];
  const thisWeekEntry = weeklySales[weeklySales.length - 1];
  const lastWeekEntry = weeklySales[weeklySales.length - 2];

  const topProducts = db
    .prepare(`
      SELECT id, name, code, sold_count as soldCount, ROUND(sold_count * price, 2) as revenue
      FROM products
      ORDER BY sold_count DESC
      LIMIT 6
    `)
    .all() as { id: number; name: string; code: string; soldCount: number; revenue: number }[];

  res.json({
    analytics: {
      totalRevenue: Number(revRow.rev.toFixed(2)),
      totalCost: Number(itemStatsRow.totalCost.toFixed(2)),
      grossProfit: Number((revRow.rev - itemStatsRow.totalCost).toFixed(2)),
      totalOrders: revRow.cnt,
      returnedOrders: retRow.cnt,
      itemsSold: itemStatsRow.units,
      lowStockCount: lowStockRow.cnt,
      totalIn: Number(trxSummary.totalIn.toFixed(2)),
      totalOut: Number(trxSummary.totalOut.toFixed(2)),
      netBalance: Number((trxSummary.totalIn - trxSummary.totalOut).toFixed(2)),
      pendingOnlineOrders: pendingRow.cnt,
      todayRevenue: todayEntry ? todayEntry.revenue : 0,
      yesterdayRevenue: yesterdayEntry ? yesterdayEntry.revenue : 0,
      todayOrders: todayEntry ? todayEntry.orders : 0,
      thisWeekRevenue: thisWeekEntry ? thisWeekEntry.revenue : 0,
      lastWeekRevenue: lastWeekEntry ? lastWeekEntry.revenue : 0,
      thisWeekOrders: thisWeekEntry ? thisWeekEntry.orders : 0,
      categorySales,
      dailySeries,
      dailySales,
      weeklySales,
      monthlySales,
      topProducts,
    },
  });
});

adminRouter.get('/analytics/demand', requireAnyPermission('reports.demand', 'reports.financial'), (req, res) => {
  const rawDays = Number(req.query.days ?? 30);
  const periodDays = [0, 7, 30, 90].includes(rawDays) ? rawDays : 30;
  const settings = getAppSettings();
  const threshold = Math.max(1, settings.lowStockThreshold);

  let cutoffDate: string | null = null;
  if (periodDays > 0) {
    const d = new Date();
    d.setDate(d.getDate() - periodDays);
    cutoffDate = d.toISOString().split('T')[0];
  }

  const totalViewsRow = cutoffDate
    ? (db
        .prepare('SELECT COUNT(*) as c FROM product_views WHERE viewed_date >= ?')
        .get(cutoffDate) as { c: number })
    : (db.prepare('SELECT COUNT(*) as c FROM product_views').get() as { c: number });

  const searchTotalsRow = cutoffDate
    ? (db
        .prepare(
          'SELECT COUNT(*) as total, COALESCE(SUM(CASE WHEN results_count = 0 THEN 1 ELSE 0 END), 0) as zeroCount FROM product_searches WHERE searched_date >= ?'
        )
        .get(cutoffDate) as { total: number; zeroCount: number })
    : (db
        .prepare(
          'SELECT COUNT(*) as total, COALESCE(SUM(CASE WHEN results_count = 0 THEN 1 ELSE 0 END), 0) as zeroCount FROM product_searches'
        )
        .get() as { total: number; zeroCount: number });

  const productMetricsRows = cutoffDate
    ? (db
        .prepare(`
          SELECT
            p.id, p.code, p.name, p.category, p.sub_type, p.size, p.color, p.image, p.price, p.stock, p.sold_count,
            COALESCE(v.views_cnt, 0) as views_cnt,
            COALESCE(v.cart_cnt, 0) as cart_cnt,
            COALESCE(s.search_hits, 0) as search_hits
          FROM products p
          LEFT JOIN (
            SELECT product_id,
                   COUNT(*) as views_cnt,
                   SUM(CASE WHEN source = 'cart' THEN 1 ELSE 0 END) as cart_cnt
            FROM product_views
            WHERE viewed_date >= ?
            GROUP BY product_id
          ) v ON v.product_id = p.id
          LEFT JOIN (
            SELECT matched_product_id, COUNT(*) as search_hits
            FROM product_searches
            WHERE matched_product_id IS NOT NULL AND searched_date >= ?
            GROUP BY matched_product_id
          ) s ON s.matched_product_id = p.id
          WHERE COALESCE(v.views_cnt, 0) > 0 OR COALESCE(s.search_hits, 0) > 0
          ORDER BY (COALESCE(v.views_cnt, 0) + COALESCE(s.search_hits, 0) * 2) DESC, p.stock ASC
          LIMIT 15
        `)
        .all(cutoffDate, cutoffDate) as Record<string, unknown>[])
    : (db
        .prepare(`
          SELECT
            p.id, p.code, p.name, p.category, p.sub_type, p.size, p.color, p.image, p.price, p.stock, p.sold_count,
            COALESCE(v.views_cnt, 0) as views_cnt,
            COALESCE(v.cart_cnt, 0) as cart_cnt,
            COALESCE(s.search_hits, 0) as search_hits
          FROM products p
          LEFT JOIN (
            SELECT product_id,
                   COUNT(*) as views_cnt,
                   SUM(CASE WHEN source = 'cart' THEN 1 ELSE 0 END) as cart_cnt
            FROM product_views
            GROUP BY product_id
          ) v ON v.product_id = p.id
          LEFT JOIN (
            SELECT matched_product_id, COUNT(*) as search_hits
            FROM product_searches
            WHERE matched_product_id IS NOT NULL
            GROUP BY matched_product_id
          ) s ON s.matched_product_id = p.id
          WHERE COALESCE(v.views_cnt, 0) > 0 OR COALESCE(s.search_hits, 0) > 0
          ORDER BY (COALESCE(v.views_cnt, 0) + COALESCE(s.search_hits, 0) * 2) DESC, p.stock ASC
          LIMIT 15
        `)
        .all() as Record<string, unknown>[]);

  const mostViewedProducts = productMetricsRows.map((r) => {
    const stock = Number(r.stock ?? 0);
    const soldCount = Number(r.sold_count ?? 0);
    const viewsCount = Number(r.views_cnt ?? 0);
    const cartInterestCount = Number(r.cart_cnt ?? 0);
    const searchHitsCount = Number(r.search_hits ?? 0);
    const demandScore = viewsCount + searchHitsCount * 2;

    let signal: 'تزويد عاجل' | 'طلب مرتفع' | 'فرصة ترويج' | 'متوازن' = 'متوازن';
    let suggestedRestock = 0;

    if ((stock === 0 || stock < threshold) && demandScore >= 5) {
      signal = 'تزويد عاجل';
      suggestedRestock = Math.max(threshold * 2, Math.ceil(demandScore / 4)) - stock;
    } else if (demandScore >= 18 && stock < threshold * 2) {
      signal = 'طلب مرتفع';
      suggestedRestock = Math.max(threshold * 2, Math.ceil(demandScore / 5)) - stock;
    } else if (viewsCount >= 12 && soldCount <= 3) {
      signal = 'فرصة ترويج';
    }

    return {
      id: Number(r.id),
      code: String(r.code),
      name: String(r.name),
      category: String(r.category),
      subType: String(r.sub_type ?? ''),
      size: String(r.size),
      color: String(r.color),
      image: String(r.image ?? ''),
      price: Number(r.price ?? 0),
      stock,
      soldCount,
      viewsCount,
      cartInterestCount,
      searchHitsCount,
      signal,
      suggestedRestock: Math.max(0, suggestedRestock),
    };
  });

  const restockRecommendations = mostViewedProducts
    .filter((p) => p.signal === 'تزويد عاجل' || p.signal === 'طلب مرتفع')
    .sort((a, b) => a.stock - b.stock || b.viewsCount - a.viewsCount);

  const searchTermRows = cutoffDate
    ? (db
        .prepare(`
          SELECT
            normalized_query,
            MAX(query) as sample_query,
            COUNT(*) as search_cnt,
            ROUND(AVG(results_count), 1) as avg_results,
            SUM(CASE WHEN results_count = 0 THEN 1 ELSE 0 END) as zero_cnt,
            MAX(searched_date) as last_date
          FROM product_searches
          WHERE searched_date >= ?
          GROUP BY normalized_query
          ORDER BY search_cnt DESC, zero_cnt DESC
          LIMIT 15
        `)
        .all(cutoffDate) as Record<string, unknown>[])
    : (db
        .prepare(`
          SELECT
            normalized_query,
            MAX(query) as sample_query,
            COUNT(*) as search_cnt,
            ROUND(AVG(results_count), 1) as avg_results,
            SUM(CASE WHEN results_count = 0 THEN 1 ELSE 0 END) as zero_cnt,
            MAX(searched_date) as last_date
          FROM product_searches
          GROUP BY normalized_query
          ORDER BY search_cnt DESC, zero_cnt DESC
          LIMIT 15
        `)
        .all() as Record<string, unknown>[]);

  const topSearchTerms = searchTermRows.map((r) => {
    const avgResults = Number(r.avg_results ?? 0);
    const zeroResultCount = Number(r.zero_cnt ?? 0);
    const searchCount = Number(r.search_cnt ?? 0);
    let availability: 'متوفر' | 'مخزون محدود' | 'غير متوفر (فرصة توريد)' = 'متوفر';
    if (avgResults === 0 || zeroResultCount === searchCount) {
      availability = 'غير متوفر (فرصة توريد)';
    } else if (avgResults <= 1) {
      availability = 'مخزون محدود';
    }
    return {
      query: String(r.sample_query),
      normalizedQuery: String(r.normalized_query),
      searchCount,
      avgResults,
      zeroResultCount,
      lastSearchedDate: String(r.last_date ?? ''),
      availability,
    };
  });

  const categoryInterestRows = cutoffDate
    ? (db
        .prepare(`
          SELECT
            p.category as category,
            COALESCE(SUM(v.views_cnt), 0) as views,
            COALESCE(SUM(p.stock), 0) as total_stock,
            COALESCE(SUM(CASE WHEN p.stock < ? THEN 1 ELSE 0 END), 0) as low_stock_items
          FROM products p
          LEFT JOIN (
            SELECT product_id, COUNT(*) as views_cnt
            FROM product_views
            WHERE viewed_date >= ?
            GROUP BY product_id
          ) v ON v.product_id = p.id
          GROUP BY p.category
          ORDER BY views DESC
        `)
        .all(threshold, cutoffDate) as Record<string, unknown>[])
    : (db
        .prepare(`
          SELECT
            p.category as category,
            COALESCE(SUM(v.views_cnt), 0) as views,
            COALESCE(SUM(p.stock), 0) as total_stock,
            COALESCE(SUM(CASE WHEN p.stock < ? THEN 1 ELSE 0 END), 0) as low_stock_items
          FROM products p
          LEFT JOIN (
            SELECT product_id, COUNT(*) as views_cnt
            FROM product_views
            GROUP BY product_id
          ) v ON v.product_id = p.id
          GROUP BY p.category
          ORDER BY views DESC
        `)
        .all(threshold) as Record<string, unknown>[]);

  const categoryInterest = categoryInterestRows.map((r) => ({
    category: String(r.category),
    views: Number(r.views ?? 0),
    totalStock: Number(r.total_stock ?? 0),
    lowStockItems: Number(r.low_stock_items ?? 0),
  }));

  res.json({
    report: {
      periodDays,
      summary: {
        totalViews: totalViewsRow.c,
        totalSearches: searchTotalsRow.total,
        zeroResultSearches: searchTotalsRow.zeroCount,
        highDemandLowStockCount: restockRecommendations.length,
      },
      mostViewedProducts,
      topSearchTerms,
      categoryInterest,
      restockRecommendations,
    },
  });
});

// ---------------------------------------------------------------------------
// 7. USERS & GRANULAR PERMISSIONS MANAGEMENT
// ---------------------------------------------------------------------------
adminRouter.get('/users', requirePermissions('users.manage'), (_req, res) => {
  const rows = db
    .prepare('SELECT id, full_name, username, role, permissions_json, is_active, created_at FROM users ORDER BY id ASC')
    .all() as {
    id: number;
    full_name: string;
    username: string;
    role: string;
    permissions_json: string;
    is_active: number;
    created_at: string;
  }[];

  res.json({
    users: rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      username: r.username,
      role: r.role,
      permissions: parsePermissionsJson(r.permissions_json, r.role),
      isActive: r.is_active === 1,
      createdAt: r.created_at,
    })),
  });
});

adminRouter.post('/users', requirePermissions('users.manage'), (req, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2, 'الاسم الكامل يجب أن يكون حرفين على الأقل').max(80),
    username: z
      .string()
      .trim()
      .min(3, 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل')
      .max(40)
      .regex(/^[a-zA-Z0-9._-]+$/, 'اسم المستخدم يقبل أحرف إنجليزية وأرقام فقط'),
    password: z.string().min(4, 'كلمة المرور يجب أن تكون 4 أحرف على الأقل').max(128),
    role: z.enum(['مدير النظام', 'كاشير ومبيعات', 'مسؤول مخزن وتوصيل']),
    permissions: z.array(permissionKeyEnum).optional(),
    isActive: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المستخدم غير صالحة' });
    return;
  }

  const { fullName, username, password, role, permissions, isActive } = parsed.data;
  if (role === 'مدير النظام' && req.user?.role !== 'مدير النظام') {
    res.status(403).json({ error: 'فقط مدير النظام يمكنه إنشاء حساب مدير نظام آخر' });
    return;
  }

  const finalPermissions = sanitizePermissions(permissions, role);
  if (role !== 'مدير النظام' && finalPermissions.length === 0) {
    res.status(400).json({ error: 'يرجى تحديد صلاحية واحدة على الأقل للحساب الفرعي' });
    return;
  }
  if (
    req.user?.role !== 'مدير النظام' &&
    finalPermissions.some((perm) => !userHasPermission(req.user, perm))
  ) {
    res.status(403).json({ error: 'لا يمكنك منح صلاحيات لا يمتلكها حسابك' });
    return;
  }

  try {
    const info = db
      .prepare(
        'INSERT INTO users (full_name, username, password_hash, role, permissions_json, is_active) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(fullName, username, hashPassword(password), role, JSON.stringify(finalPermissions), isActive ? 1 : 0);

    res.status(201).json({
      user: {
        id: Number(info.lastInsertRowid),
        fullName,
        username,
        role,
        permissions: finalPermissions,
        isActive,
      },
    });
  } catch {
    res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل' });
  }
});

adminRouter.put('/users/:id', requirePermissions('users.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف المستخدم غير صالح' });
    return;
  }

  const existingRow = db
    .prepare('SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1')
    .get(id) as { id: number; role: string; is_active: number } | undefined;
  if (!existingRow) {
    res.status(404).json({ error: 'المستخدم غير موجود' });
    return;
  }

  const schema = z.object({
    fullName: z.string().trim().min(2, 'الاسم الكامل يجب أن يكون حرفين على الأقل').max(80),
    username: z
      .string()
      .trim()
      .min(3, 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل')
      .max(40)
      .regex(/^[a-zA-Z0-9._-]+$/, 'اسم المستخدم يقبل أحرف إنجليزية وأرقام فقط'),
    password: z.string().max(128).optional().default(''),
    role: z.enum(['مدير النظام', 'كاشير ومبيعات', 'مسؤول مخزن وتوصيل']),
    permissions: z.array(permissionKeyEnum).optional(),
    isActive: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المستخدم غير صالحة' });
    return;
  }

  const { fullName, username, password, role, permissions, isActive } = parsed.data;
  if (password && password.length < 4) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل' });
    return;
  }

  if ((existingRow.role === 'مدير النظام' || role === 'مدير النظام') && req.user?.role !== 'مدير النظام') {
    res.status(403).json({ error: 'فقط مدير النظام يمكنه تعديل صلاحيات حسابات مديري النظام' });
    return;
  }

  if (req.user?.id === id && !isActive) {
    res.status(400).json({ error: 'لا يمكنك تعطيل حسابك النشط حالياً' });
    return;
  }

  // Prevent removing or deactivating the last active system admin
  const wasActiveAdmin = existingRow.role === 'مدير النظام' && existingRow.is_active === 1;
  const willBeActiveAdmin = role === 'مدير النظام' && isActive;
  if (wasActiveAdmin && !willBeActiveAdmin) {
    const activeAdmins = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'مدير النظام' AND is_active = 1").get() as { c: number }
    ).c;
    if (activeAdmins <= 1) {
      res.status(400).json({ error: 'يجب الإبقاء على حساب مدير نظام نشط واحد على الأقل' });
      return;
    }
  }

  const finalPermissions = sanitizePermissions(permissions, role);
  if (role !== 'مدير النظام' && finalPermissions.length === 0) {
    res.status(400).json({ error: 'يرجى تحديد صلاحية واحدة على الأقل للحساب الفرعي' });
    return;
  }
  if (
    req.user?.role !== 'مدير النظام' &&
    finalPermissions.some((perm) => !userHasPermission(req.user, perm))
  ) {
    res.status(403).json({ error: 'لا يمكنك منح صلاحيات لا يمتلكها حسابك' });
    return;
  }

  try {
    if (password) {
      db.prepare(
        'UPDATE users SET full_name = ?, username = ?, password_hash = ?, role = ?, permissions_json = ?, is_active = ? WHERE id = ?'
      ).run(
        fullName,
        username,
        hashPassword(password),
        role,
        JSON.stringify(finalPermissions),
        isActive ? 1 : 0,
        id
      );
    } else {
      db.prepare(
        'UPDATE users SET full_name = ?, username = ?, role = ?, permissions_json = ?, is_active = ? WHERE id = ?'
      ).run(fullName, username, role, JSON.stringify(finalPermissions), isActive ? 1 : 0, id);
    }

    if (!isActive) {
      revokeSessionsForUser(id);
    } else {
      db.prepare('UPDATE sessions SET full_name = ?, username = ?, role = ? WHERE user_id = ?').run(
        fullName,
        username,
        role,
        id
      );
    }

    res.json({
      user: {
        id,
        fullName,
        username,
        role,
        permissions: finalPermissions,
        isActive,
      },
    });
  } catch {
    res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل' });
  }
});

adminRouter.delete('/users/:id', requirePermissions('users.manage'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف المستخدم غير صالح' });
    return;
  }
  if (req.user?.id === id) {
    res.status(400).json({ error: 'لا يمكنك حذف حسابك النشط حالياً' });
    return;
  }
  const target = db.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(id) as
    | { id: number; role: string; is_active: number }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود' });
    return;
  }
  if (target.role === 'مدير النظام' && req.user?.role !== 'مدير النظام') {
    res.status(403).json({ error: 'فقط مدير النظام يمكنه حذف حساب مدير نظام' });
    return;
  }
  if (target.role === 'مدير النظام' && target.is_active === 1) {
    const activeAdmins = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'مدير النظام' AND is_active = 1").get() as { c: number }
    ).c;
    if (activeAdmins <= 1) {
      res.status(400).json({ error: 'يجب الإبقاء على حساب مدير نظام نشط واحد على الأقل' });
      return;
    }
  }
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (totalUsers <= 1) {
    res.status(400).json({ error: 'يجب الإبقاء على مستخدم واحد على الأقل' });
    return;
  }
  revokeSessionsForUser(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 8. GENERAL SETTINGS & SQLITE DATABASE EXPORT / IMPORT
// ---------------------------------------------------------------------------
adminRouter.get('/settings', (req, res) => {
  const canManageSettings = userHasPermission(req.user, 'settings.manage');
  res.json({
    settings: getAppSettings(),
    dbStats: canManageSettings ? getDatabaseStats() : null,
  });
});

adminRouter.put('/settings', requirePermissions('settings.manage'), (req, res) => {
  const schema = z.object({
    storeName: z.string().trim().min(2).max(80),
    currency: z.string().trim().min(1).max(12),
    lowStockThreshold: z.number().int().min(1).max(1000),
    receiptFooter: z.string().trim().max(300),
    deliveryFeeCity: z.number().min(0).max(10000),
    deliveryFeeSuburb: z.number().min(0).max(10000),
    deliveryFeeProvince: z.number().min(0).max(10000),
    freeDeliveryMinOrder: z.number().min(0).max(1000000).optional(),
    loyaltyPointsPerCurrency: z.number().min(0).max(100).optional(),
    loyaltyRedeemRate: z.number().min(0.001).max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'إعدادات غير صالحة' });
    return;
  }

  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  db.transaction(() => {
    for (const [k, v] of Object.entries(parsed.data)) {
      upsert.run(k, String(v));
    }
  })();

  res.json({ settings: getAppSettings() });
});

// Download real SQLite backup file (.sqlite)
adminRouter.get('/database/export', requirePermissions('settings.manage'), async (_req, res) => {
  const tempFileName = `backup_${crypto.randomBytes(6).toString('hex')}.sqlite`;
  const tempPath = path.resolve(DATA_DIR, tempFileName);
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    res.status(500).json({ error: 'تعذر تجهيز النسخة الاحتياطية' });
    return;
  }

  try {
    await db.backup(tempPath);
    const buffer = fs.readFileSync(tempPath);
    const dateTag = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="modana_shop_db_${dateTag}.sqlite"`);
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'تعذر تصدير قاعدة البيانات' });
  } finally {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }
});

// Safe validated SQLite import (accepts base64 binary of .sqlite file and imports data tables safely)
adminRouter.post('/database/import', requirePermissions('settings.manage'), (req, res) => {
  const schema = z.object({
    fileBase64: z.string().min(100).max(20_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'ملف قاعدة البيانات غير صالح أو كبير جداً' });
    return;
  }

  const buffer = Buffer.from(parsed.data.fileBase64, 'base64');
  // Validate SQLite 3 magic header ("SQLite format 3\0")
  const magic = buffer.subarray(0, 16).toString('utf8');
  if (magic !== 'SQLite format 3\0') {
    res.status(400).json({ error: 'الملف المرفوع ليس ملف قاعدة بيانات SQLite صالح' });
    return;
  }

  const tempFileName = `import_${crypto.randomBytes(6).toString('hex')}.sqlite`;
  const tempPath = path.resolve(DATA_DIR, tempFileName);
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    res.status(400).json({ error: 'مسار غير صالح' });
    return;
  }

  let importDb: Database.Database | null = null;
  try {
    fs.writeFileSync(tempPath, buffer);
    importDb = new Database(tempPath, { readonly: true });

    const tables = importDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => String((r as { name: string }).name));

    if (!tables.includes('products')) {
      throw new Error('ملف SQLite لا يحتوي على جدول المنتجات (products)');
    }

    const impProducts = importDb.prepare('SELECT * FROM products').all() as Record<string, unknown>[];
    const impTransactions = tables.includes('transactions')
      ? (importDb.prepare('SELECT * FROM transactions').all() as Record<string, unknown>[])
      : [];
    const impCustomers = tables.includes('customers')
      ? (importDb.prepare('SELECT * FROM customers').all() as Record<string, unknown>[])
      : [];

    db.transaction(() => {
      if (impProducts.length > 0) {
        db.prepare('DELETE FROM products').run();
        const insertProd = db.prepare(`
          INSERT INTO products (code, name, category, sub_type, size, color, cost, price, stock, sold_count, badge, discount_percent, image)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const p of impProducts) {
          insertProd.run(
            String(p.code ?? `MD-${Math.floor(100 + Math.random() * 900)}`),
            String(p.name ?? 'منتج'),
            String(p.category ?? 'نسائي'),
            String(p.sub_type ?? p.subType ?? ''),
            String(p.size ?? 'M'),
            String(p.color ?? 'أسود'),
            Number(p.cost ?? 0),
            Number(p.price ?? 0),
            Number(p.stock ?? 0),
            Number(p.sold_count ?? p.soldCount ?? 0),
            String(p.badge ?? 'عادي'),
            Number(p.discount_percent ?? p.discountPercent ?? 0),
            sanitizeImageUrl(String(p.image ?? ''))
          );
        }
      }

      if (impTransactions.length > 0) {
        db.prepare('DELETE FROM transactions').run();
        const insertTrx = db.prepare(`
          INSERT OR REPLACE INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const todayRaw = new Date().toISOString().split('T')[0];
        for (const t of impTransactions) {
          insertTrx.run(
            String(t.id ?? `TRX-${Math.floor(1000 + Math.random() * 9000)}`),
            String(t.date ?? new Date().toLocaleDateString('ar-EG')),
            String(t.raw_date ?? todayRaw),
            String(t.type ?? 'وارد') === 'صادر' ? 'صادر' : 'وارد',
            String(t.category ?? 'عام'),
            String(t.description ?? t.desc ?? ''),
            Number(t.amount ?? 0),
            t.reference_id ? String(t.reference_id) : null
          );
        }
      }

      if (impCustomers.length > 0) {
        db.prepare('DELETE FROM customers').run();
        const insertCust = db.prepare(`
          INSERT INTO customers (name, phone, address, notes, orders_count, total_spent, last_order_date)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        for (const c of impCustomers) {
          insertCust.run(
            String(c.name ?? 'عميل'),
            String(c.phone ?? ''),
            String(c.address ?? ''),
            String(c.notes ?? ''),
            Number(c.orders_count ?? 0),
            Number(c.total_spent ?? 0),
            c.last_order_date ? String(c.last_order_date) : null
          );
        }
      }
    })();

    res.json({
      ok: true,
      imported: {
        products: impProducts.length,
        transactions: impTransactions.length,
        customers: impCustomers.length,
      },
      dbStats: getDatabaseStats(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'فشل استيراد قاعدة البيانات' });
  } finally {
    try {
      importDb?.close();
    } catch {
      // ignore
    }
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }
});

// Keep DB_FILE_PATH referenced cleanly for diagnostics
adminRouter.get('/database/stats', requirePermissions('settings.manage'), (_req, res) => {
  res.json({ dbStats: getDatabaseStats(), ready: fs.existsSync(DB_FILE_PATH) });
});

// ---------------------------------------------------------------------------
// SEO MANAGEMENT (Global + Per-Section Routes)
// ---------------------------------------------------------------------------
function isSafeHttpOrRelativeUrl(raw: string, allowRelative: boolean): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const seoGlobalSchema = z.object({
  siteName: z.string().trim().min(2, 'اسم الموقع مطلوب').max(80),
  titleTemplate: z.string().trim().min(1).max(120),
  defaultDescription: z.string().trim().min(10, 'يرجى إدخال وصف تعريفي مناسب').max(320),
  defaultKeywords: z.string().trim().max(400).default(''),
  defaultOgImage: z.string().trim().max(500).default(''),
  siteUrl: z
    .string()
    .trim()
    .max(240)
    .default('')
    .refine((v) => isSafeHttpOrRelativeUrl(v, false), 'رابط النطاق يجب أن يبدأ بـ https:// أو http://'),
  twitterHandle: z.string().trim().max(60).default(''),
  allowIndexing: z.boolean(),
  googleVerification: z.string().trim().max(120).default(''),
  organizationPhone: z.string().trim().max(40).default(''),
});

const seoPageSchema = z.object({
  title: z.string().trim().min(3, 'عنوان الصفحة مطلوب').max(140),
  description: z.string().trim().min(10, 'وصف الصفحة مطلوب').max(320),
  keywords: z.string().trim().max(400).default(''),
  ogImage: z.string().trim().max(500).default(''),
  robots: z.enum(['index, follow', 'noindex, follow', 'noindex, nofollow']),
  canonicalUrl: z
    .string()
    .trim()
    .max(300)
    .default('')
    .refine((v) => isSafeHttpOrRelativeUrl(v, true), 'الرابط الأساسي Canonical غير صالح'),
});

adminRouter.get('/seo', requirePermissions('settings.manage'), (_req, res) => {
  res.json({
    global: getSeoGlobalConfig(),
    pages: getSeoPages(),
  });
});

adminRouter.put('/seo/global', requirePermissions('settings.manage'), (req, res) => {
  const parsed = seoGlobalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات إعدادات SEO العامة غير صالحة' });
    return;
  }

  const d = parsed.data;
  const cleanOg = d.defaultOgImage ? sanitizeImageUrl(d.defaultOgImage) : '';
  const normalizedSiteUrl = d.siteUrl.replace(/\/+$/, '');
  const cleanTwitter = d.twitterHandle
    ? d.twitterHandle.startsWith('@')
      ? d.twitterHandle
      : `@${d.twitterHandle}`
    : '';

  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  db.transaction(() => {
    upsert.run('seo_site_name', d.siteName);
    upsert.run('seo_title_template', d.titleTemplate);
    upsert.run('seo_default_description', d.defaultDescription);
    upsert.run('seo_default_keywords', d.defaultKeywords);
    upsert.run('seo_default_og_image', cleanOg);
    upsert.run('seo_site_url', normalizedSiteUrl);
    upsert.run('seo_twitter_handle', cleanTwitter);
    upsert.run('seo_allow_indexing', d.allowIndexing ? '1' : '0');
    upsert.run('seo_google_verification', d.googleVerification);
    upsert.run('seo_organization_phone', d.organizationPhone);
  })();

  res.json({ global: getSeoGlobalConfig() });
});

adminRouter.put('/seo/pages/:slug', requirePermissions('settings.manage'), (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const def = findSectionBySlug(slug);
  if (!def) {
    res.status(404).json({ error: 'القسم المطلوب غير موجود في خريطة الأقسام' });
    return;
  }

  const parsed = seoPageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات SEO للقسم غير صالحة' });
    return;
  }

  const d = parsed.data;
  const cleanOg = d.ogImage ? sanitizeImageUrl(d.ogImage) : '';

  db.prepare(`
    INSERT INTO seo_pages (slug, path, label, title, description, keywords, og_image, robots, canonical_url, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(slug) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      keywords = excluded.keywords,
      og_image = excluded.og_image,
      robots = excluded.robots,
      canonical_url = excluded.canonical_url,
      updated_at = datetime('now')
  `).run(def.slug, def.path, def.label, d.title, d.description, d.keywords, cleanOg, d.robots, d.canonicalUrl);

  const pages = getSeoPages();
  const updated = pages.find((p) => p.slug === def.slug);
  res.json({ page: updated, pages });
});

// ---------------------------------------------------------------------------
// 11. STOREFRONT FIXED ADVERTISING ZONES & HERO SLIDER
// ---------------------------------------------------------------------------
const storefrontAdSchema = z.object({
  slot: z.enum(['hero_slider', 'home_top_spotlight', 'home_mid_duo', 'home_bottom_banner']),
  title: z.string().trim().min(2, 'يرجى إدخال عنوان الإعلان').max(120),
  subtitle: z.string().trim().max(260).optional().default(''),
  kicker: z.string().trim().max(80).optional().default(''),
  ctaLabel: z.string().trim().max(40).optional().default('تسوق الآن'),
  image: z.string().trim().max(500).optional().default(''),
  targetType: z.enum(['product', 'section', 'custom_url', 'none']).default('section'),
  targetProductId: z.number().int().positive().nullable().optional().default(null),
  targetUrl: z.string().trim().max(300).optional().default(''),
  promoCode: z
    .string()
    .trim()
    .max(32)
    .refine((v) => v === '' || /^[A-Za-z0-9_-]+$/.test(v), 'كود الخصم يجب أن يحتوي على أحرف إنجليزية وأرقام فقط')
    .optional()
    .default(''),
  themeTone: z.enum(['dark', 'light', 'brand']).optional().default('dark'),
  active: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(999).optional().default(1),
  startsAt: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'صيغة تاريخ البداية غير صالحة')
    .optional()
    .default(''),
  endsAt: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'صيغة تاريخ النهاية غير صالحة')
    .optional()
    .default(''),
});

adminRouter.get(
  '/ads',
  requireAnyPermission('settings.manage', 'inventory.manage', 'inventory.view'),
  (_req, res) => {
    res.json({ ads: getStorefrontAds(false) });
  }
);

adminRouter.post(
  '/ads',
  requireAnyPermission('settings.manage', 'inventory.manage'),
  (req, res) => {
    const parsed = storefrontAdSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الإعلان غير صالحة' });
      return;
    }

    const d = parsed.data;
    if (d.startsAt && d.endsAt && d.endsAt < d.startsAt) {
      res.status(400).json({ error: 'تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية' });
      return;
    }

    let resolvedProductId: number | null = null;
    if (d.targetType === 'product') {
      if (!d.targetProductId) {
        res.status(400).json({ error: 'يرجى اختيار المنتج المرتبط بالإعلان' });
        return;
      }
      const exists = db.prepare('SELECT id FROM products WHERE id = ?').get(d.targetProductId);
      if (!exists) {
        res.status(404).json({ error: 'المنتج المختار غير موجود' });
        return;
      }
      resolvedProductId = d.targetProductId;
    }

    const safeImage = d.image ? sanitizeImageUrl(d.image) : '';
    const safeTargetUrl =
      d.targetType === 'section' || d.targetType === 'custom_url'
        ? sanitizeAdTargetUrl(d.targetUrl)
        : '';

    if (d.targetType === 'custom_url' && d.targetUrl && !safeTargetUrl) {
      res.status(400).json({ error: 'الرابط المخصص غير صالح — يجب أن يبدأ بـ / أو https://' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO storefront_ads (
           slot, title, subtitle, kicker, cta_label, image,
           target_type, target_product_id, target_url, promo_code,
           theme_tone, active, sort_order, starts_at, ends_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.slot,
        d.title,
        d.subtitle,
        d.kicker,
        d.ctaLabel || 'تسوق الآن',
        safeImage,
        d.targetType,
        resolvedProductId,
        safeTargetUrl,
        d.promoCode.toUpperCase(),
        d.themeTone,
        d.active ? 1 : 0,
        d.sortOrder,
        d.startsAt,
        d.endsAt
      );

    const allAds = getStorefrontAds(false);
    const created = allAds.find((a) => a.id === Number(info.lastInsertRowid));
    res.status(201).json({ ad: created, ads: allAds });
  }
);

adminRouter.put(
  '/ads/:id',
  requireAnyPermission('settings.manage', 'inventory.manage'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف الإعلان غير صالح' });
      return;
    }

    const parsed = storefrontAdSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الإعلان غير صالحة' });
      return;
    }

    const d = parsed.data;
    if (d.startsAt && d.endsAt && d.endsAt < d.startsAt) {
      res.status(400).json({ error: 'تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية' });
      return;
    }

    let resolvedProductId: number | null = null;
    if (d.targetType === 'product') {
      if (!d.targetProductId) {
        res.status(400).json({ error: 'يرجى اختيار المنتج المرتبط بالإعلان' });
        return;
      }
      const exists = db.prepare('SELECT id FROM products WHERE id = ?').get(d.targetProductId);
      if (!exists) {
        res.status(404).json({ error: 'المنتج المختار غير موجود' });
        return;
      }
      resolvedProductId = d.targetProductId;
    }

    const safeImage = d.image ? sanitizeImageUrl(d.image) : '';
    const safeTargetUrl =
      d.targetType === 'section' || d.targetType === 'custom_url'
        ? sanitizeAdTargetUrl(d.targetUrl)
        : '';

    if (d.targetType === 'custom_url' && d.targetUrl && !safeTargetUrl) {
      res.status(400).json({ error: 'الرابط المخصص غير صالح — يجب أن يبدأ بـ / أو https://' });
      return;
    }

    const result = db
      .prepare(
        `UPDATE storefront_ads
         SET slot = ?, title = ?, subtitle = ?, kicker = ?, cta_label = ?, image = ?,
             target_type = ?, target_product_id = ?, target_url = ?, promo_code = ?,
             theme_tone = ?, active = ?, sort_order = ?, starts_at = ?, ends_at = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        d.slot,
        d.title,
        d.subtitle,
        d.kicker,
        d.ctaLabel || 'تسوق الآن',
        safeImage,
        d.targetType,
        resolvedProductId,
        safeTargetUrl,
        d.promoCode.toUpperCase(),
        d.themeTone,
        d.active ? 1 : 0,
        d.sortOrder,
        d.startsAt,
        d.endsAt,
        id
      );

    if (result.changes === 0) {
      res.status(404).json({ error: 'الإعلان غير موجود' });
      return;
    }

    const allAds = getStorefrontAds(false);
    const updated = allAds.find((a) => a.id === id);
    res.json({ ad: updated, ads: allAds });
  }
);

adminRouter.patch(
  '/ads/:id/toggle',
  requireAnyPermission('settings.manage', 'inventory.manage'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف الإعلان غير صالح' });
      return;
    }
    const schema = z.object({ active: z.boolean() });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'حالة التفعيل غير صالحة' });
      return;
    }
    const result = db
      .prepare("UPDATE storefront_ads SET active = ?, updated_at = datetime('now') WHERE id = ?")
      .run(parsed.data.active ? 1 : 0, id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'الإعلان غير موجود' });
      return;
    }
    res.json({ ads: getStorefrontAds(false) });
  }
);

adminRouter.delete(
  '/ads/:id',
  requireAnyPermission('settings.manage', 'inventory.manage'),
  (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف الإعلان غير صالح' });
      return;
    }
    db.prepare('DELETE FROM storefront_ads WHERE id = ?').run(id);
    res.json({ ok: true, ads: getStorefrontAds(false) });
  }
);
