import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { getDefaultPermissionsForRole } from '../shared/permissions.ts';
import {
  DEFAULT_SEO_GLOBAL,
  SEO_SECTIONS,
  type SeoGlobalConfig,
  type SeoPageConfig,
  type SeoRobotsDirective,
} from '../shared/seo.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DEFAULT_DB_FILE = path.join(DATA_DIR, 'modana_shop_db.sqlite');

function resolveDbPath(): string {
  const custom = process.env.SQLITE_DB_PATH?.trim();
  if (!custom) {
    return DEFAULT_DB_FILE;
  }
  const resolved = path.resolve(process.cwd(), custom);
  const ext = path.extname(resolved).toLowerCase();
  const isValidExtension = ext === '.sqlite' || ext === '.sqlite3' || ext === '.db';
  if (!isValidExtension || !resolved.startsWith(DATA_DIR + path.sep)) {
    return DEFAULT_DB_FILE;
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  return resolved;
}

export const DB_FILE_PATH = resolveDbPath();
export const db = new Database(DB_FILE_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      sub_type TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      sold_count INTEGER NOT NULL DEFAULT 0,
      badge TEXT NOT NULL DEFAULT 'عادي',
      discount_percent REAL NOT NULL DEFAULT 0,
      image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      orders_count INTEGER NOT NULL DEFAULT 0,
      total_spent REAL NOT NULL DEFAULT 0,
      last_order_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      raw_date TEXT NOT NULL,
      customer TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      payment_method TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      returned_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'مكتملة',
      cashier_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      price REAL NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      qty INTEGER NOT NULL,
      returned_qty INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS invoice_returns (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      raw_date TEXT NOT NULL,
      amount REAL NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      processed_by TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS online_orders (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      subtotal REAL NOT NULL,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      driver TEXT NOT NULL DEFAULT 'غير معين',
      status TEXT NOT NULL DEFAULT 'قيد الانتظار',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS online_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES online_orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      price REAL NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      qty INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      raw_date TEXT NOT NULL,
      type TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      reference_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL,
      discount_value REAL NOT NULL,
      min_order REAL NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      vehicle_type TEXT NOT NULL DEFAULT 'دراجة',
      plate_number TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'متاح',
      deliveries_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS loyalty_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      reference_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_conversations (
      id TEXT PRIMARY KEY,
      session_token TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT 'زائر المتجر',
      customer_phone TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'auto',
      status TEXT NOT NULL DEFAULT 'open',
      assigned_agent TEXT NOT NULL DEFAULT '',
      unread_admin INTEGER NOT NULL DEFAULT 0,
      unread_customer INTEGER NOT NULL DEFAULT 0,
      last_message TEXT NOT NULL DEFAULT '',
      last_message_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
      sender_type TEXT NOT NULL,
      sender_name TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      source TEXT NOT NULL DEFAULT 'quick_view',
      viewed_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      query TEXT NOT NULL,
      normalized_query TEXT NOT NULL,
      results_count INTEGER NOT NULL DEFAULT 0,
      matched_product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      searched_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seo_pages (
      slug TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      label TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      keywords TEXT NOT NULL DEFAULT '',
      og_image TEXT NOT NULL DEFAULT '',
      robots TEXT NOT NULL DEFAULT 'index, follow',
      canonical_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_sessions (
      token TEXT PRIMARY KEY,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_wishlist (
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (customer_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS customer_visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      session_key TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      pages_viewed INTEGER NOT NULL DEFAULT 1,
      last_path TEXT NOT NULL DEFAULT '/'
    );

    CREATE TABLE IF NOT EXISTS customer_email_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      recipient_email TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      message_intro TEXT NOT NULL DEFAULT '',
      recommended_products_json TEXT NOT NULL,
      delivery_status TEXT NOT NULL DEFAULT 'delivered_inbox',
      sent_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_preferences (
      customer_id INTEGER PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
      preferred_categories TEXT NOT NULL DEFAULT '[]',
      preferred_sizes TEXT NOT NULL DEFAULT '[]',
      preferred_colors TEXT NOT NULL DEFAULT '[]',
      min_price REAL NOT NULL DEFAULT 0,
      max_price REAL NOT NULL DEFAULT 0,
      prefer_discounts INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_recommendation_feedback (
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      feedback TEXT NOT NULL CHECK(feedback IN ('like', 'dismiss')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (customer_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS product_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL DEFAULT '',
      verified_purchase INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(product_id, customer_id)
    );

    CREATE TABLE IF NOT EXISTS order_tracking_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES online_orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      location TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'النظام',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attribute_size_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'الكل',
      sizes_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS attribute_colors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      hex TEXT NOT NULL DEFAULT '#111827',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '',
      price_delta REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      UNIQUE(product_id, size, color)
    );

    CREATE TABLE IF NOT EXISTS storefront_ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      kicker TEXT NOT NULL DEFAULT '',
      cta_label TEXT NOT NULL DEFAULT 'تسوق الآن',
      image TEXT NOT NULL DEFAULT '',
      target_type TEXT NOT NULL DEFAULT 'section',
      target_product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      target_url TEXT NOT NULL DEFAULT '',
      promo_code TEXT NOT NULL DEFAULT '',
      theme_tone TEXT NOT NULL DEFAULT 'dark',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      starts_at TEXT NOT NULL DEFAULT '',
      ends_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      order_id TEXT,
      order_status TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants(product_id);
    CREATE INDEX IF NOT EXISTS idx_storefront_ads_slot ON storefront_ads(slot, active, sort_order);
    CREATE INDEX IF NOT EXISTS idx_invoices_raw_date ON invoices(raw_date);
    CREATE INDEX IF NOT EXISTS idx_invoice_returns_invoice ON invoice_returns(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_raw_date ON transactions(raw_date);
    CREATE INDEX IF NOT EXISTS idx_online_orders_status ON online_orders(status);
    CREATE INDEX IF NOT EXISTS idx_order_tracking_events_order ON order_tracking_events(order_id, id);
    CREATE INDEX IF NOT EXISTS idx_loyalty_logs_customer ON loyalty_logs(customer_id);
    CREATE INDEX IF NOT EXISTS idx_support_messages_conv ON support_messages(conversation_id);
    CREATE INDEX IF NOT EXISTS idx_support_conv_last_at ON support_conversations(last_message_at);
    CREATE INDEX IF NOT EXISTS idx_product_views_prod_date ON product_views(product_id, viewed_date);
    CREATE INDEX IF NOT EXISTS idx_product_searches_norm_date ON product_searches(normalized_query, searched_date);
    CREATE INDEX IF NOT EXISTS idx_customer_sessions_customer ON customer_sessions(customer_id);
    CREATE INDEX IF NOT EXISTS idx_customer_visits_customer ON customer_visits(customer_id, last_active_at);
    CREATE INDEX IF NOT EXISTS idx_customer_campaigns_customer ON customer_email_campaigns(customer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_customer_rec_feedback ON customer_recommendation_feedback(customer_id, feedback);
    CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON product_reviews(product_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_product_reviews_customer ON product_reviews(customer_id);
    CREATE INDEX IF NOT EXISTS idx_admin_notifications_read_created ON admin_notifications(is_read, created_at DESC);
  `);

  runSchemaMigrations();
  seedInitialData();
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function runSchemaMigrations(): void {
  ensureColumn('customers', 'loyalty_points', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'lifetime_points', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'email', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('customers', 'password_hash', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('customers', 'delivery_zone', "TEXT NOT NULL DEFAULT 'city'");
  ensureColumn('customers', 'city', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('customers', 'shipping_notes', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('customers', 'email_opt_in', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('customers', 'total_visit_seconds', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'visit_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'last_visit_at', 'TEXT');
  ensureColumn('invoices', 'coupon_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('invoices', 'loyalty_points_used', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('invoices', 'loyalty_points_earned', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('invoices', 'returned_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('invoice_items', 'returned_qty', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('online_orders', 'coupon_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('online_orders', 'discount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('online_orders', 'delivery_zone', "TEXT NOT NULL DEFAULT 'city'");
  ensureColumn('online_orders', 'driver_id', 'INTEGER');
  ensureColumn('online_orders', 'customer_id', 'INTEGER REFERENCES customers(id) ON DELETE SET NULL');
  ensureColumn('online_orders', 'current_location', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('online_orders', 'estimated_delivery', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('online_orders', 'last_tracking_update', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('products', 'size_group_key', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('online_order_items', 'variant_id', 'INTEGER');
  ensureColumn('invoice_items', 'variant_id', 'INTEGER');
  ensureColumn('product_views', 'customer_id', 'INTEGER REFERENCES customers(id) ON DELETE SET NULL');
  ensureColumn('product_searches', 'customer_id', 'INTEGER REFERENCES customers(id) ON DELETE SET NULL');
  ensureColumn('users', 'permissions_json', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'is_active', 'INTEGER NOT NULL DEFAULT 1');

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_unique
    ON customers(LOWER(email))
    WHERE TRIM(email) != '';
    CREATE INDEX IF NOT EXISTS idx_product_views_customer ON product_views(customer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_product_searches_customer ON product_searches(customer_id, created_at);
  `);

  // Backfill stored current_location & initial tracking events for existing online orders
  const ordersToBackfill = db
    .prepare('SELECT id, status, address, delivery_zone, date, current_location, estimated_delivery, last_tracking_update FROM online_orders')
    .all() as {
    id: string;
    status: string;
    address: string;
    delivery_zone: string;
    date: string;
    current_location: string;
    estimated_delivery: string;
    last_tracking_update: string;
  }[];

  if (ordersToBackfill.length > 0) {
    const updateOrderTrack = db.prepare(
      'UPDATE online_orders SET current_location = ?, estimated_delivery = ?, last_tracking_update = ? WHERE id = ?'
    );
    const countEvents = db.prepare('SELECT COUNT(*) as c FROM order_tracking_events WHERE order_id = ?');
    const insertEvent = db.prepare(
      'INSERT INTO order_tracking_events (order_id, status, location, note, created_by) VALUES (?, ?, ?, ?, ?)'
    );

    db.transaction(() => {
      for (const ord of ordersToBackfill) {
        const nextLoc = ord.current_location?.trim()
          ? ord.current_location
          : getDefaultLocationForStatus(ord.status, ord.address, ord.delivery_zone);
        const nextEta = ord.estimated_delivery?.trim()
          ? ord.estimated_delivery
          : getDefaultEtaForOrder(ord.status, ord.delivery_zone);
        const nextUpdated = ord.last_tracking_update?.trim() ? ord.last_tracking_update : ord.date;

        if (!ord.current_location?.trim() || !ord.estimated_delivery?.trim() || !ord.last_tracking_update?.trim()) {
          updateOrderTrack.run(nextLoc, nextEta, nextUpdated, ord.id);
        }

        const existingEvents = (countEvents.get(ord.id) as { c: number }).c;
        if (existingEvents === 0) {
          insertEvent.run(
            ord.id,
            'قيد الانتظار',
            'مستودع التجهيز الرئيسي — مودانا',
            'تم استلام الطلب وتأكيد توفر القطع في المستودع',
            'النظام'
          );
          if (ord.status === 'جاري التوصيل' || ord.status === 'تم التسليم') {
            insertEvent.run(
              ord.id,
              'جاري التوصيل',
              ord.status === 'جاري التوصيل' ? nextLoc : getDefaultLocationForStatus('جاري التوصيل', ord.address, ord.delivery_zone),
              'خرج الطلب مع مندوب التوصيل في طريقه إلى عنوان العميل',
              'فريق التوصيل'
            );
          }
          if (ord.status === 'تم التسليم') {
            insertEvent.run(ord.id, 'تم التسليم', nextLoc, 'تم تسليم الشحنة للعميل بنجاح', 'فريق التوصيل');
          } else if (ord.status === 'ملغي') {
            insertEvent.run(ord.id, 'ملغي', nextLoc, 'تم إلغاء الطلب وإعادة القطع إلى المخزون', 'الإدارة');
          }
        }
      }
    })();
  }

  // Backfill explicit default permissions JSON for existing users without custom permissions
  const usersWithoutPerms = db
    .prepare("SELECT id, role FROM users WHERE permissions_json IS NULL OR TRIM(permissions_json) = ''")
    .all() as { id: number; role: string }[];
  if (usersWithoutPerms.length > 0) {
    const updateUserPerms = db.prepare('UPDATE users SET permissions_json = ? WHERE id = ?');
    db.transaction(() => {
      for (const u of usersWithoutPerms) {
        updateUserPerms.run(JSON.stringify(getDefaultPermissionsForRole(u.role)), u.id);
      }
    })();
  }

  // Seed default Size Groups & Color Palette catalogs if empty
  seedAttributeCatalogsAndSampleVariants();

  // Seed default storefront editorial campaign ads if empty
  seedDefaultStorefrontAds();

  // Backfill legacy fully-returned invoices created before partial-return tracking existed
  db.prepare(`
    UPDATE invoices
    SET returned_amount = total
    WHERE status = 'مسترجعة' AND returned_amount = 0 AND total > 0
  `).run();
  db.prepare(`
    UPDATE invoice_items
    SET returned_qty = qty
    WHERE invoice_id IN (SELECT id FROM invoices WHERE status = 'مسترجعة')
      AND returned_qty = 0
  `).run();
}

function seedInitialData(): void {
  const defaultSettings: Record<string, string> = {
    storeName: 'مودانا',
    currency: '$',
    lowStockThreshold: '4',
    receiptFooter: 'الاستبدال والاسترجاع خلال 7 أيام من تاريخ الشراء مع إحضار الفاتورة.',
    deliveryFeeCity: '3',
    deliveryFeeSuburb: '5',
    deliveryFeeProvince: '8',
    freeDeliveryMinOrder: '120',
    loyaltyPointsPerCurrency: '1',
    loyaltyRedeemRate: '0.05',
    seoSiteName: DEFAULT_SEO_GLOBAL.siteName,
    seoTitleTemplate: DEFAULT_SEO_GLOBAL.titleTemplate,
    seoDefaultDescription: DEFAULT_SEO_GLOBAL.defaultDescription,
    seoDefaultKeywords: DEFAULT_SEO_GLOBAL.defaultKeywords,
    seoDefaultOgImage: DEFAULT_SEO_GLOBAL.defaultOgImage,
    seoSiteUrl: DEFAULT_SEO_GLOBAL.siteUrl,
    seoTwitterHandle: DEFAULT_SEO_GLOBAL.twitterHandle,
    seoAllowIndexing: '1',
    seoGoogleVerification: '',
    seoOrganizationPhone: '',
  };
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  const insertSeoPage = db.prepare(`
    INSERT OR IGNORE INTO seo_pages (slug, path, label, title, description, keywords, og_image, robots, canonical_url)
    VALUES (?, ?, ?, ?, ?, ?, '', 'index, follow', '')
  `);
  db.transaction(() => {
    for (const [k, v] of Object.entries(defaultSettings)) {
      insertSetting.run(k, v);
    }
    for (const sec of SEO_SECTIONS) {
      insertSeoPage.run(
        sec.slug,
        sec.path,
        sec.label,
        sec.defaultTitle,
        sec.defaultDescription,
        sec.defaultKeywords
      );
    }
  })();

  const productsCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  if (productsCount === 0) {
    const defaultProducts = [
      { code: 'MD-101', name: 'فستان سهرة شيفون مطرز', category: 'نسائي', subType: 'فساتين', size: 'M', color: 'وردي ملكي', cost: 45.0, price: 85.0, stock: 8, soldCount: 24, badge: 'الأكثر مبيعاً', discountPercent: 0 },
      { code: 'MD-102', name: 'فستان صيفي كتان ناعم', category: 'نسائي', subType: 'فساتين', size: 'L', color: 'أبيض كريمي', cost: 28.0, price: 55.0, stock: 12, soldCount: 15, badge: 'عرض', discountPercent: 25 },
      { code: 'MD-103', name: 'بنطلون نسائي قماش واسع الأرجل', category: 'نسائي', subType: 'بنطلون', size: 'M', color: 'بيج فاتح', cost: 22.0, price: 44.0, stock: 10, soldCount: 19, badge: 'الأكثر مبيعاً', discountPercent: 0 },
      { code: 'MD-104', name: 'كنزة نسائية صوف ناعم', category: 'نسائي', subType: 'كنزات وبلوزات', size: 'S', color: 'وردي باستيل', cost: 19.0, price: 38.0, stock: 9, soldCount: 6, badge: 'عادي', discountPercent: 0 },
      { code: 'MD-201', name: 'قميص رجالي قطن فاخر', category: 'رجالي', subType: 'قمصان', size: 'L', color: 'أزرق سماوي', cost: 20.0, price: 42.0, stock: 14, soldCount: 22, badge: 'الأكثر مبيعاً', discountPercent: 0 },
      { code: 'MD-202', name: 'جاكيت بليزر رجالي كاجوال', category: 'رجالي', subType: 'جاكيت وبليزر', size: 'XL', color: 'كحلي', cost: 40.0, price: 78.0, stock: 3, soldCount: 9, badge: 'عرض', discountPercent: 20 },
      { code: 'MD-203', name: 'بنطال جينز رجالي قصة عصرية', category: 'رجالي', subType: 'بنطلون', size: 'M', color: 'أزرق غامق', cost: 22.0, price: 45.0, stock: 9, soldCount: 11, badge: 'عادي', discountPercent: 0 },
      { code: 'MD-204', name: 'كنزة رجالية قطنية برقبة دائرية', category: 'رجالي', subType: 'كنزات وتيشيرت', size: 'L', color: 'رمادي داكن', cost: 17.0, price: 35.0, stock: 11, soldCount: 8, badge: 'جديد', discountPercent: 0 },
      { code: 'MD-301', name: 'طقم أطفال قطني أنيق', category: 'أطفال', subType: 'أطقم أطفال', size: 'S', color: 'بيج ورمادي', cost: 15.0, price: 30.0, stock: 10, soldCount: 17, badge: 'الأكثر مبيعاً', discountPercent: 0 },
      { code: 'MD-302', name: 'فستان بناتي تول حفلات', category: 'أطفال', subType: 'فساتين بناتي', size: 'M', color: 'وردي فاتح', cost: 18.0, price: 36.0, stock: 7, soldCount: 12, badge: 'عرض', discountPercent: 30 },
      { code: 'MD-303', name: 'بنطال جينز أطفال مريح', category: 'أطفال', subType: 'بنطلون', size: 'S', color: 'أزرق فاتح', cost: 12.0, price: 25.0, stock: 12, soldCount: 5, badge: 'عادي', discountPercent: 0 },
      { code: 'MD-601', name: 'حذاء كعب نسائي كلاسيكي فاخر', category: 'أحذية', subType: 'أحذية نسائية', size: '38', color: 'أسود لامع', cost: 26.0, price: 54.0, stock: 8, soldCount: 14, badge: 'جديد', discountPercent: 0 },
      { code: 'MD-602', name: 'حذاء جلدي رجالي رسمي', category: 'أحذية', subType: 'أحذية رجالية', size: '42', color: 'بني داكن', cost: 32.0, price: 68.0, stock: 7, soldCount: 9, badge: 'عرض', discountPercent: 15 },
      { code: 'MD-603', name: 'حذاء رياضي خفيف للجنسين', category: 'أحذية', subType: 'أحذية رياضية', size: '40', color: 'أبيض', cost: 24.0, price: 49.0, stock: 15, soldCount: 28, badge: 'الأكثر مبيعاً', discountPercent: 0 },
      { code: 'MD-501', name: 'حقيبة يد جلدية أنيقة', category: 'إكسسوارات', subType: 'حقائب', size: 'Free Size', color: 'عنابي', cost: 22.0, price: 48.0, stock: 9, soldCount: 16, badge: 'عرض', discountPercent: 25 },
      { code: 'MD-502', name: 'ساعة يد كلاسيكية فاخرة', category: 'إكسسوارات', subType: 'ساعات', size: 'Free Size', color: 'ذهبي', cost: 30.0, price: 65.0, stock: 2, soldCount: 20, badge: 'الأكثر مبيعاً', discountPercent: 0 },
    ];

    const stmt = db.prepare(`
      INSERT INTO products (code, name, category, sub_type, size, color, cost, price, stock, sold_count, badge, discount_percent, image)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')
    `);
    const tx = db.transaction(() => {
      for (const p of defaultProducts) {
        stmt.run(p.code, p.name, p.category, p.subType, p.size, p.color, p.cost, p.price, p.stock, p.soldCount, p.badge, p.discountPercent);
      }
    });
    tx();
  }

  const trxCount = (db.prepare('SELECT COUNT(*) as c FROM transactions').get() as { c: number }).c;
  if (trxCount === 0) {
    const todayRaw = new Date().toISOString().split('T')[0];
    const todayAr = new Date().toLocaleDateString('ar-EG');
    const insertTrx = db.prepare(`
      INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertTrx.run('TRX-101', todayAr, todayRaw, 'وارد', 'إيرادات أخرى', 'رصيد افتتاحي للخزينة', 1500.0, null);
    insertTrx.run('TRX-102', todayAr, todayRaw, 'صادر', 'بضائع ومشتريات', 'توريد تشكيلة فساتين وعبايات الموسم', 650.0, null);
  }

  const ordersCount = (db.prepare('SELECT COUNT(*) as c FROM online_orders').get() as { c: number }).c;
  if (ordersCount === 0) {
    const firstProduct = db.prepare('SELECT * FROM products WHERE code = ?').get('MD-101') as
      | { id: number; code: string; name: string; category: string; size: string; color: string; cost: number; price: number }
      | undefined;

    if (firstProduct) {
      const nowAr = new Date().toLocaleString('ar-EG');
      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO online_orders (id, date, customer_name, phone, address, subtotal, delivery_fee, total, driver, status, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          'ORD-501',
          nowAr,
          'ليلى المنصور',
          '0933112233',
          'حي الروضة - شارع الجلاء - بناء 12',
          85.0,
          3.0,
          88.0,
          'أحمد (دراجة 1)',
          'قيد الانتظار',
          'الاتصال قبل التوصيل بنصف ساعة'
        );

        db.prepare(`
          INSERT INTO online_order_items (order_id, product_id, code, name, category, size, color, price, cost, qty)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          'ORD-501',
          firstProduct.id,
          firstProduct.code,
          firstProduct.name,
          firstProduct.category,
          firstProduct.size,
          firstProduct.color,
          firstProduct.price,
          firstProduct.cost,
          1
        );

        db.prepare(`
          INSERT INTO customers (name, phone, address, notes, orders_count, total_spent, last_order_date)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run('ليلى المنصور', '0933112233', 'حي الروضة - شارع الجلاء - بناء 12', 'عميلة متجر إلكتروني', 1, 88.0, nowAr);
      });
      tx();
    }
  }

  // Seed realistic recent invoices across past months & weeks if invoices table is empty
  const invoicesCount = (db.prepare('SELECT COUNT(*) as c FROM invoices').get() as { c: number }).c;
  if (invoicesCount === 0) {
    const allProds = db.prepare('SELECT id, code, name, category, size, color, cost, price FROM products').all() as {
      id: number;
      code: string;
      name: string;
      category: string;
      size: string;
      color: string;
      cost: number;
      price: number;
    }[];

    if (allProds.length >= 6) {
      const now = new Date();
      const formatDateOffset = (daysAgo: number) => {
        const d = new Date(now);
        d.setDate(d.getDate() - daysAgo);
        return {
          raw: d.toISOString().split('T')[0],
          ar: d.toLocaleString('ar-EG'),
          arDateOnly: d.toLocaleDateString('ar-EG'),
        };
      };

      const seedSchedule = [
        { id: 'INV-100101', daysAgo: 145, customer: 'ريم السالم', payment: 'نقدي (كاش)', picks: [[0, 2], [4, 1]] },
        { id: 'INV-100102', daysAgo: 120, customer: 'خالد الحسن', payment: 'بطاقة بنكية', picks: [[5, 2], [12, 1]] },
        { id: 'INV-100103', daysAgo: 95, customer: 'نور الهدى', payment: 'نقدي (كاش)', picks: [[1, 3], [14, 1]] },
        { id: 'INV-100104', daysAgo: 78, customer: 'عميل نقدي (المحل)', payment: 'نقدي (كاش)', picks: [[2, 2], [8, 2]] },
        { id: 'INV-100105', daysAgo: 62, customer: 'منى العلي', payment: 'تحويل بنكي', picks: [[0, 2], [15, 2]] },
        { id: 'INV-100106', daysAgo: 44, customer: 'طارق محمود', payment: 'بطاقة بنكية', picks: [[4, 3], [13, 2]] },
        { id: 'INV-100107', daysAgo: 31, customer: 'دانا يوسف', payment: 'نقدي (كاش)', picks: [[9, 2], [11, 2]] },
        { id: 'INV-100108', daysAgo: 21, customer: 'سامي ناصر', payment: 'بطاقة بنكية', picks: [[5, 1], [6, 2], [13, 1]] },
        { id: 'INV-100109', daysAgo: 14, customer: 'سلمى إبراهيم', payment: 'نقدي (كاش)', picks: [[0, 1], [2, 2], [14, 1]] },
        { id: 'INV-100110', daysAgo: 8, customer: 'عميل نقدي (المحل)', payment: 'نقدي (كاش)', picks: [[1, 2], [15, 1]] },
        { id: 'INV-100111', daysAgo: 5, customer: 'هند الشمري', payment: 'بطاقة بنكية', picks: [[3, 2], [11, 1], [14, 1]] },
        { id: 'INV-100112', daysAgo: 2, customer: 'عمر الخطيب', payment: 'نقدي (كاش)', picks: [[4, 2], [7, 2], [13, 1]] },
        { id: 'INV-100113', daysAgo: 0, customer: 'جنى الفارس', payment: 'بطاقة بنكية', picks: [[0, 1], [8, 1], [15, 1]] },
      ];

      const insInv = db.prepare(`
        INSERT INTO invoices (id, date, raw_date, customer, payment_method, subtotal, discount, total, status, cashier_name)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'مكتملة', 'النظام')
      `);
      const insItem = db.prepare(`
        INSERT INTO invoice_items (invoice_id, product_id, code, name, category, size, color, price, cost, qty)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insTrx = db.prepare(`
        INSERT INTO transactions (id, date, raw_date, type, category, description, amount, reference_id)
        VALUES (?, ?, ?, 'وارد', 'مبيعات المحل (الكاشير)', ?, ?, ?)
      `);

      db.transaction(() => {
        for (const entry of seedSchedule) {
          const dt = formatDateOffset(entry.daysAgo);
          let subtotal = 0;
          const itemsToInsert: { p: (typeof allProds)[number]; qty: number }[] = [];
          for (const [pIdx, qty] of entry.picks) {
            const p = allProds[pIdx % allProds.length];
            subtotal += p.price * qty;
            itemsToInsert.push({ p, qty });
          }
          subtotal = Number(subtotal.toFixed(2));
          insInv.run(entry.id, dt.ar, dt.raw, entry.customer, entry.payment, subtotal, subtotal);
          for (const it of itemsToInsert) {
            insItem.run(
              entry.id,
              it.p.id,
              it.p.code,
              it.p.name,
              it.p.category,
              it.p.size,
              it.p.color,
              it.p.price,
              it.p.cost,
              it.qty
            );
          }
          insTrx.run(
            `TRX-${entry.id.slice(-4)}`,
            dt.arDateOnly,
            dt.raw,
            `فاتورة مبيعات (${entry.id}) - ${entry.customer}`,
            subtotal,
            entry.id
          );
        }
      })();
    }
  }
  // Ensure seeded catalog items have local studio product photography if still blank
  const DEFAULT_PRODUCT_IMAGES: Record<string, string> = {
    'MD-101': '/src/assets/images/prod_rose_dress_1795787631220.jpg',
    'MD-102': '/src/assets/images/prod_rose_dress_1795787631220.jpg',
    'MD-103': '/src/assets/images/prod_beige_trousers_1795787631458.jpg',
    'MD-104': '/src/assets/images/prod_beige_trousers_1795787631458.jpg',
    'MD-201': '/src/assets/images/prod_mens_shirt_1795787631990.jpg',
    'MD-202': '/src/assets/images/prod_mens_blazer_1795787633006.jpg',
    'MD-203': '/src/assets/images/prod_mens_blazer_1795787633006.jpg',
    'MD-204': '/src/assets/images/prod_mens_shirt_1795787631990.jpg',
    'MD-301': '/src/assets/images/prod_kids_set_1795787634200.jpg',
    'MD-302': '/src/assets/images/prod_kids_set_1795787634200.jpg',
    'MD-303': '/src/assets/images/prod_kids_set_1795787634200.jpg',
    'MD-601': '/src/assets/images/prod_womens_heels_1795787633062.jpg',
    'MD-602': '/src/assets/images/prod_white_sneakers_1795787635319.jpg',
    'MD-603': '/src/assets/images/prod_white_sneakers_1795787635319.jpg',
    'MD-501': '/src/assets/images/prod_burgundy_bag_1795787635984.jpg',
    'MD-502': '/src/assets/images/prod_burgundy_bag_1795787635984.jpg',
  };
  const backfillImg = db.prepare("UPDATE products SET image = ? WHERE code = ? AND (image IS NULL OR image = '')");
  db.transaction(() => {
    for (const [code, imgPath] of Object.entries(DEFAULT_PRODUCT_IMAGES)) {
      backfillImg.run(imgPath, code);
    }
  })();

  // Seed default delivery drivers if empty
  const driversCount = (db.prepare('SELECT COUNT(*) as c FROM drivers').get() as { c: number }).c;
  if (driversCount === 0) {
    const insDriver = db.prepare(`
      INSERT INTO drivers (name, phone, vehicle_type, plate_number, status, deliveries_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    db.transaction(() => {
      insDriver.run('أحمد العلي', '0944112233', 'دراجة', 'M-104', 'متاح', 14);
      insDriver.run('سامر الخطيب', '0955667788', 'سيارة', 'C-882', 'متاح', 21);
    })();
  }

  // Seed starter discount coupons if empty
  const couponsCount = (db.prepare('SELECT COUNT(*) as c FROM coupons').get() as { c: number }).c;
  if (couponsCount === 0) {
    const insCoupon = db.prepare(`
      INSERT INTO coupons (code, discount_type, discount_value, min_order, max_uses, used_count, expires_at, active)
      VALUES (?, ?, ?, ?, ?, 0, ?, 1)
    `);
    db.transaction(() => {
      insCoupon.run('MODANA10', 'percent', 10, 30, 100, '');
      insCoupon.run('VIP15', 'fixed', 15, 80, 50, '');
    })();
  }

  // Backfill initial loyalty points for existing customers with purchases but 0 lifetime points
  db.prepare(`
    UPDATE customers
    SET loyalty_points = CAST(ROUND(total_spent) AS INTEGER),
        lifetime_points = CAST(ROUND(total_spent) AS INTEGER)
    WHERE lifetime_points = 0 AND total_spent > 0
  `).run();

  // Seed one initial support conversation if table is empty so inbox demonstrates auto-reply & human handoff
  const supportCount = (db.prepare('SELECT COUNT(*) as c FROM support_conversations').get() as { c: number }).c;
  if (supportCount === 0) {
    const sampleId = 'CHAT-100101';
    const sampleToken = 'seed_token_modana_demo_000000000000000000000001';
    const nowIso = new Date().toISOString();
    db.transaction(() => {
      db.prepare(`
        INSERT INTO support_conversations
          (id, session_token, customer_name, customer_phone, mode, status, assigned_agent, unread_admin, unread_customer, last_message, last_message_at, created_at)
        VALUES (?, ?, ?, ?, 'human', 'open', '', 1, 0, ?, ?, ?)
      `).run(
        sampleId,
        sampleToken,
        'ليلى المنصور',
        '0933112233',
        'مرحباً، أود التأكد من توفر مقاس L من فستان السهرة الشيفون قبل تأكيد الطلب.',
        nowIso,
        nowIso
      );
      const insMsg = db.prepare(`
        INSERT INTO support_messages (conversation_id, sender_type, sender_name, body, created_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      insMsg.run(
        sampleId,
        'bot',
        'المساعد الآلي - مودانا',
        'أهلاً بكِ في متجر مودانا! يمكنكِ سؤالي عن أسعار التوصيل، كوبونات الخصم، سياسة الاستبدال، أو التحويل للتحدث مع موظف الدعم مباشرة.',
        nowIso
      );
      insMsg.run(
        sampleId,
        'customer',
        'ليلى المنصور',
        'ما هي تكلفة التوصيل داخل المدينة؟',
        nowIso
      );
      insMsg.run(
        sampleId,
        'bot',
        'المساعد الآلي - مودانا',
        'تكلفة التوصيل داخل المدينة هي 3.00 $، وللضواحي 5.00 $، وللمحافظات 8.00 $، مع شحن مجاني للطلبات التي تتجاوز 120.00 $.',
        nowIso
      );
      insMsg.run(
        sampleId,
        'system',
        'النظام',
        'تم تحويل المحادثة من الرد الآلي إلى الدردشة المباشرة مع فريق الدعم.',
        nowIso
      );
      insMsg.run(
        sampleId,
        'customer',
        'ليلى المنصور',
        'مرحباً، أود التأكد من توفر مقاس L من فستان السهرة الشيفون قبل تأكيد الطلب.',
        nowIso
      );
    })();
  }

  // Seed initial storefront view & search analytics if empty so the inventory demand report is immediately actionable
  const viewsCount = (db.prepare('SELECT COUNT(*) as c FROM product_views').get() as { c: number }).c;
  if (viewsCount === 0) {
    const prods = db.prepare('SELECT id, code FROM products').all() as { id: number; code: string }[];
    const idByCode = new Map(prods.map((p) => [p.code, p.id]));
    const daysAgoStr = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() - days);
      return d.toISOString().split('T')[0];
    };

    const viewSeeds: [string, number, number][] = [
      // [code, totalViews, cartInterestCount]
      ['MD-101', 38, 9],
      ['MD-502', 34, 8], // low stock = 2 -> urgent restock!
      ['MD-202', 29, 6], // low stock = 3 -> urgent restock!
      ['MD-603', 27, 7],
      ['MD-201', 22, 5],
      ['MD-501', 19, 4],
      ['MD-103', 17, 4],
      ['MD-601', 15, 3],
      ['MD-102', 14, 3],
      ['MD-301', 12, 2],
      ['MD-302', 10, 2],
      ['MD-602', 8, 1],
    ];

    const insView = db.prepare(
      'INSERT INTO product_views (product_id, source, viewed_date) VALUES (?, ?, ?)'
    );
    db.transaction(() => {
      for (const [code, total, carts] of viewSeeds) {
        const pid = idByCode.get(code);
        if (!pid) continue;
        for (let i = 0; i < total; i++) {
          const source = i < carts ? 'cart' : 'quick_view';
          insView.run(pid, source, daysAgoStr(i % 21));
        }
      }
    })();
  }

  const searchesCount = (db.prepare('SELECT COUNT(*) as c FROM product_searches').get() as { c: number }).c;
  if (searchesCount === 0) {
    const prods = db.prepare('SELECT id, code FROM products').all() as { id: number; code: string }[];
    const idByCode = new Map(prods.map((p) => [p.code, p.id]));
    const daysAgoStr = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() - days);
      return d.toISOString().split('T')[0];
    };

    const searchSeeds: { query: string; norm: string; count: number; results: number; code?: string }[] = [
      { query: 'فستان سهرة', norm: 'فستان سهره', count: 24, results: 1, code: 'MD-101' },
      { query: 'ساعة ذهبية', norm: 'ساعه ذهبيه', count: 19, results: 1, code: 'MD-502' },
      { query: 'جاكيت بليزر', norm: 'جاكيت بليزر', count: 17, results: 1, code: 'MD-202' },
      { query: 'عباية مطرزة', norm: 'عبايه مطرزه', count: 15, results: 0 }, // missed demand opportunity!
      { query: 'حذاء رياضي', norm: 'حذاء رياضي', count: 14, results: 1, code: 'MD-603' },
      { query: 'حقيبة جلد', norm: 'حقيبه جلد', count: 11, results: 1, code: 'MD-501' },
      { query: 'بدلة رسمية رجالي', norm: 'بدله رسميه رجالي', count: 9, results: 0 }, // missed demand opportunity!
      { query: 'قميص قطن', norm: 'قميص قطن', count: 8, results: 1, code: 'MD-201' },
      { query: 'طقم أطفال', norm: 'طقم اطفال', count: 7, results: 1, code: 'MD-301' },
      { query: 'شال كشمير', norm: 'شال كشمير', count: 6, results: 0 }, // missed demand opportunity!
    ];

    const insSearch = db.prepare(
      'INSERT INTO product_searches (query, normalized_query, results_count, matched_product_id, searched_date) VALUES (?, ?, ?, ?, ?)'
    );
    db.transaction(() => {
      for (const s of searchSeeds) {
        const matchedId = s.code ? idByCode.get(s.code) ?? null : null;
        for (let i = 0; i < s.count; i++) {
          insSearch.run(s.query, s.norm, s.results, matchedId, daysAgoStr(i % 20));
        }
      }
    })();
  }

  // Seed initial verified reviews for existing seeded customers & products if product_reviews is empty
  const reviewsCount = (db.prepare('SELECT COUNT(*) as c FROM product_reviews').get() as { c: number }).c;
  if (reviewsCount === 0) {
    const existingCusts = db.prepare('SELECT id FROM customers ORDER BY id ASC LIMIT 5').all() as { id: number }[];
    const prods = db.prepare('SELECT id, code FROM products').all() as { id: number; code: string }[];
    const idByCode = new Map(prods.map((p) => [p.code, p.id]));
    if (existingCusts.length >= 2 && prods.length > 0) {
      const insRev = db.prepare(`
        INSERT OR IGNORE INTO product_reviews (product_id, customer_id, rating, comment, verified_purchase)
        VALUES (?, ?, ?, ?, 1)
      `);
      const seedReviews: [string, number, number, string][] = [
        ['MD-101', 0, 5, 'قماش شيفون ناعم جداً واللون مطابق للصور تماماً، مقاس مضبوط وأنيق للمناسبات.'],
        ['MD-101', 1, 5, 'إطلالة رائعة وتغليف مرتب، وصل الطلب بسرعة.'],
        ['MD-202', 0, 5, 'تفصيل ممتاز وخامة راقية تناسب الإطلالات الرسمية.'],
        ['MD-202', 1, 4, 'قصة البليزر جميلة جداً والمقاس مناسب.'],
        ['MD-502', 0, 5, 'ساعة فاخرة ووزنها ممتاز، مناسبة جداً كهدية.'],
        ['MD-603', 1, 5, 'مريح جداً للمشي اليومي وخامته ممتازة.'],
        ['MD-501', 0, 4, 'حقيبة عملية وحجمها مثالي للاستخدام اليومي.'],
        ['MD-103', 1, 5, 'بنطلون عملي ومريح جداً في اللبس.'],
      ];
      db.transaction(() => {
        for (const [code, cIdx, rating, comment] of seedReviews) {
          const pid = idByCode.get(code);
          const cust = existingCusts[cIdx % existingCusts.length];
          if (pid && cust) {
            insRev.run(pid, cust.id, rating, comment);
          }
        }
      })();
    }
  }
}

export function getAppSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return {
    storeName: map.storeName || 'مودانا',
    currency: map.currency || '$',
    lowStockThreshold: Number(map.lowStockThreshold || 4),
    receiptFooter:
      map.receiptFooter || 'الاستبدال والاسترجاع خلال 7 أيام من تاريخ الشراء مع إحضار الفاتورة.',
    deliveryFeeCity: Number(map.deliveryFeeCity ?? 3),
    deliveryFeeSuburb: Number(map.deliveryFeeSuburb ?? 5),
    deliveryFeeProvince: Number(map.deliveryFeeProvince ?? 8),
    freeDeliveryMinOrder: Number(map.freeDeliveryMinOrder ?? 120),
    loyaltyPointsPerCurrency: Number(map.loyaltyPointsPerCurrency ?? 1),
    loyaltyRedeemRate: Number(map.loyaltyRedeemRate ?? 0.05),
  };
}

export function getSeoGlobalConfig(): SeoGlobalConfig {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    siteName: map.seoSiteName || map.storeName || DEFAULT_SEO_GLOBAL.siteName,
    titleTemplate: map.seoTitleTemplate || DEFAULT_SEO_GLOBAL.titleTemplate,
    defaultDescription: map.seoDefaultDescription || DEFAULT_SEO_GLOBAL.defaultDescription,
    defaultKeywords: map.seoDefaultKeywords || DEFAULT_SEO_GLOBAL.defaultKeywords,
    defaultOgImage: map.seoDefaultOgImage || DEFAULT_SEO_GLOBAL.defaultOgImage,
    siteUrl: map.seoSiteUrl || '',
    twitterHandle: map.seoTwitterHandle || '',
    allowIndexing: map.seoAllowIndexing !== '0',
    googleVerification: map.seoGoogleVerification || '',
    organizationPhone: map.seoOrganizationPhone || '',
  };
}

export function getSeoPages(): SeoPageConfig[] {
  const rows = db.prepare('SELECT * FROM seo_pages').all() as Record<string, unknown>[];
  const bySlug = new Map<string, Record<string, unknown>>();
  for (const r of rows) bySlug.set(String(r.slug), r);

  return SEO_SECTIONS.map((def) => {
    const r = bySlug.get(def.slug);
    const rawRobots = String(r?.robots ?? 'index, follow');
    const robots: SeoRobotsDirective =
      rawRobots === 'noindex, follow' || rawRobots === 'noindex, nofollow' ? rawRobots : 'index, follow';
    return {
      slug: def.slug,
      path: def.path,
      label: r?.label ? String(r.label) : def.label,
      title: r?.title ? String(r.title) : def.defaultTitle,
      description: r?.description ? String(r.description) : def.defaultDescription,
      keywords: r?.keywords !== undefined ? String(r.keywords) : def.defaultKeywords,
      ogImage: r?.og_image ? String(r.og_image) : '',
      robots,
      canonicalUrl: r?.canonical_url ? String(r.canonical_url) : '',
      updatedAt: r?.updated_at ? String(r.updated_at) : undefined,
    };
  });
}

export interface CouponValidationResult {
  valid: boolean;
  error?: string;
  coupon?: {
    id: number;
    code: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    minOrder: number;
    discountAmount: number;
  };
}

export function validateCouponForSubtotal(rawCode: string, subtotal: number): CouponValidationResult {
  const cleanCode = rawCode.trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, error: 'يرجى إدخال كود الكوبون' };
  }

  const row = db
    .prepare('SELECT * FROM coupons WHERE UPPER(code) = ?')
    .get(cleanCode) as Record<string, unknown> | undefined;

  if (!row) {
    return { valid: false, error: 'كود الكوبون غير صحيح أو غير موجود' };
  }
  if (Number(row.active) !== 1) {
    return { valid: false, error: 'هذا الكوبون موقوف حالياً' };
  }

  const expiresAt = String(row.expires_at ?? '').trim();
  if (expiresAt) {
    const today = new Date().toISOString().split('T')[0];
    if (expiresAt < today) {
      return { valid: false, error: 'انتهت صلاحية هذا الكوبون' };
    }
  }

  const maxUses = Number(row.max_uses ?? 0);
  const usedCount = Number(row.used_count ?? 0);
  if (maxUses > 0 && usedCount >= maxUses) {
    return { valid: false, error: 'تم الوصول للحد الأقصى لاستخدام هذا الكوبون' };
  }

  const minOrder = Number(row.min_order ?? 0);
  if (subtotal < minOrder) {
    const settings = getAppSettings();
    return {
      valid: false,
      error: `الحد الأدنى لتفعيل هذا الكوبون هو ${minOrder.toFixed(2)} ${settings.currency}`,
    };
  }

  const discountType = String(row.discount_type) === 'percent' ? 'percent' : 'fixed';
  const discountValue = Number(row.discount_value ?? 0);
  const discountAmount =
    discountType === 'percent'
      ? Number(((subtotal * Math.min(100, discountValue)) / 100).toFixed(2))
      : Number(Math.min(subtotal, discountValue).toFixed(2));

  return {
    valid: true,
    coupon: {
      id: Number(row.id),
      code: String(row.code),
      discountType,
      discountValue,
      minOrder,
      discountAmount,
    },
  };
}

export function adjustCustomerLoyaltyPoints(
  customerId: number,
  delta: number,
  reason: string,
  referenceId: string | null = null
): { loyaltyPoints: number; lifetimePoints: number } {
  const row = db
    .prepare('SELECT loyalty_points, lifetime_points FROM customers WHERE id = ?')
    .get(customerId) as { loyalty_points: number; lifetime_points: number } | undefined;
  if (!row) {
    throw new Error('العميل غير موجود');
  }

  const nextBalance = row.loyalty_points + delta;
  if (nextBalance < 0) {
    throw new Error(`رصيد نقاط العميل غير كافٍ (المتوفر: ${row.loyalty_points} نقطة)`);
  }
  const nextLifetime = delta > 0 ? row.lifetime_points + delta : row.lifetime_points;

  db.prepare('UPDATE customers SET loyalty_points = ?, lifetime_points = ? WHERE id = ?').run(
    nextBalance,
    nextLifetime,
    customerId
  );
  db.prepare(
    'INSERT INTO loyalty_logs (customer_id, delta, reason, reference_id) VALUES (?, ?, ?, ?)'
  ).run(customerId, delta, reason, referenceId);

  return { loyaltyPoints: nextBalance, lifetimePoints: nextLifetime };
}

export function mapProductRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    code: String(row.code),
    name: String(row.name),
    category: String(row.category),
    subType: String(row.sub_type ?? ''),
    size: String(row.size),
    color: String(row.color),
    sizeGroupKey: String(row.size_group_key ?? ''),
    cost: Number(row.cost ?? 0),
    price: Number(row.price ?? 0),
    stock: Number(row.stock ?? 0),
    soldCount: Number(row.sold_count ?? 0),
    badge: String(row.badge ?? 'عادي'),
    discountPercent: Number(row.discount_percent ?? 0),
    image: String(row.image ?? ''),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

export function sanitizeImageUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes('..')) return '';
  if (/^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(trimmed)) return trimmed;
  if (/^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) return trimmed;
  if (/^\/assets\/aistudio\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function upsertCustomerStats(name: string, phone: string, address: string, spentDelta: number): number | null {
  const cleanName = name.trim();
  if (!cleanName || cleanName === 'عميل نقدي (المحل)') return null;

  const cleanPhone = phone.trim();
  const cleanAddress = address.trim();
  const nowStr = new Date().toLocaleString('ar-EG');

  let existing: { id: number } | undefined;
  if (cleanPhone) {
    existing = db.prepare('SELECT id FROM customers WHERE phone = ? LIMIT 1').get(cleanPhone) as { id: number } | undefined;
  }
  if (!existing) {
    existing = db.prepare('SELECT id FROM customers WHERE name = ? LIMIT 1').get(cleanName) as { id: number } | undefined;
  }

  if (existing) {
    db.prepare(`
      UPDATE customers
      SET orders_count = orders_count + 1,
          total_spent = MAX(0, total_spent + ?),
          last_order_date = ?,
          address = CASE WHEN ? != '' THEN ? ELSE address END,
          phone = CASE WHEN ? != '' THEN ? ELSE phone END
      WHERE id = ?
    `).run(spentDelta, nowStr, cleanAddress, cleanAddress, cleanPhone, cleanPhone, existing.id);
    return existing.id;
  }

  const result = db.prepare(`
    INSERT INTO customers (name, phone, address, notes, orders_count, total_spent, last_order_date)
    VALUES (?, ?, ?, '', 1, ?, ?)
  `).run(cleanName, cleanPhone, cleanAddress, Math.max(0, spentDelta), nowStr);
  return Number(result.lastInsertRowid);
}

export function getDatabaseStats() {
  const stat = fs.existsSync(DB_FILE_PATH) ? fs.statSync(DB_FILE_PATH) : null;
  const products = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  const invoices = (db.prepare('SELECT COUNT(*) as c FROM invoices').get() as { c: number }).c;
  const orders = (db.prepare('SELECT COUNT(*) as c FROM online_orders').get() as { c: number }).c;
  const transactions = (db.prepare('SELECT COUNT(*) as c FROM transactions').get() as { c: number }).c;
  const customers = (db.prepare('SELECT COUNT(*) as c FROM customers').get() as { c: number }).c;
  return {
    fileName: path.basename(DB_FILE_PATH, path.extname(DB_FILE_PATH)),
    sizeBytes: stat?.size ?? 0,
    counts: { products, invoices, orders, transactions, customers },
  };
}

export interface ProductRatingStats {
  avgRating: number;
  ratingCount: number;
}

export interface ProductReviewItem {
  id: number;
  productId: number;
  customerId: number;
  customerName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  createdAt: string;
  updatedAt: string;
  isMine?: boolean;
}

export interface ProductReviewsSummary {
  productId: number;
  avgRating: number;
  ratingCount: number;
  distribution: { stars: number; count: number }[];
  canReview: boolean;
  hasPurchased: boolean;
  myReview: {
    id: number;
    rating: number;
    comment: string;
    createdAt: string;
    updatedAt: string;
  } | null;
  reviews: ProductReviewItem[];
}

export function getProductRatingStatsMap(): Map<number, ProductRatingStats> {
  const rows = db
    .prepare(`
      SELECT product_id, ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS rating_count
      FROM product_reviews
      GROUP BY product_id
    `)
    .all() as { product_id: number; avg_rating: number; rating_count: number }[];

  const map = new Map<number, ProductRatingStats>();
  for (const r of rows) {
    map.set(Number(r.product_id), {
      avgRating: Number(r.avg_rating ?? 0),
      ratingCount: Number(r.rating_count ?? 0),
    });
  }
  return map;
}

export function hasCustomerPurchasedProduct(customerId: number, productId: number): boolean {
  const custRow = db
    .prepare('SELECT phone FROM customers WHERE id = ? LIMIT 1')
    .get(customerId) as { phone?: string } | undefined;
  const custPhone = String(custRow?.phone ?? '').trim();

  const onlineHit = db
    .prepare(`
      SELECT 1 AS ok
      FROM online_order_items oi
      JOIN online_orders o ON o.id = oi.order_id
      WHERE oi.product_id = ?
        AND o.status != 'ملغي'
        AND (o.customer_id = ? OR (? != '' AND o.phone = ?))
      LIMIT 1
    `)
    .get(productId, customerId, custPhone, custPhone);
  if (onlineHit) return true;

  const posHit = db
    .prepare(`
      SELECT 1 AS ok
      FROM invoice_items ii
      JOIN invoices i ON i.id = ii.invoice_id
      WHERE ii.product_id = ?
        AND i.customer_id = ?
        AND i.status != 'مسترجعة'
      LIMIT 1
    `)
    .get(productId, customerId);
  return Boolean(posHit);
}

export function getProductReviewsSummary(
  productId: number,
  customerId?: number | null
): ProductReviewsSummary {
  const rows = db
    .prepare(`
      SELECT r.id, r.product_id, r.customer_id, r.rating, r.comment, r.verified_purchase,
             r.created_at, r.updated_at, c.name AS customer_name
      FROM product_reviews r
      JOIN customers c ON c.id = r.customer_id
      WHERE r.product_id = ?
      ORDER BY r.updated_at DESC, r.id DESC
    `)
    .all(productId) as Record<string, unknown>[];

  const distCounts = new Map<number, number>([
    [5, 0],
    [4, 0],
    [3, 0],
    [2, 0],
    [1, 0],
  ]);

  let sum = 0;
  let myReview: ProductReviewsSummary['myReview'] = null;
  const reviews: ProductReviewItem[] = rows.map((r) => {
    const rating = Number(r.rating);
    const cid = Number(r.customer_id);
    sum += rating;
    distCounts.set(rating, (distCounts.get(rating) || 0) + 1);
    const isMine = Boolean(customerId && cid === customerId);
    if (isMine) {
      myReview = {
        id: Number(r.id),
        rating,
        comment: String(r.comment ?? ''),
        createdAt: String(r.created_at ?? ''),
        updatedAt: String(r.updated_at ?? ''),
      };
    }
    return {
      id: Number(r.id),
      productId: Number(r.product_id),
      customerId: cid,
      customerName: String(r.customer_name ?? 'عميل مودانا'),
      rating,
      comment: String(r.comment ?? ''),
      verifiedPurchase: Number(r.verified_purchase ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
      isMine,
    };
  });

  const ratingCount = reviews.length;
  const avgRating = ratingCount > 0 ? Number((sum / ratingCount).toFixed(1)) : 0;
  const hasPurchased = customerId ? hasCustomerPurchasedProduct(customerId, productId) : false;

  return {
    productId,
    avgRating,
    ratingCount,
    distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: distCounts.get(stars) || 0 })),
    canReview: hasPurchased,
    hasPurchased,
    myReview,
    reviews,
  };
}

