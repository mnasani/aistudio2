import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  Camera,
  CheckCircle2,
  CreditCard,
  Gift,
  Landmark,
  LayoutGrid,
  List,
  Lock,
  Minus,
  Percent,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBag,
  Ticket,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { api, isConnectionFailure } from '../../lib/api';
import { useNetwork } from '../../context/NetworkContext';
import { useToast } from '../../context/ToastContext';
import {
  getCartKey,
  getProductPriceRange,
  getVariantPricing,
  isProductBestSeller,
  type AppSettings,
  type CartItem,
  type Customer,
  type Invoice,
  type Product,
  type ProductVariant,
  type ValidatedCoupon,
} from '../../types';
import { ProductVisual } from '../common/ProductVisual';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface POSTabProps {
  products: Product[];
  customers: Customer[];
  settings: AppSettings;
  canApplyDiscount?: boolean;
  onSaleComplete: (invoice: Invoice) => void;
  onOfflineSale?: (offlineInvoice: Invoice, soldItems: { productId: number; qty: number }[]) => void;
}

interface ScanFeedback {
  type: 'success' | 'error';
  message: string;
}

type ViewMode = 'grid' | 'list';
type SortOption = 'default' | 'best' | 'price_asc' | 'price_desc' | 'stock_desc';
type DiscountType = 'percent' | 'fixed';

const CATEGORIES = ['الكل', 'نسائي', 'رجالي', 'أطفال', 'أحذية', 'إكسسوارات'] as const;
const PERCENT_PRESETS = [5, 10, 15, 20] as const;
const FIXED_PRESETS = [5, 10, 20, 50] as const;

function normalizeBarcode(value: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  return value
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
    .trim()
    .toLowerCase();
}

