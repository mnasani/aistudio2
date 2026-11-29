import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bike,
  Car,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  Search,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import type { AppSettings, OnlineOrder, TrackedOrderDetails } from '../../types';

interface OrderTrackingPanelProps {
  settings: AppSettings;
  customerOrders?: OnlineOrder[];
  initialOrderId?: string;
  compact?: boolean;
}

const ZONE_LABELS: Record<'city' | 'suburb' | 'province', string> = {
  city: 'وسط المدينة',
  suburb: 'الضواحي والأطراف',
  province: 'محافظات أخرى',
};

const STATUS_BADGE_STYLES: Record<string, string> = {
  'قيد الانتظار': 'bg-amber-50 text-amber-800 border-amber-200',
  'جاري التوصيل': 'bg-sky-50 text-sky-800 border-sky-200',
  'تم التسليم': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'ملغي': 'bg-rose-50 text-rose-800 border-rose-200',
};

export function OrderTrackingPanel({
  settings,
  customerOrders = [],
  initialOrderId = '',
  compact = false,
}: OrderTrackingPanelProps) {
  const { customer } = useCustomerAuth();

  const [orderIdInput, setOrderIdInput] = useState(initialOrderId);
  const [guestPhone, setGuestPhone] = useState('');
  const [showGuestLookup, setShowGuestLookup] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrderDetails | null>(null);

  const fetchTrackedOrder = useCallback(
    async (targetOrderId: string, phoneOverride?: string) => {
      const cleaned = targetOrderId.trim().toUpperCase();
      if (!cleaned) {
        setError('يرجى إدخال رقم الطلب للبحث');
        return;
      }

      setError('');
      setLoading(true);
      try {
        const res = customer
          ? await api.customerTrackOrder(cleaned)
          : await api.trackOrder(cleaned, phoneOverride ?? guestPhone);
        setTrackedOrder(res.order);
      } catch (err) {
        setTrackedOrder(null);
        setError(err instanceof Error ? err.message : 'لم يتم العثور على الطلب');
      } finally {
        setLoading(false);
      }
    },
    [customer, guestPhone]
  );

  // Auto-load when initialOrderId is provided for an authenticated customer
  useEffect(() => {
    const cleaned = initialOrderId.trim();
    if (!cleaned) return;
    setOrderIdInput(cleaned);
    if (customer) {
      void fetchTrackedOrder(cleaned);
    }
  }, [initialOrderId, customer, fetchTrackedOrder]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void fetchTrackedOrder(orderIdInput);
  }

  function handleQuickSelect(ordId: string) {
    setOrderIdInput(ordId);
    void fetchTrackedOrder(ordId);
  }

  const steps = [
    { key: 'قيد الانتظار', label: 'استلام وتجهيز الطلب', sub: 'في مستودع مودانا', icon: Clock },
    { key: 'جاري التوصيل', label: 'في الطريق للتوصيل', sub: 'مع مندوب التوصيل', icon: Truck },
    { key: 'تم التسليم', label: 'تم التسليم بنجاح', sub: 'في عنوان العميل', icon: PackageCheck },
  ];
  const currentStepIdx = trackedOrder ? steps.findIndex((s) => s.key === trackedOrder.status) : -1;

  return (
    <div className="space-y-6">
      {/* Search / Entry Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className={`${compact ? 'text-base' : 'text-lg'} font-extrabold text-slate-900 flex items-center gap-2`}>
              <Navigation className="w-5 h-5 text-brand-600 shrink-0" />
              <span>تتبع حالة الطلب وموقعه الحالي</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {customer
                ? 'أدخل رقم طلبك مباشرة لمعرفة حالة التوصيل، الموقع الحالي المخزّن، وسجل حركة الشحنة.'
                : 'سجّل الدخول إلى حسابك لتتبع طلباتك مباشرة برقم الطلب فقط، أو تحقق باستخدام رقم الطلب والهاتف.'}
            </p>
          </div>
          {trackedOrder && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchTrackedOrder(trackedOrder.id)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث الحالة</span>
            </button>
          )}
        </div>

        {customer ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={orderIdInput}
                  onChange={(e) => setOrderIdInput(e.target.value)}
                  placeholder="أدخل رقم الطلب مثل: ORD-501"
                  className="w-full pr-10 pl-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-brand-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Navigation className="w-4 h-4" />
                <span>{loading ? 'جاري التتبع...' : 'تتبع الطلب'}</span>
              </button>
            </div>

            {customerOrders.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">طلباتك المسجلة:</span>
                {customerOrders.slice(0, 6).map((ord) => {
                  const selected = trackedOrder?.id === ord.id;
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => handleQuickSelect(ord.id)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold transition-colors inline-flex items-center gap-1.5 ${
                        selected
                          ? 'bg-brand-600 border-brand-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-brand-400 hover:text-brand-700'
                      }`}
                    >
                      <span>{ord.id}</span>
                      <span
                        className={`text-[10px] font-sans ${
                          selected ? 'text-white/90' : 'text-slate-400'
                        }`}
                      >
                        · {ord.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </form>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">تتبع فوري للعملاء المسجلين</p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    سجّل الدخول إلى حسابك لإدخال رقم طلبك مباشرة واستعراض قائمة طلباتك ومواقع التوصيل المحدثة.
                  </p>
                </div>
              </div>
              <Link
                to="/account"
                className="px-4 py-2.5 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors text-center whitespace-nowrap shrink-0"
              >
                تسجيل الدخول لحسابي
              </Link>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowGuestLookup((v) => !v)}
                className="text-xs font-bold text-brand-700 hover:text-brand-800"
              >
                {showGuestLookup
                  ? 'إخفاء التحقق اليدوي للزوار'
                  : 'هل طلبت كزائر؟ تتبع طلبك برقم الطلب ورقم الهاتف'}
              </button>

              {showGuestLookup && (
                <form onSubmit={handleSubmit} className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    required
                    value={orderIdInput}
                    onChange={(e) => setOrderIdInput(e.target.value)}
                    placeholder="رقم الطلب (مثال: ORD-501)"
                    className="sm:col-span-5 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                  <input
                    type="tel"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="رقم الهاتف المسجل بالطلب"
                    className="sm:col-span-4 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="sm:col-span-3 py-2.5 px-4 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Search className="w-4 h-4" />
                    <span>{loading ? 'جاري البحث...' : 'تحقق الآن'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Tracked Order Result */}
      {trackedOrder && (
        <div className="space-y-5">
          {/* Top Overview + Current Stored Location Banner */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#13111C] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-extrabold text-base tracking-wide">{trackedOrder.id}</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                      STATUS_BADGE_STYLES[trackedOrder.status] || 'bg-slate-100 text-slate-800 border-slate-200'
                    }`}
                  >
                    {trackedOrder.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  تاريخ الطلب: {trackedOrder.date} · المستلم: {trackedOrder.customerName}
                </p>
              </div>
              <div className="text-left">
                <p className="text-[11px] text-slate-400">الموعد المتوقع للتسليم</p>
                <p className="text-sm font-extrabold text-amber-300">{trackedOrder.estimatedDelivery}</p>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              {/* Current Location Highlight */}
              <div className="p-4 rounded-xl bg-brand-50/60 border border-brand-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-bold text-brand-700">الموقع الحالي للطلب</p>
                    <p className="text-sm sm:text-base font-extrabold text-slate-900">
                      {trackedOrder.currentLocation}
                    </p>
                    <p className="text-xs text-slate-500">
                      وجهة التسليم: <strong className="text-slate-700">{trackedOrder.address}</strong> (
                      {ZONE_LABELS[trackedOrder.deliveryZone] || 'وسط المدينة'})
                    </p>
                  </div>
                </div>
                <div className="text-xs text-slate-500 md:text-left shrink-0">
                  <span className="block text-[11px] text-slate-400">آخر تحديث للموقع</span>
                  <span className="font-mono font-bold text-slate-700">{trackedOrder.lastTrackingUpdate}</span>
                </div>
              </div>

              {/* Delivery Stage Stepper */}
              {trackedOrder.status === 'ملغي' ? (
                <div className="flex items-center gap-3 text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs font-bold">
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold">تم إلغاء هذا الطلب</p>
                    <p className="text-xs font-medium text-rose-700 mt-0.5">
                      أُعيدت القطع إلى المخزون ولن يتم تحصيل أي مبلغ على هذا الطلب.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>مراحل التوصيل</span>
                    <span className="font-mono text-brand-700 tabular-nums">{trackedOrder.progressPercent}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-600 rounded-full transition-all duration-500"
                      style={{ width: `${trackedOrder.progressPercent}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    {steps.map((st, idx) => {
                      const Icon = st.icon;
                      const reached = idx <= currentStepIdx;
                      const isCurrent = idx === currentStepIdx;
                      return (
                        <div
                          key={st.key}
                          className={`p-3.5 rounded-xl border flex items-center gap-3 transition-colors ${
                            isCurrent
                              ? 'bg-brand-50/70 border-brand-400 text-slate-900'
                              : reached
                              ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isCurrent
                                ? 'bg-brand-600 text-white'
                                : reached
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold truncate">{st.label}</p>
                            <p className="text-[11px] opacity-75 truncate">{st.sub}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Grid: Timeline + Driver & Items */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Chronological Checkpoints Timeline */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-brand-600" />
                  <span>سجل حركة الشحنة والمواقع</span>
                </h3>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {trackedOrder.events.length} تحديثات
                </span>
              </div>

              <div className="space-y-3 relative before:content-[''] before:absolute before:top-3 before:bottom-3 before:right-[11px] before:w-0.5 before:bg-slate-200">
                {trackedOrder.events.map((ev, idx) => {
                  const isLatest = idx === 0;
                  return (
                    <div key={`${ev.id}-${idx}`} className="relative pr-8">
                      <span
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center absolute right-0 top-0.5 ${
                          isLatest
                            ? 'bg-brand-600 border-brand-200 text-white'
                            : 'bg-white border-slate-300 text-slate-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </span>
                      <div
                        className={`p-3.5 rounded-xl border space-y-1 ${
                          isLatest ? 'bg-brand-50/40 border-brand-200' : 'bg-slate-50/60 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-900">{ev.location}</span>
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums">{ev.createdAt}</span>
                        </div>
                        {ev.note && <p className="text-xs text-slate-600 leading-relaxed">{ev.note}</p>}
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 pt-0.5">
                          <span className="font-bold text-slate-600">{ev.status}</span>
                          <span>·</span>
                          <span>بواسطة: {ev.createdBy}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Driver Info + Order Summary */}
            <div className="lg:col-span-5 space-y-5">
              {/* Assigned Driver Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-brand-600" />
                  <span>بيانات مندوب التوصيل</span>
                </h3>
                {trackedOrder.driverDetails ? (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                          {trackedOrder.driverDetails.vehicleType === 'سيارة' ? (
                            <Car className="w-4 h-4" />
                          ) : (
                            <Bike className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <p className="font-extrabold text-slate-900">{trackedOrder.driverDetails.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {trackedOrder.driverDetails.vehicleType}
                            {trackedOrder.driverDetails.plateNumber
                              ? ` · لوحة ${trackedOrder.driverDetails.plateNumber}`
                              : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                    {trackedOrder.driverDetails.phone && (
                      <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-slate-600">
                        <span>هاتف المندوب</span>
                        <span className="font-mono font-bold text-slate-900 inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-brand-600" />
                          {trackedOrder.driverDetails.phone}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    <p className="font-bold text-slate-800">
                      {trackedOrder.driver && trackedOrder.driver !== 'غير معين'
                        ? trackedOrder.driver
                        : 'بانتظار تعيين مندوب التوصيل'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      سيظهر اسم المندوب وبيانات المركبة هنا فور استلام الشحنة من المستودع.
                    </p>
                  </div>
                )}
              </div>

              {/* Order Items & Financial Summary */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900">
                  ملخص القطع ({trackedOrder.items.reduce((s, i) => s + i.qty, 0)})
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {trackedOrder.items.map((item, idx) => (
                    <div key={`${item.code}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/product/${encodeURIComponent(item.code)}`}
                          className="font-bold text-slate-800 hover:text-brand-700 block truncate"
                        >
                          {item.name}
                        </Link>
                        <p className="text-[11px] text-slate-400">
                          {item.size} · {item.color} × {item.qty}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {customer && trackedOrder.status !== 'ملغي' && (
                          <Link
                            to={`/product/${encodeURIComponent(item.code)}?reviews=1`}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-800"
                            title="تقييم المنتج"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                          </Link>
                        )}
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {(item.price * item.qty).toFixed(2)} {settings.currency}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between text-slate-500">
                    <span>المجموع الفرعي</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {trackedOrder.subtotal.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                  {trackedOrder.discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>الخصم {trackedOrder.couponCode ? `(${trackedOrder.couponCode})` : ''}</span>
                      <span className="font-mono font-bold">
                        -{trackedOrder.discount.toFixed(2)} {settings.currency}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-500">
                    <span>أجور التوصيل</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {trackedOrder.deliveryFee === 0
                        ? 'مجاني'
                        : `${trackedOrder.deliveryFee.toFixed(2)} ${settings.currency}`}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-100 text-sm font-extrabold text-brand-700">
                    <span>الإجمالي النهائي</span>
                    <span className="font-mono">
                      {trackedOrder.total.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
