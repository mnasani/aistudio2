import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Heart,
  Lock,
  MessageSquare,
  Ruler,
  Scale,
  ShoppingBag,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import {
  getVariantPricing,
  type AppSettings,
  type Product,
  type ProductReviewsSummary,
  type ProductVariant,
} from '../../types';
import { ProductVisual } from '../common/ProductVisual';

interface ProductQuickViewProps {
  product: Product | null;
  settings: AppSettings;
  isWishlisted: boolean;
  isCompared?: boolean;
  defaultOpenReviews?: boolean;
  onClose: () => void;
  onAddToCart: (product: Product, variant?: ProductVariant | null) => void;
  onToggleWishlist: (productId: number) => void;
  onToggleCompare?: (productId: number) => void;
  onOpenSizeGuide: (product?: Product | null) => void;
  onReviewUpdated?: (productId: number, avgRating: number, ratingCount: number) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'ضعيف',
  2: 'مقبول',
  3: 'جيد',
  4: 'جيد جداً',
  5: 'ممتاز',
};

function StarRow({ value, size = 'sm' }: { value: number; size?: 'xs' | 'sm' | 'md' }) {
  const cls = size === 'md' ? 'w-4 h-4' : size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';
  const rounded = Math.round(value);
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`تقييم ${value} من 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${cls} ${n <= rounded ? 'text-amber-500 fill-amber-400' : 'text-slate-300'}`}
        />
      ))}
    </div>
  );
}

