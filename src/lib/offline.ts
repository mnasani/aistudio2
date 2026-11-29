import type {
  AppSettings,
  Coupon,
  Customer,
  DashboardAnalytics,
  DeliveryDriver,
  Invoice,
  OnlineOrder,
  Product,
  Transaction,
} from '../types';

const STOREFRONT_CACHE_KEY = 'modana_offline_storefront_v1';
const ADMIN_CACHE_KEY = 'modana_offline_admin_v1';
const QUEUE_STORAGE_KEY = 'modana_offline_queue_v1';

export interface StorefrontCacheSnapshot {
  products: Product[];
  settings: AppSettings;
  cachedAt: string;
}

export interface AdminCacheSnapshot {
  products: Product[];
  invoices: Invoice[];
  orders: OnlineOrder[];
  drivers: DeliveryDriver[];
  coupons: Coupon[];
  transactions: Transaction[];
  customers: Customer[];
  settings: AppSettings;
  analytics: DashboardAnalytics | null;
  cachedAt: string;
}

export interface QueuedPosCheckoutPayload {
  customer?: string;
  customerPhone?: string;
  paymentMethod: 'نقدي (كاش)' | 'بطاقة بنكية' | 'تحويل بنكي';
  discount: number;
  couponCode?: string;
  redeemPoints?: number;
  items: { productId: number; variantId?: number | null; qty: number }[];
}

export interface QueuedOnlineOrderPayload {
  customerName: string;
  phone: string;
  address: string;
  deliveryZone: 'city' | 'suburb' | 'province';
  couponCode?: string;
  notes?: string;
  items: { productId: number; variantId?: number | null; qty: number }[];
}

export type OfflineQueuedOperation =
  | {
      id: string;
      kind: 'pos_checkout';
      createdAt: string;
      summary: string;
      total: number;
      currency: string;
      payload: QueuedPosCheckoutPayload;
      lastError?: string;
    }
  | {
      id: string;
      kind: 'online_order';
      createdAt: string;
      summary: string;
      total: number;
      currency: string;
      payload: QueuedOnlineOrderPayload;
      lastError?: string;
    };

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode restrictions gracefully
  }
}

export function saveStorefrontCache(products: Product[], settings: AppSettings): void {
  const snapshot: StorefrontCacheSnapshot = {
    products,
    settings,
    cachedAt: new Date().toISOString(),
  };
  safeWriteJson(STOREFRONT_CACHE_KEY, snapshot);
}

export function loadStorefrontCache(): StorefrontCacheSnapshot | null {
  return safeReadJson<StorefrontCacheSnapshot>(STOREFRONT_CACHE_KEY);
}

export function saveAdminCache(data: Omit<AdminCacheSnapshot, 'cachedAt'>): void {
  const snapshot: AdminCacheSnapshot = {
    ...data,
    cachedAt: new Date().toISOString(),
  };
  safeWriteJson(ADMIN_CACHE_KEY, snapshot);
}

export function loadAdminCache(): AdminCacheSnapshot | null {
  return safeReadJson<AdminCacheSnapshot>(ADMIN_CACHE_KEY);
}

export function loadOfflineQueue(): OfflineQueuedOperation[] {
  const list = safeReadJson<OfflineQueuedOperation[]>(QUEUE_STORAGE_KEY);
  return Array.isArray(list) ? list : [];
}

export function saveOfflineQueue(queue: OfflineQueuedOperation[]): void {
  safeWriteJson(QUEUE_STORAGE_KEY, queue);
}

export function formatTimeArabic(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}
