import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Gift, Minus, Plus, ShoppingBag, Ticket, Trash2, Truck, WifiOff, X } from 'lucide-react';
import { api, isConnectionFailure } from '../../lib/api';
import { useNetwork } from '../../context/NetworkContext';
import { useToast } from '../../context/ToastContext';
import { getCartKey, type AppSettings, type CartItem, type CustomerAccount, type OnlineOrder, type ValidatedCoupon } from '../../types';
import { ProductVisual } from '../common/ProductVisual';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  settings: AppSettings;
  customer?: CustomerAccount | null;
  onClose: () => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onClearCart: () => void;
  onOrderComplete: (order: OnlineOrder) => void;
}

export function CartDrawer({
  open,
  items,
  settings,
  customer,
  onClose,
  onUpdateQty,
  onClearCart,
  onOrderComplete,
}: CartDrawerProps) {
  const { showToast } = useToast();
  const { isOfflineMode, enqueueOnlineOrder } = useNetwork();
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryZone, setDeliveryZone] = useState<'city' | 'suburb' | 'province'>('city');
  const [notes, setNotes] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<ValidatedCoupon | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<OnlineOrder | null>(null);
  const [savedOfflineOrder, setSavedOfflineOrder] = useState(false);

  useEffect(() => {
    if (!open || !customer) return;
    setCustomerName((prev) => prev || customer.name);
    setPhone((prev) => prev || customer.phone);
    setAddress((prev) => prev || customer.address);
    setDeliveryZone(customer.deliveryZone || 'city');
    setNotes((prev) => prev || customer.shippingNotes);
  }, [open, customer]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setConfirmedOrder(null);
        setSavedOfflineOrder(false);
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const subtotal = useMemo(
    () => Number(items.reduce((s, i) => s + i.price * i.qty, 0).toFixed(2)),
    [items]
  );

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || subtotal <= 0) return 0;
    if (appliedCoupon.minOrder > 0 && subtotal < appliedCoupon.minOrder) return 0;
    const raw =
      appliedCoupon.discountType === 'percent'
        ? (subtotal * appliedCoupon.discountValue) / 100
        : appliedCoupon.discountValue;
    return Number(Math.min(subtotal, raw).toFixed(2));
  }, [appliedCoupon, subtotal]);

  const netSubtotal = Number(Math.max(0, subtotal - couponDiscount).toFixed(2));
  const zoneFee =
    deliveryZone === 'city'
      ? settings.deliveryFeeCity
      : deliveryZone === 'suburb'
      ? settings.deliveryFeeSuburb
      : settings.deliveryFeeProvince;
  const freeDeliveryEligible =
    settings.freeDeliveryMinOrder > 0 && netSubtotal >= settings.freeDeliveryMinOrder;
  const remainingForFreeDelivery =
    settings.freeDeliveryMinOrder > 0 && !freeDeliveryEligible
      ? Number((settings.freeDeliveryMinOrder - netSubtotal).toFixed(2))
      : 0;
  const deliveryFee = freeDeliveryEligible ? 0 : zoneFee;
  const total = Number((netSubtotal + deliveryFee).toFixed(2));

  if (!open) return null;

  async function handleApplyCoupon() {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) return;
    setValidatingCoupon(true);
    try {
      const res = await api.validateStoreCoupon(trimmed, subtotal);
      setAppliedCoupon(res.coupon);
      setCouponInput(res.coupon.code);
      showToast(
        `تم تفعيل الكوبون ${res.coupon.code} (وفرّت ${res.coupon.discountAmount.toFixed(2)} ${settings.currency})`,
        'success'
      );
    } catch (err) {
      setAppliedCoupon(null);
      showToast(err instanceof Error ? err.message : 'كود الكوبون غير صالح', 'error');
    } finally {
      setValidatingCoupon(false);
    }
  }

  function queueOrderOffline() {
    const offlineId = 'OFF-ORD-' + Math.floor(1000 + Math.random() * 9000);
    const itemsPayload = items.map((i) => ({ productId: i.id, variantId: i.variantId ?? null, qty: i.qty }));

    enqueueOnlineOrder({
      id: offlineId,
      summary: `طلب متجر — ${customerName.trim()} (${items.reduce((s, i) => s + i.qty, 0)} قطعة)`,
      total,
      currency: settings.currency,
      payload: {
        customerName: customerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        deliveryZone,
        couponCode: appliedCoupon ? appliedCoupon.code : '',
        notes: notes.trim(),
        items: itemsPayload,
      },
    });

    const localOrder: OnlineOrder = {
      id: offlineId,
      date: new Date().toLocaleString('ar-EG'),
      customerName: customerName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      subtotal,
      discount: couponDiscount,
      couponCode: appliedCoupon ? appliedCoupon.code : '',
      deliveryZone,
      deliveryFee,
      total,
      driver: 'غير معين',
      status: 'قيد الانتظار',
      notes: notes.trim(),
      items: items.map((i) => ({
        productId: i.id,
        code: i.code,
        name: i.name,
        category: i.category,
        size: i.size,
        color: i.color,
        price: i.price,
        cost: i.cost,
        qty: i.qty,
      })),
    };

    setSavedOfflineOrder(true);
    setConfirmedOrder(localOrder);
    onClearCart();
    setCustomerName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setCouponInput('');
    setAppliedCoupon(null);
    showToast('تم حفظ طلبك محلياً في وضع الأوفلاين وسيتم إرساله تلقائياً فور عودة الاتصال', 'warning');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (items.length === 0) return;
    if (appliedCoupon && appliedCoupon.minOrder > 0 && subtotal < appliedCoupon.minOrder) {
      showToast(
        `الحد الأدنى لاستخدام الكوبون ${appliedCoupon.code} هو ${appliedCoupon.minOrder.toFixed(2)} ${settings.currency}`,
        'error'
      );
      return;
    }

    if (isOfflineMode) {
      queueOrderOffline();
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createOnlineOrder({
        customerName,
        phone,
        address,
        deliveryZone,
        couponCode: appliedCoupon ? appliedCoupon.code : '',
        notes,
        items: items.map((i) => ({ productId: i.id, variantId: i.variantId ?? null, qty: i.qty })),
      });
      setSavedOfflineOrder(false);
      setConfirmedOrder(res.order);
      onClearCart();
      onOrderComplete(res.order);
      setCustomerName('');
      setPhone('');
      setAddress('');
      setNotes('');
      setCouponInput('');
      setAppliedCoupon(null);
      showToast(`تم تأكيد طلبك بنجاح (${res.order.id})`, 'success');
    } catch (err) {
      if (isConnectionFailure(err)) {
        queueOrderOffline();
      } else {
        showToast(err instanceof Error ? err.message : 'تعذر إرسال الطلب', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleClose() {
    setConfirmedOrder(null);
    setSavedOfflineOrder(false);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl border-r border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-brand-600" />
            <h3 className="font-bold text-slate-900 text-base">سلة التسوق</h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-700 p-1 transition-colors"
            aria-label="إغلاق السلة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {confirmedOrder ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h4 className="text-lg font-extrabold text-slate-900">
                  {savedOfflineOrder ? 'تم حفظ طلبك محلياً (وضع الأوفلاين)' : 'تم استلام طلبك بنجاح'}
                </h4>
                <p className="text-xs text-slate-500">
                  {savedOfflineOrder
                    ? 'تم حفظ تفاصيل طلبك على جهازك وسيتم إرساله تلقائياً إلى المتجر فور استعادة الاتصال بالشبكة.'
                    : 'جاري تجهيز الشحنة وسيتواصل معك المندوب قبل التسليم.'}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-right space-y-2 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">رقم التتبع:</span>
                  <span className="font-mono font-bold text-slate-900">{confirmedOrder.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">الاسم:</span>
                  <span className="font-semibold text-slate-900">{confirmedOrder.customerName}</span>
                </div>
                {(confirmedOrder.discount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      الخصم{confirmedOrder.couponCode ? ` (${confirmedOrder.couponCode})` : ''}:
                    </span>
                    <span className="font-mono font-bold">
                      -{(confirmedOrder.discount || 0).toFixed(2)} {settings.currency}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">أجور التوصيل:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {confirmedOrder.deliveryFee === 0
                      ? 'مجاني'
                      : `${confirmedOrder.deliveryFee.toFixed(2)} ${settings.currency}`}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200">
                  <span className="text-slate-700 font-bold">الإجمالي عند الاستلام:</span>
                  <span className="font-mono font-extrabold text-brand-700">
                    {confirmedOrder.total.toFixed(2)} {settings.currency}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="w-full py-2.5 bg-[#13111C] hover:bg-[#1E1B2E] text-white font-bold rounded-xl text-sm transition-colors"
              >
                متابعة التسوق
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center space-y-3 text-slate-400">
              <ShoppingBag className="w-10 h-10 mx-auto opacity-40" />
              <p className="text-sm font-semibold text-slate-600">سلة التسوق فارغة حالياً</p>
              <p className="text-xs text-slate-400">أضف القطع التي تعجبك لإتمام الطلب مع التوصيل المنزلي.</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100 border-b border-slate-200 pb-4">
                {items.map((item) => {
                  const key = item.cartKey || getCartKey(item.id, item.variantId);
                  return (
                    <div key={key} className="py-3 flex items-center gap-3">
                      <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-50">
                        <ProductVisual
                          image={item.image}
                          name={item.name}
                          category={item.category}
                          subType={item.subType}
                          color={item.color}
                          compact
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h5 className="text-sm font-bold text-slate-900 truncate">{item.name}</h5>
                        <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-slate-700">{item.size}</span>
                          <span>·</span>
                          {item.colorHex && (
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                              style={{ backgroundColor: item.colorHex }}
                            />
                          )}
                          <span>{item.color}</span>
                        </p>
                        <p className="text-xs font-mono font-bold text-brand-700 mt-1 tabular-nums">
                          {item.price.toFixed(2)} {settings.currency}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(key, -1)}
                          className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                          aria-label="تقليل الكمية"
                        >
                          {item.qty === 1 ? <Trash2 className="w-3.5 h-3.5 text-rose-600" /> : <Minus className="w-3.5 h-3.5" />}
                        </button>
                        <span className="w-6 text-center text-xs font-mono font-bold tabular-nums">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(key, 1)}
                          className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon Code Application */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                    <Ticket className="w-4 h-4 text-brand-600" />
                    <span>لديك كوبون خصم؟</span>
                  </span>
                  {appliedCoupon && (
                    <span className="text-[11px] font-bold text-emerald-700 font-mono">
                      {appliedCoupon.code} مُفعّل
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    disabled={Boolean(appliedCoupon)}
                    placeholder="أدخل كود الكوبون (مثال: MODANA10)"
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold uppercase focus:outline-none focus:border-brand-600 disabled:opacity-70"
                  />
                  {appliedCoupon ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponInput('');
                      }}
                      className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold whitespace-nowrap"
                    >
                      إزالة
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={validatingCoupon || !couponInput.trim()}
                      onClick={handleApplyCoupon}
                      className="px-3.5 py-2 rounded-lg bg-[#13111C] hover:bg-brand-600 disabled:opacity-45 text-white text-xs font-bold whitespace-nowrap transition-colors"
                    >
                      {validatingCoupon ? 'تحقق...' : 'تطبيق'}
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <h4 className="font-bold text-sm text-slate-900">بيانات الاستلام والدفع عند التوصيل</h4>

                {customer && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                    <Gift className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      تمت تعبئة بيانات الشحن لحسابك ({customer.name}) — ستكسب نقاط ولاء تلقائياً مع هذا الطلب.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل</label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="سارة الأحمد"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-brand-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الهاتف</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="09xxxxxxxx"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-brand-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">منطقة التوصيل</label>
                  <select
                    value={deliveryZone}
                    onChange={(e) => setDeliveryZone(e.target.value as 'city' | 'suburb' | 'province')}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-brand-600"
                  >
                    <option value="city">
                      وسط المدينة ({settings.deliveryFeeCity.toFixed(2)} {settings.currency})
                    </option>
                    <option value="suburb">
                      الضواحي والأطراف ({settings.deliveryFeeSuburb.toFixed(2)} {settings.currency})
                    </option>
                    <option value="province">
                      محافظات أخرى ({settings.deliveryFeeProvince.toFixed(2)} {settings.currency})
                    </option>
                  </select>
                </div>

                {settings.freeDeliveryMinOrder > 0 && (
                  <div
                    className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 tabular-nums ${
                      freeDeliveryEligible
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-sky-50 text-sky-800 border border-sky-200'
                    }`}
                  >
                    <Truck className="w-4 h-4 shrink-0" />
                    {freeDeliveryEligible ? (
                      <span>تهانينا! طلبك مؤهل للتوصيل المجاني بالكامل.</span>
                    ) : (
                      <span>
                        أضف قطعاً بقيمة{' '}
                        <strong className="font-mono">
                          {remainingForFreeDelivery.toFixed(2)} {settings.currency}
                        </strong>{' '}
                        للحصول على توصيل مجاني.
                      </span>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">العنوان التفصيلي</label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="الحي، الشارع، رقم البناء..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات للمندوب (اختياري)</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="مثال: وقت التوصيل المناسب"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>مجموع القطع</span>
                    <span className="font-mono font-semibold">
                      {subtotal.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                  {couponDiscount > 0 && appliedCoupon && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>خصم كوبون ({appliedCoupon.code})</span>
                      <span className="font-mono font-bold">
                        -{couponDiscount.toFixed(2)} {settings.currency}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>أجور التوصيل</span>
                    <span className="font-mono font-semibold">
                      {freeDeliveryEligible ? (
                        <span className="text-emerald-700 font-bold">مجاني</span>
                      ) : (
                        `${deliveryFee.toFixed(2)} ${settings.currency}`
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                    <span>الإجمالي عند الاستلام</span>
                    <span className="font-mono text-brand-700">
                      {total.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                </div>

                {isOfflineMode && (
                  <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                    <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>وضع الأوفلاين: سيُحفظ طلبك محلياً ويُرسل تلقائياً فور عودة الاتصال.</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {submitting
                    ? 'جاري إرسال الطلب...'
                    : isOfflineMode
                    ? 'حفظ الطلب محلياً (أوفلاين)'
                    : 'تأكيد وإرسال الطلب'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