export function ProductQuickView({
  product,
  settings,
  isWishlisted,
  isCompared = false,
  defaultOpenReviews = false,
  onClose,
  onAddToCart,
  onToggleWishlist,
  onToggleCompare,
  onOpenSizeGuide,
  onReviewUpdated,
}: ProductQuickViewProps) {
  const { customer } = useCustomerAuth();
  const { showToast } = useToast();

  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');

  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<ProductReviewsSummary | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [selectedStars, setSelectedStars] = useState<number>(5);
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const variants = useMemo(() => product?.variants ?? [], [product]);
  const hasVariants = variants.length > 0;

  const uniqueSizes = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const v of variants) {
      if (!seen.has(v.size)) {
        seen.add(v.size);
        list.push(v.size);
      }
    }
    return list;
  }, [variants]);

  const uniqueColors = useMemo(() => {
    const seen = new Map<string, string>();
    for (const v of variants) {
      if (!seen.has(v.color)) {
        seen.set(v.color, v.colorHex || '#64748B');
      }
    }
    return Array.from(seen.entries()).map(([name, hex]) => ({ name, hex }));
  }, [variants]);

  useEffect(() => {
    if (!product) {
      setReviewSummary(null);
      setReviewsOpen(false);
      setSelectedSize('');
      setSelectedColor('');
      return;
    }
    setReviewsOpen(defaultOpenReviews);
    const list = product.variants ?? [];
    if (list.length > 0) {
      const initial = list.find((v) => v.stock > 0) || list[0];
      setSelectedSize(initial.size);
      setSelectedColor(initial.color);
    } else {
      setSelectedSize(product.size);
      setSelectedColor(product.color);
    }
  }, [product?.id, defaultOpenReviews]);

  useEffect(() => {
    if (!product) {
      setReviewSummary(null);
      return;
    }
    let cancelled = false;
    setLoadingReviews(true);
    api
      .getProductReviews(product.id)
      .then((summary) => {
        if (cancelled) return;
        setReviewSummary(summary);
        if (summary.myReview) {
          setSelectedStars(summary.myReview.rating);
          setComment(summary.myReview.comment);
        } else {
          setSelectedStars(5);
          setComment('');
        }
      })
      .catch(() => {
        if (!cancelled) setReviewSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingReviews(false);
      });
    return () => {
      cancelled = true;
    };
  }, [product?.id, customer?.id]);

  useEffect(() => {
    if (!product) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (reviewsOpen) setReviewsOpen(false);
        else onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, reviewsOpen, onClose]);

  if (!product) return null;

  const selectedVariant: ProductVariant | null = hasVariants
    ? variants.find((v) => v.size === selectedSize && v.color === selectedColor) ||
      variants.find((v) => v.size === selectedSize) ||
      variants[0] ||
      null
    : null;

  const pricing = getVariantPricing(product, selectedVariant);
  const hasDiscount = pricing.discountPercent > 0;
  const activeStock = selectedVariant ? selectedVariant.stock : product.stock;
  const outOfStock = activeStock <= 0;

  function handleSelectSize(sz: string) {
    setSelectedSize(sz);
    if (!variants.some((v) => v.size === sz && v.color === selectedColor)) {
      const match =
        variants.find((v) => v.size === sz && v.stock > 0) || variants.find((v) => v.size === sz);
      if (match) setSelectedColor(match.color);
    }
  }

  function handleSelectColor(col: string) {
    setSelectedColor(col);
    if (!variants.some((v) => v.color === col && v.size === selectedSize)) {
      const match =
        variants.find((v) => v.color === col && v.stock > 0) || variants.find((v) => v.color === col);
      if (match) setSelectedSize(match.size);
    }
  }

  const displayAvg = reviewSummary ? reviewSummary.avgRating : product.avgRating || 0;
  const displayCount = reviewSummary ? reviewSummary.ratingCount : product.ratingCount || 0;
  const activeStars = hoverStars || selectedStars;

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    setSubmittingReview(true);
    try {
      const updated = await api.submitProductReview(product.id, {
        rating: selectedStars,
        comment: comment.trim(),
      });
      setReviewSummary(updated);
      onReviewUpdated?.(product.id, updated.avgRating, updated.ratingCount);
      showToast(
        reviewSummary?.myReview ? 'تم تحديث تقييمك بنجاح' : 'شكراً لك! تم نشر تقييمك الموثّق بنجاح',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ التقييم', 'error');
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleDeleteReview() {
    if (!product) return;
    setSubmittingReview(true);
    try {
      const updated = await api.deleteProductReview(product.id);
      setReviewSummary(updated);
      setSelectedStars(5);
      setComment('');
      onReviewUpdated?.(product.id, updated.avgRating, updated.ratingCount);
      showToast('تم حذف تقييمك', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف التقييم', 'error');
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      {/* Compact Original 2-Column Product Card */}
      <div
        className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-72 md:h-auto bg-slate-50 relative">
          <ProductVisual
            image={product.image}
            name={product.name}
            category={product.category}
            subType={product.subType}
            color={product.color}
            code={product.code}
          />
        </div>

        <div className="p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500">
                {product.category}
                {product.subType ? ` · ${product.subType}` : ''} · <span className="font-mono">{product.code}</span>
              </p>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-slate-700 p-1"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl font-extrabold text-slate-900 leading-snug">{product.name}</h3>

              {/* Compact Star Rating + Buyer Reviews Icon Button */}
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setReviewsOpen(true)}
                  className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity focus:outline-none"
                  title="عرض التقييمات وآراء المشترين"
                >
                  <StarRow value={displayAvg} size="sm" />
                  {displayCount > 0 ? (
                    <span className="font-bold text-slate-700 tabular-nums">
                      <span className="font-mono">{displayAvg.toFixed(1)}</span>{' '}
                      <span className="text-slate-400 font-medium">({displayCount})</span>
                    </span>
                  ) : (
                    <span className="text-slate-400">لا توجد تقييمات</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setReviewsOpen(true)}
                  title="تقييمات وآراء المشترين"
                  aria-label="قراءة التقييمات وآراء المشترين"
                  className="relative group inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-brand-50 hover:border-brand-300 text-slate-600 hover:text-brand-700 transition-colors shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 text-white text-[10px] font-bold px-2 py-1 shadow-md z-10">
                    تقييمات وآراء المشترين
                  </span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-baseline flex-wrap gap-2.5 tabular-nums">
                <span className="text-2xl font-extrabold font-mono text-brand-700">
                  {pricing.effectivePrice.toFixed(2)} {settings.currency}
                </span>
                {hasDiscount && (
                  <>
                    <span className="text-sm font-mono text-slate-400 line-through">
                      {pricing.regularPrice.toFixed(2)} {settings.currency}
                    </span>
                    <span className="text-xs font-bold text-rose-600">خصم {pricing.discountPercent}%</span>
                  </>
                )}
              </div>
              {selectedVariant && selectedVariant.priceDelta !== 0 && (
                <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  تعديل سعر هذا الخيار:{' '}
                  <span
                    className={`font-mono font-bold ${
                      selectedVariant.priceDelta > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {selectedVariant.priceDelta > 0 ? '+' : ''}
                    {selectedVariant.priceDelta.toFixed(2)} {settings.currency}
                  </span>
                </p>
              )}
            </div>

            {hasVariants ? (
              <div className="border-t border-b border-slate-100 py-3.5 space-y-3 text-xs">
                {/* Interactive Sizes */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold">
                      المقاس: <strong className="text-slate-900 font-mono">{selectedVariant?.size || selectedSize}</strong>
                    </span>
                    <span className="text-[11px] text-slate-400">{uniqueSizes.length} مقاس</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {uniqueSizes.map((sz) => {
                      const active = selectedSize === sz;
                      const sizeVariants = variants.filter((v) => v.size === sz);
                      const sizeInStock = sizeVariants.some((v) => v.stock > 0);
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => handleSelectSize(sz)}
                          className={`relative px-2.5 py-1 rounded-lg border text-xs font-mono font-bold transition-colors ${
                            active
                              ? 'border-[#13111C] bg-[#13111C] text-white'
                              : sizeInStock
                              ? 'border-slate-200 bg-white text-slate-700 hover:border-brand-500'
                              : 'border-slate-100 bg-slate-50 text-slate-400 line-through'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Colors */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold">
                      اللون: <strong className="text-slate-900">{selectedVariant?.color || selectedColor}</strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {uniqueColors.map((col) => {
                      const active = selectedColor === col.name;
                      const combo = variants.find((v) => v.size === selectedSize && v.color === col.name);
                      const anyColorStock = variants.some((v) => v.color === col.name && v.stock > 0);
                      const comboAvailable = combo ? combo.stock > 0 : anyColorStock;
                      return (
                        <button
                          key={col.name}
                          type="button"
                          onClick={() => handleSelectColor(col.name)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                            active
                              ? 'border-brand-600 bg-brand-50 text-brand-900'
                              : comboAvailable
                              ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                              : 'border-slate-100 bg-slate-50 text-slate-400 opacity-70'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: col.hex }}
                          />
                          <span>{col.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-between pt-1">
                  <span className="text-slate-500">توفر هذا الخيار</span>
                  <span className={`font-bold ${outOfStock ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {outOfStock ? 'نفدت الكمية لهذا الخيار' : `متوفر (${activeStock} قطعة)`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="border-t border-b border-slate-100 py-3.5 space-y-2 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>المقاس</span>
                  <span className="font-bold text-slate-900">{product.size}</span>
                </div>
                <div className="flex justify-between">
                  <span>اللون</span>
                  <span className="font-bold text-slate-900">{product.color}</span>
                </div>
                <div className="flex justify-between">
                  <span>التوفر في المخزون</span>
                  <span className={`font-bold ${outOfStock ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {outOfStock ? 'نفدت الكمية' : `متوفر (${product.stock} قطعة)`}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  onAddToCart(product, selectedVariant);
                  onClose();
                }}
                className="flex-1 py-2.5 px-4 bg-[#13111C] hover:bg-brand-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold rounded-xl text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{outOfStock ? 'غير متوفر' : 'إضافة إلى السلة'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                className={`px-3.5 py-2.5 rounded-xl border transition-colors ${
                  isWishlisted
                    ? 'border-rose-200 bg-rose-50 text-rose-600'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-rose-600'
                }`}
                aria-label={isWishlisted ? 'إزالة من قائمة الرغبات' : 'حفظ في قائمة الرغبات'}
                title={isWishlisted ? 'إزالة من قائمة الرغبات' : 'حفظ في قائمة الرغبات'}
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
              </button>
              {onToggleCompare && (
                <button
                  type="button"
                  onClick={() => onToggleCompare(product.id)}
                  className={`px-3.5 py-2.5 rounded-xl border transition-colors ${
                    isCompared
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-brand-600'
                  }`}
                  aria-label={isCompared ? 'إزالة من المقارنة' : 'إضافة للمقارنة'}
                  title={isCompared ? 'إزالة من المقارنة' : 'إضافة للمقارنة'}
                >
                  <Scale className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenSizeGuide(product)}
              className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5"
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>عرض دليل المقاسات المعتمد</span>
            </button>
          </div>
        </div>
      </div>

      {/* On-Demand Ratings & Buyer Reviews Modal */}
      {reviewsOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[60] p-4"
          onClick={(e) => {
            e.stopPropagation();
            setReviewsOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[86vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Reviews Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
              <div className="min-w-0">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>تقييمات وآراء المشترين</span>
                </h4>
                <p className="text-xs text-slate-500 truncate mt-0.5">{product.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewsOpen(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>العودة للمنتج</span>
              </button>
            </div>

            {/* Reviews Modal Scrollable Content */}
            <div className="p-5 overflow-y-auto space-y-5 bg-slate-50/50">
              {/* Distribution Summary */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center gap-5">
                  <div className="text-center shrink-0">
                    <p className="text-3xl font-extrabold font-mono text-slate-900 tabular-nums leading-none">
                      {displayCount > 0 ? displayAvg.toFixed(1) : '0.0'}
                    </p>
                    <div className="mt-1.5">
                      <StarRow value={displayAvg} size="xs" />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">{displayCount} تقييم</p>
                  </div>

                  <div className="flex-1 space-y-1.5">
                    {(reviewSummary?.distribution || [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: 0 }))).map(
                      (row) => {
                        const pct = displayCount > 0 ? Math.round((row.count / displayCount) * 100) : 0;
                        return (
                          <div key={row.stars} className="flex items-center gap-2 text-[11px] tabular-nums">
                            <span className="font-mono font-bold text-slate-600 w-5">{row.stars}★</span>
                            <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="font-mono text-slate-400 w-5 text-left">{row.count}</span>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>

              {/* Rate This Purchase Box */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                {!customer ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-slate-800">هل اشتريت هذا المنتج من قبل؟</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          سجّل الدخول لتقييم مشترياتك ومساعدة المتسوقين الآخرين.
                        </p>
                      </div>
                    </div>
                    <Link
                      to="/account"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors text-center whitespace-nowrap shrink-0"
                    >
                      تسجيل الدخول
                    </Link>
                  </div>
                ) : loadingReviews ? (
                  <p className="text-xs text-slate-400 text-center py-3">جاري التحقق من أهليّة التقييم...</p>
                ) : !reviewSummary?.canReview ? (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>تقييمات المشترين الموثّقين فقط</span>
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      يُتاح تقييم هذا المنتج تلقائياً فور شرائه من حسابك لضمان مصداقية التقييمات.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitReview} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {reviewSummary.myReview ? 'تعديل تقييمك للمنتج' : 'قيّم مشترياتك من هذا المنتج'}
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>مشتري موثّق</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                      <div className="flex items-center gap-1" onMouseLeave={() => setHoverStars(0)}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onMouseEnter={() => setHoverStars(n)}
                            onClick={() => setSelectedStars(n)}
                            className="p-0.5 focus:outline-none transition-transform hover:scale-110"
                            aria-label={`تقييم ${n} نجوم`}
                          >
                            <Star
                              className={`w-6 h-6 ${
                                n <= activeStars ? 'text-amber-500 fill-amber-400' : 'text-slate-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                      <span className="text-xs font-bold text-amber-700">{RATING_LABELS[activeStars]}</span>
                    </div>

                    <textarea
                      rows={3}
                      maxLength={600}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="شاركنا رأيك حول الخامة والمقاس وجودة المنتج (اختياري)..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-brand-600 resize-none"
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={submittingReview}
                        className="flex-1 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                      >
                        {submittingReview
                          ? 'جاري الحفظ...'
                          : reviewSummary.myReview
                          ? 'تحديث تقييمي'
                          : 'نشر التقييم'}
                      </button>
                      {reviewSummary.myReview && (
                        <button
                          type="button"
                          disabled={submittingReview}
                          onClick={() => void handleDeleteReview()}
                          className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
                          title="حذف تقييمي"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>

              {/* Verified Reviews List */}
              <div className="space-y-2.5">
                <h5 className="text-xs font-extrabold text-slate-700">
                  آراء العملاء ({reviewSummary?.reviews.length ?? 0})
                </h5>
                {loadingReviews ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-400">
                    جاري تحميل التقييمات...
                  </div>
                ) : !reviewSummary || reviewSummary.reviews.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-1.5">
                    <Star className="w-6 h-6 text-slate-300 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">لا توجد تقييمات لهذا المنتج حتى الآن</p>
                    <p className="text-[11px] text-slate-400">كن أول من يشارك تجربته بعد شراء المنتج.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {reviewSummary.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className={`bg-white border rounded-xl p-4 space-y-2 ${
                          rev.isMine ? 'border-brand-300 bg-brand-50/20' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-900">{rev.customerName}</span>
                            {rev.verifiedPurchase && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>مشتري موثّق</span>
                              </span>
                            )}
                            {rev.isMine && (
                              <span className="text-[10px] font-bold text-brand-700">· تقييمك</span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                            {rev.updatedAt.split(' ')[0]}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <StarRow value={rev.rating} size="xs" />
                          <span className="text-[11px] font-bold text-amber-700">{RATING_LABELS[rev.rating]}</span>
                        </div>

                        {rev.comment && (
                          <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">{rev.comment}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
