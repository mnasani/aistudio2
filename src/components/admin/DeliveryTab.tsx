import React, { useEffect, useState } from 'react';
import {
  Bike,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Plus,
  Save,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type {
  AppSettings,
  DeliveryDriver,
  DriverStatus,
  DriverVehicleType,
  OnlineOrder,
  OrderStatus,
} from '../../types';

interface DeliveryTabProps {
  orders: OnlineOrder[];
  drivers: DeliveryDriver[];
  settings: AppSettings;
  canManage: boolean;
  isAdmin: boolean;
  focusOrderId?: string | null;
  onClearFocusOrder?: () => void;
  onRefresh: () => void;
}

type DeliverySubTab = 'orders' | 'drivers' | 'pricing';

const ZONE_LABELS: Record<'city' | 'suburb' | 'province', string> = {
  city: 'وسط المدينة',
  suburb: 'الضواحي والأطراف',
  province: 'محافظات أخرى',
};

export function DeliveryTab({
  orders,
  drivers,
  settings,
  canManage,
  isAdmin,
  focusOrderId,
  onClearFocusOrder,
  onRefresh,
}: DeliveryTabProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<DeliverySubTab>('orders');
  const [filter, setFilter] = useState<'الكل' | OrderStatus>('الكل');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);

  // Inline delivery fee edit per order
  const [editingFeeOrderId, setEditingFeeOrderId] = useState<string | null>(null);
  const [editingFeeValue, setEditingFeeValue] = useState('');

  // Tracking location update modal per order
  const [trackingOrder, setTrackingOrder] = useState<OnlineOrder | null>(null);
  const [trackingLocation, setTrackingLocation] = useState('');
  const [trackingEta, setTrackingEta] = useState('');
  const [trackingNote, setTrackingNote] = useState('');
  const [savingTracking, setSavingTracking] = useState(false);

  // Driver modal state
  const [driverModalOpen, setDriverModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<DeliveryDriver | null>(null);
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [vehicleType, setVehicleType] = useState<DriverVehicleType>('دراجة');
  const [plateNumber, setPlateNumber] = useState('');
  const [driverStatus, setDriverStatus] = useState<DriverStatus>('متاح');
  const [savingDriver, setSavingDriver] = useState(false);
  const [busyDriverId, setBusyDriverId] = useState<number | null>(null);

  // Delivery pricing state (synced with settings)
  const [feeCity, setFeeCity] = useState(String(settings.deliveryFeeCity));
  const [feeSuburb, setFeeSuburb] = useState(String(settings.deliveryFeeSuburb));
  const [feeProvince, setFeeProvince] = useState(String(settings.deliveryFeeProvince));
  const [freeMinOrder, setFreeMinOrder] = useState(String(settings.freeDeliveryMinOrder));
  const [savingPricing, setSavingPricing] = useState(false);

  useEffect(() => {
    setFeeCity(String(settings.deliveryFeeCity));
    setFeeSuburb(String(settings.deliveryFeeSuburb));
    setFeeProvince(String(settings.deliveryFeeProvince));
    setFreeMinOrder(String(settings.freeDeliveryMinOrder));
  }, [
    settings.deliveryFeeCity,
    settings.deliveryFeeSuburb,
    settings.deliveryFeeProvince,
    settings.freeDeliveryMinOrder,
  ]);

  useEffect(() => {
    if (!focusOrderId) return;
    setSubTab('orders');
    setFilter('الكل');
    setHighlightedOrderId(focusOrderId);

    const scrollTimer = window.setTimeout(() => {
      const rowEl = document.getElementById(`admin-order-row-${focusOrderId}`);
      if (rowEl) {
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);

    const clearTimer = window.setTimeout(() => {
      setHighlightedOrderId((cur) => (cur === focusOrderId ? null : cur));
      onClearFocusOrder?.();
    }, 5000);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusOrderId, onClearFocusOrder]);

  const pendingCount = orders.filter((o) => o.status === 'قيد الانتظار').length;
  const shippingCount = orders.filter((o) => o.status === 'جاري التوصيل').length;
  const deliveredCount = orders.filter((o) => o.status === 'تم التسليم').length;
  const totalDeliveryRevenue = orders
    .filter((o) => o.status !== 'ملغي')
    .reduce((sum, o) => sum + o.deliveryFee, 0);

  const filtered = orders.filter((o) => filter === 'الكل' || o.status === filter);

  async function handleUpdateOrder(
    orderId: string,
    payload: {
      driver?: string;
      driverId?: number | null;
      deliveryFee?: number;
      status?: OrderStatus;
      currentLocation?: string;
      estimatedDelivery?: string;
      trackingNote?: string;
    }
  ) {
    setBusyId(orderId);
    try {
      await api.updateOrder(orderId, payload);
      if (payload.status === 'تم التسليم') {
        showToast('تم تأكيد التسليم وإصدار الفاتورة وإضافة نقاط الولاء وترحيل المبلغ للخزينة', 'success');
      } else if (payload.status === 'ملغي') {
        showToast('تم إلغاء الطلب وإعادة القطع للمخزون', 'info');
      } else if (payload.currentLocation !== undefined) {
        showToast('تم تحديث الموقع الحالي للطلب وإضافته لسجل التتبع', 'success');
      } else if (payload.deliveryFee !== undefined) {
        showToast('تم تحديث تكلفة التوصيل وإعادة احتساب إجمالي الطلب', 'success');
      } else if (payload.driverId !== undefined) {
        showToast(payload.driverId ? 'تم تعيين السائق للطلب' : 'تم إلغاء تعيين السائق', 'success');
      } else {
        showToast('تم تحديث حالة الطلب', 'success');
      }
      setEditingFeeOrderId(null);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الطلب', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function openTrackingModal(order: OnlineOrder) {
    setTrackingOrder(order);
    setTrackingLocation(order.currentLocation || '');
    setTrackingEta(order.estimatedDelivery || '');
    setTrackingNote('');
  }

  async function handleSaveTrackingLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!trackingOrder) return;
    if (trackingLocation.trim().length < 2) {
      showToast('يرجى إدخال الموقع الحالي للشحنة', 'error');
      return;
    }
    setSavingTracking(true);
    try {
      await handleUpdateOrder(trackingOrder.id, {
        currentLocation: trackingLocation.trim(),
        estimatedDelivery: trackingEta.trim(),
        trackingNote: trackingNote.trim() || undefined,
      });
      setTrackingOrder(null);
    } finally {
      setSavingTracking(false);
    }
  }

  function startEditFee(order: OnlineOrder) {
    setEditingFeeOrderId(order.id);
    setEditingFeeValue(String(order.deliveryFee));
  }

  function submitEditFee(orderId: string) {
    const val = parseFloat(editingFeeValue);
    if (!Number.isFinite(val) || val < 0) {
      showToast('أدخل تكلفة توصيل صحيحة', 'error');
      return;
    }
    handleUpdateOrder(orderId, { deliveryFee: val });
  }

  function openCreateDriver() {
    setEditingDriver(null);
    setDriverName('');
    setDriverPhone('');
    setVehicleType('دراجة');
    setPlateNumber('');
    setDriverStatus('متاح');
    setDriverModalOpen(true);
  }

  function openEditDriver(d: DeliveryDriver) {
    setEditingDriver(d);
    setDriverName(d.name);
    setDriverPhone(d.phone);
    setVehicleType(d.vehicleType);
    setPlateNumber(d.plateNumber);
    setDriverStatus(d.status);
    setDriverModalOpen(true);
  }

  async function handleSaveDriver(e: React.FormEvent) {
    e.preventDefault();
    setSavingDriver(true);
    try {
      const payload = {
        name: driverName.trim(),
        phone: driverPhone.trim(),
        vehicleType,
        plateNumber: plateNumber.trim(),
        status: driverStatus,
      };
      if (editingDriver) {
        await api.updateDriver(editingDriver.id, payload);
        showToast(`تم تحديث بيانات السائق "${payload.name}"`, 'success');
      } else {
        await api.createDriver(payload);
        showToast(`تمت إضافة السائق "${payload.name}" (${payload.vehicleType})`, 'success');
      }
      setDriverModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ بيانات السائق', 'error');
    } finally {
      setSavingDriver(false);
    }
  }

  async function handleDeleteDriver(d: DeliveryDriver) {
    setBusyDriverId(d.id);
    try {
      await api.deleteDriver(d.id);
      showToast(`تم حذف السائق "${d.name}"`, 'info');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف السائق', 'error');
    } finally {
      setBusyDriverId(null);
    }
  }

  async function handleSavePricing(e: React.FormEvent) {
    e.preventDefault();
    const c = parseFloat(feeCity);
    const s = parseFloat(feeSuburb);
    const p = parseFloat(feeProvince);
    const f = parseFloat(freeMinOrder);
    if (![c, s, p, f].every((n) => Number.isFinite(n) && n >= 0)) {
      showToast('يرجى إدخال قيم رقمية صحيحة وغير سالبة', 'error');
      return;
    }
    setSavingPricing(true);
    try {
      await api.updateDeliverySettings({
        deliveryFeeCity: c,
        deliveryFeeSuburb: s,
        deliveryFeeProvince: p,
        freeDeliveryMinOrder: f,
      });
      showToast('تم حفظ تسعيرة وتكلفة التوصيل بنجاح وتطبيقها على المتجر', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ تسعيرة التوصيل', 'error');
    } finally {
      setSavingPricing(false);
    }
  }

  const carDriversCount = drivers.filter((d) => d.vehicleType === 'سيارة').length;
  const bikeDriversCount = drivers.filter((d) => d.vehicleType === 'دراجة').length;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">طلبات بانتظار التجهيز</p>
            <p className="text-2xl font-extrabold font-mono text-amber-700 mt-1 tabular-nums">{pendingCount}</p>
          </div>
          <Clock className="w-6 h-6 text-amber-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">قيد التوصيل حالياً</p>
            <p className="text-2xl font-extrabold font-mono text-sky-700 mt-1 tabular-nums">{shippingCount}</p>
          </div>
          <Truck className="w-6 h-6 text-sky-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">تم تسليمها وتحصيلها</p>
            <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1 tabular-nums">{deliveredCount}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي أجور التوصيل</p>
            <p className="text-2xl font-extrabold font-mono text-brand-700 mt-1 tabular-nums">
              {totalDeliveryRevenue.toFixed(2)} {settings.currency}
            </p>
          </div>
          <Coins className="w-6 h-6 text-brand-600" />
        </div>
      </div>

      {/* Unified Sub-Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              subTab === 'orders' ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>طلبات التوصيل ({orders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('drivers')}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              subTab === 'drivers' ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>السائقون والمركبات ({drivers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('pricing')}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              subTab === 'pricing' ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>تسعير وتكلفة التوصيل</span>
          </button>
        </div>

        {subTab === 'drivers' && canManage && (
          <button
            type="button"
            onClick={openCreateDriver}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة سائق جديد</span>
          </button>
        )}
      </div>

      {/* SUB-TAB 1: ONLINE ORDERS */}
      {subTab === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">سجل طلبات المتجر الإلكتروني والتوصيل</h3>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                تسعيرة حالية: المدينة {settings.deliveryFeeCity} · الضواحي {settings.deliveryFeeSuburb} · المحافظات{' '}
                {settings.deliveryFeeProvince} {settings.currency}
                {settings.freeDeliveryMinOrder > 0
                  ? ` · توصيل مجاني للطلبات فوق ${settings.freeDeliveryMinOrder} ${settings.currency}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['الكل', 'قيد الانتظار', 'جاري التوصيل', 'تم التسليم', 'ملغي'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    filter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-semibold">رقم الطلب</th>
                  <th className="py-3 px-4 font-semibold">الزبون والعنوان</th>
                  <th className="py-3 px-4 font-semibold">القطع المطلوبة</th>
                  <th className="py-3 px-4 font-semibold">التكلفة والإجمالي</th>
                  <th className="py-3 px-4 font-semibold">سائق التوصيل</th>
                  <th className="py-3 px-4 font-semibold">الحالة</th>
                  <th className="py-3 px-4 font-semibold text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                      لا توجد طلبات مطابقة
                    </td>
                  </tr>
                ) : (
                  filtered.map((order) => {
                    const locked = order.status === 'تم التسليم' || order.status === 'ملغي' || !canManage;
                    const statusTone =
                      order.status === 'تم التسليم'
                        ? 'text-emerald-700'
                        : order.status === 'جاري التوصيل'
                        ? 'text-sky-700'
                        : order.status === 'ملغي'
                        ? 'text-rose-700'
                        : 'text-amber-700';

                    const isEditingFee = editingFeeOrderId === order.id;
                    const isFocused = highlightedOrderId === order.id;

                    return (
                      <tr
                        key={order.id}
                        id={`admin-order-row-${order.id}`}
                        className={`transition-colors ${
                          isFocused
                            ? 'bg-brand-50/90 ring-2 ring-inset ring-brand-500/60'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-bold text-slate-900">{order.id}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">{order.date}</div>
                          {order.deliveryZone && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {ZONE_LABELS[order.deliveryZone]}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 text-xs">
                            {order.customerName} · <span className="font-mono text-slate-600">{order.phone}</span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">{order.address}</div>
                          {order.currentLocation && (
                            <div className="text-[11px] font-semibold text-brand-700 mt-1 flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[230px]" title={order.currentLocation}>
                                {order.currentLocation}
                              </span>
                            </div>
                          )}
                          {order.notes && <div className="text-[11px] text-slate-400 mt-0.5">ملاحظة: {order.notes}</div>}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                          <div>{order.items.map((i) => `${i.name} (${i.size}) ×${i.qty}`).join('، ')}</div>
                          {order.couponCode && (order.discount || 0) > 0 && (
                            <div className="text-[11px] text-emerald-700 font-semibold mt-1 tabular-nums">
                              كوبون {order.couponCode}: خصم {(order.discount || 0).toFixed(2)} {settings.currency}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-bold text-brand-700 text-sm">
                            {order.total.toFixed(2)} {settings.currency}
                          </div>
                          {isEditingFee ? (
                            <div className="flex items-center gap-1 mt-1">
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                value={editingFeeValue}
                                onChange={(e) => setEditingFeeValue(e.target.value)}
                                className="w-16 px-1.5 py-0.5 text-xs bg-white border border-brand-500 rounded font-mono"
                                aria-label="تعديل تكلفة التوصيل"
                              />
                              <button
                                type="button"
                                onClick={() => submitEditFee(order.id)}
                                className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                aria-label="حفظ التكلفة"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingFeeOrderId(null)}
                                className="p-1 rounded bg-slate-200 text-slate-600 hover:bg-slate-300"
                                aria-label="إلغاء"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 font-sans flex items-center gap-1.5 mt-0.5">
                              <span>
                                توصيل:{' '}
                                <strong className="font-mono text-slate-700">
                                  {order.deliveryFee === 0
                                    ? 'مجاني'
                                    : `${order.deliveryFee.toFixed(2)} ${settings.currency}`}
                                </strong>
                              </span>
                              {!locked && (
                                <button
                                  type="button"
                                  onClick={() => startEditFee(order)}
                                  className="text-brand-600 hover:text-brand-700 text-[10px] font-bold underline"
                                >
                                  تعديل
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            disabled={locked || busyId === order.id}
                            value={order.driverId ? String(order.driverId) : ''}
                            onChange={(e) => {
                              const nextId = e.target.value ? Number(e.target.value) : null;
                              handleUpdateOrder(order.id, { driverId: nextId });
                            }}
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold disabled:opacity-60 min-w-[165px]"
                          >
                            <option value="">
                              {order.driver && order.driver !== 'غير معين' && !order.driverId
                                ? order.driver
                                : 'غير معين'}
                            </option>
                            {drivers.map((d) => (
                              <option key={d.id} value={String(d.id)}>
                                {d.name} — {d.vehicleType}
                                {d.status !== 'متاح' ? ` (${d.status})` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`text-xs font-bold whitespace-nowrap ${statusTone}`}>{order.status}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {!canManage ? (
                            <span className="text-xs text-slate-400">عرض فقط</span>
                          ) : order.status === 'قيد الانتظار' ? (
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => openTrackingModal(order)}
                                title="تحديث الموقع الحالي للتتبع"
                                className="px-2.5 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>الموقع</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => handleUpdateOrder(order.id, { status: 'جاري التوصيل' })}
                                className="px-3 py-1.5 bg-[#13111C] hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-colors"
                              >
                                إرسال للتوصيل
                              </button>
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => handleUpdateOrder(order.id, { status: 'ملغي' })}
                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-bold transition-colors"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : order.status === 'جاري التوصيل' ? (
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => openTrackingModal(order)}
                                title="تحديث الموقع الحالي للتتبع"
                                className="px-2.5 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>تحديث الموقع</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => handleUpdateOrder(order.id, { status: 'تم التسليم' })}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors"
                              >
                                تأكيد التسليم
                              </button>
                            </div>
                          ) : order.status === 'تم التسليم' ? (
                            <span className="text-xs font-semibold text-emerald-700">مُرحّل للمحاسبة</span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: DELIVERY DRIVERS (CAR / BIKE) */}
      {subTab === 'drivers' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
                  <Car className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-semibold">سائقو السيارات</p>
                  <p className="text-lg font-extrabold font-mono text-slate-900 tabular-nums">{carDriversCount}</p>
                </div>
              </div>
              <span className="text-xs text-slate-400">للشحنات الكبيرة والمحافظات</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Bike className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-semibold">سائقو الدراجات</p>
                  <p className="text-lg font-extrabold font-mono text-slate-900 tabular-nums">{bikeDriversCount}</p>
                </div>
              </div>
              <span className="text-xs text-slate-400">للتوصيل السريع داخل المدينة</span>
            </div>
          </div>

          {drivers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-bold text-slate-700">لا يوجد سائقون مسجلون حالياً</p>
              {canManage && (
                <button
                  type="button"
                  onClick={openCreateDriver}
                  className="px-4 py-2 rounded-xl bg-[#13111C] text-white text-xs font-bold"
                >
                  إضافة أول سائق توصيل
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {drivers.map((d) => {
                const isCar = d.vehicleType === 'سيارة';
                const statusColor =
                  d.status === 'متاح'
                    ? 'text-emerald-700'
                    : d.status === 'في مهمة'
                    ? 'text-sky-700'
                    : 'text-slate-500';
                return (
                  <div
                    key={d.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                            isCar ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {isCar ? <Car className="w-5 h-5" /> : <Bike className="w-5 h-5" />}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-900 text-sm truncate">{d.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {d.vehicleType}
                            {d.plateNumber ? ` · لوحة ${d.plateNumber}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className={`text-xs font-bold whitespace-nowrap ${statusColor}`}>{d.status}</span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-600 border-t border-slate-100 pt-3 tabular-nums">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {d.phone || 'بدون رقم'}
                      </span>
                      <span>
                        التسليمات: <strong className="font-mono text-slate-900">{d.deliveriesCount}</strong>
                      </span>
                    </div>

                    {(canManage || isAdmin) && (
                      <div className="flex items-center gap-2 pt-1">
                        {canManage && (
                          <button
                            type="button"
                            disabled={busyDriverId === d.id}
                            onClick={() => openEditDriver(d)}
                            className="flex-1 py-2 px-3 rounded-xl border border-slate-200 hover:border-brand-600 text-slate-700 hover:text-brand-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyDriverId === d.id}
                            onClick={() => handleDeleteDriver(d)}
                            className="py-2 px-3 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 text-xs font-bold inline-flex items-center justify-center transition-colors"
                            aria-label="حذف السائق"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: DELIVERY COST & PRICING SYSTEM */}
      {subTab === 'pricing' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl">
          <div className="border-b border-slate-100 pb-4 mb-5">
            <h3 className="font-bold text-slate-900 text-base">إعدادات تسعير وتكلفة التوصيل</h3>
            <p className="text-xs text-slate-500 mt-1">
              تُطبّق هذه الأسعار تلقائياً في سلة المتجر الإلكتروني عند اختيار الزبون لمنطقة التوصيل، مع إمكانية تعديل التكلفة يدوياً لكل طلب من جدول الطلبات.
            </p>
          </div>

          <form onSubmit={handleSavePricing} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  وسط المدينة ({settings.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={!canManage}
                  value={feeCity}
                  onChange={(e) => setFeeCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:bg-white focus:border-brand-600 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الضواحي والأطراف ({settings.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={!canManage}
                  value={feeSuburb}
                  onChange={(e) => setFeeSuburb(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:bg-white focus:border-brand-600 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  محافظات أخرى ({settings.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={!canManage}
                  value={feeProvince}
                  onChange={(e) => setFeeProvince(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:bg-white focus:border-brand-600 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                الحد الأدنى للتوصيل المجاني ({settings.currency})
              </label>
              <input
                type="number"
                min={0}
                step="1"
                disabled={!canManage}
                value={freeMinOrder}
                onChange={(e) => setFreeMinOrder(e.target.value)}
                className="w-full sm:w-64 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:border-brand-600 disabled:opacity-60"
              />
              <p className="text-[11px] text-slate-500">
                عند وصول قيمة الطلب الصافية إلى هذا المبلغ أو أكثر تصبح أجور التوصيل مجانية تلقائياً. أدخل 0 لتعطيل التوصيل المجاني.
              </p>
            </div>

            {canManage && (
              <button
                type="submit"
                disabled={savingPricing}
                className="px-5 py-2.5 rounded-xl bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{savingPricing ? 'جاري الحفظ...' : 'حفظ تسعيرة التوصيل'}</span>
              </button>
            )}
          </form>
        </div>
      )}

      {/* ADD / EDIT DRIVER MODAL */}
      {driverModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-base">
                {editingDriver ? 'تعديل بيانات سائق التوصيل' : 'إضافة سائق توصيل جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setDriverModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDriver} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">وسيلة التوصيل</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setVehicleType('سيارة')}
                    className={`p-3.5 rounded-xl border-2 flex flex-col items-center justify-center gap-1.5 transition-colors ${
                      vehicleType === 'سيارة'
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <Car className="w-6 h-6" />
                    <span className="text-xs font-extrabold">سيارة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVehicleType('دراجة')}
                    className={`p-3.5 rounded-xl border-2 flex flex-col items-center justify-center gap-1.5 transition-colors ${
                      vehicleType === 'دراجة'
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <Bike className="w-6 h-6" />
                    <span className="text-xs font-extrabold">دراجة</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اسم السائق</label>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="مثال: خالد المنصور"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="tel"
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">رقم اللوحة (اختياري)</label>
                  <input
                    type="text"
                    value={plateNumber}
                    onChange={(e) => setPlateNumber(e.target.value)}
                    placeholder="4821-أ"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الحالة الحالية</label>
                <select
                  value={driverStatus}
                  onChange={(e) => setDriverStatus(e.target.value as DriverStatus)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:border-brand-600"
                >
                  <option value="متاح">متاح</option>
                  <option value="في مهمة">في مهمة</option>
                  <option value="غير متاح">غير متاح</option>
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingDriver}
                  className="flex-1 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {savingDriver ? 'جاري الحفظ...' : editingDriver ? 'حفظ التعديلات' : 'إضافة السائق'}
                </button>
                <button
                  type="button"
                  onClick={() => setDriverModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* UPDATE TRACKING LOCATION MODAL */}
      {trackingOrder && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-brand-600" />
                  <span>تحديث موقع وتتبع الطلب</span>
                </h3>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {trackingOrder.id} · {trackingOrder.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrackingOrder(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTrackingLocation} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">الموقع الحالي للشحنة</label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={trackingLocation}
                  onChange={(e) => setTrackingLocation(e.target.value)}
                  placeholder="مثال: مركز الفرز — وسط المدينة / شارع الجلاء"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:bg-white focus:border-brand-600"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    'مستودع التجهيز الرئيسي — مودانا',
                    'تم التغليف وبانتظار استلام المندوب',
                    'مركز الفرز — وسط المدينة',
                    'مع المندوب في الطريق إلى منطقة العميل',
                    'المندوب قريب من عنوان التسليم',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTrackingLocation(preset)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-[10px] font-semibold text-slate-600 transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الموعد المتوقع للتسليم (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={trackingEta}
                  onChange={(e) => setTrackingEta(e.target.value)}
                  placeholder="مثال: اليوم بين 4:00 م - 6:00 م"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظة نقطة التتبع للعميل (اختياري)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={trackingNote}
                  onChange={(e) => setTrackingNote(e.target.value)}
                  placeholder="مثال: سيتصل بك المندوب قبل الوصول بـ 15 دقيقة..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-brand-600 resize-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingTracking}
                  className="flex-1 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition-colors"
                >
                  {savingTracking ? 'جاري الحفظ...' : 'حفظ الموقع وتحديث التتبع'}
                </button>
                <button
                  type="button"
                  onClick={() => setTrackingOrder(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
