import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  Heart,
  Plus,
  Scale,
  Search,
  ShoppingBag,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { MAX_COMPARE_ITEMS } from '../../lib/compareStorage';
import {
  getProductPriceRange,
  isProductBestSeller,
  type AppSettings,
  type Product,
} from '../../types';
import { ProductVisual } from '../common/ProductVisual';

interface CompareFloatingDockProps {
  items: Product[];
  open: boolean;
  onOpen: () => void;
  onRemove: (productId: number) => void;
  onClearAll: () => void;
}

/**
 * Compact bottom-right floating dock shown only when the user has selected 1+ products to compare.
 * Positioned opposite SupportChatWidget (bottom-left) so they never overlap.
 */
export function CompareFloatingDock({
  items,
  open,
  onOpen,
  onRemove,
  onClearAll,
}: CompareFloatingDockProps) {
  if (items.length === 0 || open) return null;

  return (
    <div
      role="region"
      aria-label="قائمة مقارنة المنتجات السريعة"
      className="fixed bottom-5 right-5 z-30 max-w-[calc(100vw-6.5rem)] bg-white border border-slate-200 rounded-2xl shadow-xl px-3 py-2.5 flex items-center gap-3"
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
          <Scale className="w-4 h-4" />
        </div>

        <div className="hidden sm:flex items-center gap-1.5">
          {items.map((p) => (
            <div key={p.id} className="relative group">
              <div
                title={p.name}
                className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
              >
                <ProductVisual
                  image={p.image}
                  name={p.name}
                  category={p.category}
                  subType={p.subType}
                  color={p.color}
                  compact
                />
              </div>
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                aria-label={`إزالة ${p.name} من المقارنة`}
                className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-slate-900 hover:bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="text-right leading-tight">
          <p className="text-xs font-extrabold text-slate-900 whitespace-nowrap">
            مقارنة المنتجات
          </p>
          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
            {items.length} / {MAX_COMPARE_ITEMS}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpen}
          className="px-3.5 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors whitespace-nowrap"
        >
          {items.length >= 2 ? 'قارن الآن' : 'فتح القائمة'}
        </button>
        <button
          type="button"
          onClick={onClearAll}
          title="مسح قائمة المقارنة"
          aria-label="مسح قائمة المقارنة"
          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

interface CompareDrawerProps {
  open: boolean;
  items: Product[];
  allProducts: Product[];
  wishlistIds: number[];
  settings: AppSettings;
  onClose: () => void;
  onAdd: (productId: number) => void;
  onRemove: (productId: number) => void;
  onClearAll: () => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (productId: number) => void;
  onOpenProduct: (product: Product) => void;
}

function getUniqueSizes(product: Product): string[] {
  if (product.variants && product.variants.length > 0) {
    return Array.from(new Set(product.variants.map((v) => v.size)));
  }
  return product.size ? [product.size] : [];
}

function getUniqueColors(product: Product): { name: string; hex?: string }[] {
  if (product.variants && product.variants.length > 0) {
    const map = new Map<string, string>();
    for (const v of product.variants) {
      if (!map.has(v.color)) {
        map.set(v.color, v.colorHex || '#64748B');
      }
    }
    return Array.from(map.entries()).map(([name, hex]) => ({ name, hex }));
  }
  return product.color ? [{ name: product.color }] : [];
}

export function CompareDrawer({
  open,
  items,
  allProducts,
  wishlistIds,
  settings,
  onClose,
  onAdd,
  onRemove,
  onClearAll,
  onAddToCart,
  onToggleWishlist,
  onOpenProduct,
}: CompareDrawerProps) {
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  // Automatically open quick product picker if fewer than 2 items are present
  useEffect(() => {
    if (open && items.length < 2) {
      setPickerOpen(true);
    } else if (items.length >= MAX_COMPARE_ITEMS) {
      setPickerOpen(false);
    }
  }, [open, items.length]);

  const comparedIdSet = useMemo(() => new Set(items.map((i) => i.id)), [items]);

  const pickerCandidates = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return allProducts
      .filter((p) => !comparedIdSet.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.subType || '').toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [allProducts, comparedIdSet, pickerQuery]);

  // Compute lowest price and highest rating highlights across compared products
  const bestPrice = useMemo(() => {
    if (items.length < 2) return null;
    const prices = items.map((p) => getProductPriceRange(p).minPrice);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return max - min >= 0.01 ? min : null;
  }, [items]);

  const bestRating = useMemo(() => {
    if (items.length < 2) return null;
    const ratings = items.map((p) => ((p.ratingCount || 0) > 0 ? p.avgRating || 0 : 0));
    const max = Math.max(...ratings);
    const min = Math.min(...ratings);
    return max > 0 && max - min >= 0.05 ? max : null;
  }, [items]);

  // Determine which specification rows differ across compared products
  const rowDiffs = useMemo(() => {
    if (items.length < 2) {
      return {
        price: true,
        category: true,
        sizes: true,
        colors: true,
        rating: true,
        stock: true,
        edition: true,
      };
    }

    const allSame = (values: string[]) => new Set(values).size <= 1;

    return {
      price: !allSame(items.map((p) => `${getProductPriceRange(p).minPrice}:${getProductPriceRange(p).maxDiscount}`)),
      category: !allSame(items.map((p) => `${p.category}|${p.subType}`)),
      sizes: !allSame(items.map((p) => getUniqueSizes(p).sort().join(','))),
      colors: !allSame(items.map((p) => getUniqueColors(p).map((c) => c.name).sort().join(','))),
      rating: !allSame(items.map((p) => `${(p.avgRating || 0).toFixed(1)}:${p.ratingCount || 0}`)),
      stock: !allSame(items.map((p) => (p.stock <= 0 ? 'out' : p.stock <= 5 ? 'low' : 'in'))),
      edition: !allSame(
        items.map((p) =>
          getProductPriceRange(p).maxDiscount > 0
            ? 'offer'
            : isProductBestSeller(p)
            ? 'best'
            : p.badge
        )
      ),
    };
  }, [items]);

  if (!open) return null;

  const showRow = (key: keyof typeof rowDiffs) => !differencesOnly || rowDiffs[key];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="مقارنة المنتجات جنباً إلى جنب"
    >
      {/* Backdrop click target */}
      <div className="flex-1" onClick={onClose} />

      {/* Side Comparison Drawer */}
      <aside className="relative w-full max-w-5xl bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#13111C] text-white flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                مقارنة المنتجات
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {items.length === 0
                  ? 'اختر منتجين أو أكثر لمقارنة الأسعار والمواصفات جنباً إلى جنب'
                  : `${items.length} من ${MAX_COMPARE_ITEMS} منتجات في قائمة المقارنة`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {items.length >= 2 && (
              <button
                type="button"
                onClick={() => setDifferencesOnly((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  differencesOnly
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Check className={`w-3.5 h-3.5 ${differencesOnly ? 'opacity-100' : 'opacity-30'}`} />
                <span>الاختلافات فقط</span>
              </button>
            )}

            {items.length < MAX_COMPARE_ITEMS && (
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  pickerOpen
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة منتج</span>
              </button>
            )}

            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-colors whitespace-nowrap"
              >
                مسح الكل
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة المقارنة"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Quick Product Picker (when adding more products to compare) */}
        {pickerOpen && items.length < MAX_COMPARE_ITEMS && (
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">
                {items.length === 0
                  ? 'اختر منتجين أو أكثر من القائمة أدناه لبدء المقارنة:'
                  : items.length === 1
                  ? 'أضف منتجاً ثانياً لمقارنة المواصفات والأسعار جنباً إلى جنب:'
                  : `يمكنك إضافة ${MAX_COMPARE_ITEMS - items.length} منتجات أخرى للمقارنة:`}
              </p>
              <div className="relative sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="ابحث لإضافة منتج..."
                  className="w-full pr-8 pl-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            {pickerCandidates.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">لا توجد منتجات أخرى مطابقة للبحث.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {pickerCandidates.map((cand) => {
                  const range = getProductPriceRange(cand);
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => onAdd(cand.id)}
                      className="p-2 rounded-xl bg-white border border-slate-200 hover:border-brand-400 hover:shadow-xs flex items-center gap-2.5 text-right transition-all"
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden border border-slate-100 bg-slate-50 shrink-0">
                        <ProductVisual
                          image={cand.image}
                          name={cand.name}
                          category={cand.category}
                          subType={cand.subType}
                          color={cand.color}
                          compact
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{cand.name}</p>
                        <p className="text-[11px] font-mono font-bold text-brand-700 tabular-nums mt-0.5">
                          {range.minPrice.toFixed(2)} {settings.currency}
                        </p>
                      </div>
                      <Plus className="w-4 h-4 text-brand-600 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Side-by-Side Comparison Matrix */}
        <div className="flex-1 overflow-auto p-5">
          {items.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                <Scale className="w-7 h-7" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                قائمة المقارنة فارغة حالياً
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                اضغط على أيقونة المقارنة في أي بطاقة منتج داخل المتجر، أو اختر منتجات من القائمة أعلاه لرؤية الأسعار والمقاسات والألوان والتقييمات جنباً إلى جنب.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto pb-2">
              <table className="w-full border-collapse text-right min-w-[600px]">
                <thead>
                  <tr className="align-top border-b border-slate-200">
                    <th className="w-36 sm:w-44 py-3 pl-4 text-xs font-extrabold text-slate-500 align-bottom">
                      المواصفات
                    </th>
                    {items.map((product) => {
                      const isFav = wishlistIds.includes(product.id);
                      return (
                        <th
                          key={product.id}
                          className="min-w-[190px] w-1/4 p-3 align-top border-r border-slate-100"
                        >
                          <div className="space-y-2.5">
                            <div className="relative h-40 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 group">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenProduct(product);
                                }}
                                className="w-full h-full block"
                                aria-label={`معاينة ${product.name}`}
                              >
                                <ProductVisual
                                  image={product.image}
                                  name={product.name}
                                  category={product.category}
                                  subType={product.subType}
                                  color={product.color}
                                  code={product.code}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => onRemove(product.id)}
                                title="إزالة من المقارنة"
                                aria-label={`إزالة ${product.name} من المقارنة`}
                                className="absolute top-2 left-2 w-7 h-7 rounded-full bg-white/95 border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onToggleWishlist(product.id)}
                                title={isFav ? 'إزالة من المفضلة' : 'حفظ بالمفضلة'}
                                aria-label={isFav ? 'إزالة من المفضلة' : 'حفظ بالمفضلة'}
                                className={`absolute top-2 right-2 w-7 h-7 rounded-full bg-white/95 border border-slate-200 flex items-center justify-center transition-colors ${
                                  isFav ? 'text-rose-600' : 'text-slate-500 hover:text-rose-600'
                                }`}
                              >
                                <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                              </button>
                            </div>

                            <div className="space-y-1">
                              <p className="text-[11px] font-mono text-slate-400">{product.code}</p>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenProduct(product);
                                }}
                                className="text-right text-sm font-extrabold text-slate-900 hover:text-brand-700 transition-colors line-clamp-2 leading-snug"
                              >
                                {product.name}
                              </button>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 text-xs">
                  {/* Row 1: Price & Offer */}
                  {showRow('price') && (
                    <tr className="bg-slate-50/40">
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        السعر والعرض
                      </th>
                      {items.map((product) => {
                        const range = getProductPriceRange(product);
                        const hasMultiVariants = Boolean(product.variants && product.variants.length > 1);
                        const isLowest =
                          bestPrice !== null && Math.abs(range.minPrice - bestPrice) < 0.01;
                        return (
                          <td
                            key={product.id}
                            className={`p-3.5 border-r border-slate-100 align-top tabular-nums ${
                              isLowest ? 'bg-emerald-50/50' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-base font-extrabold font-mono text-slate-900">
                                {range.hasRange && (
                                  <span className="text-[11px] font-sans font-semibold text-slate-500 ml-1">
                                    من
                                  </span>
                                )}
                                {range.minPrice.toFixed(2)} {settings.currency}
                              </span>
                              {!hasMultiVariants && range.maxDiscount > 0 && (
                                <span className="text-xs font-mono text-slate-400 line-through">
                                  {product.price.toFixed(2)} {settings.currency}
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                              {range.maxDiscount > 0 && (
                                <span className="font-bold text-rose-600">
                                  وفر {range.maxDiscount}%
                                </span>
                              )}
                              {isLowest && (
                                <span className="font-bold text-emerald-700 inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>الأفضل سعراً</span>
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* Row 2: Category & Sub-Type */}
                  {showRow('category') && (
                    <tr>
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        القسم والنوع
                      </th>
                      {items.map((product) => (
                        <td
                          key={product.id}
                          className="p-3.5 border-r border-slate-100 text-slate-800 font-semibold"
                        >
                          {product.category}
                          {product.subType ? ` · ${product.subType}` : ''}
                        </td>
                      ))}
                    </tr>
                  )}

                  {/* Row 3: Available Sizes */}
                  {showRow('sizes') && (
                    <tr className="bg-slate-50/40">
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        المقاسات المتوفرة
                      </th>
                      {items.map((product) => {
                        const sizes = getUniqueSizes(product);
                        return (
                          <td
                            key={product.id}
                            className="p-3.5 border-r border-slate-100 font-mono text-slate-800 font-semibold"
                          >
                            {sizes.length > 0 ? sizes.join(' · ') : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* Row 4: Available Colors */}
                  {showRow('colors') && (
                    <tr>
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        الألوان المتوفرة
                      </th>
                      {items.map((product) => {
                        const colors = getUniqueColors(product);
                        return (
                          <td key={product.id} className="p-3.5 border-r border-slate-100">
                            {colors.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-slate-700 font-medium">
                                {colors.map((c) => (
                                  <span
                                    key={c.name}
                                    className="inline-flex items-center gap-1.5"
                                  >
                                    {c.hex && (
                                      <span
                                        className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                                        style={{ backgroundColor: c.hex }}
                                      />
                                    )}
                                    <span>{c.name}</span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* Row 5: Customer Rating */}
                  {showRow('rating') && (
                    <tr className="bg-slate-50/40">
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        تقييم المشترين
                      </th>
                      {items.map((product) => {
                        const count = product.ratingCount || 0;
                        const avg = product.avgRating || 0;
                        const isTopRated =
                          bestRating !== null && count > 0 && Math.abs(avg - bestRating) < 0.05;
                        return (
                          <td
                            key={product.id}
                            className={`p-3.5 border-r border-slate-100 tabular-nums ${
                              isTopRated ? 'bg-amber-50/50' : ''
                            }`}
                          >
                            {count > 0 ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1 font-mono font-bold text-slate-900">
                                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                                  <span>{avg.toFixed(1)}</span>
                                  <span className="text-slate-400 font-normal">({count} تقييم)</span>
                                </div>
                                {isTopRated && (
                                  <p className="text-[11px] font-bold text-amber-700">
                                    الأعلى تقييماً
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">لا توجد تقييمات بعد</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* Row 6: Availability & Stock */}
                  {showRow('stock') && (
                    <tr>
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        حالة التوفر
                      </th>
                      {items.map((product) => {
                        const out = product.stock <= 0;
                        const low = product.stock > 0 && product.stock <= 5;
                        return (
                          <td key={product.id} className="p-3.5 border-r border-slate-100">
                            {out ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-rose-600">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>نفدت الكمية</span>
                              </span>
                            ) : low ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 tabular-nums">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>كمية محدودة ({product.stock} متبقي)</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 tabular-nums">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>متوفر ({product.stock} قطعة)</span>
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* Row 7: Edition / Popularity */}
                  {showRow('edition') && (
                    <tr className="bg-slate-50/40">
                      <th className="py-3.5 pl-4 font-bold text-slate-600 whitespace-nowrap">
                        التميّز والمبيعات
                      </th>
                      {items.map((product) => {
                        const range = getProductPriceRange(product);
                        const best = isProductBestSeller(product);
                        const label =
                          range.maxDiscount > 0
                            ? `عرض خاص (-${range.maxDiscount}%)`
                            : best
                            ? 'الأكثر مبيعاً'
                            : product.badge === 'جديد'
                            ? 'وصول جديد'
                            : 'إصدار موسمي';
                        return (
                          <td
                            key={product.id}
                            className="p-3.5 border-r border-slate-100 text-slate-700 font-semibold"
                          >
                            <span>{label}</span>
                            {product.soldCount > 0 && (
                              <span className="text-slate-400 font-normal">
                                {' '}
                                · {product.soldCount} طلب
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* Row 8: Direct Actions */}
                  <tr>
                    <th className="py-4 pl-4 font-bold text-slate-600 whitespace-nowrap">
                      الإجراء
                    </th>
                    {items.map((product) => {
                      const out = product.stock <= 0;
                      const hasMultiVariants = Boolean(
                        product.variants && product.variants.length > 1
                      );
                      return (
                        <td key={product.id} className="p-3.5 border-r border-slate-100">
                          <div className="space-y-2">
                            <button
                              type="button"
                              disabled={out}
                              onClick={() => {
                                if (hasMultiVariants) {
                                  onClose();
                                  onOpenProduct(product);
                                } else {
                                  onAddToCart(product);
                                }
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-[#13111C] hover:bg-brand-600 disabled:bg-slate-100 disabled:text-slate-400 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>
                                {out
                                  ? 'غير متوفر'
                                  : hasMultiVariants
                                  ? 'اختر المقاس واللون'
                                  : 'أضف للسلة'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProduct(product);
                              }}
                              className="w-full py-2 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>معاينة التفاصيل</span>
                            </button>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
