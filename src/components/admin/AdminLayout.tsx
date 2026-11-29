import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  Calculator,
  Globe,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Package,
  Receipt,
  Repeat,
  Scale,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Ticket,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { api, buildAdminWsUrl, getAuthToken, isConnectionFailure } from '../../lib/api';
import { loadAdminCache, saveAdminCache } from '../../lib/offline';
import {
  isNotificationSoundEnabled,
  playAdminAlertSound,
  setNotificationSoundEnabled,
} from '../../lib/notificationSound';
import { useAuth } from '../../context/AuthContext';
import { useNetwork } from '../../context/NetworkContext';
import { useToast } from '../../context/ToastContext';
import type {
  AdminNotification,
  AppSettings,
  Coupon,
  Customer,
  DashboardAnalytics,
  DeliveryDriver,
  Invoice,
  OnlineOrder,
  Product,
  SafeUser,
  SupportConversation,
  SwitchableUser,
  Transaction,
} from '../../types';
import { ReceiptModal } from '../common/ReceiptModal';
import { BrandLogo } from '../common/BrandLogo';
import { NetworkStatusIndicator } from '../common/NetworkStatusIndicator';
import { OfflineBanner } from '../common/OfflineBanner';
import { POSTab } from './POSTab';
import { DeliveryTab } from './DeliveryTab';
import { CouponsTab } from './CouponsTab';
import { AccountingTab } from './AccountingTab';
import { InventoryTab, type InventoryStockFilter } from './InventoryTab';
import { InvoicesTab } from './InvoicesTab';
import { CustomersTab } from './CustomersTab';
import { DashboardTab } from './DashboardTab';
import { PermissionsTab } from './PermissionsTab';
import { AdsTab } from './AdsTab';
import { SeoTab } from './SeoTab';
import { SettingsTab } from './SettingsTab';
import { SupportTab } from './SupportTab';
import {
  NotificationsPanel,
  computeOrderAttentionIssues,
  getLowStockAlertKey,
} from './NotificationsPanel';

type AdminTab =
  | 'dashboard'
  | 'pos'
  | 'delivery'
  | 'coupons'
  | 'ads'
  | 'accounting'
  | 'inventory'
  | 'invoices'
  | 'customers'
  | 'support'
  | 'permissions'
  | 'seo'
  | 'settings';

const ALL_ADMIN_TABS: AdminTab[] = [
  'dashboard',
  'pos',
  'delivery',
  'coupons',
  'ads',
  'accounting',
  'inventory',
  'invoices',
  'customers',
  'support',
  'permissions',
  'seo',
  'settings',
];

interface AdminLayoutProps {
  onOpenStorefront: () => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  storeName: 'مودانا',
  currency: '$',
  lowStockThreshold: 4,
  receiptFooter: 'الاستبدال والاسترجاع خلال 7 أيام من تاريخ الشراء مع إحضار الفاتورة.',
  deliveryFeeCity: 3,
  deliveryFeeSuburb: 5,
  deliveryFeeProvince: 8,
  freeDeliveryMinOrder: 120,
  loyaltyPointsPerCurrency: 1,
  loyaltyRedeemRate: 0.05,
};