export function POSTab({
  products,
  customers,
  settings,
  canApplyDiscount = true,
  onSaleComplete,
  onOfflineSale,
}: POSTabProps) {
  const { showToast } = useToast();
  const { isOfflineMode, enqueuePosSale } = useNetwork();
  const [barcodeInput, setBarcodeInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('الكل');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'list' : 'grid'
  );
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<ValidatedCoupon | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [redeemPointsInput, setRedeemPointsInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'نقدي (كاش)' | 'بطاقة بنكية' | 'تحويل بنكي'>('نقدي (كاش)');
  const [submitting, setSubmitting] = useState(false);
  const [variantPickerProduct, setVariantPickerProduct] = useState<Product | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      barcodeInputRef.current?.focus();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
      } else if (e.key === 'Escape' && mobileCartOpen) {
        setMobileCartOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileCartOpen]);

  const cartQtyById = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cart) {
      map.set(item.id, (map.get(item.id) || 0) + item.qty);
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (onlyInStock && p.stock <= 0) return false;
      const matchCat = selectedCategory === 'الكل' || p.category === selectedCategory;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.subType.toLowerCase().includes(q) ||
        Boolean(
          p.variants?.some((v) => v.size.toLowerCase().includes(q) || v.color.toLowerCase().includes(q))
        );
      return matchCat && matchQ;
    });

    if (sortBy === 'best') {
      return [...list].sort((a, b) => b.soldCount - a.soldCount);
    }
    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => getProductPriceRange(a).minPrice - getProductPriceRange(b).minPrice);
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => getProductPriceRange(b).minPrice - getProductPriceRange(a).minPrice);
    }
    if (sortBy === 'stock_desc') {
      return [...list].sort((a, b) => b.stock - a.stock);
    }
    return list;
  }, [products, search, selectedCategory, onlyInStock, sortBy]);

  const addToCart = useCallback(
    (product: Product, explicitVariant?: ProductVariant | null): boolean => {
      if (product.stock <= 0) {
        showToast(`نفدت الكمية من "${product.name}"`, 'error');
        return false;
      }

      if (explicitVariant === undefined && product.variants && product.variants.length > 1) {
        setVariantPickerProduct(product);
        return false;
      }

      const chosenVariant =
        explicitVariant ?? (product.variants && product.variants.length === 1 ? product.variants[0] : null);
      const maxStock = chosenVariant ? chosenVariant.stock : product.stock;
      if (maxStock <= 0) {
        showToast(`نفدت الكمية من هذا المقاس/اللون`, 'error');
        return false;
      }

      const key = getCartKey(product.id, chosenVariant?.id ?? null);
      const existingItem = cart.find((i) => (i.cartKey || getCartKey(i.id, i.variantId)) === key);
      if (existingItem && existingItem.qty >= maxStock) {
        showToast('لا توجد كمية إضافية في المخزون لهذا الخيار', 'error');
        return false;
      }

      const pricing = getVariantPricing(product, chosenVariant);
      const sizeLabel = chosenVariant ? chosenVariant.size : product.size;
      const colorLabel = chosenVariant ? chosenVariant.color : product.color;

      setCart((prev) => {
        const existing = prev.find((i) => (i.cartKey || getCartKey(i.id, i.variantId)) === key);
        if (existing) {
          if (existing.qty >= maxStock) return prev;
          return prev.map((i) =>
            (i.cartKey || getCartKey(i.id, i.variantId)) === key ? { ...i, qty: i.qty + 1 } : i
          );
        }
        return [
          ...prev,
          {
            id: product.id,
            variantId: chosenVariant ? chosenVariant.id : null,
            cartKey: key,
            code: product.code,
            name: product.name,
            category: product.category,
            subType: product.subType,
            size: sizeLabel,
            color: colorLabel,
            colorHex: chosenVariant?.colorHex,
            price: pricing.effectivePrice,
            originalPrice: pricing.regularPrice,
            cost: product.cost,
            qty: 1,
            image: product.image,
          },
        ];
      });
      return true;
    },
    [cart, showToast]
  );

  const handleBarcodeMatch = useCallback(
    (rawCode: string) => {
      const normalized = normalizeBarcode(rawCode);
      if (!normalized) return;

      const compact = normalized.replace(/[-\s]/g, '');
      const matched =
        products.find((p) => p.code.trim().toLowerCase() === normalized) ||
        products.find((p) => p.code.trim().toLowerCase().replace(/[-\s]/g, '') === compact);

      if (!matched) {
        const msg = `لم يتم العثور على منتج بالباركود "${rawCode.trim()}"`;
        setScanFeedback({ type: 'error', message: msg });
        showToast(msg, 'error');
        barcodeInputRef.current?.select();
        return;
      }

      if (matched.variants && matched.variants.length > 1) {
        setVariantPickerProduct(matched);
        setScanFeedback({ type: 'success', message: `اختر المقاس واللون لـ ${matched.name}` });
        setBarcodeInput('');
        return;
      }

      const added = addToCart(matched);
      if (!added) {
        setScanFeedback({
          type: 'error',
          message:
            matched.stock <= 0
              ? `نفدت الكمية من ${matched.name} (${matched.code})`
              : `وصلت للحد الأقصى المتوفر من ${matched.name}`,
        });
        return;
      }

      const msg = `تمت إضافة ${matched.name} (${matched.code}) إلى السلة`;
      setScanFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      setBarcodeInput('');
      barcodeInputRef.current?.focus();
    },
    [addToCart, products, showToast]
  );

  function handleBarcodeSubmit(e: FormEvent) {
    e.preventDefault();
    handleBarcodeMatch(barcodeInput);
  }

  function updateQty(cartKey: string, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => {
          const itemKey = i.cartKey || getCartKey(i.id, i.variantId);
          if (itemKey !== cartKey) return i;
          const next = i.qty + delta;
          const prod = products.find((p) => p.id === i.id);
          const matchedVariant = i.variantId ? prod?.variants?.find((v) => v.id === i.variantId) : null;
          const maxStock = matchedVariant ? matchedVariant.stock : prod?.stock;
          if (maxStock !== undefined && next > maxStock) {
            showToast('تجاوزت الكمية المتوفرة في المخزون', 'error');
            return i;
          }
          return { ...i, qty: next };
        })
        .filter((i) => i.qty > 0)
    );
  }

  const cartItemsCount = cart.reduce((s, i) => s + i.qty, 0);
  const subtotal = Number(cart.reduce((s, i) => s + i.price * i.qty, 0).toFixed(2));
  const parsedDiscountInput = canApplyDiscount ? Math.max(0, parseFloat(discountValue) || 0) : 0;
  const effectivePercent = discountType === 'percent' ? Math.min(100, parsedDiscountInput) : 0;
  const manualDiscount = canApplyDiscount
    ? discountType === 'percent'
      ? Number(((subtotal * effectivePercent) / 100).toFixed(2))
      : Number(Math.min(subtotal, parsedDiscountInput).toFixed(2))
    : 0;

  const matchedCustomer = useMemo(() => {
    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();
    if (!trimmedName && !trimmedPhone) return null;
    if (trimmedPhone) {
      const byPhone = customers.find((c) => c.phone && c.phone === trimmedPhone);
      if (byPhone) return byPhone;
    }
    if (trimmedName) {
      return customers.find((c) => c.name === trimmedName) || null;
    }
    return null;
  }, [customers, customerName, customerPhone]);

  // Recalculate coupon discount dynamically as cart subtotal changes
  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || subtotal <= 0) return 0;
    if (appliedCoupon.minOrder > 0 && subtotal < appliedCoupon.minOrder) return 0;
    const raw =
      appliedCoupon.discountType === 'percent'
        ? (subtotal * appliedCoupon.discountValue) / 100
        : appliedCoupon.discountValue;
    return Number(Math.min(subtotal, raw).toFixed(2));
  }, [appliedCoupon, subtotal]);

  const maxRedeemablePoints = useMemo(() => {
    if (!matchedCustomer || matchedCustomer.loyaltyPoints <= 0 || settings.loyaltyRedeemRate <= 0) return 0;
    const remainingBeforeLoyalty = Math.max(0, subtotal - manualDiscount - couponDiscount);
    const maxByTotal = Math.ceil(remainingBeforeLoyalty / settings.loyaltyRedeemRate);
    return Math.max(0, Math.min(matchedCustomer.loyaltyPoints, maxByTotal));
  }, [matchedCustomer, settings.loyaltyRedeemRate, subtotal, manualDiscount, couponDiscount]);

  const parsedRedeemPoints = matchedCustomer
    ? Math.min(maxRedeemablePoints, Math.max(0, parseInt(redeemPointsInput, 10) || 0))
    : 0;
  const loyaltyDiscount =
    parsedRedeemPoints > 0 ? Number((parsedRedeemPoints * settings.loyaltyRedeemRate).toFixed(2)) : 0;

  const appliedDiscount = Number(Math.min(subtotal, manualDiscount + couponDiscount + loyaltyDiscount).toFixed(2));
  const total = Number(Math.max(0, subtotal - appliedDiscount).toFixed(2));

  function handleDiscountTypeChange(nextType: DiscountType) {
    if (nextType === discountType) return;
    setDiscountType(nextType);
    setDiscountValue('');
  }

  function handleDiscountInputChange(raw: string) {
    if (raw === '') {
      setDiscountValue('');
      return;
    }
    const num = parseFloat(raw);
    if (!Number.isFinite(num) || num < 0) return;
    if (discountType === 'percent' && num > 100) {
      setDiscountValue('100');
      return;
    }
    setDiscountValue(raw);
  }

  async function handleApplyCoupon() {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) return;
    if (subtotal <= 0) {
      showToast('أضف منتجات إلى السلة أولاً قبل تطبيق الكوبون', 'error');
      return;
    }
    setValidatingCoupon(true);
    try {
      const res = await api.validateAdminCoupon(trimmed, subtotal);
      setAppliedCoupon(res.coupon);
      setCouponInput(res.coupon.code);
      showToast(
        `تم تطبيق الكوبون ${res.coupon.code} (خصم ${res.coupon.discountAmount.toFixed(2)} ${settings.currency})`,
        'success'
      );
    } catch (err) {
      setAppliedCoupon(null);
      showToast(err instanceof Error ? err.message : 'كود الكوبون غير صالح', 'error');
    } finally {
      setValidatingCoupon(false);
    }
  }

  function saveSaleOffline() {
    const offlineId = 'OFF-INV-' + Math.floor(100000 + Math.random() * 900000);
    const now = new Date();
    const finalCustomer = customerName.trim() || 'عميل نقدي (المحل)';
    const soldItems = cart.map((i) => ({ productId: i.id, variantId: i.variantId ?? null, qty: i.qty }));

    enqueuePosSale({
      id: offlineId,
      summary: `فاتورة كاشير — ${finalCustomer} (${cartItemsCount} قطعة)`,
      total,
      currency: settings.currency,
      payload: {
        customer: customerName.trim(),
        customerPhone: customerPhone.trim(),
        paymentMethod,
        discount: manualDiscount,
        couponCode: appliedCoupon ? appliedCoupon.code : '',
        redeemPoints: parsedRedeemPoints,
        items: soldItems,
      },
    });

    const localInvoice: Invoice = {
      id: offlineId,
      date: now.toLocaleString('ar-EG'),
      rawDate: now.toISOString().split('T')[0],
      customer: `${finalCustomer} (حفظ أوفلاين)`,
      paymentMethod,
      subtotal,
      discount: appliedDiscount,
      total,
      status: 'مكتملة',
      couponCode: appliedCoupon ? appliedCoupon.code : '',
      loyaltyPointsUsed: parsedRedeemPoints,
      loyaltyPointsEarned: 0,
      items: cart.map((i) => ({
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

    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setDiscountValue('');
    setCouponInput('');
    setAppliedCoupon(null);
    setRedeemPointsInput('');
    setScanFeedback(null);
    setMobileCartOpen(false);
    showToast('تم حفظ الفاتورة محلياً (وضع الأوفلاين) وستُرفع لقاعدة البيانات فور عودة الاتصال', 'warning');
    onOfflineSale?.(localInvoice, soldItems);
  }

  async function handleCheckout() {
    if (cart.length === 0) {
      showToast('السلة فارغة! أضف قطعاً أولاً', 'error');
      return;
    }
    if (appliedCoupon && appliedCoupon.minOrder > 0 && subtotal < appliedCoupon.minOrder) {
      showToast(
        `الحد الأدنى للكوبون ${appliedCoupon.code} هو ${appliedCoupon.minOrder.toFixed(2)} ${settings.currency}`,
        'error'
      );
      return;
    }

    if (isOfflineMode) {
      saveSaleOffline();
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.posCheckout({
        customer: customerName.trim(),
        customerPhone: customerPhone.trim(),
        paymentMethod,
        discount: manualDiscount,
        couponCode: appliedCoupon ? appliedCoupon.code : '',
        redeemPoints: parsedRedeemPoints,
        items: cart.map((i) => ({ productId: i.id, variantId: i.variantId ?? null, qty: i.qty })),
      });
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscountValue('');
      setCouponInput('');
      setAppliedCoupon(null);
      setRedeemPointsInput('');
      setScanFeedback(null);
      setMobileCartOpen(false);
      showToast('تم إتمام البيع وترحيل المبلغ للمحاسبة بنجاح', 'success');
      onSaleComplete(res.invoice);
    } catch (err) {
      if (isConnectionFailure(err)) {
        saveSaleOffline();
      } else {
        showToast(err instanceof Error ? err.message : 'تعذر إتمام عملية البيع', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleCustomerSelect(val: string) {
    setCustomerName(val);
    setRedeemPointsInput('');
    const matched = customers.find((c) => c.name === val);
    if (matched) setCustomerPhone(matched.phone);
  }

  function resetFilters() {
    setSearch('');
    setSelectedCategory('الكل');
    setOnlyInStock(false);
    setSortBy('default');
  }

  function renderCartPanel(isMobileSheet: boolean) {
    return (
      <div
        className={`bg-white border border-slate-200 flex flex-col overflow-hidden ${
          isMobileSheet
            ? 'w-full max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-2xl shadow-2xl'
            : 'w-full lg:w-96 xl:w-[400px] h-full rounded-2xl shrink-0'
        }`}
      >
        <div className="p-4 bg-[#13111C] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="w-4 h-4 text-brand-400 shrink-0" />
            <h3 className="font-bold text-sm truncate">فاتورة البيع الحالية</h3>
            {cartItemsCount > 0 && (
              <span className="font-mono text-xs text-slate-300 tabular-nums">({cartItemsCount})</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setDiscountValue('');
                  setAppliedCoupon(null);
                  setCouponInput('');
                  setRedeemPointsInput('');
                }}
                className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>إفراغ</span>
              </button>
            )}
            {isMobileSheet && (
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                aria-label="إغلاق الفاتورة"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/80">
          {/* Customer & Loyalty */}
          <div className="p-3 bg-slate-50 space-y-2">
            <input
              type="text"
              list="pos-customers-list"
              value={customerName}
              onChange={(e) => handleCustomerSelect(e.target.value)}
              placeholder="اسم العميل (اختياري أو اختر من الدليل)"
              className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-brand-600"
            />
            <datalist id="pos-customers-list">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
            {customerName.trim().length > 0 && (
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="رقم هاتف العميل (اختياري)"
                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:border-brand-600"
              />
            )}
            {matchedCustomer && (
              <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 space-y-2 tabular-nums">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-amber-900 inline-flex items-center gap-1">
                    <Gift className="w-3.5 h-3.5 text-amber-600" />
                    <span>نقاط الولاء:</span>
                  </span>
                  <span className="font-mono font-extrabold text-amber-800">
                    {matchedCustomer.loyaltyPoints} نقطة (
                    {(matchedCustomer.loyaltyPoints * settings.loyaltyRedeemRate).toFixed(2)} {settings.currency})
                  </span>
                </div>
                {matchedCustomer.loyaltyPoints > 0 && cart.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={maxRedeemablePoints}
                      step="1"
                      value={redeemPointsInput}
                      onChange={(e) => setRedeemPointsInput(e.target.value)}
                      placeholder={`استبدال (حتى ${maxRedeemablePoints})`}
                      className="flex-1 px-2.5 py-1 bg-white border border-amber-200 rounded-lg text-[11px] font-mono font-bold focus:outline-none focus:border-amber-500"
                      aria-label="عدد نقاط الولاء للاستبدال"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRedeemPointsInput(
                          parsedRedeemPoints > 0 ? '' : String(maxRedeemablePoints)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold whitespace-nowrap transition-colors"
                    >
                      {parsedRedeemPoints > 0 ? 'إلغاء' : 'استبدال الكل'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cart Items */}
          <div className="p-3 space-y-2">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-slate-400 py-7 space-y-2">
                <ShoppingBag className="w-7 h-7 opacity-40" />
                <p className="text-xs text-center">اختر القطع أو امسح الباركود لإضافتها للفاتورة</p>
              </div>
            ) : (
              cart.map((item) => {
                const key = item.cartKey || getCartKey(item.id, item.variantId);
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-slate-50 border border-slate-200/80"
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-white">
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
                      <h5 className="text-xs font-bold text-slate-900 truncate">{item.name}</h5>
                      <p className="text-[11px] text-slate-500 tabular-nums truncate">
                        <span className="font-mono font-semibold text-slate-700">{item.size}</span> · {item.color} ·{' '}
                        <span className="font-mono font-bold text-brand-700">
                          {item.price.toFixed(2)} {settings.currency}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQty(key, -1)}
                        className="w-7 h-7 rounded hover:bg-slate-100 flex items-center justify-center text-slate-600"
                        aria-label="إنقاص الكمية"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-mono font-bold tabular-nums">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(key, 1)}
                        className="w-7 h-7 rounded hover:bg-slate-100 flex items-center justify-center text-slate-600"
                        aria-label="زيادة الكمية"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Discount & Coupon Controls (scroll cleanly with cart so checkout button never clips) */}
          <div className="p-3 bg-slate-50/70 space-y-2.5 tabular-nums">
            {canApplyDiscount ? (
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                    <Percent className="w-3.5 h-3.5 text-brand-600" />
                    <span>خصم السلة</span>
                  </span>

                  <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleDiscountTypeChange('percent')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors ${
                        discountType === 'percent'
                          ? 'bg-[#13111C] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      نسبة (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDiscountTypeChange('fixed')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors ${
                        discountType === 'fixed'
                          ? 'bg-[#13111C] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      مبلغ ({settings.currency})
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      min={0}
                      max={discountType === 'percent' ? 100 : undefined}
                      step={discountType === 'percent' ? '1' : '0.5'}
                      value={discountValue}
                      onChange={(e) => handleDiscountInputChange(e.target.value)}
                      placeholder={discountType === 'percent' ? '0%' : `0.00 ${settings.currency}`}
                      className="w-full pl-9 pr-3 py-1.5 text-left font-mono bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold focus:outline-none focus:bg-white focus:border-brand-600"
                      aria-label="قيمة الخصم على السلة"
                    />
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono font-bold text-slate-400 pointer-events-none">
                      {discountType === 'percent' ? '%' : settings.currency}
                    </span>
                  </div>

                  {discountValue !== '' && (
                    <button
                      type="button"
                      onClick={() => setDiscountValue('')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 text-[11px] font-bold whitespace-nowrap transition-colors"
                      title="إزالة الخصم"
                    >
                      إزالة
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {(discountType === 'percent' ? PERCENT_PRESETS : FIXED_PRESETS).map((preset) => {
                    const isSelected = parsedDiscountInput === preset && discountValue !== '';
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDiscountValue(String(preset))}
                        className={`py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {discountType === 'percent' ? `${preset}%` : `${preset} ${settings.currency}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center gap-2 text-[11px] text-slate-500">
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>تطبيق الخصم اليدوي على السلة مقيّد بحسابك</span>
              </div>
            )}

            {/* Coupon Code Box */}
            <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                  <Ticket className="w-3.5 h-3.5 text-brand-600" />
                  <span>كوبون خصم</span>
                </span>
                {appliedCoupon && (
                  <span className="text-[11px] font-bold text-emerald-700 font-mono">
                    {appliedCoupon.code} (-{couponDiscount.toFixed(2)} {settings.currency})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="MODANA10"
                  disabled={Boolean(appliedCoupon)}
                  className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold uppercase focus:outline-none focus:bg-white focus:border-brand-600 disabled:opacity-70"
                  aria-label="كود كوبون الخصم"
                />
                {appliedCoupon ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold whitespace-nowrap"
                  >
                    إزالة
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={validatingCoupon || !couponInput.trim() || cart.length === 0}
                    onClick={handleApplyCoupon}
                    className="px-3 py-1.5 rounded-lg bg-[#13111C] hover:bg-brand-600 disabled:opacity-45 text-white text-[11px] font-bold whitespace-nowrap transition-colors"
                  >
                    {validatingCoupon ? '...' : 'تطبيق'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Pinned Checkout Footer — always visible on every viewport height */}
        <div className="p-3.5 bg-slate-50 border-t border-slate-200 space-y-2.5 tabular-nums shrink-0 shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.08)]">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>المجموع الفرعي</span>
              <span className="font-mono font-bold">
                {subtotal.toFixed(2)} {settings.currency}
              </span>
            </div>

            {appliedDiscount > 0 && (
              <div className="space-y-0.5 text-[11px] text-emerald-700 font-semibold">
                {manualDiscount > 0 && (
                  <div className="flex items-center justify-between">
                    <span>
                      خصم السلة
                      {discountType === 'percent' && effectivePercent > 0 ? ` (${effectivePercent}%)` : ''}
                    </span>
                    <span className="font-mono font-bold">
                      -{manualDiscount.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                )}
                {couponDiscount > 0 && appliedCoupon && (
                  <div className="flex items-center justify-between">
                    <span>خصم كوبون ({appliedCoupon.code})</span>
                    <span className="font-mono font-bold">
                      -{couponDiscount.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                )}
                {loyaltyDiscount > 0 && (
                  <div className="flex items-center justify-between text-amber-700">
                    <span>استبدال {parsedRedeemPoints} نقطة ولاء</span>
                    <span className="font-mono font-bold">
                      -{loyaltyDiscount.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">الإجمالي النهائي</span>
              <span className="text-xl font-extrabold font-mono text-brand-700">
                {total.toFixed(2)} {settings.currency}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { value: 'نقدي (كاش)', label: 'نقدي', icon: Banknote },
                { value: 'بطاقة بنكية', label: 'بطاقة', icon: CreditCard },
                { value: 'تحويل بنكي', label: 'تحويل', icon: Landmark },
              ] as const
            ).map((pm) => {
              const Icon = pm.icon;
              const active = paymentMethod === pm.value;
              return (
                <button
                  key={pm.value}
                  type="button"
                  onClick={() => setPaymentMethod(pm.value)}
                  className={`py-2 px-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    active
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{pm.label}</span>
                </button>
              );
            })}
          </div>

          {isOfflineMode && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>وضع الأوفلاين: ستُحفظ الفاتورة محلياً وتُزامَن تلقائياً عند عودة الاتصال.</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting || cart.length === 0}
            onClick={handleCheckout}
            className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {submitting
                ? 'جاري إصدار الفاتورة...'
                : isOfflineMode
                ? 'حفظ الفاتورة (وضع الأوفلاين)'
                : 'إتمام البيع وإصدار الفاتورة'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="lg:h-full flex flex-col lg:flex-row gap-5 min-h-0">
      {/* Product Picker */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 gap-3.5">
        {/* Compact Controls Bar: Barcode + Search + Filters + View Mode */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 shrink-0">
          {/* Fast Barcode Entry & Scanner Row */}
          <form onSubmit={handleBarcodeSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <ScanBarcode className="w-4 h-4 text-brand-600 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={barcodeInputRef}
                type="text"
                dir="ltr"
                autoComplete="off"
                value={barcodeInput}
                onChange={(e) => {
                  setBarcodeInput(e.target.value);
                  if (scanFeedback) setScanFeedback(null);
                }}
                placeholder="امسح أو أدخل الباركود (مثال: MD-101) ثم Enter"
                className="w-full pr-10 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-right placeholder:font-sans focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>

            <button
              type="submit"
              disabled={!barcodeInput.trim()}
              className="px-3.5 py-2 rounded-xl bg-[#13111C] hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
            >
              إضافة
            </button>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Camera className="w-4 h-4 text-brand-600" />
              <span>مسح بالكاميرا</span>
            </button>
          </form>

          {scanFeedback && (
            <div
              className={`flex items-center gap-1.5 text-xs font-medium px-1 ${
                scanFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {scanFeedback.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{scanFeedback.message}</span>
            </div>
          )}

          {/* Search + Sort + In-Stock + Grid/List Toggle */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم، الكود، المقاس، أو اللون..."
                className="w-full pr-9 pl-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:bg-white focus:border-brand-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="مسح البحث"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="ترتيب المنتجات"
              className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand-600 shrink-0"
            >
              <option value="default">الترتيب الافتراضي</option>
              <option value="best">الأكثر مبيعاً</option>
              <option value="price_asc">السعر: الأقل أولاً</option>
              <option value="price_desc">السعر: الأعلى أولاً</option>
              <option value="stock_desc">المخزون: الأعلى أولاً</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlyInStock((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                onlyInStock
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              المتوفر فقط
            </button>

            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                  viewMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
                aria-label="عرض شبكي"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">شبكة</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                  viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
                aria-label="عرض قائمة"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">قائمة</span>
              </button>
            </div>
          </div>

          {/* Categories + Count */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#13111C] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold whitespace-nowrap shrink-0 tabular-nums hidden sm:inline">
              {filteredProducts.length} / {products.length} منتج
            </span>
          </div>
        </div>

        {/* Dedicated Scrollable Product Catalog Wrapper (prevents CSS Grid row compression) */}
        <div className="flex-1 min-h-0 lg:overflow-y-auto pb-24 lg:pb-4">
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-bold text-slate-700">لا توجد منتجات مطابقة لخيارات البحث الحالية</p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
              >
                إعادة ضبط الفلاتر
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5 auto-rows-max content-start">
              {filteredProducts.map((p) => {
                const outOfStock = p.stock <= 0;
                const priceRange = getProductPriceRange(p);
                const hasOffer = priceRange.maxDiscount > 0;
                const isBest = isProductBestSeller(p);
                const qtyInCart = cartQtyById.get(p.id) || 0;
                const hasMultiVariants = Boolean(p.variants && p.variants.length > 1);
                const singleKey = getCartKey(p.id, p.variants?.length === 1 ? p.variants[0].id : null);

                return (
                  <div
                    key={p.id}
                    className={`bg-white border rounded-xl overflow-hidden flex flex-col transition-all ${
                      outOfStock
                        ? 'opacity-60 border-slate-200'
                        : qtyInCart > 0
                        ? 'border-brand-500 shadow-xs'
                        : 'border-slate-200 hover:border-brand-500 hover:shadow-sm'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(p)}
                      className={`text-right flex-1 flex flex-col group ${
                        outOfStock ? 'cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <div className="h-36 w-full relative overflow-hidden border-b border-slate-100 bg-slate-50 shrink-0">
                        <ProductVisual
                          image={p.image}
                          name={p.name}
                          category={p.category}
                          subType={p.subType}
                          color={p.color}
                          code={p.code}
                          className="transition-transform duration-300 group-hover:scale-105"
                        />
                        {qtyInCart > 0 && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-[#13111C]/90 text-white text-[11px] font-mono font-bold tabular-nums">
                            في السلة: {qtyInCart}
                          </span>
                        )}
                      </div>

                      <div className="p-3 space-y-1.5 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="font-mono truncate">{p.code}</span>
                          <span
                            className={`font-bold tabular-nums whitespace-nowrap shrink-0 ${
                              p.stock === 0
                                ? 'text-rose-600'
                                : p.stock < settings.lowStockThreshold
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {p.stock > 0 ? `متوفر ${p.stock}` : 'نفد'}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-xs sm:text-[13px] leading-snug line-clamp-2 min-h-[2.25rem]">
                          {p.name}
                        </h4>
                        <p className="text-[11px] text-slate-500 truncate">
                          {hasMultiVariants
                            ? `${p.variants!.length} خيارات (مقاس/لون)`
                            : `${p.size} · ${p.color}`}
                          {isBest ? ' · الأكثر مبيعاً' : ''}
                        </p>
                      </div>
                    </button>

                    <div className="px-3 py-2.5 border-t border-slate-100 flex items-center justify-between gap-2 tabular-nums bg-slate-50/50">
                      <div className="min-w-0">
                        <span className="font-extrabold font-mono text-brand-700 text-sm block leading-tight">
                          {priceRange.hasRange ? `من ${priceRange.minPrice.toFixed(2)}` : priceRange.minPrice.toFixed(2)}{' '}
                          {settings.currency}
                        </span>
                        {!hasMultiVariants && hasOffer && (
                          <span className="text-[10px] font-mono text-slate-400 line-through">
                            {p.price.toFixed(2)}
                          </span>
                        )}
                      </div>

                      {qtyInCart > 0 && !hasMultiVariants ? (
                        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateQty(singleKey, -1)}
                            className="w-6 h-6 rounded hover:bg-slate-100 flex items-center justify-center text-slate-600"
                            aria-label="إنقاص"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-xs font-mono font-bold">{qtyInCart}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(singleKey, 1)}
                            className="w-6 h-6 rounded hover:bg-slate-100 flex items-center justify-center text-slate-600"
                            aria-label="زيادة"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(p)}
                          className="w-8 h-8 rounded-lg bg-[#13111C] hover:bg-brand-600 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors"
                          aria-label={`إضافة ${p.name} للسلة`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredProducts.map((p) => {
                const outOfStock = p.stock <= 0;
                const priceRange = getProductPriceRange(p);
                const hasOffer = priceRange.maxDiscount > 0;
                const isBest = isProductBestSeller(p);
                const qtyInCart = cartQtyById.get(p.id) || 0;
                const hasMultiVariants = Boolean(p.variants && p.variants.length > 1);
                const singleKey = getCartKey(p.id, p.variants?.length === 1 ? p.variants[0].id : null);

                return (
                  <div
                    key={p.id}
                    className={`bg-white border rounded-xl p-2.5 sm:p-3 flex items-center gap-3 transition-colors ${
                      outOfStock
                        ? 'opacity-60 border-slate-200'
                        : qtyInCart > 0
                        ? 'border-brand-500 bg-brand-50/20'
                        : 'border-slate-200 hover:border-brand-500'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(p)}
                      className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0 disabled:cursor-not-allowed"
                    >
                      <ProductVisual
                        image={p.image}
                        name={p.name}
                        category={p.category}
                        subType={p.subType}
                        color={p.color}
                        compact
                      />
                    </button>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(p)}
                      className="flex-1 min-w-0 text-right space-y-1 disabled:cursor-not-allowed"
                    >
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono">{p.code}</span>
                        <span>·</span>
                        <span className="truncate">{p.category}</span>
                        {isBest && (
                          <>
                            <span>·</span>
                            <span className="text-brand-700 font-bold whitespace-nowrap">الأكثر مبيعاً</span>
                          </>
                        )}
                      </div>
                      <h4 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug line-clamp-2">
                        {p.name}
                      </h4>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums">
                        <span className="text-slate-500">
                          {hasMultiVariants
                            ? `${p.variants!.length} خيارات (مقاس/لون)`
                            : `${p.size} · ${p.color}`}
                        </span>
                        <span
                          className={`font-bold ${
                            p.stock === 0
                              ? 'text-rose-600'
                              : p.stock < settings.lowStockThreshold
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {p.stock > 0 ? `متوفر ${p.stock}` : 'نفد'}
                        </span>
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-2 shrink-0 tabular-nums">
                      <div className="text-left">
                        <span className="font-extrabold font-mono text-brand-700 text-sm block leading-none">
                          {priceRange.hasRange ? `من ${priceRange.minPrice.toFixed(2)}` : priceRange.minPrice.toFixed(2)}{' '}
                          {settings.currency}
                        </span>
                        {!hasMultiVariants && hasOffer && (
                          <span className="text-[10px] font-mono text-slate-400 line-through">
                            {p.price.toFixed(2)}
                          </span>
                        )}
                      </div>

                      {qtyInCart > 0 && !hasMultiVariants ? (
                        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => updateQty(singleKey, -1)}
                            className="w-7 h-7 rounded hover:bg-slate-100 flex items-center justify-center text-slate-600"
                            aria-label="إنقاص"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-5 text-center text-xs font-mono font-bold">{qtyInCart}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(singleKey, 1)}
                            className="w-7 h-7 rounded hover:bg-slate-100 flex items-center justify-center text-slate-600"
                            aria-label="زيادة"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(p)}
                          className="px-3 py-1.5 rounded-lg bg-[#13111C] hover:bg-brand-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{hasMultiVariants ? 'اختيار' : 'إضافة'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Cashier Cart Panel */}
      <div className="hidden lg:flex h-full shrink-0">{renderCartPanel(false)}</div>

      {/* Mobile Sticky Bottom Cart Bar */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-[#13111C] text-white border-t border-slate-800 px-4 py-3 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 tabular-nums">
            <p className="text-[11px] text-slate-400">
              فاتورة البيع · <strong className="text-white font-mono">{cartItemsCount}</strong> قطعة
              {appliedDiscount > 0 && (
                <span className="text-emerald-400 font-semibold">
                  {' '}
                  · خصم {appliedDiscount.toFixed(2)} {settings.currency}
                </span>
              )}
            </p>
            <p className="text-base font-extrabold font-mono text-white leading-tight">
              {total.toFixed(2)} {settings.currency}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{cartItemsCount > 0 ? 'عرض الفاتورة والدفع' : 'فتح الفاتورة'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Cart Sheet Drawer */}
      {mobileCartOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="فاتورة البيع الحالية"
        >
          {renderCartPanel(true)}
        </div>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onClose={() => {
            setScannerOpen(false);
            barcodeInputRef.current?.focus();
          }}
          onDetected={handleBarcodeMatch}
        />
      )}

      {/* Quick POS Variant Picker Modal */}
      {variantPickerProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setVariantPickerProduct(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-bold text-slate-900 text-sm truncate">{variantPickerProduct.name}</h4>
                <p className="text-[11px] text-slate-500">اختر المقاس واللون لإضافته إلى الفاتورة</p>
              </div>
              <button
                type="button"
                onClick={() => setVariantPickerProduct(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 max-h-[65vh] overflow-y-auto space-y-2">
              {(variantPickerProduct.variants || []).map((v) => {
                const vp = getVariantPricing(variantPickerProduct, v);
                const disabled = v.stock <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      const ok = addToCart(variantPickerProduct, v);
                      if (ok) {
                        showToast(`تمت إضافة ${variantPickerProduct.name} (${v.size} · ${v.color})`, 'success');
                        setVariantPickerProduct(null);
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-right transition-colors ${
                      disabled
                        ? 'border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed'
                        : 'border-slate-200 bg-white hover:border-brand-600 hover:bg-brand-50/30'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 font-mono text-xs font-extrabold text-slate-900">
                        {v.size}
                      </span>
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: v.colorHex }}
                      />
                      <span className="text-xs font-bold text-slate-800 truncate">{v.color}</span>
                    </div>
                    <div className="text-left shrink-0 tabular-nums">
                      <div className="text-xs font-mono font-extrabold text-brand-700">
                        {vp.effectivePrice.toFixed(2)} {settings.currency}
                        {vp.discountPercent > 0 && (
                          <span className="text-[10px] text-rose-600 mr-1">(-{vp.discountPercent}%)</span>
                        )}
                      </div>
                      <div className={`text-[10px] font-bold ${disabled ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {disabled ? 'نفد' : `متوفر ${v.stock}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
