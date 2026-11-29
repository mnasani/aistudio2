import type { PermissionKey } from '../../shared/permissions';
import type {
  SeoGlobalConfig,
  SeoPageConfig,
  SeoRobotsDirective,
  StorefrontMainSection,
} from '../../shared/seo';

export type {
  PermissionKey,
  SeoGlobalConfig,
  SeoPageConfig,
  SeoRobotsDirective,
  StorefrontMainSection,
};

export type ProductCategory = 'نسائي' | 'رجالي' | 'أطفال' | 'أحذية' | 'إكسسوارات';

export type ProductBadge = 'عادي' | 'جديد' | 'الأكثر مبيعاً' | 'عرض';

export type UserRole = 'مدير النظام' | 'كاشير ومبيعات' | 'مسؤول مخزن وتوصيل';

export type OrderStatus = 'قيد الانتظار' | 'جاري التوصيل' | 'تم التسليم' | 'ملغي';

export type TransactionType = 'وارد' | 'صادر';

export type InvoiceStatus = 'مكتملة' | 'مسترجعة جزئياً' | 'مسترجعة';

export type DiscountKind = 'percent' | 'fixed';

export type DriverVehicleType = 'سيارة' | 'دراجة';

export type DriverStatus = 'متاح' | 'في مهمة' | 'غير متاح';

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

export interface ProductVariant {
  id: number;
  productId: number;
  size: string;
  color: string;
  colorHex: string;
  priceDelta: number;
  discountPercent: number;
  stock: number;
}

export interface ProductVariantInput {
  size: string;
  color: string;
  colorHex?: string;
  priceDelta?: number;
  discountPercent?: number;
  stock: number;
}

export interface Product {
  id: number;
  code: string;
  name: string;
  category: ProductCategory;
  subType: string;
  size: string;
  color: string;
  cost: number;
  price: number;
  stock: number;
  soldCount: number;
  badge: ProductBadge;
  discountPercent: number;
  image: string;
  sizeGroupKey?: string;
  variants?: ProductVariant[];
  avgRating?: number;
  ratingCount?: number;
  createdAt?: string;
}

export interface ProductReview {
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
  reviews: ProductReview[];
}

export interface CartItem {
  id: number;
  variantId?: number | null;
  cartKey?: string;
  code: string;
  name: string;
  category: ProductCategory;
  subType: string;
  size: string;
  color: string;
  colorHex?: string;
  price: number;
  originalPrice: number;
  cost: number;
  qty: number;
  image: string;
}

export interface InvoiceItem {
  id?: number;
  productId: number;
  variantId?: number | null;
  code: string;
  name: string;
  category: string;
  size: string;
  color: string;
  price: number;
  cost: number;
  qty: number;
  returnedQty?: number;
}

export interface InvoiceReturnItem {
  itemId: number;
  productId: number;
  code: string;
  name: string;
  size: string;
  color: string;
  qty: number;
  unitPrice: number;
}

export interface InvoiceReturnRecord {
  id: string;
  invoiceId: string;
  date: string;
  rawDate: string;
  amount: number;
  reason: string;
  processedBy: string;
  items: InvoiceReturnItem[];
  createdAt?: string;
}

export interface Invoice {
  id: string;
  date: string;
  rawDate: string;
  customer: string;
  customerId?: number | null;
  paymentMethod: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  total: number;
  returnedAmount?: number;
  status: InvoiceStatus;
  cashierName?: string;
  couponCode?: string;
  loyaltyPointsUsed?: number;
  loyaltyPointsEarned?: number;
  returns?: InvoiceReturnRecord[];
}

