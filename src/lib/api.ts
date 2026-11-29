import type {
  AdminNotification,
  AppSettings,
  AttributeColor,
  AttributeSizeGroup,
  CatalogPreferenceOptions,
  Coupon,
  Customer,
  CustomerAccount,
  CustomerBrowsingSummary,
  CustomerEmailCampaign,
  CustomerLoyaltySummary,
  CustomerPreferences,
  CustomerRecommendationItem,
  CustomerVisitRecord,
  DashboardAnalytics,
  DeliveryDriver,
  DemandAnalyticsReport,
  DiscountKind,
  DriverStatus,
  DriverVehicleType,
  Invoice,
  InvoiceReturnRecord,
  LoyaltyLog,
  OnlineOrder,
  OrderStatus,
  PermissionKey,
  Product,
  ProductReviewsSummary,
  ProductVariantInput,
  SafeUser,
  SeoGlobalConfig,
  SeoPageConfig,
  SeoRobotsDirective,
  StorefrontAd,
  StorefrontAdInput,
  SupportConversation,
  SupportMessage,
  SupportMode,
  SupportStatus,
  SwitchableUser,
  TrackedOrderDetails,
  Transaction,
  TransactionType,
  UserRole,
  ValidatedCoupon,
} from '../types';

// Keep auth tokens strictly in memory (never localStorage/sessionStorage)
let authToken: string | null = null;
let customerToken: string | null = null;

export interface ApiError extends Error {
  status?: number;
  code?: string;
  isNetworkError?: boolean;
  isDbUnreachable?: boolean;
}

type NetworkEventReporter = (event: {
  ok: boolean;
  reason?: 'offline' | 'db_unreachable';
}) => void;

let networkReporter: NetworkEventReporter | null = null;

export function setNetworkReporter(reporter: NetworkEventReporter | null): void {
  networkReporter = reporter;
}

export function isConnectionFailure(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ApiError;
  return Boolean(e.isNetworkError || e.isDbUnreachable);
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setCustomerToken(token: string | null): void {
  customerToken = token;
}

export function getCustomerToken(): string | null {
  return customerToken;
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  authMode: 'admin' | 'customer' | 'public' = 'admin'
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authMode === 'admin' && authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  } else if (authMode === 'customer' && customerToken) {
    headers.set('X-Customer-Token', customerToken);
  } else if (authMode === 'public' && customerToken) {
    headers.set('X-Customer-Token', customerToken);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    networkReporter?.({ ok: false, reason: isBrowserOffline ? 'offline' : 'db_unreachable' });
    const err = new Error(
      isBrowserOffline
        ? 'أنت غير متصل بالشبكة حالياً (وضع الأوفلاين)'
        : 'تعذر الوصول إلى الخادم أو قاعدة البيانات المحلية'
    ) as ApiError;
    err.isNetworkError = true;
    err.isDbUnreachable = !isBrowserOffline;
    throw err;
  }

  const contentType = res.headers.get('content-type') || '';

  if (!res.ok) {
    let message = 'حدث خطأ أثناء الاتصال بالخادم';
    let code: string | undefined;
    if (contentType.includes('application/json')) {
      try {
        const body = (await res.json()) as { error?: string; code?: string };
        if (body.error) message = body.error;
        if (body.code) code = body.code;
      } catch {
        // ignore parse error
      }
    }
    const isDbError = res.status === 502 || res.status === 503 || res.status === 504 || code === 'DB_UNREACHABLE';
    if (isDbError) {
      networkReporter?.({ ok: false, reason: 'db_unreachable' });
      if (!message || message === 'حدث خطأ أثناء الاتصال بالخادم') {
        message = 'تعذر الوصول إلى قاعدة البيانات المحلية حالياً';
      }
    }
    const err = new Error(message) as ApiError;
    err.status = res.status;
    err.code = code;
    err.isDbUnreachable = isDbError;
    throw err;
  }

  networkReporter?.({ ok: true });

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return undefined as T;
}