export function AdminLayout({ onOpenStorefront }: AdminLayoutProps) {
  const { user, switchUser, logout, hasPermission, hasAnyPermission } = useAuth();
  const { isDbReachable, pendingQueue, syncVersion, syncNow } = useNetwork();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { tab: routeTab } = useParams<{ tab?: string }>();

  // Granular permission flags for current user
  const isAdmin = user?.role === 'مدير النظام';
  const canViewFinancial = hasPermission('reports.financial');
  const canViewDemand = hasAnyPermission(['reports.demand', 'reports.financial']);
  const canDashboard = canViewFinancial || canViewDemand;
  const canPosSell = hasPermission('pos.sell');
  const canPosDiscount = hasPermission('pos.discount');
  const canViewInvoices = hasPermission('invoices.view');
  const canReturnInvoices = hasPermission('invoices.return');
  const canDeleteInvoices = hasPermission('invoices.delete');
  const canViewInventory = hasAnyPermission(['inventory.view', 'inventory.manage']);
  const canManageInventory = hasPermission('inventory.manage');
  const canDeleteInventory = hasPermission('inventory.delete');
  const canReadCatalog = hasAnyPermission([
    'inventory.view',
    'inventory.manage',
    'pos.sell',
    'orders.view',
    'reports.demand',
    'reports.financial',
  ]);
  const canViewOrders = hasAnyPermission(['orders.view', 'orders.manage']);
  const canManageOrders = hasPermission('orders.manage');
  const canManageCoupons = hasPermission('coupons.manage');
  const canViewCoupons = hasAnyPermission(['coupons.manage', 'pos.sell']);
  const canViewCustomers = hasAnyPermission(['customers.view', 'customers.manage']);
  const canReadCustomers = hasAnyPermission(['customers.view', 'customers.manage', 'pos.sell']);
  const canManageCustomers = hasPermission('customers.manage');
  const canSupport = hasPermission('support.manage');
  const canViewAccounting = hasPermission('accounting.view');
  const canManageAccounting = hasPermission('accounting.manage');
  const canManageUsers = hasPermission('users.manage');
  const canManageSettings = hasPermission('settings.manage');
  const canViewAds = hasAnyPermission(['settings.manage', 'inventory.manage', 'inventory.view']);
  const canManageAds = hasAnyPermission(['settings.manage', 'inventory.manage']);

  const initialTab: AdminTab =
    routeTab && (ALL_ADMIN_TABS as string[]).includes(routeTab) ? (routeTab as AdminTab) : 'dashboard';
  const [activeTab, setActiveTabState] = useState<AdminTab>(initialTab);

  const setActiveTab = useCallback(
    (next: AdminTab) => {
      setActiveTabState(next);
      navigate(`/admin/${next}`, { replace: true });
    },
    [navigate]
  );

  useEffect(() => {
    if (routeTab && (ALL_ADMIN_TABS as string[]).includes(routeTab) && routeTab !== activeTab) {
      setActiveTabState(routeTab as AdminTab);
    }
  }, [routeTab, activeTab]);
  const [inventoryStockFilter, setInventoryStockFilter] = useState<InventoryStockFilter>('all');
  const [stockFilterNonce, setStockFilterNonce] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [acknowledgedKeys, setAcknowledgedKeys] = useState<Set<string>>(() => new Set());
  const [dismissedBannerSig, setDismissedBannerSig] = useState<string | null>(null);
  const [dismissedOrderBannerSig, setDismissedOrderBannerSig] = useState<string | null>(null);
  const [adminNotifications, setAdminNotifications] = useState<AdminNotification[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isNotificationSoundEnabled());
  const [bellPulse, setBellPulse] = useState(false);
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [switchModalOpen, setSwitchModalOpen] = useState(false);
  const [selectedSwitchId, setSelectedSwitchId] = useState<number | null>(null);
  const [switchPass, setSwitchPass] = useState('');
  const [switching, setSwitching] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [drivers, setDrivers] = useState<DeliveryDriver[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [supportConversations, setSupportConversations] = useState<SupportConversation[]>([]);
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [switchableUsers, setSwitchableUsers] = useState<SwitchableUser[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<Invoice | null>(null);
  const [usingCachedData, setUsingCachedData] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const prevStockMapRef = useRef<Map<number, number> | null>(null);
  const bellPulseTimerRef = useRef<number | null>(null);

  const loadAllData = useCallback(async () => {
    try {
      const [
        prodRes,
        invRes,
        ordRes,
        drvRes,
        cpnRes,
        trxRes,
        custRes,
        usrRes,
        switchRes,
        setRes,
        anaRes,
        supRes,
        notifRes,
      ] = await Promise.all([
        canReadCatalog ? api.getAdminProducts() : Promise.resolve({ products: [] as Product[] }),
        canViewInvoices ? api.getInvoices() : Promise.resolve({ invoices: [] as Invoice[] }),
        canViewOrders ? api.getOrders() : Promise.resolve({ orders: [] as OnlineOrder[] }),
        canViewOrders ? api.getDrivers() : Promise.resolve({ drivers: [] as DeliveryDriver[] }),
        canViewCoupons ? api.getCoupons() : Promise.resolve({ coupons: [] as Coupon[] }),
        canViewAccounting ? api.getTransactions() : Promise.resolve({ transactions: [] as Transaction[] }),
        canReadCustomers ? api.getCustomers() : Promise.resolve({ customers: [] as Customer[] }),
        canManageUsers ? api.getUsers() : Promise.resolve({ users: [] as SafeUser[] }),
        api.getSwitchableUsers(),
        api.getAdminSettings(),
        canViewFinancial ? api.getAnalytics() : Promise.resolve({ analytics: null as DashboardAnalytics | null }),
        canSupport
          ? api.getAdminSupportConversations()
          : Promise.resolve({ conversations: [] as SupportConversation[] }),
        canViewOrders || canViewInventory
          ? api.getAdminNotifications().catch(() => ({ notifications: [] as AdminNotification[] }))
          : Promise.resolve({ notifications: [] as AdminNotification[] }),
      ]);

      const nextProducts = prodRes.products;
      const nextThreshold = setRes.settings.lowStockThreshold;

      // Detect real-time stock drops below threshold after initial load
      if (canViewInventory && prevStockMapRef.current) {
        const newlyLow: Product[] = [];
        for (const p of nextProducts) {
          const prevQty = prevStockMapRef.current.get(p.id);
          if (prevQty === undefined) continue;
          const droppedIntoLow = prevQty >= nextThreshold && p.stock < nextThreshold;
          const droppedToZero = prevQty > 0 && p.stock === 0;
          if (droppedIntoLow || droppedToZero) {
            newlyLow.push(p);
          }
        }
        if (newlyLow.length === 1) {
          const item = newlyLow[0];
          showToast(
            item.stock === 0
              ? `تنبيه مخزون: نفدت الكمية من "${item.name}" (${item.code}) بالكامل!`
              : `تنبيه مخزون: انخفض "${item.name}" إلى ${item.stock} قطعة (الحد ${nextThreshold})`,
            'warning'
          );
        } else if (newlyLow.length > 1) {
          showToast(
            `تنبيه مخزون: انخفض مخزون ${newlyLow.length} منتجات عن الحد المعتمد (${nextThreshold} قطع)`,
            'warning'
          );
        }
      }

      const nextMap = new Map<number, number>();
      for (const p of nextProducts) {
        nextMap.set(p.id, p.stock);
      }
      prevStockMapRef.current = nextMap;

      setProducts(nextProducts);
      setInvoices(invRes.invoices);
      setOrders(ordRes.orders);
      setDrivers(drvRes.drivers);
      setCoupons(cpnRes.coupons);
      setTransactions(trxRes.transactions);
      setCustomers(custRes.customers);
      setSupportConversations(supRes.conversations);
      setAdminNotifications(notifRes.notifications);
      setUsers(usrRes.users);
      setSwitchableUsers(switchRes.users);
      setSettings(setRes.settings);
      setAnalytics(anaRes.analytics);
      setUsingCachedData(false);
      setCachedAt(new Date().toISOString());

      saveAdminCache({
        products: nextProducts,
        invoices: invRes.invoices,
        orders: ordRes.orders,
        drivers: drvRes.drivers,
        coupons: cpnRes.coupons,
        transactions: trxRes.transactions,
        customers: custRes.customers,
        settings: setRes.settings,
        analytics: anaRes.analytics,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        await logout();
        showToast('انتهت الجلسة، يرجى تسجيل الدخول مجدداً', 'error');
        return;
      }

      if (isConnectionFailure(err)) {
        const cached = loadAdminCache();
        if (cached) {
          setProducts(canReadCatalog ? cached.products : []);
          setInvoices(canViewInvoices ? cached.invoices : []);
          setOrders(canViewOrders ? cached.orders : []);
          setDrivers(canViewOrders ? cached.drivers : []);
          setCoupons(canViewCoupons ? cached.coupons : []);
          setTransactions(canViewAccounting ? cached.transactions : []);
          setCustomers(canReadCustomers ? cached.customers : []);
          setSettings(cached.settings);
          setAnalytics(canViewFinancial ? cached.analytics : null);
          setUsingCachedData(true);
          setCachedAt(cached.cachedAt);
          showToast('تعذر الوصول لقاعدة البيانات — تم تحميل آخر نسخة محفوظة للعمل أوفلاين', 'warning');
          return;
        }
      }

      showToast('تعذر مزامنة البيانات مع قاعدة البيانات', 'error');
    }
  }, [
    canReadCatalog,
    canViewInvoices,
    canViewOrders,
    canViewCoupons,
    canViewAccounting,
    canReadCustomers,
    canManageUsers,
    canViewFinancial,
    canSupport,
    canViewInventory,
    logout,
    showToast,
  ]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Real-time WebSocket connection for instant incoming order & order-attention notifications
  useEffect(() => {
    const token = getAuthToken();
    if (!user || !token || (!canViewOrders && !canViewInventory)) return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let hasConnectedOnce = false;

    const triggerBellPulse = () => {
      setBellPulse(true);
      if (bellPulseTimerRef.current) {
        window.clearTimeout(bellPulseTimerRef.current);
      }
      bellPulseTimerRef.current = window.setTimeout(() => {
        setBellPulse(false);
      }, 3000);
    };

    const upsertOrder = (incoming: OnlineOrder) => {
      setOrders((prev) => {
        const exists = prev.some((o) => o.id === incoming.id);
        if (exists) {
          return prev.map((o) => (o.id === incoming.id ? incoming : o));
        }
        return [incoming, ...prev];
      });
    };

    const connect = () => {
      if (disposed) return;
      const currentToken = getAuthToken();
      if (!currentToken) return;

      try {
        ws = new WebSocket(buildAdminWsUrl(currentToken));
      } catch {
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        if (hasConnectedOnce) {
          // Re-sync authoritative state after a disconnect/reconnect
          void api
            .getAdminNotifications()
            .then((res) => {
              if (!disposed) setAdminNotifications(res.notifications);
            })
            .catch(() => {});
          if (canViewOrders) {
            void api
              .getOrders()
              .then((res) => {
                if (!disposed) setOrders(res.orders);
              })
              .catch(() => {});
          }
        }
        hasConnectedOnce = true;
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            notification?: AdminNotification;
            order?: OnlineOrder;
            action?: 'read' | 'read_all' | 'delete';
            id?: number;
          };

          if (payload.type === 'admin:notification' && payload.notification) {
            const incoming = payload.notification;
            setAdminNotifications((prev) => {
              if (prev.some((n) => n.id === incoming.id)) return prev;
              return [incoming, ...prev].slice(0, 80);
            });

            if (payload.order && canViewOrders) {
              upsertOrder(payload.order);
            }

            setDismissedOrderBannerSig(null);
            triggerBellPulse();
            playAdminAlertSound(incoming.type === 'new_order' ? 'new_order' : 'attention');

            const toastVariant =
              incoming.severity === 'critical'
                ? 'error'
                : incoming.severity === 'warning'
                ? 'warning'
                : 'info';
            showToast(`${incoming.title} — ${incoming.message}`, toastVariant);
            return;
          }

          if ((payload.type === 'order:created' || payload.type === 'order:updated') && payload.order && canViewOrders) {
            upsertOrder(payload.order);
            return;
          }

          if (payload.type === 'admin:notifications_sync') {
            if (payload.action === 'read_all') {
              setAdminNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
            } else if (payload.action === 'read' && typeof payload.id === 'number') {
              setAdminNotifications((prev) =>
                prev.map((n) => (n.id === payload.id ? { ...n, isRead: true } : n))
              );
            } else if (payload.action === 'delete' && typeof payload.id === 'number') {
              setAdminNotifications((prev) => prev.filter((n) => n.id !== payload.id));
            }
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        const delay = Math.min(10_000, 1500 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (bellPulseTimerRef.current) window.clearTimeout(bellPulseTimerRef.current);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [user, canViewOrders, canViewInventory, showToast]);

  // Reload live data whenever offline operations sync or connectivity recovers
  useEffect(() => {
    if (syncVersion > 0) {
      loadAllData();
    }
  }, [syncVersion, loadAllData]);

  // If the admin logs in while queued POS sales exist and DB is reachable, sync them automatically
  useEffect(() => {
    const hasQueuedPos = pendingQueue.some((op) => op.kind === 'pos_checkout');
    if (user && canPosSell && isDbReachable && hasQueuedPos) {
      void syncNow(true);
    }
  }, [user, canPosSell, isDbReachable, pendingQueue, syncNow]);

  useEffect(() => {
    if (!notifOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [notifOpen]);

  const pendingOrders = useMemo(
    () => (canViewOrders ? orders.filter((o) => o.status === 'قيد الانتظار') : []),
    [orders, canViewOrders]
  );

  const orderAttentionIssues = useMemo(
    () => (canViewOrders ? computeOrderAttentionIssues(orders) : []),
    [orders, canViewOrders]
  );

  const lowStockList = useMemo(
    () => (canViewInventory ? products.filter((p) => p.stock < settings.lowStockThreshold) : []),
    [products, settings.lowStockThreshold, canViewInventory]
  );
  const outOfStockCount = useMemo(
    () => lowStockList.filter((p) => p.stock === 0).length,
    [lowStockList]
  );

  const unreadOrderNotifications = useMemo(
    () => adminNotifications.filter((n) => !n.isRead),
    [adminNotifications]
  );

  const allAlertKeys = useMemo(
    () => [
      ...lowStockList.map(getLowStockAlertKey),
      ...orderAttentionIssues.map((issue) => issue.key),
    ],
    [lowStockList, orderAttentionIssues]
  );

  const unreadAlertsCount = useMemo(() => {
    const localUnread = allAlertKeys.filter((k) => !acknowledgedKeys.has(k)).length;
    return localUnread + unreadOrderNotifications.length;
  }, [allAlertKeys, acknowledgedKeys, unreadOrderNotifications.length]);

  const hasUrgentOrderAlert = useMemo(
    () =>
      orderAttentionIssues.some((i) => i.severity === 'critical' || i.severity === 'warning') ||
      unreadOrderNotifications.some(
        (n) => n.type === 'new_order' || n.severity === 'critical' || n.severity === 'warning'
      ),
    [orderAttentionIssues, unreadOrderNotifications]
  );

  const orderBannerSig = useMemo(() => {
    const notifIds = unreadOrderNotifications
      .slice(0, 5)
      .map((n) => n.id)
      .join(',');
    const issueKeys = orderAttentionIssues.map((i) => i.key).join(',');
    return `${notifIds}|${issueKeys}`;
  }, [unreadOrderNotifications, orderAttentionIssues]);

  const showOrderAlertBanner =
    canViewOrders &&
    (unreadOrderNotifications.length > 0 || orderAttentionIssues.length > 0) &&
    dismissedOrderBannerSig !== orderBannerSig;

  const latestUnreadNotification = unreadOrderNotifications[0] ?? null;
  const criticalOrderIssue =
    orderAttentionIssues.find((i) => i.severity === 'critical') ?? orderAttentionIssues[0] ?? null;

  const bannerSig = useMemo(
    () =>
      `${settings.lowStockThreshold}|${lowStockList
        .map((p) => `${p.id}:${p.stock}`)
        .sort()
        .join(',')}`,
    [lowStockList, settings.lowStockThreshold]
  );

  const showLowStockBanner = canViewInventory && lowStockList.length > 0 && dismissedBannerSig !== bannerSig;

  function openInventoryWithFilter(filter: InventoryStockFilter) {
    if (!canViewInventory) return;
    setInventoryStockFilter(filter);
    setStockFilterNonce((n) => n + 1);
    setActiveTab('inventory');
    setNotifOpen(false);
    setMobileMenuOpen(false);
  }

  const openOrderFromAlert = useCallback(
    (orderId?: string) => {
      if (!canViewOrders) return;
      setActiveTab('delivery');
      if (orderId) {
        setFocusOrderId(orderId);
      }
      setNotifOpen(false);
      setMobileMenuOpen(false);
    },
    [canViewOrders, setActiveTab]
  );

  function handleMarkAllRead() {
    setAcknowledgedKeys(new Set(allAlertKeys));
    if (unreadOrderNotifications.length > 0) {
      setAdminNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      void api.markAllAdminNotificationsRead().catch(() => {});
    }
  }

  function handleAcknowledgeKey(key: string) {
    setAcknowledgedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  function handleMarkNotificationRead(id: number) {
    setAdminNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    void api.markAdminNotificationRead(id).catch(() => {});
  }

  function handleDeleteNotification(id: number) {
    setAdminNotifications((prev) => prev.filter((n) => n.id !== id));
    void api.deleteAdminNotification(id).catch(() => {});
  }

  function handleToggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      playAdminAlertSound('new_order');
      showToast('تم تفعيل صوت التنبيهات الفورية', 'success');
    } else {
      showToast('تم كتم صوت التنبيهات', 'info');
    }
  }

  const unreadSupportCount = useMemo(
    () => (canSupport ? supportConversations.reduce((sum, c) => sum + (c.unreadAdmin || 0), 0) : 0),
    [supportConversations, canSupport]
  );

  const navItems = useMemo(() => {
    const items: { id: AdminTab; label: string; icon: typeof BarChart3; count?: number; allowed: boolean }[] = [
      { id: 'dashboard', label: 'لوحة التقارير والرسوم', icon: BarChart3, allowed: canDashboard },
      { id: 'pos', label: 'نقطة البيع (الكاشير)', icon: Calculator, allowed: canPosSell },
      {
        id: 'delivery',
        label: 'طلبات الموقع والتوصيل',
        icon: Truck,
        count: Math.max(pendingOrders.length, orderAttentionIssues.length),
        allowed: canViewOrders,
      },
      { id: 'coupons', label: 'كوبونات الخصم', icon: Ticket, allowed: canManageCoupons },
      { id: 'ads', label: 'الإعلانات والبانرات', icon: Megaphone, allowed: canViewAds },
      {
        id: 'inventory',
        label: 'المنتجات والمخزون',
        icon: Package,
        count: lowStockList.length,
        allowed: canViewInventory,
      },
      { id: 'invoices', label: 'سجل الفواتير والمرتجعات', icon: Receipt, allowed: canViewInvoices },
      { id: 'customers', label: 'دليل العملاء والولاء', icon: Users, allowed: canViewCustomers },
      {
        id: 'support',
        label: 'الدعم والمحادثات',
        icon: MessageCircle,
        count: unreadSupportCount,
        allowed: canSupport,
      },
      { id: 'accounting', label: 'الإدارة المحاسبية', icon: Scale, allowed: canViewAccounting },
      { id: 'permissions', label: 'الصلاحيات والموظفون', icon: ShieldCheck, allowed: canManageUsers },
      { id: 'seo', label: 'تحسين محركات البحث (SEO)', icon: Globe, allowed: canManageSettings },
      { id: 'settings', label: 'إعدادات المتجر', icon: Settings, allowed: canManageSettings },
    ];
    return items.filter((item) => item.allowed);
  }, [
    canDashboard,
    canPosSell,
    canViewOrders,
    pendingOrders.length,
    orderAttentionIssues.length,
    canManageCoupons,
    canViewAds,
    canViewInventory,
    lowStockList.length,
    canViewInvoices,
    canViewCustomers,
    canSupport,
    unreadSupportCount,
    canViewAccounting,
    canManageUsers,
    canManageSettings,
  ]);

  // Automatically navigate to the first permitted tab whenever permissions or active account change
  useEffect(() => {
    if (navItems.length === 0) return;
    if (!navItems.some((item) => item.id === activeTab)) {
      setActiveTab(navItems[0].id);
    }
  }, [navItems, activeTab, setActiveTab]);

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || 'لوحة التحكم';

  async function handleConfirmSwitch() {
    if (!selectedSwitchId || !switchPass) return;
    setSwitching(true);
    try {
      const nextUser = await switchUser(selectedSwitchId, switchPass);
      setSwitchModalOpen(false);
      setSelectedSwitchId(null);
      setSwitchPass('');
      prevStockMapRef.current = null;
      showToast(`تم التبديل إلى حساب: ${nextUser.fullName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'كلمة المرور غير صحيحة', 'error');
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F8F9FA] text-slate-900">
      {/* Sidebar */}
      <aside className="bg-[#13111C] text-white w-full md:w-64 shrink-0 flex flex-col justify-between z-20">
        <div>
          <div className="p-5 flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo size="md" alt={`شعار ${settings.storeName}`} />
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold tracking-tight leading-none truncate">{settings.storeName}</h1>
                <span className="text-[11px] text-slate-400 mt-1 block truncate">نظام إدارة المبيعات</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden text-slate-300 hover:text-white p-1"
              aria-label="القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          <nav className={`${mobileMenuOpen ? 'flex' : 'hidden'} md:flex flex-col p-3 space-y-1`}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                    active ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </div>
                  {item.count ? (
                    <span className="font-mono text-[11px] font-extrabold text-amber-300 tabular-nums">{item.count}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={`${mobileMenuOpen ? 'block' : 'hidden'} md:block p-3 border-t border-slate-800 space-y-2`}>
          <button
            type="button"
            onClick={onOpenStorefront}
            className="w-full py-2.5 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-slate-200 font-bold text-xs transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Store className="w-4 h-4 text-brand-400" />
            <span>معاينة متجر الزبائن</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSwitchModalOpen(true)}
              className="py-2 px-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 font-bold text-[11px] transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>تبديل</span>
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="py-2 px-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold text-[11px] transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main className="flex-1 flex flex-col min-w-0 md:h-screen md:overflow-hidden">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">{activeTitle}</h2>
            <p className="text-xs text-slate-500">
              {new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {canViewFinancial && analytics && (
              <div className="hidden lg:block text-xs text-slate-600 tabular-nums border-l border-slate-200 pl-4">
                رصيد الخزينة:{' '}
                <strong className="font-mono text-emerald-700">
                  {analytics.netBalance.toFixed(2)} {settings.currency}
                </strong>
              </div>
            )}

            {/* Network & Database Status Indicator */}
            <NetworkStatusIndicator onRefreshData={loadAllData} />

            {/* Notifications (shown when user can view inventory or orders) */}
            {(canViewInventory || canViewOrders) && (
              <div ref={notifContainerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label="التنبيهات الفورية"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center relative transition-all ${
                    bellPulse
                      ? 'border-brand-400 bg-brand-600 text-white ring-4 ring-brand-500/25 scale-105'
                      : hasUrgentOrderAlert
                      ? 'border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
                      : unreadAlertsCount > 0
                      ? 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/70'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  {bellPulse || hasUrgentOrderAlert ? (
                    <BellRing className={`w-4 h-4 ${bellPulse ? 'animate-bounce' : ''}`} />
                  ) : (
                    <Bell className="w-4 h-4" />
                  )}
                  {unreadAlertsCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[19px] h-[19px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums shadow-sm">
                      {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <NotificationsPanel
                    lowStockProducts={lowStockList}
                    attentionIssues={orderAttentionIssues}
                    notifications={adminNotifications}
                    settings={settings}
                    isAdmin={canManageSettings}
                    canInventory={canViewInventory}
                    canManageInventory={canManageInventory}
                    canOrders={canViewOrders}
                    acknowledgedKeys={acknowledgedKeys}
                    soundEnabled={soundEnabled}
                    onToggleSound={handleToggleSound}
                    onMarkAllRead={handleMarkAllRead}
                    onAcknowledgeKey={handleAcknowledgeKey}
                    onMarkNotificationRead={handleMarkNotificationRead}
                    onDeleteNotification={handleDeleteNotification}
                    onOpenInventoryLowStock={() => openInventoryWithFilter('low')}
                    onOpenOrder={(orderId) => openOrderFromAlert(orderId)}
                    onRefresh={loadAllData}
                    onClose={() => setNotifOpen(false)}
                  />
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSwitchModalOpen(true)}
              className="text-right px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <p className="text-xs font-bold text-slate-900 leading-none">{user?.fullName}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">{user?.role}</p>
            </button>
          </div>
        </header>

        {/* Offline / Database Unreachable Alert Strip */}
        <OfflineBanner
          usingCachedData={usingCachedData}
          cachedAt={cachedAt}
          onRetry={loadAllData}
        />

        {/* Real-Time New Order & Order-Attention Alert Strip */}
        {showOrderAlertBanner && (
          <div
            role="status"
            className={`px-4 md:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 ${
              latestUnreadNotification?.severity === 'critical' ||
              criticalOrderIssue?.severity === 'critical'
                ? 'bg-rose-50 border-rose-200 text-rose-950'
                : latestUnreadNotification?.type === 'new_order'
                ? 'bg-brand-50 border-brand-200 text-brand-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {latestUnreadNotification?.type === 'new_order' ? (
                <ShoppingBag className="w-4 h-4 shrink-0 text-brand-600" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    latestUnreadNotification?.severity === 'critical' ||
                    criticalOrderIssue?.severity === 'critical'
                      ? 'text-rose-600'
                      : 'text-amber-600'
                  }`}
                />
              )}
              <p className="font-semibold truncate">
                {latestUnreadNotification ? (
                  <>
                    <strong className="font-extrabold">{latestUnreadNotification.title}:</strong>{' '}
                    <span>{latestUnreadNotification.message}</span>
                    {unreadOrderNotifications.length > 1 && (
                      <span className="font-bold text-brand-700">
                        {' '}
                        (+{unreadOrderNotifications.length - 1} إشعارات أخرى)
                      </span>
                    )}
                  </>
                ) : criticalOrderIssue ? (
                  <>
                    <strong className="font-extrabold">
                      {orderAttentionIssues.length}{' '}
                      {orderAttentionIssues.length === 1
                        ? 'طلب يتطلب الانتباه'
                        : 'طلبات تتطلب الانتباه'}
                      :
                    </strong>{' '}
                    <span className="font-mono font-bold">#{criticalOrderIssue.order.id}</span> (
                    {criticalOrderIssue.order.customerName}) — {criticalOrderIssue.reason}
                  </>
                ) : null}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                className="px-3 py-1 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-slate-800 text-[11px] font-bold whitespace-nowrap transition-colors"
              >
                مركز الإشعارات
              </button>
              <button
                type="button"
                onClick={() => {
                  if (latestUnreadNotification) {
                    handleMarkNotificationRead(latestUnreadNotification.id);
                    openOrderFromAlert(latestUnreadNotification.orderId || undefined);
                  } else if (criticalOrderIssue) {
                    handleAcknowledgeKey(criticalOrderIssue.key);
                    openOrderFromAlert(criticalOrderIssue.order.id);
                  } else {
                    openOrderFromAlert();
                  }
                }}
                className={`px-3 py-1 rounded-lg text-white text-[11px] font-bold whitespace-nowrap transition-colors ${
                  latestUnreadNotification?.severity === 'critical' ||
                  criticalOrderIssue?.severity === 'critical'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : latestUnreadNotification?.type === 'new_order'
                    ? 'bg-brand-600 hover:bg-brand-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                مراجعة الطلب الآن
              </button>
              <button
                type="button"
                onClick={() => setDismissedOrderBannerSig(orderBannerSig)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-black/5 transition-colors"
                aria-label="إخفاء شريط تنبيه الطلبات مؤقتاً"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Low-Stock Alert Strip */}
        {showLowStockBanner && (
          <div
            role="status"
            className={`px-4 md:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 ${
              outOfStockCount > 0
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${outOfStockCount > 0 ? 'text-rose-600' : 'text-amber-600'}`}
              />
              <p className="font-semibold tabular-nums">
                تنبيه انخفاض المخزون:{' '}
                <strong className="font-extrabold">
                  {lowStockList.length} {lowStockList.length === 1 ? 'منتج' : 'منتجات'}
                </strong>{' '}
                أقل من الحد ({settings.lowStockThreshold} قطع)
                {outOfStockCount > 0 && (
                  <span className="text-rose-700 font-bold"> · منها {outOfStockCount} نفد بالكامل</span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                className="px-3 py-1 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-slate-800 text-[11px] font-bold whitespace-nowrap transition-colors"
              >
                عرض التنبيهات
              </button>
              <button
                type="button"
                onClick={() => openInventoryWithFilter('low')}
                className={`px-3 py-1 rounded-lg text-white text-[11px] font-bold whitespace-nowrap transition-colors ${
                  outOfStockCount > 0
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                فتح المخزون المنخفض
              </button>
              <button
                type="button"
                onClick={() => setDismissedBannerSig(bannerSig)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-black/5 transition-colors"
                aria-label="إخفاء شريط التنبيه مؤقتاً"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div
          className={`flex-1 min-h-0 p-4 md:p-6 md:overflow-y-auto ${
            activeTab === 'pos' ? 'lg:overflow-hidden' : ''
          }`}
        >
          {activeTab === 'dashboard' && canDashboard && (
            <DashboardTab
              analytics={analytics}
              products={products}
              settings={settings}
              canViewFinancial={canViewFinancial}
              canViewDemand={canViewDemand}
              onViewLowStock={canViewInventory ? () => openInventoryWithFilter('low') : undefined}
            />
          )}
          {activeTab === 'pos' && canPosSell && (
            <POSTab
              products={products}
              customers={customers}
              settings={settings}
              canApplyDiscount={canPosDiscount}
              onSaleComplete={(inv) => {
                setActiveReceipt(inv);
                loadAllData();
              }}
              onOfflineSale={(offlineInv, soldItems) => {
                setProducts((prev) =>
                  prev.map((p) => {
                    const sold = soldItems.find((s) => s.productId === p.id);
                    return sold ? { ...p, stock: Math.max(0, p.stock - sold.qty) } : p;
                  })
                );
                setInvoices((prev) => [offlineInv, ...prev]);
                setActiveReceipt(offlineInv);
              }}
            />
          )}
          {activeTab === 'delivery' && canViewOrders && (
            <DeliveryTab
              orders={orders}
              drivers={drivers}
              settings={settings}
              canManage={canManageOrders}
              isAdmin={canManageOrders}
              focusOrderId={focusOrderId}
              onClearFocusOrder={() => setFocusOrderId(null)}
              onRefresh={loadAllData}
            />
          )}
          {activeTab === 'coupons' && canManageCoupons && (
            <CouponsTab
              coupons={coupons}
              settings={settings}
              canManage={canManageCoupons}
              isAdmin={canManageCoupons}
              onRefresh={loadAllData}
            />
          )}
          {activeTab === 'ads' && canViewAds && (
            <AdsTab products={products} settings={settings} canManage={canManageAds} />
          )}
          {activeTab === 'inventory' && canViewInventory && (
            <InventoryTab
              products={products}
              settings={settings}
              canManage={canManageInventory}
              canDelete={canDeleteInventory}
              initialStockFilter={inventoryStockFilter}
              stockFilterNonce={stockFilterNonce}
              onRefresh={loadAllData}
            />
          )}
          {activeTab === 'invoices' && canViewInvoices && (
            <InvoicesTab
              invoices={invoices}
              settings={settings}
              canRefund={canReturnInvoices}
              canDelete={canDeleteInvoices}
              onViewReceipt={setActiveReceipt}
              onRefresh={loadAllData}
            />
          )}
          {activeTab === 'customers' && canViewCustomers && (
            <CustomersTab
              customers={customers}
              settings={settings}
              canEdit={canManageCustomers}
              isAdmin={canManageSettings || isAdmin}
              onRefresh={loadAllData}
            />
          )}
          {activeTab === 'support' && canSupport && (
            <SupportTab
              conversations={supportConversations}
              onConversationsChange={setSupportConversations}
            />
          )}
          {activeTab === 'accounting' && canViewAccounting && (
            <AccountingTab
              transactions={transactions}
              settings={settings}
              isAdmin={canManageAccounting}
              onRefresh={loadAllData}
            />
          )}
          {activeTab === 'permissions' && canManageUsers && (
            <PermissionsTab users={users} onRefresh={loadAllData} />
          )}
          {activeTab === 'seo' && canManageSettings && <SeoTab />}
          {activeTab === 'settings' && canManageSettings && (
            <SettingsTab
              settings={settings}
              canManageSettings={canManageSettings}
              canManageUsers={canManageUsers}
              usersCount={users.length || switchableUsers.length}
              onOpenPermissions={() => setActiveTab('permissions')}
              onRefresh={loadAllData}
            />
          )}
        </div>
      </main>

      {/* Receipt Print Modal */}
      <ReceiptModal invoice={activeReceipt} settings={settings} onClose={() => setActiveReceipt(null)} />

      {/* Switch User Modal */}
      {switchModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">التبديل بين الحسابات النشطة</h3>
              <button type="button" onClick={() => setSwitchModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {switchableUsers.map((u) => {
                  const isCurrent = user?.id === u.id;
                  const selected = selectedSwitchId === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={isCurrent}
                      onClick={() => setSelectedSwitchId(u.id)}
                      className={`w-full p-3 rounded-xl border text-right flex items-center justify-between transition-colors ${
                        isCurrent
                          ? 'bg-slate-50 border-slate-200 opacity-60 cursor-default'
                          : selected
                          ? 'bg-brand-50 border-brand-500'
                          : 'bg-white border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900">{u.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {u.role} · <span className="font-mono">{u.username}</span>
                        </p>
                      </div>
                      <span className="text-xs font-bold text-brand-700">{isCurrent ? 'نشط' : 'اختيار'}</span>
                    </button>
                  );
                })}
              </div>

              {selectedSwitchId && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <label className="block text-xs font-bold text-slate-700">أدخل كلمة المرور للتأكيد</label>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={switchPass}
                      onChange={(e) => setSwitchPass(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmSwitch();
                      }}
                      placeholder="••••••••"
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                    />
                    <button
                      type="button"
                      disabled={switching}
                      onClick={handleConfirmSwitch}
                      className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs whitespace-nowrap"
                    >
                      دخول
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
