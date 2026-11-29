import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Truck,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type {
  AdminNotification,
  AppSettings,
  OnlineOrder,
  OrderAttentionIssue,
  Product,
} from '../../types';

export function getLowStockAlertKey(product: Pick<Product, 'id' | 'stock'>): string {
  return `stock:${product.id}:${product.stock}`;
}

export function getOrderAlertKey(order: Pick<OnlineOrder, 'id' | 'status' | 'driver' | 'driverId'>): string {
  return `order:${order.id}:${order.status}:${order.driverId ?? order.driver ?? ''}`;
}

function parseOrderAgeMinutes(order: OnlineOrder): number | null {
  if (!order.createdAt) return null;
  const normalized = order.createdAt.includes('T')
    ? order.createdAt
    : `${order.createdAt.replace(' ', 'T')}Z`;
  const ts = Date.parse(normalized);
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / 60_000));
}

export function formatRelativeArabicTime(isoStr: string): string {
  if (!isoStr) return '';
  const normalized = isoStr.includes('T') ? isoStr : `${isoStr.replace(' ', 'T')}Z`;
  const ts = Date.parse(normalized);
  if (Number.isNaN(ts)) return isoStr;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `منذ ${diffHours} س`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'منذ يوم';
  return `منذ ${diffDays} أيام`;
}

/**
 * Computes active order states that currently require admin attention.
 */
export function computeOrderAttentionIssues(orders: OnlineOrder[]): OrderAttentionIssue[] {
  const issues: OrderAttentionIssue[] = [];

  for (const order of orders) {
    const driverMissing = !order.driverId && (!order.driver || order.driver === 'غير معين');

    if (order.status === 'جاري التوصيل' && driverMissing) {
      issues.push({
        key: `attn:missing_driver:${order.id}`,
        order,
        severity: 'critical',
        badge: 'بدون سائق',
        reason: 'الطلب في حالة "جاري التوصيل" دون تعيين مندوب — يتطلب تعيين سائق فوراً',
      });
      continue;
    }

    if (order.status === 'قيد الانتظار') {
      const ageMin = parseOrderAgeMinutes(order);
      if (ageMin !== null && ageMin >= 30) {
        const hours = Math.floor(ageMin / 60);
        const ageLabel = hours >= 1 ? `${hours} ساعة` : `${ageMin} دقيقة`;
        issues.push({
          key: `attn:delayed:${order.id}`,
          order,
          severity: 'warning',
          badge: 'متأخر بالانتظار',
          reason: `قيد الانتظار منذ ${ageLabel}${driverMissing ? ' · بدون سائق معين' : ''}`,
        });
      } else {
        issues.push({
          key: `attn:pending:${order.id}`,
          order,
          severity: 'high',
          badge: order.notes?.trim() ? 'طلب جديد · بملاحظة' : 'طلب جديد',
          reason: driverMissing
            ? 'بانتظار التأكيد وتعيين سائق للتوصيل'
            : `بانتظار بدء التوصيل (${order.driver})`,
        });
      }
    }
  }

  const weight: Record<OrderAttentionIssue['severity'], number> = {
    critical: 0,
    warning: 1,
    high: 2,
  };
  return issues.sort((a, b) => weight[a.severity] - weight[b.severity]);
}

interface NotificationsPanelProps {
  lowStockProducts: Product[];
  attentionIssues: OrderAttentionIssue[];
  notifications: AdminNotification[];
  settings: AppSettings;
  isAdmin: boolean;
  canInventory: boolean;
  canManageInventory: boolean;
  canOrders: boolean;
  acknowledgedKeys: Set<string>;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onMarkAllRead: () => void;
  onAcknowledgeKey: (key: string) => void;
  onMarkNotificationRead: (id: number) => void;
  onDeleteNotification: (id: number) => void;
  onOpenInventoryLowStock: () => void;
  onOpenOrder: (orderId?: string) => void;
  onRefresh: () => void;
  onClose: () => void;
}