export const api = {
  // Health & SQLite database reachability check
  checkHealth: async (timeoutMs = 4500): Promise<{ ok: boolean; database: string; checkedAt?: string }> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch('/api/health', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) {
        return { ok: false, database: 'unreachable' };
      }
      const data = (await res.json()) as { ok?: boolean; database?: string; checkedAt?: string };
      return {
        ok: Boolean(data.ok && data.database === 'connected'),
        database: data.database || 'unreachable',
        checkedAt: data.checkedAt,
      };
    } catch {
      return { ok: false, database: 'unreachable' };
    } finally {
      window.clearTimeout(timer);
    }
  },

  // Storefront (public)
  getStoreProducts: () => request<{ products: Product[] }>('/api/store/products'),
  getStoreAttributes: () =>
    request<{ sizeGroups: AttributeSizeGroup[]; colors: AttributeColor[] }>('/api/store/attributes'),
  getStoreSettings: () => request<{ settings: AppSettings }>('/api/store/settings'),
  getStoreSeo: () => request<{ global: SeoGlobalConfig; pages: SeoPageConfig[] }>('/api/store/seo'),
  getStoreAds: () => request<{ ads: StorefrontAd[] }>('/api/store/ads'),
  validateStoreCoupon: (code: string, subtotal: number) =>
    request<{ coupon: ValidatedCoupon }>('/api/store/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code, subtotal }),
    }),
  createOnlineOrder: (payload: {
    customerName: string;
    phone: string;
    address: string;
    deliveryZone: 'city' | 'suburb' | 'province';
    couponCode?: string;
    notes?: string;
    items: { productId: number; variantId?: number | null; qty: number }[];
  }) =>
    request<{ order: OnlineOrder }>(
      '/api/store/orders',
      { method: 'POST', body: JSON.stringify(payload) },
      'public'
    ),
  trackOrder: (orderId: string, phone = '') => {
    const q = new URLSearchParams({ orderId: orderId.trim() });
    if (phone.trim()) q.set('phone', phone.trim());
    return request<{ order: TrackedOrderDetails }>(`/api/store/orders/track?${q.toString()}`, {}, 'public');
  },
  trackProductView: (productId: number, source: 'quick_view' | 'cart' | 'wishlist' = 'quick_view') => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (customerToken) headers['X-Customer-Token'] = customerToken;
    return fetch('/api/store/track/view', {
      method: 'POST',
      headers,
      body: JSON.stringify({ productId, source }),
    }).catch(() => undefined);
  },
  trackProductSearch: (query: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (customerToken) headers['X-Customer-Token'] = customerToken;
    return fetch('/api/store/track/search', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
    }).catch(() => undefined);
  },

  // Customer Account Portal (Storefront Customers)
  customerRegister: (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    city?: string;
    deliveryZone?: 'city' | 'suburb' | 'province';
    address?: string;
    emailOptIn?: boolean;
    guestWishlist?: number[];
  }) =>
    request<{ token: string; visitKey: string; customer: CustomerAccount; wishlistIds: number[] }>(
      '/api/customer/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      'public'
    ),
  customerLogin: (payload: { email: string; password: string; guestWishlist?: number[] }) =>
    request<{ token: string; visitKey: string; customer: CustomerAccount; wishlistIds: number[] }>(
      '/api/customer/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
      'public'
    ),
  customerLogout: () =>
    request<{ ok: boolean }>('/api/customer/auth/logout', { method: 'POST' }, 'customer'),
  customerMe: () =>
    request<{ customer: CustomerAccount; wishlistIds: number[] }>('/api/customer/me', {}, 'customer'),
  customerUpdateProfile: (payload: {
    name: string;
    phone: string;
    city: string;
    deliveryZone: 'city' | 'suburb' | 'province';
    address: string;
    shippingNotes: string;
    emailOptIn: boolean;
  }) =>
    request<{ customer: CustomerAccount }>(
      '/api/customer/profile',
      { method: 'PUT', body: JSON.stringify(payload) },
      'customer'
    ),
  customerHeartbeat: (payload: {
    visitKey: string;
    deltaSeconds: number;
    path: string;
    pageChanged?: boolean;
  }) =>
    request<{ ok: boolean; totalVisitSeconds: number; visitCount: number; lastVisitAt: string | null }>(
      '/api/customer/visits/heartbeat',
      { method: 'POST', body: JSON.stringify(payload) },
      'customer'
    ),
  customerGetVisits: () =>
    request<{
      totalVisitSeconds: number;
      visitCount: number;
      lastVisitAt: string | null;
      visits: CustomerVisitRecord[];
    }>('/api/customer/visits', {}, 'customer'),
  customerGetWishlist: () =>
    request<{ products: Product[]; wishlistIds: number[] }>('/api/customer/wishlist', {}, 'customer'),
  customerAddWishlist: (productId: number) =>
    request<{ wishlistIds: number[] }>(
      `/api/customer/wishlist/${productId}`,
      { method: 'POST' },
      'customer'
    ),
  customerRemoveWishlist: (productId: number) =>
    request<{ wishlistIds: number[] }>(
      `/api/customer/wishlist/${productId}`,
      { method: 'DELETE' },
      'customer'
    ),
  customerClearWishlist: () =>
    request<{ wishlistIds: number[] }>('/api/customer/wishlist', { method: 'DELETE' }, 'customer'),
  customerGetOrders: () =>
    request<{ onlineOrders: OnlineOrder[]; storeInvoices: Invoice[] }>(
      '/api/customer/orders',
      {},
      'customer'
    ),
  customerTrackOrder: (orderId: string) =>
    request<{ order: TrackedOrderDetails }>(
      `/api/customer/orders/${encodeURIComponent(orderId.trim())}/track`,
      {},
      'customer'
    ),
  customerGetLoyalty: () =>
    request<CustomerLoyaltySummary>('/api/customer/loyalty', {}, 'customer'),
  customerGetRecommendations: (params?: { limit?: number; category?: string }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.category && params.category !== 'الكل') q.set('category', params.category);
    const qs = q.toString();
    return request<{
      recommendations: CustomerRecommendationItem[];
      topCategories: string[];
      preferences: CustomerPreferences;
      browsingSummary: CustomerBrowsingSummary;
      catalogOptions: CatalogPreferenceOptions;
      emailOptIn: boolean;
      emails: CustomerEmailCampaign[];
    }>(qs ? `/api/customer/recommendations?${qs}` : '/api/customer/recommendations', {}, 'customer');
  },
  customerGetPreferences: () =>
    request<{ preferences: CustomerPreferences; catalogOptions: CatalogPreferenceOptions }>(
      '/api/customer/preferences',
      {},
      'customer'
    ),
  customerUpdatePreferences: (payload: Omit<CustomerPreferences, 'updatedAt'>) =>
    request<{
      preferences: CustomerPreferences;
      recommendations: CustomerRecommendationItem[];
      topCategories: string[];
      browsingSummary: CustomerBrowsingSummary;
    }>(
      '/api/customer/preferences',
      { method: 'PUT', body: JSON.stringify(payload) },
      'customer'
    ),
  customerRecommendationFeedback: (productId: number, feedback: 'like' | 'dismiss' | 'clear') =>
    request<{
      ok: boolean;
      recommendations: CustomerRecommendationItem[];
      topCategories: string[];
      browsingSummary: CustomerBrowsingSummary;
    }>(
      '/api/customer/recommendations/feedback',
      { method: 'POST', body: JSON.stringify({ productId, feedback }) },
      'customer'
    ),
  customerClearBrowsingHistory: (payload: {
    clearViews?: boolean;
    clearSearches?: boolean;
    resetDismissed?: boolean;
  }) =>
    request<{
      ok: boolean;
      recommendations: CustomerRecommendationItem[];
      topCategories: string[];
      browsingSummary: CustomerBrowsingSummary;
    }>(
      '/api/customer/browsing-history',
      { method: 'DELETE', body: JSON.stringify(payload) },
      'customer'
    ),
  getProductReviews: (productId: number) =>
    request<ProductReviewsSummary>(`/api/store/products/${productId}/reviews`, {}, 'public'),
  submitProductReview: (productId: number, payload: { rating: number; comment?: string }) =>
    request<ProductReviewsSummary>(
      `/api/customer/products/${productId}/reviews`,
      { method: 'POST', body: JSON.stringify(payload) },
      'customer'
    ),
  deleteProductReview: (productId: number) =>
    request<ProductReviewsSummary>(
      `/api/customer/products/${productId}/reviews`,
      { method: 'DELETE' },
      'customer'
    ),

  // Auth
  getAuthStatus: () => request<{ needsSetup: boolean; envPasscodeConfigured: boolean }>('/api/auth/status'),
  setupAdmin: (payload: { fullName: string; username: string; password: string }) =>
    request<{ token: string; user: SafeUser }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
    request<{ token: string; user: SafeUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  switchUser: (payload: { userId: number; password: string }) =>
    request<{ token: string; user: SafeUser }>('/api/auth/switch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSwitchableUsers: () => request<{ users: SwitchableUser[] }>('/api/auth/switchable-users'),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getMe: () => request<{ user: SafeUser }>('/api/auth/me'),

  // Admin Attributes (Size Groups & Color Palette)
  getAdminAttributes: () =>
    request<{ sizeGroups: AttributeSizeGroup[]; colors: AttributeColor[] }>('/api/admin/attributes'),
  createSizeGroup: (payload: { name: string; category: string; sizes: string[] }) =>
    request<{ sizeGroups: AttributeSizeGroup[] }>('/api/admin/attributes/size-groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSizeGroup: (id: number, payload: { name: string; category: string; sizes: string[] }) =>
    request<{ sizeGroups: AttributeSizeGroup[] }>(`/api/admin/attributes/size-groups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSizeGroup: (id: number) =>
    request<{ sizeGroups: AttributeSizeGroup[] }>(`/api/admin/attributes/size-groups/${id}`, {
      method: 'DELETE',
    }),
  createAttributeColor: (payload: { name: string; hex: string }) =>
    request<{ colors: AttributeColor[] }>('/api/admin/attributes/colors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAttributeColor: (id: number, payload: { name: string; hex: string }) =>
    request<{ colors: AttributeColor[] }>(`/api/admin/attributes/colors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAttributeColor: (id: number) =>
    request<{ colors: AttributeColor[] }>(`/api/admin/attributes/colors/${id}`, {
      method: 'DELETE',
    }),

  // Admin Products
  getAdminProducts: () => request<{ products: Product[] }>('/api/admin/products'),
  createProduct: (
    payload: Omit<Product, 'id' | 'soldCount' | 'createdAt' | 'variants'> & {
      syncAccounting: boolean;
      sizeGroupKey?: string;
      variants?: ProductVariantInput[];
    }
  ) => request<{ product: Product }>('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateProduct: (
    id: number,
    payload: Omit<Product, 'id' | 'soldCount' | 'createdAt' | 'variants'> & {
      syncAccounting: boolean;
      sizeGroupKey?: string;
      variants?: ProductVariantInput[];
    }
  ) => request<{ product: Product }>(`/api/admin/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteProduct: (id: number) => request<{ ok: boolean }>(`/api/admin/products/${id}`, { method: 'DELETE' }),
  uploadProductImage: async (file: File): Promise<{ url: string }> => {
    const fileBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
      reader.readAsDataURL(file);
    });
    return request<{ url: string }>('/api/admin/upload-image', {
      method: 'POST',
      body: JSON.stringify({ fileBase64 }),
    });
  },

  // POS & Invoices
  posCheckout: (payload: {
    customer?: string;
    customerPhone?: string;
    paymentMethod: 'نقدي (كاش)' | 'بطاقة بنكية' | 'تحويل بنكي';
    discount: number;
    couponCode?: string;
    redeemPoints?: number;
    items: { productId: number; variantId?: number | null; qty: number }[];
  }) => request<{ invoice: Invoice }>('/api/admin/pos/checkout', { method: 'POST', body: JSON.stringify(payload) }),
  getInvoices: (date?: string) =>
    request<{ invoices: Invoice[] }>(date ? `/api/admin/invoices?date=${encodeURIComponent(date)}` : '/api/admin/invoices'),
  returnInvoice: (
    id: string,
    payload?: { items?: { itemId: number; qty: number }[]; reason?: string }
  ) =>
    request<{ ok: boolean; invoice: Invoice; returnRecord: InvoiceReturnRecord }>(
      `/api/admin/invoices/${encodeURIComponent(id)}/return`,
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }
    ),
  deleteInvoice: (id: string) =>
    request<{ ok: boolean; id: string }>(`/api/admin/invoices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Delivery Orders, Drivers & Pricing
  getOrders: () => request<{ orders: OnlineOrder[] }>('/api/admin/orders'),
  updateOrder: (
    id: string,
    payload: {
      driver?: string;
      driverId?: number | null;
      deliveryFee?: number;
      status?: OrderStatus;
      currentLocation?: string;
      estimatedDelivery?: string;
      trackingNote?: string;
    }
  ) =>
    request<{ order: OnlineOrder }>(`/api/admin/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getDrivers: () => request<{ drivers: DeliveryDriver[] }>('/api/admin/drivers'),
  createDriver: (payload: {
    name: string;
    phone: string;
    vehicleType: DriverVehicleType;
    plateNumber: string;
    status: DriverStatus;
  }) => request<{ driver: DeliveryDriver }>('/api/admin/drivers', { method: 'POST', body: JSON.stringify(payload) }),
  updateDriver: (
    id: number,
    payload: {
      name: string;
      phone: string;
      vehicleType: DriverVehicleType;
      plateNumber: string;
      status: DriverStatus;
    }
  ) => request<{ driver: DeliveryDriver }>(`/api/admin/drivers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDriver: (id: number) => request<{ ok: boolean }>(`/api/admin/drivers/${id}`, { method: 'DELETE' }),
  updateDeliverySettings: (payload: {
    deliveryFeeCity: number;
    deliveryFeeSuburb: number;
    deliveryFeeProvince: number;
    freeDeliveryMinOrder: number;
  }) =>
    request<{ settings: AppSettings }>('/api/admin/delivery/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Discount Coupons
  getCoupons: () => request<{ coupons: Coupon[] }>('/api/admin/coupons'),
  validateAdminCoupon: (code: string, subtotal: number) =>
    request<{ coupon: ValidatedCoupon }>('/api/admin/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code, subtotal }),
    }),
  createCoupon: (payload: {
    code: string;
    discountType: DiscountKind;
    discountValue: number;
    minOrder: number;
    maxUses: number;
    expiresAt: string;
    active: boolean;
  }) => request<{ coupon: Coupon }>('/api/admin/coupons', { method: 'POST', body: JSON.stringify(payload) }),
  updateCoupon: (
    id: number,
    payload: {
      code: string;
      discountType: DiscountKind;
      discountValue: number;
      minOrder: number;
      maxUses: number;
      expiresAt: string;
      active: boolean;
    }
  ) => request<{ coupon: Coupon }>(`/api/admin/coupons/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCoupon: (id: number) => request<{ ok: boolean }>(`/api/admin/coupons/${id}`, { method: 'DELETE' }),

  // Accounting
  getTransactions: () => request<{ transactions: Transaction[] }>('/api/admin/transactions'),
  createTransaction: (payload: { type: TransactionType; category: string; desc: string; amount: number }) =>
    request<{ transaction: Transaction }>('/api/admin/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Customers CRM & Loyalty Points
  getCustomers: () => request<{ customers: Customer[] }>('/api/admin/customers'),
  createCustomer: (payload: { name: string; phone: string; address: string; notes: string }) =>
    request<{ customer: Customer }>('/api/admin/customers', { method: 'POST', body: JSON.stringify(payload) }),
  updateCustomer: (id: number, payload: { name: string; phone: string; address: string; notes: string }) =>
    request<{ ok: boolean }>(`/api/admin/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCustomer: (id: number) => request<{ ok: boolean }>(`/api/admin/customers/${id}`, { method: 'DELETE' }),
  getCustomerLoyaltyLogs: (customerId: number) =>
    request<{ logs: LoyaltyLog[] }>(`/api/admin/customers/${customerId}/loyalty-logs`),
  adjustCustomerPoints: (customerId: number, payload: { delta: number; reason: string }) =>
    request<{ loyaltyPoints: number; lifetimePoints: number }>(`/api/admin/customers/${customerId}/points`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLoyaltySettings: (payload: { loyaltyPointsPerCurrency: number; loyaltyRedeemRate: number }) =>
    request<{ settings: AppSettings }>('/api/admin/loyalty/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getAdminCustomerRecommendations: (customerId: number) =>
    request<{
      customer: { id: number; name: string; email: string; loyaltyPoints: number; emailOptIn: boolean };
      topCategories: string[];
      recommendations: CustomerRecommendationItem[];
    }>(`/api/admin/customers/${customerId}/recommendations`),
  getAdminEmailCampaigns: () =>
    request<{ campaigns: CustomerEmailCampaign[] }>('/api/admin/customers/email-campaigns'),
  sendAdminEmailCampaign: (payload: {
    customerId?: number;
    sendToAll?: boolean;
    subject: string;
    messageIntro?: string;
  }) =>
    request<{ ok: boolean; sentCount: number }>('/api/admin/customers/email-campaigns/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Analytics
  getAnalytics: () => request<{ analytics: DashboardAnalytics }>('/api/admin/analytics'),
  getDemandAnalytics: (days: number = 30) =>
    request<{ report: DemandAnalyticsReport }>(`/api/admin/analytics/demand?days=${encodeURIComponent(String(days))}`),

  // Users & Granular Permissions
  getUsers: () => request<{ users: SafeUser[] }>('/api/admin/users'),
  createUser: (payload: {
    fullName: string;
    username: string;
    password: string;
    role: UserRole;
    permissions?: PermissionKey[];
    isActive?: boolean;
  }) => request<{ user: SafeUser }>('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (
    id: number,
    payload: {
      fullName: string;
      username: string;
      password?: string;
      role: UserRole;
      permissions?: PermissionKey[];
      isActive?: boolean;
    }
  ) => request<{ user: SafeUser }>(`/api/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteUser: (id: number) => request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' }),

  // Settings & SQLite DB Export/Import
  getAdminSettings: () =>
    request<{
      settings: AppSettings;
      dbStats: {
        fileName: string;
        sizeBytes: number;
        counts: { products: number; invoices: number; orders: number; transactions: number; customers: number };
      } | null;
    }>('/api/admin/settings'),
  updateSettings: (payload: AppSettings) =>
    request<{ settings: AppSettings }>('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) }),

  // SEO Management
  getAdminSeo: () => request<{ global: SeoGlobalConfig; pages: SeoPageConfig[] }>('/api/admin/seo'),
  updateSeoGlobal: (payload: SeoGlobalConfig) =>
    request<{ global: SeoGlobalConfig }>('/api/admin/seo/global', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateSeoPage: (
    slug: string,
    payload: {
      title: string;
      description: string;
      keywords: string;
      ogImage: string;
      robots: SeoRobotsDirective;
      canonicalUrl: string;
    }
  ) =>
    request<{ page: SeoPageConfig; pages: SeoPageConfig[] }>(`/api/admin/seo/pages/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Storefront Fixed Advertising Zones & Hero Slider
  getAdminAds: () => request<{ ads: StorefrontAd[] }>('/api/admin/ads'),
  createAdminAd: (payload: StorefrontAdInput) =>
    request<{ ad: StorefrontAd; ads: StorefrontAd[] }>('/api/admin/ads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminAd: (id: number, payload: StorefrontAdInput) =>
    request<{ ad: StorefrontAd; ads: StorefrontAd[] }>(`/api/admin/ads/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleAdminAd: (id: number, active: boolean) =>
    request<{ ads: StorefrontAd[] }>(`/api/admin/ads/${id}/toggle`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  deleteAdminAd: (id: number) =>
    request<{ ok: boolean; ads: StorefrontAd[] }>(`/api/admin/ads/${id}`, {
      method: 'DELETE',
    }),

  exportDatabase: async (): Promise<Blob> => {
    const headers = new Headers();
    if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
    const res = await fetch('/api/admin/database/export', { headers });
    if (!res.ok) {
      throw new Error('تعذر تحميل نسخة قاعدة بيانات SQLite');
    }
    return res.blob();
  },

  importDatabase: (fileBase64: string) =>
    request<{
      ok: boolean;
      imported: { products: number; transactions: number; customers: number };
    }>('/api/admin/database/import', {
      method: 'POST',
      body: JSON.stringify({ fileBase64 }),
    }),

  // Customer Support Chat (Storefront)
  createSupportConversation: (payload: {
    customerName?: string;
    customerPhone?: string;
    initialMessage?: string;
  }) =>
    request<{
      conversation: SupportConversation;
      sessionToken: string;
      messages: SupportMessage[];
    }>('/api/support/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSupportHistory: (sessions: { id: string; token: string }[]) =>
    request<{ conversations: SupportConversation[] }>('/api/support/conversations/history', {
      method: 'POST',
      body: JSON.stringify({ sessions }),
    }),
  getCustomerSupportConversation: (id: string, sessionToken: string) =>
    request<{ conversation: SupportConversation; messages: SupportMessage[] }>(
      `/api/support/conversations/${encodeURIComponent(id)}`,
      {
        headers: { 'X-Support-Token': sessionToken },
      }
    ),
  sendCustomerSupportMessage: (id: string, sessionToken: string, body: string) =>
    request<{ conversation: SupportConversation; messages: SupportMessage[] }>(
      `/api/support/conversations/${encodeURIComponent(id)}/messages`,
      {
        method: 'POST',
        headers: { 'X-Support-Token': sessionToken },
        body: JSON.stringify({ body }),
      }
    ),
  switchCustomerSupportMode: (id: string, sessionToken: string, mode: SupportMode) =>
    request<{ conversation: SupportConversation; systemMessage: SupportMessage | null }>(
      `/api/support/conversations/${encodeURIComponent(id)}/mode`,
      {
        method: 'PATCH',
        headers: { 'X-Support-Token': sessionToken },
        body: JSON.stringify({ mode }),
      }
    ),

  // Admin Support Desk
  getAdminSupportConversations: () =>
    request<{ conversations: SupportConversation[] }>('/api/admin/support/conversations'),
  getAdminSupportConversation: (id: string) =>
    request<{ conversation: SupportConversation; messages: SupportMessage[] }>(
      `/api/admin/support/conversations/${encodeURIComponent(id)}`
    ),
  sendAdminSupportMessage: (id: string, body: string) =>
    request<{ conversation: SupportConversation; messages: SupportMessage[] }>(
      `/api/admin/support/conversations/${encodeURIComponent(id)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ body }),
      }
    ),
  updateAdminSupportConversation: (
    id: string,
    payload: { mode?: SupportMode; status?: SupportStatus }
  ) =>
    request<{ conversation: SupportConversation; messages: SupportMessage[] }>(
      `/api/admin/support/conversations/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Admin Real-Time Notifications
  getAdminNotifications: () =>
    request<{ notifications: AdminNotification[] }>('/api/admin/notifications'),
  markAdminNotificationRead: (id: number) =>
    request<{ notification: AdminNotification }>(`/api/admin/notifications/${id}/read`, {
      method: 'PATCH',
    }),
  markAllAdminNotificationsRead: () =>
    request<{ ok: boolean }>('/api/admin/notifications/read-all', {
      method: 'POST',
    }),
  deleteAdminNotification: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/notifications/${id}`, {
      method: 'DELETE',
    }),
};

export function buildSupportWsUrl(params: Record<string, string>): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams(params).toString();
  return `${protocol}//${window.location.host}/ws/support?${query}`;
}

export function buildAdminWsUrl(token: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams({ token }).toString();
  return `${protocol}//${window.location.host}/ws/admin?${query}`;
}

// Export array of records as UTF-8 BOM CSV (Excel-compatible with Arabic)
export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