export interface OrderTrackingEvent {
  id: number;
  status: OrderStatus | string;
  location: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface TrackedDriverInfo {
  name: string;
  phone: string;
  vehicleType: string;
  plateNumber: string;
}

export interface OnlineOrder {
  id: string;
  date: string;
  customerName: string;
  phone: string;
  address: string;
  items: InvoiceItem[];
  subtotal: number;
  discount?: number;
  couponCode?: string;
  deliveryZone?: 'city' | 'suburb' | 'province';
  deliveryFee: number;
  total: number;
  driver: string;
  driverId?: number | null;
  status: OrderStatus;
  notes?: string;
  currentLocation?: string;
  estimatedDelivery?: string;
  lastTrackingUpdate?: string;
  createdAt?: string;
}

export type AdminNotificationType = 'new_order' | 'order_attention' | 'order_status' | 'stock_alert';
export type AdminNotificationSeverity = 'critical' | 'warning' | 'high' | 'info';

export interface AdminNotification {
  id: number;
  type: AdminNotificationType;
  severity: AdminNotificationSeverity;
  title: string;
  message: string;
  orderId: string | null;
  orderStatus: string;
  meta: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface OrderAttentionIssue {
  key: string;
  order: OnlineOrder;
  severity: 'critical' | 'warning' | 'high';
  badge: string;
  reason: string;
}

export interface TrackedOrderDetails {
  id: string;
  date: string;
  customerName: string;
  address: string;
  subtotal: number;
  discount: number;
  couponCode: string;
  deliveryZone: 'city' | 'suburb' | 'province';
  deliveryFee: number;
  total: number;
  driver: string;
  driverDetails: TrackedDriverInfo | null;
  status: OrderStatus;
  notes: string;
  currentLocation: string;
  estimatedDelivery: string;
  lastTrackingUpdate: string;
  progressPercent: number;
  events: OrderTrackingEvent[];
  items: InvoiceItem[];
}

export interface Transaction {
  id: string;
  date: string;
  rawDate: string;
  type: TransactionType;
  category: string;
  desc: string;
  amount: number;
  referenceId?: string | null;
}

export interface Customer {
  id: number;
  name: string;
  email?: string;
  hasAccount?: boolean;
  emailOptIn?: boolean;
  phone: string;
  city?: string;
  deliveryZone?: 'city' | 'suburb' | 'province';
  address: string;
  notes: string;
  ordersCount: number;
  totalSpent: number;
  loyaltyPoints: number;
  lifetimePoints: number;
  totalVisitSeconds?: number;
  visitCount?: number;
  lastVisitAt?: string | null;
  wishlistCount?: number;
  lastOrderDate?: string | null;
}

export interface CustomerAccount {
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

export interface CustomerVisitRecord {
  id: number;
  startedAt: string;
  lastActiveAt: string;
  durationSeconds: number;
  pagesViewed: number;
  lastPath: string;
}

export interface CustomerPreferences {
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

export interface CustomerRecommendationItem {
  product: Product;
  reason: string;
  score: number;
  matchPercent?: number;
  avgRating?: number;
  ratingCount?: number;
  signals?: RecommendationSignal[];
  isWishlisted?: boolean;
  userFeedback?: 'like' | null;
}

export interface CustomerRecentViewItem {
  product: Product;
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

export interface CatalogPreferenceOptions {
  categories: string[];
  sizes: string[];
  colors: string[];
}

export interface EmailCampaignProduct {
  id: number;
  code: string;
  name: string;
  category: string;
  price: number;
  originalPrice: number;
  discountPercent: number;
  image: string;
  reason: string;
}

export interface CustomerEmailCampaign {
  id: number;
  customerId?: number;
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  messageIntro: string;
  products: EmailCampaignProduct[];
  deliveryStatus: string;
  sentBy?: string;
  createdAt: string;
}

export interface CustomerLoyaltySummary {
  loyaltyPoints: number;
  lifetimePoints: number;
  pointsPerCurrency: number;
  redeemRate: number;
  monetaryValue: number;
  currency: string;
  logs: LoyaltyLog[];
}

export interface LoyaltyLog {
  id: number;
  customerId: number;
  delta: number;
  reason: string;
  referenceId?: string | null;
  createdAt: string;
}

export interface Coupon {
  id: number;
  code: string;
  discountType: DiscountKind;
  discountValue: number;
  minOrder: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  active: boolean;
  createdAt?: string;
}

export interface ValidatedCoupon {
  code: string;
  discountType: DiscountKind;
  discountValue: number;
  discountAmount: number;
  minOrder: number;
}

export interface DeliveryDriver {
  id: number;
  name: string;
  phone: string;
  vehicleType: DriverVehicleType;
  plateNumber: string;
  status: DriverStatus;
  deliveriesCount: number;
  createdAt?: string;
}

export interface SafeUser {
  id: number;
  fullName: string;
  username: string;
  role: UserRole;
  permissions: PermissionKey[];
  isActive: boolean;
  createdAt?: string;
}

export interface SwitchableUser {
  id: number;
  fullName: string;
  username: string;
  role: UserRole;
}

export interface AppSettings {
  storeName: string;
  currency: string;
  lowStockThreshold: number;
  receiptFooter: string;
  deliveryFeeCity: number;
  deliveryFeeSuburb: number;
  deliveryFeeProvince: number;
  freeDeliveryMinOrder: number;
  loyaltyPointsPerCurrency: number;
  loyaltyRedeemRate: number;
}

export type SupportMode = 'auto' | 'human';

export type SupportStatus = 'open' | 'closed';

export type SupportSenderType = 'customer' | 'bot' | 'agent' | 'system';

export interface SupportMessage {
  id: number;
  conversationId: string;
  senderType: SupportSenderType;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface SupportConversation {
  id: string;
  customerName: string;
  customerPhone: string;
  mode: SupportMode;
  status: SupportStatus;
  assignedAgent: string;
  unreadAdmin: number;
  unreadCustomer: number;
  lastMessage: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface DashboardAnalytics {
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  totalOrders: number;
  returnedOrders: number;
  itemsSold: number;
  lowStockCount: number;
  netBalance: number;
  totalIn: number;
  totalOut: number;
  pendingOnlineOrders: number;
  todayRevenue?: number;
  yesterdayRevenue?: number;
  todayOrders?: number;
  thisWeekRevenue?: number;
  lastWeekRevenue?: number;
  thisWeekOrders?: number;
  categorySales: { category: string; revenue: number; units: number }[];
  dailySeries: { date: string; income: number; expense: number }[];
  dailySales: {
    date: string;
    label: string;
    fullLabel: string;
    revenue: number;
    profit: number;
    orders: number;
    units: number;
  }[];
  weeklySales: { label: string; period: string; revenue: number; profit: number; orders: number; units: number }[];
  monthlySales: { label: string; period: string; revenue: number; profit: number; orders: number; units: number }[];
  topProducts: { id: number; name: string; code: string; soldCount: number; revenue: number }[];
}

export type InventoryDemandSignal = 'تزويد عاجل' | 'طلب مرتفع' | 'فرصة ترويج' | 'متوازن';

export interface DemandProductMetric {
  id: number;
  code: string;
  name: string;
  category: string;
  subType: string;
  size: string;
  color: string;
  image: string;
  price: number;
  stock: number;
  soldCount: number;
  viewsCount: number;
  cartInterestCount: number;
  searchHitsCount: number;
  signal: InventoryDemandSignal;
  suggestedRestock: number;
}

export interface TopSearchTermMetric {
  query: string;
  normalizedQuery: string;
  searchCount: number;
  avgResults: number;
  zeroResultCount: number;
  lastSearchedDate: string;
  availability: 'متوفر' | 'مخزون محدود' | 'غير متوفر (فرصة توريد)';
}

export interface CategoryInterestMetric {
  category: string;
  views: number;
  totalStock: number;
  lowStockItems: number;
}

export interface DemandAnalyticsReport {
  periodDays: number;
  summary: {
    totalViews: number;
    totalSearches: number;
    zeroResultSearches: number;
    highDemandLowStockCount: number;
  };
  mostViewedProducts: DemandProductMetric[];
  topSearchTerms: TopSearchTermMetric[];
  categoryInterest: CategoryInterestMetric[];
  restockRecommendations: DemandProductMetric[];
}

export const CATEGORY_SUBTYPES: Record<ProductCategory, string[]> = {
  'نسائي': ['فساتين', 'بنطلون', 'كنزات وبلوزات', 'عبايات', 'أطقم وتنانير'],
  'رجالي': ['قمصان', 'بنطلون', 'كنزات وتيشيرت', 'جاكيت وبليزر', 'أطقم'],
  'أطفال': ['أطقم أطفال', 'فساتين بناتي', 'بنطلون', 'كنزات'],
  'أحذية': ['أحذية نسائية', 'أحذية رجالية', 'أحذية أطفال', 'أحذية رياضية'],
  'إكسسوارات': ['حقائب', 'ساعات', 'أوشحة ونظارات'],
};

export const AVAILABLE_SIZES = [
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  '43',
  'Free Size',
];

export function isProductBestSeller(p: Product): boolean {
  return p.badge === 'الأكثر مبيعاً' || (p.soldCount || 0) >= 15;
}

export function getEffectivePrice(p: Pick<Product, 'price' | 'badge' | 'discountPercent'>): number {
  if (p.badge === 'عرض' && p.discountPercent > 0) {
    return Number((p.price * (1 - p.discountPercent / 100)).toFixed(2));
  }
  return Number(p.price);
}

export function getVariantPricing(
  product: Pick<Product, 'price' | 'badge' | 'discountPercent'>,
  variant?: Pick<ProductVariant, 'priceDelta' | 'discountPercent'> | null
): { regularPrice: number; effectivePrice: number; discountPercent: number } {
  const delta = Number(variant?.priceDelta ?? 0);
  const regularPrice = Number(Math.max(0, product.price + delta).toFixed(2));
  const variantDiscount = Number(variant?.discountPercent ?? 0);
  const effectiveDiscount =
    variantDiscount > 0
      ? Math.min(99, variantDiscount)
      : product.badge === 'عرض' && product.discountPercent > 0
      ? Math.min(99, product.discountPercent)
      : 0;
  const effectivePrice =
    effectiveDiscount > 0
      ? Number((regularPrice * (1 - effectiveDiscount / 100)).toFixed(2))
      : regularPrice;
  return { regularPrice, effectivePrice, discountPercent: effectiveDiscount };
}

export function getProductPriceRange(product: Product): {
  minPrice: number;
  maxPrice: number;
  hasRange: boolean;
  maxDiscount: number;
} {
  const variants = product.variants && product.variants.length > 0 ? product.variants : null;
  if (!variants) {
    const p = getVariantPricing(product, null);
    return {
      minPrice: p.effectivePrice,
      maxPrice: p.effectivePrice,
      hasRange: false,
      maxDiscount: p.discountPercent,
    };
  }
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let maxDiscount = 0;
  for (const v of variants) {
    const vp = getVariantPricing(product, v);
    if (vp.effectivePrice < minPrice) minPrice = vp.effectivePrice;
    if (vp.effectivePrice > maxPrice) maxPrice = vp.effectivePrice;
    if (vp.discountPercent > maxDiscount) maxDiscount = vp.discountPercent;
  }
  if (!Number.isFinite(minPrice)) {
    const p = getVariantPricing(product, null);
    return { minPrice: p.effectivePrice, maxPrice: p.effectivePrice, hasRange: false, maxDiscount: p.discountPercent };
  }
  return {
    minPrice,
    maxPrice,
    hasRange: Math.abs(maxPrice - minPrice) >= 0.01,
    maxDiscount,
  };
}

export function getCartKey(productId: number, variantId?: number | null): string {
  return `${productId}:${variantId ?? 'base'}`;
}

export function suggestSizeGroupKey(category: ProductCategory, subType = ''): string {
  const st = subType.trim();
  if (category === 'أحذية') {
    if (st.includes('أطفال')) return 'shoes_kids';
    if (st.includes('رجالي')) return 'shoes_men';
    return 'shoes_women';
  }
  if (st.includes('بنطلون') || st.includes('جينز')) return 'pants_jeans';
  if (category === 'أطفال') return 'clothing_kids';
  if (category === 'إكسسوارات') return 'accessories';
  return 'clothing_adult';
}

export function getLoyaltyTier(lifetimePoints: number): { label: string; tone: string } {
  if (lifetimePoints >= 500) return { label: 'ذهبي', tone: 'text-amber-700' };
  if (lifetimePoints >= 150) return { label: 'فضي', tone: 'text-slate-600' };
  return { label: 'برونزي', tone: 'text-orange-700' };
}

export function formatVisitDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  if (safe < 60) return `${safe} ثانية`;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours === 0) return `${mins} دقيقة`;
  return mins > 0 ? `${hours} ساعة و ${mins} دقيقة` : `${hours} ساعة`;
}

export type AdSlotKey = 'hero_slider' | 'home_top_spotlight' | 'home_mid_duo' | 'home_bottom_banner';
export type AdTargetType = 'product' | 'section' | 'custom_url' | 'none';
export type AdThemeTone = 'dark' | 'light' | 'brand';

export interface StorefrontAd {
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

export interface StorefrontAdInput {
  slot: AdSlotKey;
  title: string;
  subtitle: string;
  kicker: string;
  ctaLabel: string;
  image: string;
  targetType: AdTargetType;
  targetProductId: number | null;
  targetUrl: string;
  promoCode: string;
  themeTone: AdThemeTone;
  active: boolean;
  sortOrder: number;
  startsAt: string;
  endsAt: string;
}

export interface AdSlotDefinition {
  key: AdSlotKey;
  label: string;
  shortLabel: string;
  locationNote: string;
  recommendedSize: string;
  maxVisible: number;
  supportsMultiple: boolean;
}

export const AD_SLOT_DEFINITIONS: AdSlotDefinition[] = [
  {
    key: 'hero_slider',
    label: 'سلايدر منطقة الهيدر (الواجهة الرئيسية)',
    shortLabel: 'سلايدر الهيدر',
    locationNote: 'يظهر أعلى الصفحة الرئيسية في القسم الافتتاحي مع تنقل تلقائي بين الشرائح. عند إيقاف جميع الشرائح يعود الهيدر الافتراضي تلقائياً.',
    recommendedSize: '16:9 عريض (مثال: 1600×900)',
    maxVisible: 6,
    supportsMultiple: true,
  },
  {
    key: 'home_top_spotlight',
    label: 'المنطقة الإعلانية 1 — بانر مميز أعلى التشكيلة',
    shortLabel: 'المنطقة 1 (أعلى التشكيلة)',
    locationNote: 'تظهر مباشرة أسفل الهيرو وقبل شريط التصنيفات. تختفي تلقائياً بالكامل عند عدم وجود إعلان مفعّل.',
    recommendedSize: '16:9 أفقي (مثال: 1400×700)',
    maxVisible: 1,
    supportsMultiple: false,
  },
  {
    key: 'home_mid_duo',
    label: 'المنطقة الإعلانية 2 — عروض وسط المنتجات',
    shortLabel: 'المنطقة 2 (وسط الشبكة)',
    locationNote: 'تظهر داخل شبكة المنتجات بعد أول 4 منتجات (بطاقة عريضة لإعلان واحد أو بطاقتين متجاورتين لإعلانين). تختفي تلقائياً إذا كانت فارغة.',
    recommendedSize: '16:9 أو 3:2 (مثال: 1200×700)',
    maxVisible: 2,
    supportsMultiple: true,
  },
  {
    key: 'home_bottom_banner',
    label: 'المنطقة الإعلانية 3 — بانر ختامي أسفل المنتجات',
    shortLabel: 'المنطقة 3 (أسفل التشكيلة)',
    locationNote: 'تظهر أسفل شبكة المنتجات وقبل قسم وعود المتجر. مثالية لإبراز كود خصم أو إطلاق مجموعة جديدة، وتختفي تلقائياً إن لم تُفعّل.',
    recommendedSize: '16:9 عريض (مثال: 1400×640)',
    maxVisible: 1,
    supportsMultiple: false,
  },
];