export interface CustomerPreferencesRecord {
  preferredCategories: string[];
  preferredSizes: string[];
  preferredColors: string[];
  minPrice: number;
  maxPrice: number;
  preferDiscounts: boolean;
  updatedAt: string | null;
}

export interface RecommendationSignal {
  type: 'preference' | 'browsing' | 'search' | 'wishlist' | 'purchase' | 'offer' | 'rating';
  label: string;
}

export interface RecommendedProductResult {
  product: ReturnType<typeof mapProductRow> & ProductRatingStats;
  reason: string;
  score: number;
  matchPercent: number;
  avgRating: number;
  ratingCount: number;
  signals: RecommendationSignal[];
  isWishlisted: boolean;
  userFeedback: 'like' | null;
}

export interface CustomerRecentViewItem {
  product: ReturnType<typeof mapProductRow>;
  viewCount: number;
  lastSource: string;
  lastViewedAt: string;
}

export interface CustomerBrowsingSummary {
  totalViews: number;
  recentViewed: CustomerRecentViewItem[];
  recentSearches: { query: string; searchedAt: string; resultsCount: number }[];
  topColors: string[];
  topSizes: string[];
  dismissedCount: number;
}

function parseJsonStringArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((v) => String(v).trim()).filter(Boolean))];
  } catch {
    return [];
  }
}

