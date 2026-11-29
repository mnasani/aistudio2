import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Heart,
  PackageSearch,
  Share2,
  ShoppingBag,
  Star,
  Trash2,
  User,
  UserCheck,
} from 'lucide-react';
import { api } from '../../lib/api';
import { loadStoredCart, saveStoredCart } from '../../lib/cartStorage';
import { applySeoHead } from '../../lib/seoHead';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import {
  getCartKey,
  getProductPriceRange,
  getVariantPricing,
  type AppSettings,
  type AttributeSizeGroup,
  type CartItem,
  type Product,
  type ProductVariant,
} from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { ProductVisual } from '../common/ProductVisual';
import { CartDrawer } from './CartDrawer';
import { ProductQuickView } from './ProductQuickView';
import { SizeGuideModal, type SizeGuideTabKey } from './StoreModals';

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

export function WishlistPage() {
  const { showToast } = useToast();
  const { customer, wishlistIds, toggleWishlist, clearWishlist, refreshCustomer } = useCustomerAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [sizeGroups, setSizeGroups] = useState<AttributeSizeGroup[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const [cart, setCart] = useState<CartItem[]>(() => loadStoredCart());
  const [cartOpen, setCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [sizeGuideTab, setSizeGuideTab] = useState<SizeGuideTabKey>('clothing');
  const [copiedShare, setCopiedShare] = useState(false);
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'in_stock' | 'offers'>('all');

  useEffect(() => {
    saveStoredCart(cart);
  }, [cart]);

  async function loadData() {
    setLoading(true);
    try {
      const [prodRes, setRes, attrRes] = await Promise.all([
        api.getStoreProducts(),
        api.getStoreSettings(),
        api.getStoreAttributes().catch(() => null),
      ]);
      setProducts(prodRes.products);
      setSettings(setRes.settings);
      if (attrRes) setSizeGroups(attrRes.sizeGroups);
    } catch {
      showToast('تعذر تحميل بيانات المنتجات حالياً', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    applySeoHead({
      title: `قائمة الرغبات | ${settings.storeName}`,
      description: `استعرض المنتجات المحفوظة في قائمة رغباتك لدى متجر ${settings.storeName} وعد إليها لاحقاً بسهولة.`,
      keywords: `قائمة الرغبات, المفضلة, ${settings.storeName}`,
      robots: 'noindex, follow',
    });
  }, [settings.storeName]);

  const savedProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return wishlistIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [products, wishlistIds]);

  const filteredSaved = useMemo(() => {
    if (availabilityFilter === 'in_stock') {
      return savedProducts.filter((p) => p.stock > 0);
    }
    if (availabilityFilter === 'offers') {
      return savedProducts.filter((p) => getProductPriceRange(p).maxDiscount > 0);
    }
    return savedProducts;
  }, [savedProducts, availabilityFilter]);

  const inStockCount = useMemo(
    () => savedProducts.filter((p) => p.stock > 0).length,
    [savedProducts]
  );
  const offersCount = useMemo(
    () => savedProducts.filter((p) => getProductPriceRange(p).maxDiscount > 0).length,
    [savedProducts]
  );
  const totalEstimated = useMemo(
    () => savedProducts.reduce((sum, p) => sum + getProductPriceRange(p).minPrice, 0),
    [savedProducts]
  );

  function openContextSizeGuide(targetProduct?: Product | null) {
    if (targetProduct) {
      if (targetProduct.category === 'أحذية') {
        if (targetProduct.subType.includes('أطفال')) setSizeGuideTab('shoes_kids');
        else if (targetProduct.subType.includes('رجالي')) setSizeGuideTab('shoes_men');
        else setSizeGuideTab('shoes_women');
      } else if (targetProduct.subType.includes('بنطلون') || targetProduct.subType.includes('جينز')) {
        setSizeGuideTab('pants');
      } else {
        setSizeGuideTab('clothing');
      }
    } else {
      setSizeGuideTab('clothing');
    }
    setSizeGuideOpen(true);
  }

  function addToCart(product: Product, explicitVariant?: ProductVariant | null, silent = false): boolean {
    if (product.stock <= 0) return false;

    if (explicitVariant === undefined && product.variants && product.variants.length > 1) {
      if (!silent) {
        setQuickViewProduct(product);
      }
      return false;
    }

    const chosenVariant =
      explicitVariant ?? (product.variants && product.variants.length === 1 ? product.variants[0] : null);
    const maxStock = chosenVariant ? chosenVariant.stock : product.stock;
    if (maxStock <= 0) {
      if (!silent) showToast('عذراً، هذا المقاس/اللون غير متوفر حالياً', 'error');
      return false;
    }

    const pricing = getVariantPricing(product, chosenVariant);
    const key = getCartKey(product.id, chosenVariant?.id ?? null);
    const sizeLabel = chosenVariant ? chosenVariant.size : product.size;
    const colorLabel = chosenVariant ? chosenVariant.color : product.color;

    let added = false;
    setCart((prev) => {
      const existing = prev.find((item) => (item.cartKey || getCartKey(item.id, item.variantId)) === key);
      if (existing) {
        if (existing.qty >= maxStock) {
          if (!silent) showToast('عذراً، هذه أقصى كمية متوفرة في المخزون لهذا الخيار', 'error');
          return prev;
        }
        added = true;
        return prev.map((item) =>
          (item.cartKey || getCartKey(item.id, item.variantId)) === key ? { ...item, qty: item.qty + 1 } : item
        );
      }
      added = true;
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

    if (!silent) {
      showToast(`تمت إضافة "${product.name}" (${sizeLabel} · ${colorLabel}) إلى السلة`, 'success');
    }
    void api.trackProductView(product.id, 'cart');
    return added;
  }

  function updateCartQty(cartKey: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => {
          const itemKey = item.cartKey || getCartKey(item.id, item.variantId);
          if (itemKey !== cartKey) return item;
          const nextQty = item.qty + delta;
          const product = products.find((p) => p.id === item.id);
          const matchedVariant = item.variantId
            ? product?.variants?.find((v) => v.id === item.variantId)
            : null;
          const maxStock = matchedVariant ? matchedVariant.stock : product?.stock;
          if (maxStock !== undefined && nextQty > maxStock) {
            showToast('تجاوزت الكمية المتوفرة في المخزون', 'error');
            return item;
          }
          return { ...item, qty: nextQty };
        })
        .filter((item) => item.qty > 0)
    );
  }

  function handleAddAllDirectToCart() {
    let addedCount = 0;
    let needsVariantCount = 0;

    for (const p of savedProducts) {
      if (p.stock <= 0) continue;
      if (p.variants && p.variants.length > 1) {
        needsVariantCount += 1;
        continue;
      }
      addToCart(p, undefined, true);
      addedCount += 1;
    }

    if (addedCount > 0 && needsVariantCount > 0) {
      showToast(
        `تمت إضافة ${addedCount} قطعة للسلة — يرجى اختيار المقاس لـ ${needsVariantCount} قطعة أخرى`,
        'success'
      );
      setCartOpen(true);
    } else if (addedCount > 0) {
      showToast(`تمت إضافة ${addedCount} قطعة من قائمة الرغبات إلى السلة`, 'success');
      setCartOpen(true);
    } else if (needsVariantCount > 0) {
      showToast('القطع المحفوظة تحتوي على عدة مقاسات — اختر المقاس المناسب لكل قطعة', 'info');
      const firstMulti = savedProducts.find((p) => p.stock > 0 && p.variants && p.variants.length > 1);
      if (firstMulti) setQuickViewProduct(firstMulti);
    } else {
      showToast('لا توجد قطع متوفرة في المخزون حالياً لنقلها للسلة', 'warning');
    }
  }

  async function handleShareWishlist() {
    if (savedProducts.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const lines = [
      `قائمة رغباتي من ${settings.storeName} (${savedProducts.length} منتج):`,
      ...savedProducts.map((p, i) => {
        const range = getProductPriceRange(p);
        const priceTxt = range.hasRange
          ? `من ${range.minPrice.toFixed(2)} ${settings.currency}`
          : `${range.minPrice.toFixed(2)} ${settings.currency}`;
        return `${i + 1}. ${p.name} — ${priceTxt} (${origin}/product/${encodeURIComponent(p.code)})`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedShare(true);
      showToast('تم نسخ قائمة الرغبات لمشاركتها بسهولة', 'success');
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      showToast('تعذر النسخ التلقائي — يمكنك نسخ الروابط يدوياً', 'info');
    }
  }

  async function handleRemove(productId: number) {
    await toggleWishlist(productId);
    showToast('تمت الإزالة من قائمة الرغبات', 'info');
  }

  async function handleClearAll() {
    await clearWishlist();
    showToast('تم مسح قائمة الرغبات بالكامل', 'info');
  }

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
      {/* Sticky Top Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-extrabold text-xl text-slate-900 shrink-0">
              <BrandLogo size="sm" alt={`شعار ${settings.storeName}`} />
              <span>{settings.storeName}</span>
            </Link>
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة للمتجر</span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/track-order"
              title="تتبع حالة طلبك"
              className="px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 hover:border-brand-500 hover:bg-brand-50/40 text-slate-700 hover:text-brand-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <PackageSearch className="w-4 h-4 text-brand-600" />
              <span className="hidden md:inline">تتبع طلبك</span>
            </Link>
            <Link
              to="/account"
              className="px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 hover:border-brand-500 hover:bg-brand-50/40 text-slate-700 hover:text-brand-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <User className="w-4 h-4 text-brand-600" />
              <span>{customer ? customer.name.split(' ')[0] : 'حسابي'}</span>
            </Link>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>السلة</span>
              <span className="font-mono tabular-nums">({cartCount})</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 space-y-6">
        {/* Page Heading & Summary Bar */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5 fill-rose-600" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-slate-900">
                  قائمة الرغبات
                  <span className="text-sm font-mono text-slate-400 font-bold mr-2 tabular-nums">
                    ({savedProducts.length})
                  </span>
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  احفظ القطع التي تعجبك للعودة إليها ومقارنتها أو نقلها إلى السلة في أي وقت.
                </p>
              </div>
            </div>
          </div>

          {savedProducts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs tabular-nums">
                <span className="text-slate-500">القيمة التقديرية: </span>
                <strong className="font-mono text-slate-900">
                  {totalEstimated.toFixed(2)} {settings.currency}
                </strong>
              </div>
              <button
                type="button"
                onClick={handleAddAllDirectToCart}
                className="px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>نقل المتوفر للسلة</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareWishlist()}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {copiedShare ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-brand-600" />
                )}
                <span>{copiedShare ? 'تم النسخ' : 'مشاركة القائمة'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleClearAll()}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>مسح القائمة</span>
              </button>
            </div>
          )}
        </section>

        {/* Sync Banner */}
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          {customer ? (
            <div className="flex items-center gap-2 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                قائمة رغباتك مرتبطة بحسابك ({customer.email}) وتُحفظ تلقائياً في قاعدة البيانات لتصل إليها من أي جهاز.
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-slate-600">
                <UserCheck className="w-4 h-4 text-brand-600 shrink-0" />
                <span>
                  يتم حفظ قائمة رغباتك حالياً على هذا المتصفح. سجّل الدخول لحفظها بشكل دائم ومزامنتها عبر جميع أجهزتك.
                </span>
              </div>
              <Link
                to="/account"
                className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-bold whitespace-nowrap self-start sm:self-auto transition-colors"
              >
                تسجيل الدخول / إنشاء حساب
              </Link>
            </>
          )}
        </div>

        {/* Filter Chips when list has items */}
        {savedProducts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
              {(
                [
                  { id: 'all', label: `الكل (${savedProducts.length})` },
                  { id: 'in_stock', label: `متوفر الآن (${inStockCount})` },
                  { id: 'offers', label: `عليه خصم (${offersCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAvailabilityFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    availabilityFilter === tab.id
                      ? 'bg-[#13111C] text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Link
              to="/"
              className="text-xs font-bold text-brand-700 hover:text-brand-800 inline-flex items-center gap-1"
            >
              <span>متابعة التسوق وإضافة المزيد</span>
            </Link>
          </div>
        )}

        {/* Saved Products Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-2xl overflow-hidden animate-pulse">
                <div className="h-60 bg-slate-100" />
                <div className="p-4 space-y-3">
                  <div className="h-3 bg-slate-100 rounded w-1/3" />
                  <div className="h-4 bg-slate-100 rounded w-3/4" />
                  <div className="h-9 bg-slate-100 rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : savedProducts.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-2xl py-20 px-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
              <Heart className="w-8 h-8" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-lg font-extrabold text-slate-900">لم تقم بحفظ أي منتجات بعد</h2>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                تصفح تشكيلات مودانا واضغط على رمز القلب على القطع التي تلفت انتباهك لتجدها جاهزة هنا عند عودتك.
              </p>
            </div>
            <div className="pt-2">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>استكشف المتجر الآن</span>
              </Link>
            </div>
          </section>
        ) : filteredSaved.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-2xl py-14 px-6 text-center space-y-3">
            <p className="text-sm font-bold text-slate-700">لا توجد منتجات محفوظة مطابقة لهذا التصفية</p>
            <button
              type="button"
              onClick={() => setAvailabilityFilter('all')}
              className="px-4 py-2 rounded-xl bg-[#13111C] text-white text-xs font-bold"
            >
              عرض كل العناصر المحفوظة
            </button>
          </section>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {filteredSaved.map((p) => {
              const priceRange = getProductPriceRange(p);
              const hasOffer = priceRange.maxDiscount > 0;
              const outOfStock = p.stock <= 0;
              const hasMultiVariants = Boolean(p.variants && p.variants.length > 1);
              const variantSizes =
                p.variants && p.variants.length > 0
                  ? Array.from(new Set(p.variants.map((v) => v.size)))
                  : [p.size];
              const sizeSummary =
                variantSizes.length <= 2
                  ? variantSizes.join(' · ')
                  : `${variantSizes[0]} – ${variantSizes[variantSizes.length - 1]}`;

              return (
                <article
                  key={p.id}
                  className="group bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-slate-300 hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="relative h-60 overflow-hidden bg-slate-100">
                      <button
                        type="button"
                        onClick={() => setQuickViewProduct(p)}
                        className="w-full h-full block text-right focus:outline-none"
                        aria-label={`معاينة ${p.name}`}
                      >
                        <ProductVisual
                          image={p.image}
                          name={p.name}
                          category={p.category}
                          subType={p.subType}
                          color={p.color}
                          code={p.code}
                        />
                      </button>

                      <div className="absolute top-3 left-3 flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRemove(p.id)}
                          aria-label="إزالة من قائمة الرغبات"
                          title="إزالة من قائمة الرغبات"
                          className="w-8 h-8 rounded-full bg-white/95 border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
                        >
                          <Heart className="w-4 h-4 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(p)}
                          aria-label="معاينة سريعة"
                          title="معاينة التفاصيل والمقاسات"
                          className="w-8 h-8 rounded-full bg-white/95 border border-slate-200/80 text-slate-600 hover:text-brand-600 flex items-center justify-center transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>

                      {outOfStock && (
                        <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center text-white text-sm font-bold">
                          نفدت الكمية
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">
                          {p.category}
                          {p.subType ? ` · ${p.subType}` : ''}
                        </span>
                        {hasOffer ? (
                          <span className="font-bold text-rose-600 whitespace-nowrap">
                            {hasMultiVariants ? `حتى -${priceRange.maxDiscount}%` : `-${priceRange.maxDiscount}%`}
                          </span>
                        ) : (
                          <span
                            className={`font-bold whitespace-nowrap ${
                              outOfStock ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {outOfStock ? 'نفد' : 'متوفر'}
                          </span>
                        )}
                      </div>

                      <h3 className="font-bold text-slate-900 text-base leading-snug line-clamp-1">
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(p)}
                          className="hover:text-brand-700 transition-colors text-right"
                        >
                          {p.name}
                        </button>
                      </h3>

                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate font-mono text-[11px]">
                          {variantSizes.length > 1 ? `مقاسات ${sizeSummary}` : `المقاس ${sizeSummary}`}
                        </span>
                        {(p.ratingCount || 0) > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-700 shrink-0 tabular-nums">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                            <span>{(p.avgRating || 0).toFixed(1)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-2">
                    <div className="tabular-nums">
                      <span className="text-base font-extrabold font-mono text-slate-900 block leading-none">
                        {priceRange.hasRange && (
                          <span className="text-[11px] font-sans font-semibold text-slate-500 ml-1">من</span>
                        )}
                        {priceRange.minPrice.toFixed(2)} {settings.currency}
                      </span>
                      {!hasMultiVariants && hasOffer && (
                        <span className="text-xs font-mono text-slate-400 line-through">
                          {p.price.toFixed(2)} {settings.currency}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(p)}
                        className="px-3 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 disabled:bg-slate-100 disabled:text-slate-400 text-white text-xs font-bold transition-colors whitespace-nowrap"
                      >
                        {hasMultiVariants ? 'اختر المقاس' : 'أضف للسلة'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemove(p.id)}
                        aria-label="إزالة"
                        title="إزالة من القائمة"
                        className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-rose-600 flex items-center justify-center transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <CartDrawer
        open={cartOpen}
        items={cart}
        settings={settings}
        customer={customer}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onClearCart={() => setCart([])}
        onOrderComplete={() => {
          void loadData();
          if (customer) void refreshCustomer();
        }}
      />

      <ProductQuickView
        product={quickViewProduct}
        settings={settings}
        isWishlisted={quickViewProduct ? wishlistIds.includes(quickViewProduct.id) : false}
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={(prod, variant) => addToCart(prod, variant)}
        onToggleWishlist={(id) => void handleRemove(id)}
        onOpenSizeGuide={(prod) => openContextSizeGuide(prod)}
        onReviewUpdated={(productId, avgRating, ratingCount) => {
          setProducts((prev) =>
            prev.map((item) => (item.id === productId ? { ...item, avgRating, ratingCount } : item))
          );
          setQuickViewProduct((prev) =>
            prev && prev.id === productId ? { ...prev, avgRating, ratingCount } : prev
          );
        }}
      />

      <SizeGuideModal
        open={sizeGuideOpen}
        initialTab={sizeGuideTab}
        sizeGroups={sizeGroups}
        onClose={() => setSizeGuideOpen(false)}
      />
    </div>
  );
}