type PanelTab = 'all' | 'orders' | 'stock';

export function NotificationsPanel({
  lowStockProducts,
  attentionIssues,
  notifications,
  settings,
  isAdmin,
  canInventory,
  canManageInventory,
  canOrders,
  acknowledgedKeys,
  soundEnabled,
  onToggleSound,
  onMarkAllRead,
  onAcknowledgeKey,
  onMarkNotificationRead,
  onDeleteNotification,
  onOpenInventoryLowStock,
  onOpenOrder,
  onRefresh,
  onClose,
}: NotificationsPanelProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<PanelTab>('all');
  const [restockingId, setRestockingId] = useState<number | null>(null);
  const [editingThreshold, setEditingThreshold] = useState(false);
  const [thresholdInput, setThresholdInput] = useState(String(settings.lowStockThreshold));
  const [savingThreshold, setSavingThreshold] = useState(false);

  const sortedLowStock = useMemo(
    () =>
      [...lowStockProducts].sort((a, b) => {
        if (a.stock === 0 && b.stock > 0) return -1;
        if (b.stock === 0 && a.stock > 0) return 1;
        return a.stock - b.stock;
      }),
    [lowStockProducts]
  );

  const outOfStockCount = useMemo(
    () => sortedLowStock.filter((p) => p.stock === 0).length,
    [sortedLowStock]
  );

  const unreadFeedCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const unreadCount = useMemo(() => {
    const stockUnread = sortedLowStock.filter(
      (p) => !acknowledgedKeys.has(getLowStockAlertKey(p))
    ).length;
    const issuesUnread = attentionIssues.filter(
      (issue) => !acknowledgedKeys.has(issue.key)
    ).length;
    return stockUnread + issuesUnread + unreadFeedCount;
  }, [sortedLowStock, attentionIssues, acknowledgedKeys, unreadFeedCount]);

  const ordersTabBadgeCount = attentionIssues.length + unreadFeedCount;

  async function handleQuickRestock(product: Product, addQty: number) {
    setRestockingId(product.id);
    try {
      await api.updateProduct(product.id, {
        code: product.code,
        name: product.name,
        category: product.category,
        subType: product.subType,
        size: product.size,
        color: product.color,
        cost: product.cost,
        price: product.price,
        stock: product.stock + addQty,
        badge: product.badge,
        discountPercent: product.discountPercent,
        image: product.image,
        syncAccounting: false,
      });
      showToast(
        `تمت إضافة ${addQty} قطع إلى "${product.name}" (المخزون الآن: ${product.stock + addQty})`,
        'success'
      );
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الكمية', 'error');
    } finally {
      setRestockingId(null);
    }
  }

  async function handleSaveThreshold(e: React.FormEvent) {
    e.preventDefault();
    const nextVal = Math.max(1, Math.min(200, Math.round(Number(thresholdInput) || 1)));
    setSavingThreshold(true);
    try {
      await api.updateSettings({ ...settings, lowStockThreshold: nextVal });
      showToast(`تم تحديث حد تنبيه انخفاض المخزون إلى ${nextVal} قطع`, 'success');
      setEditingThreshold(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ حد التنبيه', 'error');
    } finally {
      setSavingThreshold(false);
    }
  }

  const showOrdersSection = canOrders && (tab === 'all' || tab === 'orders');
  const showStockSection = canInventory && (tab === 'all' || tab === 'stock');

  const hasAnyContent =
    (showOrdersSection && (attentionIssues.length > 0 || notifications.length > 0)) ||
    (showStockSection && sortedLowStock.length > 0);

  return (
    <div
      className="fixed left-3 right-3 top-16 sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-2 sm:w-[440px] max-w-[calc(100vw-1.5rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-40 overflow-hidden"
      role="dialog"
      aria-label="مركز الإشعارات والتنبيهات الفورية"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              unreadCount > 0 ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-600'
            }`}
          >
            {unreadCount > 0 ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 leading-tight truncate">
              مركز الإشعارات الفورية
            </h3>
            <p className="text-[11px] text-slate-500">
              {unreadCount > 0
                ? `${unreadCount} تنبيه غير مقروء`
                : 'جميع التنبيهات مقروءة ومحدّثة'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'كتم صوت التنبيهات' : 'تفعيل صوت التنبيهات'}
            aria-label={soundEnabled ? 'كتم صوت التنبيهات' : 'تفعيل صوت التنبيهات'}
            className={`p-1.5 rounded-lg border text-xs transition-colors ${
              soundEnabled
                ? 'border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
                : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 flex items-center gap-1 transition-colors"
              title="تحديد جميع الإشعارات كمقروءة"
            >
              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>قراءة الكل</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            title="تحديث التنبيهات"
            aria-label="تحديث التنبيهات"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="px-4 py-2 border-b border-slate-100 bg-white flex items-center gap-1.5 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`px-3 py-1.5 rounded-lg transition-colors ${
            tab === 'all'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          الكل
        </button>

        {canOrders && (
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
              tab === 'orders'
                ? 'bg-brand-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>الطلبات والتنبيهات</span>
            {ordersTabBadgeCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] tabular-nums ${
                  tab === 'orders'
                    ? 'bg-white/20 text-white'
                    : 'bg-brand-100 text-brand-700'
                }`}
              >
                {ordersTabBadgeCount}
              </span>
            )}
          </button>
        )}

        {canInventory && (
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
              tab === 'stock'
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>المخزون</span>
            {sortedLowStock.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] tabular-nums ${
                  tab === 'stock'
                    ? 'bg-white/20 text-white'
                    : outOfStockCount > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {sortedLowStock.length}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Low-Stock Threshold Quick Editor (shown on Stock or All when admin) */}
      {isAdmin && canInventory && showStockSection && (
        <div className="px-4 py-2 border-b border-slate-100 bg-slate-50/40 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            <span>حد تنبيه المخزون:</span>
            <strong className="font-mono text-slate-900 tabular-nums">
              {settings.lowStockThreshold} قطع
            </strong>
          </div>
          {!editingThreshold ? (
            <button
              type="button"
              onClick={() => {
                setThresholdInput(String(settings.lowStockThreshold));
                setEditingThreshold(true);
              }}
              className="text-[11px] font-bold text-brand-600 hover:text-brand-700 transition-colors"
            >
              تعديل الحد
            </button>
          ) : (
            <form onSubmit={handleSaveThreshold} className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={200}
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="w-16 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-lg text-center"
                aria-label="حد تنبيه انخفاض المخزون"
              />
              <button
                type="submit"
                disabled={savingThreshold}
                className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 disabled:opacity-50"
              >
                حفظ
              </button>
              <button
                type="button"
                onClick={() => setEditingThreshold(false)}
                className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-slate-800"
              >
                إلغاء
              </button>
            </form>
          )}
        </div>
      )}

      {/* Body */}
      <div className="max-h-[430px] overflow-y-auto divide-y divide-slate-100">
        {!hasAnyContent ? (
          <div className="p-8 text-center">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto mb-3 flex items-center justify-center">
              <Check className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-slate-900">كل شيء تحت السيطرة</p>
            <p className="text-xs text-slate-500 mt-1">
              لا توجد طلبات عالقة أو تنبيهات تتطلب الانتباه في الوقت الحالي.
            </p>
          </div>
        ) : (
          <>
            {/* 1. LIVE ATTENTION-REQUIRING ORDERS */}
            {showOrdersSection && attentionIssues.length > 0 && (
              <div className="p-3 bg-gradient-to-b from-amber-50/40 to-white">
                <div className="flex items-center justify-between px-1 mb-2">
                  <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>طلبات تتطلب الانتباه الآن ({attentionIssues.length})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenOrder();
                      onClose();
                    }}
                    className="text-[11px] font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"
                  >
                    <span>كل الطلبات</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {attentionIssues.map((issue) => {
                    const isAck = acknowledgedKeys.has(issue.key);
                    const tone =
                      issue.severity === 'critical'
                        ? 'border-rose-200 bg-rose-50/80 hover:bg-rose-100/70'
                        : issue.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50/80 hover:bg-amber-100/70'
                        : 'border-brand-200 bg-brand-50/60 hover:bg-brand-100/60';
                    const badgeTone =
                      issue.severity === 'critical'
                        ? 'bg-rose-600 text-white'
                        : issue.severity === 'warning'
                        ? 'bg-amber-600 text-white'
                        : 'bg-brand-600 text-white';

                    return (
                      <button
                        key={issue.key}
                        type="button"
                        onClick={() => {
                          onAcknowledgeKey(issue.key);
                          onOpenOrder(issue.order.id);
                          onClose();
                        }}
                        className={`w-full text-right p-2.5 rounded-xl border transition-colors ${
                          isAck ? 'border-slate-200 bg-white hover:bg-slate-50' : tone
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {!isAck && (
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  issue.severity === 'critical'
                                    ? 'bg-rose-600'
                                    : issue.severity === 'warning'
                                    ? 'bg-amber-500'
                                    : 'bg-brand-600'
                                }`}
                              />
                            )}
                            <span className="font-mono text-xs font-extrabold text-slate-900">
                              #{issue.order.id}
                            </span>
                            <span className="text-xs font-bold text-slate-700 truncate">
                              · {issue.order.customerName}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${badgeTone}`}
                          >
                            {issue.badge}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                          {issue.reason}
                        </p>

                        <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {issue.order.total.toFixed(2)} {settings.currency}
                          </span>
                          <span className="text-brand-700 font-bold flex items-center gap-1">
                            <span>مراجعة الطلب</span>
                            <ExternalLink className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. REAL-TIME PERSISTED ORDER NOTIFICATIONS FEED */}
            {showOrdersSection && notifications.length > 0 && (
              <div className="p-3">
                <div className="flex items-center justify-between px-1 mb-2">
                  <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-brand-600" />
                    <span>سجل إشعارات الطلبات الفورية ({notifications.length})</span>
                  </span>
                  {unreadFeedCount > 0 && (
                    <span className="text-[10px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full">
                      {unreadFeedCount} جديد
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  {notifications.slice(0, 25).map((notif) => {
                    const isNewOrder = notif.type === 'new_order';
                    const isCritical = notif.severity === 'critical';
                    const isWarning = notif.severity === 'warning';

                    const iconBg = isCritical
                      ? 'bg-rose-100 text-rose-700'
                      : isWarning
                      ? 'bg-amber-100 text-amber-700'
                      : isNewOrder
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-slate-100 text-slate-600';

                    const cardBg = notif.isRead
                      ? 'border-slate-100 bg-white hover:bg-slate-50'
                      : isCritical
                      ? 'border-rose-200 bg-rose-50/50 hover:bg-rose-50'
                      : isWarning
                      ? 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
                      : 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50';

                    return (
                      <div
                        key={notif.id}
                        className={`p-2.5 rounded-xl border transition-colors ${cardBg}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}
                          >
                            {isCritical ? (
                              <XCircle className="w-4 h-4" />
                            ) : isWarning ? (
                              <AlertTriangle className="w-4 h-4" />
                            ) : (
                              <ShoppingBag className="w-4 h-4" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!notif.isRead) onMarkNotificationRead(notif.id);
                                  onOpenOrder(notif.orderId || undefined);
                                  onClose();
                                }}
                                className="text-right font-bold text-xs text-slate-900 hover:text-brand-700 truncate flex items-center gap-1.5"
                              >
                                {!notif.isRead && (
                                  <span className="w-2 h-2 rounded-full bg-brand-600 shrink-0" />
                                )}
                                <span className="truncate">{notif.title}</span>
                              </button>

                              <span className="text-[10px] text-slate-400 shrink-0 flex items-center gap-0.5 whitespace-nowrap">
                                <Clock className="w-2.5 h-2.5" />
                                {formatRelativeArabicTime(notif.createdAt)}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                              {notif.message}
                            </p>

                            <div className="flex items-center justify-between gap-2 mt-2">
                              <div className="flex items-center gap-1.5">
                                {notif.orderId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!notif.isRead) onMarkNotificationRead(notif.id);
                                      onOpenOrder(notif.orderId || undefined);
                                      onClose();
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-brand-400 text-[10px] font-bold text-brand-700 flex items-center gap-1 transition-colors"
                                  >
                                    <span>فتح الطلب</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                {!notif.isRead && (
                                  <button
                                    type="button"
                                    onClick={() => onMarkNotificationRead(notif.id)}
                                    className="px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                  >
                                    تحديد كمقروء
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => onDeleteNotification(notif.id)}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="حذف الإشعار"
                                aria-label="حذف الإشعار"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. LOW STOCK ALERTS */}
            {showStockSection && sortedLowStock.length > 0 && (
              <div className="p-3">
                <div className="flex items-center justify-between px-1 mb-2">
                  <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>تنبيهات انخفاض المخزون ({sortedLowStock.length})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInventoryLowStock();
                      onClose();
                    }}
                    className="text-[11px] font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"
                  >
                    <span>عرض الكل</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-2">
                  {sortedLowStock.map((product) => {
                    const isOut = product.stock === 0;
                    const alertKey = getLowStockAlertKey(product);
                    const isAck = acknowledgedKeys.has(alertKey);
                    const isBusy = restockingId === product.id;

                    return (
                      <div
                        key={product.id}
                        className={`p-2.5 rounded-xl border transition-colors ${
                          isOut
                            ? 'border-rose-200 bg-rose-50/70'
                            : isAck
                            ? 'border-slate-200 bg-white'
                            : 'border-amber-200 bg-amber-50/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={product.image}
                            alt={product.name}
                            className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              {!isAck && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    isOut ? 'bg-rose-600' : 'bg-amber-500'
                                  }`}
                                />
                              )}
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {product.name}
                              </p>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              <span className="font-mono">{product.code}</span> · {product.size} ·{' '}
                              {product.color}
                            </p>
                          </div>

                          <div className="text-left shrink-0">
                            <span
                              className={`inline-block font-mono text-xs font-extrabold tabular-nums ${
                                isOut ? 'text-rose-700' : 'text-amber-700'
                              }`}
                            >
                              {isOut ? 'نفد (0)' : `${product.stock} متبقي`}
                            </span>
                            <div className="text-[10px] text-slate-400">
                              الحد: {settings.lowStockThreshold}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2 pt-2 border-t border-black/5 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onAcknowledgeKey(alertKey);
                              onOpenInventoryLowStock();
                              onClose();
                            }}
                            className="text-[11px] font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1"
                          >
                            <Package className="w-3 h-3" />
                            <span>إدارة في المخزون</span>
                          </button>

                          {canManageInventory && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickRestock(product, 10)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{isBusy ? 'جاري التزويد...' : 'تزويد +10'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Quick Navigation */}
      {(canOrders || canInventory) && (
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-[11px]">
          {canOrders && (
            <button
              type="button"
              onClick={() => {
                onOpenOrder();
                onClose();
              }}
              className="font-bold text-brand-700 hover:text-brand-800 flex items-center gap-1"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>إدارة الطلبات والتوصيل</span>
            </button>
          )}
          {canInventory && (
            <button
              type="button"
              onClick={() => {
                onOpenInventoryLowStock();
                onClose();
              }}
              className="font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 mr-auto"
            >
              <Package className="w-3.5 h-3.5" />
              <span>فحص المخزون المنخفض</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