function normalizeArabicText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function getCustomerPreferences(customerId: number): CustomerPreferencesRecord {
  const row = db
    .prepare('SELECT * FROM customer_preferences WHERE customer_id = ? LIMIT 1')
    .get(customerId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      preferredCategories: [],
      preferredSizes: [],
      preferredColors: [],
      minPrice: 0,
      maxPrice: 0,
      preferDiscounts: false,
      updatedAt: null,
    };
  }

  return {
    preferredCategories: parseJsonStringArray(row.preferred_categories),
    preferredSizes: parseJsonStringArray(row.preferred_sizes),
    preferredColors: parseJsonStringArray(row.preferred_colors),
    minPrice: Math.max(0, Number(row.min_price ?? 0)),
    maxPrice: Math.max(0, Number(row.max_price ?? 0)),
    preferDiscounts: Number(row.prefer_discounts ?? 0) === 1,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export function upsertCustomerPreferences(
  customerId: number,
  input: Omit<CustomerPreferencesRecord, 'updatedAt'>
): CustomerPreferencesRecord {
  const cleanCats = [...new Set(input.preferredCategories.map((c) => c.trim()).filter(Boolean))].slice(0, 10);
  const cleanSizes = [...new Set(input.preferredSizes.map((s) => s.trim()).filter(Boolean))].slice(0, 16);
  const cleanColors = [...new Set(input.preferredColors.map((c) => c.trim()).filter(Boolean))].slice(0, 16);
  const minPrice = Math.max(0, Number(input.minPrice || 0));
  const maxPrice = Math.max(0, Number(input.maxPrice || 0));
  const safeMax = maxPrice > 0 && maxPrice < minPrice ? minPrice : maxPrice;

  db.prepare(`
    INSERT INTO customer_preferences
      (customer_id, preferred_categories, preferred_sizes, preferred_colors, min_price, max_price, prefer_discounts, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(customer_id) DO UPDATE SET
      preferred_categories = excluded.preferred_categories,
      preferred_sizes = excluded.preferred_sizes,
      preferred_colors = excluded.preferred_colors,
      min_price = excluded.min_price,
      max_price = excluded.max_price,
      prefer_discounts = excluded.prefer_discounts,
      updated_at = datetime('now')
  `).run(
    customerId,
    JSON.stringify(cleanCats),
    JSON.stringify(cleanSizes),
    JSON.stringify(cleanColors),
    minPrice,
    safeMax,
    input.preferDiscounts ? 1 : 0
  );

  return getCustomerPreferences(customerId);
}

export function getCatalogPreferenceOptions(): {
  categories: string[];
  sizes: string[];
  colors: string[];
} {
  const rows = db
    .prepare('SELECT category, size, color FROM products')
    .all() as { category: string; size: string; color: string }[];

  const categories = new Set<string>(['نسائي', 'رجالي', 'أطفال', 'أحذية', 'إكسسوارات']);
  const sizes = new Set<string>(['S', 'M', 'L', 'XL', 'XXL', '38', '39', '40', '41', '42']);
  const colors = new Set<string>();

  for (const r of rows) {
    if (r.category?.trim()) categories.add(r.category.trim());
    if (r.size?.trim()) sizes.add(r.size.trim());
    if (r.color?.trim()) colors.add(r.color.trim());
  }

  return {
    categories: [...categories],
    sizes: [...sizes],
    colors: [...colors].slice(0, 24),
  };
}

export function getRecommendedProductsForCustomer(
  customerId: number,
  limit = 6,
  categoryFilter?: string
): {
  recommendations: RecommendedProductResult[];
  topCategories: string[];
  preferences: CustomerPreferencesRecord;
  browsingSummary: CustomerBrowsingSummary;
} {
  const preferences = getCustomerPreferences(customerId);
  const categoryWeights = new Map<string, number>();
  const subTypeWeights = new Map<string, number>();
  const colorWeights = new Map<string, number>();
  const sizeWeights = new Map<string, number>();
  const purchasedIds = new Set<number>();
  const wishlistedIds = new Set<number>();
  const viewedProductWeights = new Map<number, number>();
  const likedProductIds = new Set<number>();
  const dismissedProductIds = new Set<number>();
  const priceSamples: number[] = [];

  // 0. Seed explicit stored preferences into affinity maps
  const prefCatSet = new Set(preferences.preferredCategories);
  const prefSizeSet = new Set(preferences.preferredSizes.map((s) => s.toLowerCase()));
  const prefColorNorms = preferences.preferredColors.map((c) => normalizeArabicText(c)).filter(Boolean);

  for (const cat of preferences.preferredCategories) {
    categoryWeights.set(cat, (categoryWeights.get(cat) || 0) + 10);
  }
  for (const col of preferences.preferredColors) {
    colorWeights.set(col, (colorWeights.get(col) || 0) + 6);
  }
  for (const sz of preferences.preferredSizes) {
    sizeWeights.set(sz, (sizeWeights.get(sz) || 0) + 6);
  }

  // 1. Feedback records (likes boost similar items, dismissals hide products)
  const feedbackRows = db
    .prepare(`
      SELECT f.product_id, f.feedback, p.category, p.sub_type, p.color, p.size
      FROM customer_recommendation_feedback f
      JOIN products p ON p.id = f.product_id
      WHERE f.customer_id = ?
    `)
    .all(customerId) as {
    product_id: number;
    feedback: string;
    category: string;
    sub_type: string;
    color: string;
    size: string;
  }[];

  for (const f of feedbackRows) {
    if (f.feedback === 'dismiss') {
      dismissedProductIds.add(f.product_id);
    } else if (f.feedback === 'like') {
      likedProductIds.add(f.product_id);
      if (f.category) categoryWeights.set(f.category, (categoryWeights.get(f.category) || 0) + 6);
      if (f.sub_type) subTypeWeights.set(f.sub_type, (subTypeWeights.get(f.sub_type) || 0) + 6);
      if (f.color) colorWeights.set(f.color, (colorWeights.get(f.color) || 0) + 3);
    }
  }

  // 2. Signal from past online orders linked to customer or matching phone
  const custRow = db
    .prepare('SELECT phone FROM customers WHERE id = ? LIMIT 1')
    .get(customerId) as { phone?: string } | undefined;
  const custPhone = String(custRow?.phone ?? '').trim();

  const onlinePurchased = db
    .prepare(`
      SELECT oi.product_id, oi.category, oi.size, oi.color, oi.price, p.sub_type, SUM(oi.qty) AS total_qty
      FROM online_order_items oi
      JOIN online_orders o ON o.id = oi.order_id
      LEFT JOIN products p ON p.id = oi.product_id
      WHERE o.customer_id = ? OR (? != '' AND o.phone = ?)
      GROUP BY oi.product_id, oi.category, oi.size, oi.color, oi.price, p.sub_type
    `)
    .all(customerId, custPhone, custPhone) as {
    product_id: number;
    category: string;
    size: string;
    color: string;
    price: number;
    sub_type: string | null;
    total_qty: number;
  }[];

  for (const row of onlinePurchased) {
    purchasedIds.add(row.product_id);
    if (row.price > 0) priceSamples.push(Number(row.price));
    if (row.category) {
      categoryWeights.set(row.category, (categoryWeights.get(row.category) || 0) + 5 * Math.max(1, row.total_qty));
    }
    if (row.sub_type) {
      subTypeWeights.set(row.sub_type, (subTypeWeights.get(row.sub_type) || 0) + 4);
    }
    if (row.color) {
      colorWeights.set(row.color, (colorWeights.get(row.color) || 0) + 2);
    }
    if (row.size) {
      sizeWeights.set(row.size, (sizeWeights.get(row.size) || 0) + 3);
    }
  }

  // 3. Signal from POS invoices linked to customer
  const posPurchased = db
    .prepare(`
      SELECT ii.product_id, ii.category, ii.size, ii.color, ii.price, p.sub_type, SUM(ii.qty) AS total_qty
      FROM invoice_items ii
      JOIN invoices i ON i.id = ii.invoice_id
      LEFT JOIN products p ON p.id = ii.product_id
      WHERE i.customer_id = ?
      GROUP BY ii.product_id, ii.category, ii.size, ii.color, ii.price, p.sub_type
    `)
    .all(customerId) as {
    product_id: number;
    category: string;
    size: string;
    color: string;
    price: number;
    sub_type: string | null;
    total_qty: number;
  }[];

  for (const row of posPurchased) {
    purchasedIds.add(row.product_id);
    if (row.price > 0) priceSamples.push(Number(row.price));
    if (row.category) {
      categoryWeights.set(row.category, (categoryWeights.get(row.category) || 0) + 5 * Math.max(1, row.total_qty));
    }
    if (row.sub_type) {
      subTypeWeights.set(row.sub_type, (subTypeWeights.get(row.sub_type) || 0) + 4);
    }
    if (row.color) {
      colorWeights.set(row.color, (colorWeights.get(row.color) || 0) + 2);
    }
    if (row.size) {
      sizeWeights.set(row.size, (sizeWeights.get(row.size) || 0) + 3);
    }
  }

  // 4. Signal from customer wishlist
  const wishlistRows = db
    .prepare(`
      SELECT w.product_id, p.category, p.sub_type, p.color, p.size, p.price
      FROM customer_wishlist w
      JOIN products p ON p.id = w.product_id
      WHERE w.customer_id = ?
    `)
    .all(customerId) as {
    product_id: number;
    category: string;
    sub_type: string;
    color: string;
    size: string;
    price: number;
  }[];

  for (const row of wishlistRows) {
    wishlistedIds.add(row.product_id);
    if (row.price > 0) priceSamples.push(Number(row.price));
    if (row.category) {
      categoryWeights.set(row.category, (categoryWeights.get(row.category) || 0) + 4);
    }
    if (row.sub_type) {
      subTypeWeights.set(row.sub_type, (subTypeWeights.get(row.sub_type) || 0) + 5);
    }
    if (row.color) {
      colorWeights.set(row.color, (colorWeights.get(row.color) || 0) + 3);
    }
    if (row.size) {
      sizeWeights.set(row.size, (sizeWeights.get(row.size) || 0) + 3);
    }
  }

  // 5. Signal from customer's browsing history (product_views) with recency & source weighting
  const viewedDetailRows = db
    .prepare(`
      SELECT v.product_id, v.source, v.created_at, p.*
      FROM product_views v
      JOIN products p ON p.id = v.product_id
      WHERE v.customer_id = ?
      ORDER BY v.id DESC
      LIMIT 80
    `)
    .all(customerId) as Record<string, unknown>[];

  const nowMs = Date.now();
  const recentViewMap = new Map<number, CustomerRecentViewItem>();
  const browsedCategorySet = new Set<string>();
  const browsedSubTypeSet = new Set<string>();

  for (const row of viewedDetailRows) {
    const pid = Number(row.product_id);
    const source = String(row.source ?? 'quick_view');
    const createdAt = String(row.created_at ?? '');
    const parsedTime = Date.parse(createdAt.includes('T') ? createdAt : createdAt.replace(' ', 'T') + 'Z');
    const ageHours = Number.isFinite(parsedTime) ? Math.max(0, (nowMs - parsedTime) / 3_600_000) : 72;

    const recencyMultiplier = ageHours <= 24 ? 1.5 : ageHours <= 168 ? 1.2 : 1.0;
    const sourceWeight = source === 'cart' ? 4 : source === 'wishlist' ? 3 : 2;
    const signalWeight = sourceWeight * recencyMultiplier;

    viewedProductWeights.set(pid, Math.min(12, (viewedProductWeights.get(pid) || 0) + signalWeight));

    const prod = { ...mapProductRow(row), cost: 0 };
    if (prod.price > 0) priceSamples.push(prod.price);
    if (prod.category) {
      browsedCategorySet.add(prod.category);
      categoryWeights.set(prod.category, (categoryWeights.get(prod.category) || 0) + signalWeight);
    }
    if (prod.subType) {
      browsedSubTypeSet.add(prod.subType);
      subTypeWeights.set(prod.subType, (subTypeWeights.get(prod.subType) || 0) + signalWeight * 1.1);
    }
    if (prod.color) {
      colorWeights.set(prod.color, (colorWeights.get(prod.color) || 0) + Math.min(3, signalWeight * 0.5));
    }
    if (prod.size) {
      sizeWeights.set(prod.size, (sizeWeights.get(prod.size) || 0) + Math.min(3, signalWeight * 0.5));
    }

    const existingRecent = recentViewMap.get(pid);
    if (!existingRecent) {
      recentViewMap.set(pid, {
        product: prod,
        viewCount: 1,
        lastSource: source,
        lastViewedAt: createdAt,
      });
    } else {
      existingRecent.viewCount += 1;
    }
  }

  // 6. Signal from customer's recent search history
  const searchRows = db
    .prepare(`
      SELECT query, normalized_query, results_count, created_at
      FROM product_searches
      WHERE customer_id = ?
      ORDER BY id DESC
      LIMIT 25
    `)
    .all(customerId) as { query: string; normalized_query: string; results_count: number; created_at: string }[];

  const uniqueSearchesMap = new Map<string, { query: string; norm: string; searchedAt: string; resultsCount: number }>();
  for (const sr of searchRows) {
    if (!uniqueSearchesMap.has(sr.normalized_query)) {
      uniqueSearchesMap.set(sr.normalized_query, {
        query: sr.query,
        norm: sr.normalized_query,
        searchedAt: sr.created_at,
        resultsCount: sr.results_count,
      });
    }
  }
  const recentSearchesList = [...uniqueSearchesMap.values()].slice(0, 6);

  const avgBrowsedPrice =
    priceSamples.length > 0 ? priceSamples.reduce((s, v) => s + v, 0) / priceSamples.length : 0;

  const topCategories = [...categoryWeights.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([cat]) => cat);

  const topColors = [...colorWeights.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([col]) => col);

  const topSizes = [...sizeWeights.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([sz]) => sz);

  const ratingStatsMap = getProductRatingStatsMap();

  // 6b. Signal from this customer's own submitted product ratings (4-5★ boosts similar items, 1-2★ reduces)
  const customerRatingRows = db
    .prepare(`
      SELECT r.rating, p.category, p.sub_type, p.color
      FROM product_reviews r
      JOIN products p ON p.id = r.product_id
      WHERE r.customer_id = ?
    `)
    .all(customerId) as { rating: number; category: string; sub_type: string; color: string }[];

  for (const cr of customerRatingRows) {
    if (cr.rating >= 4) {
      if (cr.category) categoryWeights.set(cr.category, (categoryWeights.get(cr.category) || 0) + 6);
      if (cr.sub_type) subTypeWeights.set(cr.sub_type, (subTypeWeights.get(cr.sub_type) || 0) + 6);
      if (cr.color) colorWeights.set(cr.color, (colorWeights.get(cr.color) || 0) + 3);
    } else if (cr.rating <= 2 && cr.sub_type) {
      subTypeWeights.set(cr.sub_type, Math.max(0, (subTypeWeights.get(cr.sub_type) || 0) - 4));
    }
  }

  const inStockRows = db
    .prepare('SELECT * FROM products WHERE stock > 0 ORDER BY sold_count DESC, id DESC')
    .all() as Record<string, unknown>[];

  const cleanCatFilter = categoryFilter?.trim() || '';

  const scored: RecommendedProductResult[] = [];
  for (const row of inStockRows) {
    const baseProd = mapProductRow(row);
    const ratingStats = ratingStatsMap.get(baseProd.id) ?? { avgRating: 0, ratingCount: 0 };
    const product = { ...baseProd, cost: 0, ...ratingStats };
    if (dismissedProductIds.has(product.id)) continue;
    if (cleanCatFilter && cleanCatFilter !== 'الكل' && product.category !== cleanCatFilter) continue;

    const effectivePrice =
      product.badge === 'عرض' && product.discountPercent > 0
        ? Number((product.price * (1 - product.discountPercent / 100)).toFixed(2))
        : product.price;

    const signals: RecommendationSignal[] = [];
    let score = 0;

    // A. Explicit stored preferences
    const matchedPrefCategory = prefCatSet.has(product.category);
    const matchedPrefSize = prefSizeSet.has(product.size.toLowerCase());
    const prodColorNorm = normalizeArabicText(product.color);
    const matchedPrefColor =
      prefColorNorms.length > 0 &&
      prefColorNorms.some((c) => prodColorNorm.includes(c) || c.includes(prodColorNorm));

    if (matchedPrefCategory) {
      score += 14;
      signals.push({ type: 'preference', label: `قسمك المفضل: ${product.category}` });
    }
    if (matchedPrefSize) {
      score += 12;
      signals.push({ type: 'preference', label: `مقاسك: ${product.size}` });
    }
    if (matchedPrefColor) {
      score += 10;
      signals.push({ type: 'preference', label: `لونك المفضل: ${product.color}` });
    }

    const hasBudgetPref = preferences.minPrice > 0 || preferences.maxPrice > 0;
    const withinBudget =
      hasBudgetPref &&
      effectivePrice >= preferences.minPrice &&
      (preferences.maxPrice === 0 || effectivePrice <= preferences.maxPrice);
    if (withinBudget) {
      score += 9;
      signals.push({ type: 'preference', label: 'ضمن ميزانيتك' });
    } else if (preferences.maxPrice > 0 && effectivePrice > preferences.maxPrice * 1.25) {
      score -= 6;
    }

    const hasDiscount = product.badge === 'عرض' && product.discountPercent > 0;
    if (preferences.preferDiscounts && hasDiscount) {
      score += 8;
      signals.push({ type: 'offer', label: `خصم ${product.discountPercent}%` });
    } else if (hasDiscount) {
      score += 3;
      signals.push({ type: 'offer', label: `عرض -${product.discountPercent}%` });
    }

    // B. Search history match
    const searchableText = normalizeArabicText(
      `${product.name} ${product.category} ${product.subType} ${product.color}`
    );
    const matchedSearch = recentSearchesList.find(
      (s) => s.norm.length >= 2 && searchableText.includes(s.norm)
    );
    if (matchedSearch) {
      score += 12;
      signals.push({ type: 'search', label: `بحثت عن «${matchedSearch.query}»` });
    }

    // C. Browsing history affinity (views & similar categories/subtypes/colors)
    const catWeight = Math.min(18, categoryWeights.get(product.category) || 0);
    const subWeight = product.subType ? Math.min(18, subTypeWeights.get(product.subType) || 0) : 0;
    const colWeight = Math.min(6, colorWeights.get(product.color) || 0);
    const szWeight = Math.min(6, sizeWeights.get(product.size) || 0);
    const directViewWeight = viewedProductWeights.get(product.id) || 0;

    score += catWeight * 0.9 + subWeight * 1.1 + colWeight * 0.6 + szWeight * 0.6;

    if (directViewWeight > 0 && !purchasedIds.has(product.id)) {
      score += 5;
      signals.push({ type: 'browsing', label: 'شاهدته مؤخراً' });
    } else if (browsedSubTypeSet.has(product.subType) && product.subType) {
      signals.push({ type: 'browsing', label: `مشابه لتصفحك: ${product.subType}` });
    } else if (browsedCategorySet.has(product.category) && !matchedPrefCategory) {
      signals.push({ type: 'browsing', label: `بناءً على تصفحك لقسم ${product.category}` });
    }

    // Price affinity from browsing/purchases when explicit budget not set
    if (!hasBudgetPref && avgBrowsedPrice > 0) {
      const diffRatio = Math.abs(effectivePrice - avgBrowsedPrice) / avgBrowsedPrice;
      if (diffRatio <= 0.3) {
        score += 4;
      }
    }

    // D. Community Rating quality boost
    if (ratingStats.ratingCount > 0 && ratingStats.avgRating >= 4.5) {
      score += 6;
      signals.push({
        type: 'rating',
        label: `تقييم ${ratingStats.avgRating.toFixed(1)}★ (${ratingStats.ratingCount})`,
      });
    } else if (ratingStats.ratingCount > 0 && ratingStats.avgRating >= 4.0) {
      score += 3;
      signals.push({
        type: 'rating',
        label: `تقييم ${ratingStats.avgRating.toFixed(1)}★`,
      });
    } else if (ratingStats.ratingCount >= 2 && ratingStats.avgRating < 2.5) {
      score -= 5;
    }

    // E. Wishlist, likes, purchases & baseline popularity
    const isWish = wishlistedIds.has(product.id);
    const isPurchased = purchasedIds.has(product.id);
    const isLiked = likedProductIds.has(product.id);

    if (isWish) {
      score += 6;
      signals.push({ type: 'wishlist', label: 'في قائمتك المفضلة' });
    }
    if (isLiked) {
      score += 4;
    }
    if (isPurchased) {
      score -= 12; // Prefer fresh discoveries over already-bought items
    }

    const popularityBonus = Math.min(5, Math.floor((product.soldCount || 0) / 5));
    score += popularityBonus + (product.badge === 'جديد' ? 2 : 0);

    // Build primary clear Arabic reason
    let reason = 'الأكثر مبيعاً في المتجر';
    if (matchedPrefCategory && matchedPrefSize) {
      reason = `يطابق قسمك المفضل (${product.category}) ومقاسك (${product.size})`;
    } else if (matchedPrefCategory && matchedPrefColor) {
      reason = `يطابق تفضيلك لـ ${product.category} باللون ${product.color}`;
    } else if (matchedSearch) {
      reason = `يطابق بحثك الأخير عن «${matchedSearch.query}»`;
    } else if (isWish) {
      reason = 'من قائمتك المفضلة — متوفر الآن';
    } else if (directViewWeight > 0 && !isPurchased) {
      reason = 'شاهدته مؤخراً ولا يزال متوفراً';
    } else if (matchedPrefSize) {
      reason = `متوفر بمقاسك المفضل (${product.size})`;
    } else if (matchedPrefColor) {
      reason = `باللون المفضل لديك (${product.color})`;
    } else if (matchedPrefCategory) {
      reason = `مختار لك من قسمك المفضل (${product.category})`;
    } else if (browsedSubTypeSet.has(product.subType) && product.subType) {
      reason = `بناءً على تصفحك لـ ${product.subType}`;
    } else if (subWeight > 0 && product.subType) {
      reason = `يناسب اهتمامك بـ ${product.subType}`;
    } else if (catWeight > 0) {
      reason = `مختار لك من قسم ${product.category}`;
    } else if (withinBudget) {
      reason = 'يناسب الميزانية التي حددتها';
    } else if (ratingStats.ratingCount > 0 && ratingStats.avgRating >= 4.5) {
      reason = `حاصل على تقييم ممتاز (${ratingStats.avgRating.toFixed(1)}★ من ${ratingStats.ratingCount} تقييم)`;
    } else if (hasDiscount) {
      reason = `عرض خاص بخصم ${product.discountPercent}%`;
    } else if (product.badge === 'جديد') {
      reason = 'وصل حديثاً هذا الموسم';
    }

    scored.push({
      product,
      reason,
      score: Number(score.toFixed(1)),
      matchPercent: 0,
      avgRating: ratingStats.avgRating,
      ratingCount: ratingStats.ratingCount,
      signals: signals.slice(0, 3),
      isWishlisted: isWish,
      userFeedback: isLiked ? 'like' : null,
    });
  }

  scored.sort((a, b) => b.score - a.score || b.product.soldCount - a.product.soldCount);
  const topScore = Math.max(10, scored[0]?.score || 10);
  const finalRecs = scored.slice(0, limit).map((item) => {
    const normalized = Math.max(0, item.score) / topScore;
    const matchPercent = Math.min(99, Math.max(58, Math.round(58 + normalized * 40)));
    return { ...item, matchPercent };
  });

  const totalViewsRow = db
    .prepare('SELECT COUNT(*) as c FROM product_views WHERE customer_id = ?')
    .get(customerId) as { c: number };

  return {
    recommendations: finalRecs,
    topCategories,
    preferences,
    browsingSummary: {
      totalViews: totalViewsRow.c,
      recentViewed: [...recentViewMap.values()].slice(0, 8),
      recentSearches: recentSearchesList.map((s) => ({
        query: s.query,
        searchedAt: s.searchedAt,
        resultsCount: s.resultsCount,
      })),
      topColors,
      topSizes,
      dismissedCount: dismissedProductIds.size,
    },
  };
}

// ---------------------------------------------------------------------------
// ORDER TRACKING & DELIVERY LOCATION HELPERS
// ---------------------------------------------------------------------------
const DELIVERY_ZONE_AR: Record<string, string> = {
  city: 'وسط المدينة',
  suburb: 'الضواحي والأطراف',
  province: 'محافظات أخرى',
};

export function getDefaultLocationForStatus(status: string, address: string, deliveryZone: string): string {
  const zoneLabel = DELIVERY_ZONE_AR[deliveryZone] || 'منطقة التوصيل';
  if (status === 'تم التسليم') {
    return address ? `تم التسليم في العنوان: ${address}` : 'تم التسليم للعميل بنجاح';
  }
  if (status === 'جاري التوصيل') {
    return `في الطريق مع المندوب — ${zoneLabel}`;
  }
  if (status === 'ملغي') {
    return 'تم إلغاء الطلب وإعادة القطع للمستودع';
  }
  return 'مستودع التجهيز الرئيسي — بوتيك مودانا';
}

export function getDefaultEtaForOrder(status: string, deliveryZone: string): string {
  if (status === 'تم التسليم') return 'تم التسليم';
  if (status === 'ملغي') return 'ملغي';
  if (deliveryZone === 'province') return 'خلال 2 - 3 أيام عمل';
  if (deliveryZone === 'suburb') return 'خلال 24 ساعة';
  return 'خلال 2 - 4 ساعات';
}

export function appendOrderTrackingEvent(
  orderId: string,
  status: string,
  location: string,
  note: string,
  createdBy = 'النظام',
  estimatedDelivery?: string
): void {
  const nowAr = new Date().toLocaleString('ar-EG');
  db.prepare(
    'INSERT INTO order_tracking_events (order_id, status, location, note, created_by) VALUES (?, ?, ?, ?, ?)'
  ).run(orderId, status, location, note, createdBy);

  if (estimatedDelivery !== undefined) {
    db.prepare(
      'UPDATE online_orders SET current_location = ?, estimated_delivery = ?, last_tracking_update = ? WHERE id = ?'
    ).run(location, estimatedDelivery, nowAr, orderId);
  } else {
    db.prepare('UPDATE online_orders SET current_location = ?, last_tracking_update = ? WHERE id = ?').run(
      location,
      nowAr,
      orderId
    );
  }
}

export function getOrderTrackingDetails(orderRow: Record<string, unknown>) {
  const orderId = String(orderRow.id);
  const status = String(orderRow.status);
  const address = String(orderRow.address ?? '');
  const deliveryZone = String(orderRow.delivery_zone ?? 'city') as 'city' | 'suburb' | 'province';

  const itemsRows = db
    .prepare(
      'SELECT product_id, code, name, category, size, color, price, qty FROM online_order_items WHERE order_id = ?'
    )
    .all(orderId) as Record<string, unknown>[];

  const eventRows = db
    .prepare(
      'SELECT id, status, location, note, created_by, created_at FROM order_tracking_events WHERE order_id = ? ORDER BY id DESC'
    )
    .all(orderId) as {
    id: number;
    status: string;
    location: string;
    note: string;
    created_by: string;
    created_at: string;
  }[];

  let driverDetails: {
    name: string;
    phone: string;
    vehicleType: string;
    plateNumber: string;
  } | null = null;

  const driverId = orderRow.driver_id ? Number(orderRow.driver_id) : null;
  if (driverId) {
    const dRow = db
      .prepare('SELECT name, phone, vehicle_type, plate_number FROM drivers WHERE id = ?')
      .get(driverId) as { name: string; phone: string; vehicle_type: string; plate_number: string } | undefined;
    if (dRow) {
      driverDetails = {
        name: dRow.name,
        phone: dRow.phone,
        vehicleType: dRow.vehicle_type,
        plateNumber: dRow.plate_number,
      };
    }
  }

  const rawLocation = String(orderRow.current_location ?? '').trim();
  const currentLocation = rawLocation || getDefaultLocationForStatus(status, address, deliveryZone);
  const rawEta = String(orderRow.estimated_delivery ?? '').trim();
  const estimatedDelivery = rawEta || getDefaultEtaForOrder(status, deliveryZone);
  const lastTrackingUpdate = String(orderRow.last_tracking_update ?? '').trim() || String(orderRow.date ?? '');

  const progressPercent =
    status === 'تم التسليم' ? 100 : status === 'جاري التوصيل' ? 68 : status === 'قيد الانتظار' ? 28 : 0;

  const events =
    eventRows.length > 0
      ? eventRows.map((e) => ({
          id: e.id,
          status: e.status,
          location: e.location,
          note: e.note,
          createdBy: e.created_by,
          createdAt: e.created_at,
        }))
      : [
          {
            id: 0,
            status,
            location: currentLocation,
            note: 'تم تسجيل الطلب في النظام وجاري المتابعة',
            createdBy: 'النظام',
            createdAt: String(orderRow.created_at ?? orderRow.date ?? ''),
          },
        ];

  return {
    id: orderId,
    date: String(orderRow.date),
    customerName: String(orderRow.customer_name),
    address,
    subtotal: Number(orderRow.subtotal),
    discount: Number(orderRow.discount ?? 0),
    couponCode: String(orderRow.coupon_code ?? ''),
    deliveryZone,
    deliveryFee: Number(orderRow.delivery_fee),
    total: Number(orderRow.total),
    driver: String(orderRow.driver ?? 'غير معين'),
    driverDetails,
    status,
    notes: String(orderRow.notes ?? ''),
    currentLocation,
    estimatedDelivery,
    lastTrackingUpdate,
    progressPercent,
    events,
    items: itemsRows.map((r) => ({
      productId: Number(r.product_id),
      code: String(r.code),
      name: String(r.name),
      category: String(r.category),
      size: String(r.size),
      color: String(r.color),
      price: Number(r.price),
      cost: 0,
      qty: Number(r.qty),
    })),
  };
}

// ---------------------------------------------------------------------------
// SIZE GROUPS, COLOR PALETTE & PRODUCT VARIANTS (SIZE × COLOR × PRICE/DISCOUNT)
// ---------------------------------------------------------------------------
export interface AttributeSizeGroup {
  id: number;
  key: string;
  name: string;
  category: string;
  sizes: string[];
  sortOrder: number;
}

export interface AttributeColor {
  id: number;
  name: string;
  hex: string;
  sortOrder: number;
}

export interface ProductVariantRow {
  id: number;
  productId: number;
  size: string;
  color: string;
  colorHex: string;
  priceDelta: number;
  discountPercent: number;
  stock: number;
}

function seedAttributeCatalogsAndSampleVariants(): void {
  const sgCount = (db.prepare('SELECT COUNT(*) as c FROM attribute_size_groups').get() as { c: number }).c;
  if (sgCount === 0) {
    const defaultGroups: { key: string; name: string; category: string; sizes: string[]; sort: number }[] = [
      {
        key: 'clothing_adult',
        name: 'ملابس (نسائي / رجالي)',
        category: 'الكل',
        sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Free Size'],
        sort: 1,
      },
      {
        key: 'clothing_kids',
        name: 'ملابس أطفال (حسب العمر)',
        category: 'أطفال',
        sizes: ['2-3 سنوات', '4-5 سنوات', '6-7 سنوات', '8-9 سنوات', '10-12 سنة'],
        sort: 2,
      },
      {
        key: 'pants_jeans',
        name: 'بناطيل وجينز (محيط الخصر)',
        category: 'الكل',
        sizes: ['28', '30', '32', '34', '36', '38', '40', '42'],
        sort: 3,
      },
      {
        key: 'shoes_kids',
        name: 'أحذية أطفال (24 - 36)',
        category: 'أحذية',
        sizes: ['24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36'],
        sort: 4,
      },
      {
        key: 'shoes_women',
        name: 'أحذية نسائي (37 - 40)',
        category: 'أحذية',
        sizes: ['37', '38', '39', '40'],
        sort: 5,
      },
      {
        key: 'shoes_men',
        name: 'أحذية رجالي (40 - 44)',
        category: 'أحذية',
        sizes: ['40', '41', '42', '43', '44'],
        sort: 6,
      },
      {
        key: 'accessories',
        name: 'إكسسوارات وحقائب',
        category: 'إكسسوارات',
        sizes: ['Free Size', 'صغير', 'متوسط', 'كبير'],
        sort: 7,
      },
    ];
    const insertSg = db.prepare(
      'INSERT INTO attribute_size_groups (key, name, category, sizes_json, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    db.transaction(() => {
      for (const g of defaultGroups) {
        insertSg.run(g.key, g.name, g.category, JSON.stringify(g.sizes), g.sort);
      }
    })();
  }

  const colorCount = (db.prepare('SELECT COUNT(*) as c FROM attribute_colors').get() as { c: number }).c;
  if (colorCount === 0) {
    const defaultColors: [string, string][] = [
      ['أسود', '#111827'],
      ['أبيض', '#F8FAFC'],
      ['كحلي', '#1E3A8A'],
      ['بيج', '#D6C6B2'],
      ['بني', '#6B4423'],
      ['رمادي', '#6B7280'],
      ['وردي', '#EC4899'],
      ['عنابي', '#7F1D1D'],
      ['أحمر', '#DC2626'],
      ['زيتوني', '#4D7C0F'],
      ['سماوي', '#0EA5E9'],
      ['أزرق جينز', '#2563EB'],
      ['ذهبي', '#CA8A04'],
      ['فضي', '#94A3B8'],
      ['أخضر زمردي', '#059669'],
      ['أصفر خردلي', '#D97706'],
    ];
    const insertCol = db.prepare('INSERT INTO attribute_colors (name, hex, sort_order) VALUES (?, ?, ?)');
    db.transaction(() => {
      defaultColors.forEach(([name, hex], idx) => insertCol.run(name, hex, idx + 1));
    })();
  }

  // Seed realistic initial multi-size / multi-color variants for a few existing products on first upgrade
  const variantsCount = (db.prepare('SELECT COUNT(*) as c FROM product_variants').get() as { c: number }).c;
  if (variantsCount === 0) {
    const existingProducts = db
      .prepare('SELECT id, category, sub_type, size, color, stock FROM products ORDER BY id ASC')
      .all() as { id: number; category: string; sub_type: string; size: string; color: string; stock: number }[];

    if (existingProducts.length > 0) {
      const insertVar = db.prepare(`
        INSERT OR IGNORE INTO product_variants (product_id, size, color, color_hex, price_delta, discount_percent, stock)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      const updateProd = db.prepare('UPDATE products SET size_group_key = ?, stock = ? WHERE id = ?');

      db.transaction(() => {
        // 1. First Shoe product -> sizes 37..40 or 40..44 across 2 colors (with price delta on large size & discount on one color)
        const shoeProd = existingProducts.find((p) => p.category === 'أحذية');
        if (shoeProd) {
          const isMen = Number(shoeProd.size) >= 40;
          const sizes = isMen ? ['40', '41', '42', '43', '44'] : ['37', '38', '39', '40'];
          const groupKey = isMen ? 'shoes_men' : 'shoes_women';
          let totalStock = 0;
          for (const sz of sizes) {
            const delta = sz === '44' || sz === '40' ? 4 : 0;
            insertVar.run(shoeProd.id, sz, 'أسود', '#111827', delta, 0, 3);
            insertVar.run(shoeProd.id, sz, 'أبيض', '#F8FAFC', delta, 10, 2);
            totalStock += 5;
          }
          updateProd.run(groupKey, totalStock, shoeProd.id);
        }

        // 2. First Pants/Jeans product -> waist sizes 30..36 across 2 colors
        const pantsProd = existingProducts.find(
          (p) => p.sub_type.includes('بنطلون') || p.sub_type.includes('جينز')
        );
        if (pantsProd) {
          let totalStock = 0;
          for (const sz of ['30', '32', '34', '36']) {
            const delta = sz === '36' ? 3 : 0;
            insertVar.run(pantsProd.id, sz, 'أزرق جينز', '#2563EB', delta, 0, 4);
            insertVar.run(pantsProd.id, sz, 'أسود', '#111827', delta, 15, 3);
            totalStock += 7;
          }
          updateProd.run('pants_jeans', totalStock, pantsProd.id);
        }

        // 3. First Women/Men clothing product -> S, M, L, XL across 2 colors
        const dressProd = existingProducts.find(
          (p) => (p.category === 'نسائي' || p.category === 'رجالي') && p.id !== pantsProd?.id
        );
        if (dressProd) {
          let totalStock = 0;
          for (const sz of ['S', 'M', 'L', 'XL']) {
            const delta = sz === 'XL' ? 5 : 0;
            insertVar.run(dressProd.id, sz, dressProd.color || 'أسود', '#111827', delta, 0, 3);
            insertVar.run(dressProd.id, sz, 'بيج', '#D6C6B2', delta, 10, 2);
            totalStock += 5;
          }
          updateProd.run('clothing_adult', totalStock, dressProd.id);
        }
      })();
    }
  }
}

export function getSizeGroups(): AttributeSizeGroup[] {
  const rows = db
    .prepare('SELECT id, key, name, category, sizes_json, sort_order FROM attribute_size_groups ORDER BY sort_order ASC, id ASC')
    .all() as { id: number; key: string; name: string; category: string; sizes_json: string; sort_order: number }[];
  return rows.map((r) => {
    let sizes: string[] = [];
    try {
      const parsed = JSON.parse(r.sizes_json);
      if (Array.isArray(parsed)) {
        sizes = parsed.map((s) => String(s).trim()).filter(Boolean);
      }
    } catch {
      sizes = [];
    }
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      category: r.category,
      sizes,
      sortOrder: r.sort_order,
    };
  });
}

export function getColorPalette(): AttributeColor[] {
  const rows = db
    .prepare('SELECT id, name, hex, sort_order FROM attribute_colors ORDER BY sort_order ASC, id ASC')
    .all() as { id: number; name: string; hex: string; sort_order: number }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    hex: r.hex,
    sortOrder: r.sort_order,
  }));
}

export function getProductVariantsMap(): Map<number, ProductVariantRow[]> {
  const rows = db
    .prepare(
      'SELECT id, product_id, size, color, color_hex, price_delta, discount_percent, stock FROM product_variants ORDER BY id ASC'
    )
    .all() as {
    id: number;
    product_id: number;
    size: string;
    color: string;
    color_hex: string;
    price_delta: number;
    discount_percent: number;
    stock: number;
  }[];

  const colorMap = new Map<string, string>();
  for (const c of getColorPalette()) {
    colorMap.set(c.name.trim(), c.hex);
  }

  const map = new Map<number, ProductVariantRow[]>();
  for (const r of rows) {
    const list = map.get(r.product_id) ?? [];
    list.push({
      id: r.id,
      productId: r.product_id,
      size: r.size,
      color: r.color,
      colorHex: r.color_hex || colorMap.get(r.color.trim()) || '#64748B',
      priceDelta: Number(r.price_delta ?? 0),
      discountPercent: Number(r.discount_percent ?? 0),
      stock: Number(r.stock ?? 0),
    });
    map.set(r.product_id, list);
  }
  return map;
}

export function getProductVariants(productId: number): ProductVariantRow[] {
  return getProductVariantsMap().get(productId) ?? [];
}

export function hydrateProductsWithVariants(rows: Record<string, unknown>[]) {
  const variantsMap = getProductVariantsMap();
  return rows.map((row) => {
    const mapped = mapProductRow(row);
    const variants = variantsMap.get(mapped.id) ?? [];
    return {
      ...mapped,
      variants,
    };
  });
}

export function computeVariantPricing(
  basePrice: number,
  productBadge: string,
  productDiscountPercent: number,
  variant?: { priceDelta?: number; discountPercent?: number } | null
): { regularPrice: number; effectivePrice: number; discountPercent: number } {
  const delta = Number(variant?.priceDelta ?? 0);
  const regularPrice = Number(Math.max(0, basePrice + delta).toFixed(2));
  const variantDiscount = Number(variant?.discountPercent ?? 0);
  const effectiveDiscount =
    variantDiscount > 0
      ? Math.min(99, variantDiscount)
      : productBadge === 'عرض' && productDiscountPercent > 0
      ? Math.min(99, productDiscountPercent)
      : 0;
  const effectivePrice =
    effectiveDiscount > 0
      ? Number((regularPrice * (1 - effectiveDiscount / 100)).toFixed(2))
      : regularPrice;
  return { regularPrice, effectivePrice, discountPercent: effectiveDiscount };
}

export function replaceProductVariants(
  productId: number,
  variants: {
    size: string;
    color: string;
    colorHex?: string;
    priceDelta?: number;
    discountPercent?: number;
    stock: number;
  }[]
): number {
  const colorMap = new Map<string, string>();
  for (const c of getColorPalette()) {
    colorMap.set(c.name.trim(), c.hex);
  }

  db.prepare('DELETE FROM product_variants WHERE product_id = ?').run(productId);
  if (variants.length === 0) {
    return -1;
  }

  const insertVar = db.prepare(`
    INSERT INTO product_variants (product_id, size, color, color_hex, price_delta, discount_percent, stock)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(product_id, size, color) DO UPDATE SET
      color_hex = excluded.color_hex,
      price_delta = excluded.price_delta,
      discount_percent = excluded.discount_percent,
      stock = excluded.stock
  `);

  let totalStock = 0;
  const uniqueSizes = new Set<string>();
  const uniqueColors = new Set<string>();

  for (const v of variants) {
    const cleanSize = v.size.trim();
    const cleanColor = v.color.trim();
    if (!cleanSize || !cleanColor) continue;
    const hex =
      v.colorHex && /^#[0-9a-fA-F]{6}$/.test(v.colorHex.trim())
        ? v.colorHex.trim()
        : colorMap.get(cleanColor) || '#64748B';
    const delta = Number(Number(v.priceDelta ?? 0).toFixed(2));
    const disc = Math.min(99, Math.max(0, Number(v.discountPercent ?? 0)));
    const st = Math.max(0, Math.floor(Number(v.stock ?? 0)));
    insertVar.run(productId, cleanSize, cleanColor, hex, delta, disc, st);
    totalStock += st;
    uniqueSizes.add(cleanSize);
    uniqueColors.add(cleanColor);
  }

  // Sync primary summary fields on products row so existing searches/reports/alerts stay accurate
  const firstSize = [...uniqueSizes][0];
  const firstColor = [...uniqueColors][0];
  if (firstSize && firstColor) {
    db.prepare('UPDATE products SET stock = ?, size = ?, color = ? WHERE id = ?').run(
      totalStock,
      firstSize,
      firstColor,
      productId
    );
  }

  return totalStock;
}

// ---------------------------------------------------------------------------
// STOREFRONT FIXED ADVERTISING ZONES & HERO SLIDER
// ---------------------------------------------------------------------------
export type AdSlotKey = 'hero_slider' | 'home_top_spotlight' | 'home_mid_duo' | 'home_bottom_banner';
export type AdTargetType = 'product' | 'section' | 'custom_url' | 'none';
export type AdThemeTone = 'dark' | 'light' | 'brand';

export interface StorefrontAdRow {
  id: number;
  slot: AdSlotKey;
  title: string;
  subtitle: string;
  kicker: string;
  ctaLabel: string;
  image: string;
  targetType: AdTargetType;
  targetProductId: number | null;
  targetProductCode?: string;
  targetProductName?: string;
  targetProductPrice?: number;
  targetProductEffectivePrice?: number;
  targetProductDiscountPercent?: number;
  targetUrl: string;
  promoCode: string;
  themeTone: AdThemeTone;
  active: boolean;
  sortOrder: number;
  startsAt: string;
  endsAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export function sanitizeAdTargetUrl(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('\\') || trimmed.includes('..')) return '';
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function getStorefrontAds(activeOnly = false): StorefrontAdRow[] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT
         a.*,
         p.code AS prod_code,
         p.name AS prod_name,
         p.price AS prod_price,
         p.badge AS prod_badge,
         p.discount_percent AS prod_discount_percent
       FROM storefront_ads a
       LEFT JOIN products p ON p.id = a.target_product_id
       ORDER BY a.slot ASC, a.sort_order ASC, a.id ASC`
    )
    .all() as Record<string, unknown>[];

  const mapped: StorefrontAdRow[] = rows.map((r) => {
    const slotRaw = String(r.slot || 'hero_slider');
    const slot: AdSlotKey =
      slotRaw === 'home_top_spotlight' || slotRaw === 'home_mid_duo' || slotRaw === 'home_bottom_banner'
        ? slotRaw
        : 'hero_slider';
    const targetTypeRaw = String(r.target_type || 'section');
    const targetType: AdTargetType =
      targetTypeRaw === 'product' || targetTypeRaw === 'custom_url' || targetTypeRaw === 'none'
        ? targetTypeRaw
        : 'section';
    const toneRaw = String(r.theme_tone || 'dark');
    const themeTone: AdThemeTone = toneRaw === 'light' || toneRaw === 'brand' ? toneRaw : 'dark';

    const hasProd = r.target_product_id !== null && r.target_product_id !== undefined && r.prod_code;
    const prodPrice = hasProd ? Number(r.prod_price ?? 0) : undefined;
    const prodBadge = hasProd ? String(r.prod_badge ?? 'عادي') : '';
    const prodDiscount = hasProd ? Number(r.prod_discount_percent ?? 0) : 0;
    const pricing =
      hasProd && prodPrice !== undefined
        ? computeVariantPricing(prodPrice, prodBadge, prodDiscount, null)
        : null;

    return {
      id: Number(r.id),
      slot,
      title: String(r.title ?? ''),
      subtitle: String(r.subtitle ?? ''),
      kicker: String(r.kicker ?? ''),
      ctaLabel: String(r.cta_label ?? 'تسوق الآن'),
      image: String(r.image ?? ''),
      targetType,
      targetProductId: r.target_product_id ? Number(r.target_product_id) : null,
      targetProductCode: hasProd ? String(r.prod_code) : undefined,
      targetProductName: hasProd ? String(r.prod_name) : undefined,
      targetProductPrice: prodPrice,
      targetProductEffectivePrice: pricing?.effectivePrice,
      targetProductDiscountPercent: pricing?.discountPercent,
      targetUrl: String(r.target_url ?? ''),
      promoCode: String(r.promo_code ?? ''),
      themeTone,
      active: Number(r.active ?? 1) === 1,
      sortOrder: Number(r.sort_order ?? 0),
      startsAt: String(r.starts_at ?? ''),
      endsAt: String(r.ends_at ?? ''),
      createdAt: r.created_at ? String(r.created_at) : undefined,
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
    };
  });

  if (!activeOnly) return mapped;
  return mapped.filter((ad) => {
    if (!ad.active) return false;
    if (ad.startsAt && ad.startsAt > todayIso) return false;
    if (ad.endsAt && ad.endsAt < todayIso) return false;
    return true;
  });
}

function seedDefaultStorefrontAds(): void {
  const seededFlag = db
    .prepare("SELECT value FROM settings WHERE key = 'ads_seeded_v1'")
    .get() as { value: string } | undefined;
  if (seededFlag) return;

  const existingCount = (db.prepare('SELECT COUNT(*) as c FROM storefront_ads').get() as { c: number }).c;
  if (existingCount > 0) {
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('ads_seeded_v1', '1')").run();
    return;
  }

  const findProductId = (code: string): number | null => {
    const row = db.prepare('SELECT id FROM products WHERE code = ? LIMIT 1').get(code) as { id: number } | undefined;
    return row ? row.id : null;
  };

  const dressId = findProductId('MD-101');
  const blazerId = findProductId('MD-202');
  const bagId = findProductId('MD-501');

  const insertAd = db.prepare(`
    INSERT INTO storefront_ads (
      slot, title, subtitle, kicker, cta_label, image,
      target_type, target_product_id, target_url, promo_code, theme_tone, active, sort_order
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  db.transaction(() => {
    // Hero Slider Slide 1
    insertAd.run(
      'hero_slider',
      'أناقة السهرة بلمسة عصرية راقية',
      'اكتشفي إصدارات الفساتين المختارة بخامات الشيفون والكتان الفاخر، مع خيارات مقاسات وألوان متعددة وتوصيل سريع.',
      'تشكيلة السهرة 2026 · إصدار مميز',
      'استعرض القطعة',
      '/src/assets/images/ad_hero_evening_collection_1795881777804.jpg',
      dressId ? 'product' : 'section',
      dressId,
      '/section/women',
      '',
      'dark',
      1
    );

    // Hero Slider Slide 2
    insertAd.run(
      'hero_slider',
      'إطلالة رجالية متقنة بعروض تصل إلى 20%',
      'بليزرات كاجوال وقمصان قطنية وأحذية رياضية مريحة صُممت لترافقك من أوقات العمل حتى المساء.',
      'عروض الموسم · القسم الرجالي',
      'تسوق العرض الآن',
      '/src/assets/images/ad_hero_mens_tailoring_1795881777968.jpg',
      blazerId ? 'product' : 'section',
      blazerId,
      '/section/men',
      'MODANA10',
      'dark',
      2
    );

    // Fixed Zone 1 (Top Spotlight) — Zones 2 & 3 left empty by default to demonstrate clean auto-hide
    insertAd.run(
      'home_top_spotlight',
      'حقيبة اليد الجلدية الفاخرة بخصم 25%',
      'تفاصيل جلدية متقنة ولون عنابي كلاسيكي يكمل إطلالتك اليومية والرسمية — متوفرة بكمية محدودة.',
      'عرض الأسبوع · الإكسسوارات',
      'شاهد التفاصيل',
      '/src/assets/images/ad_spotlight_accessories_1795881777638.jpg',
      bagId ? 'product' : 'section',
      bagId,
      '/section/accessories',
      '',
      'light',
      1
    );

    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('ads_seeded_v1', '1')").run();
  })();
}

export { DATA_DIR, UPLOADS_DIR };
