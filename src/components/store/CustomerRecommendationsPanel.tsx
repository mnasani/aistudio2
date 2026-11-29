import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Eye,
  EyeOff,
  Heart,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import {
  getEffectivePrice,
  type AppSettings,
  type CatalogPreferenceOptions,
  type CustomerBrowsingSummary,
  type CustomerPreferences,
  type CustomerRecommendationItem,
} from '../../types';
import { ProductVisual } from '../common/ProductVisual';

interface CustomerRecommendationsPanelProps {
  recommendations: CustomerRecommendationItem[];
  topCategories: string[];
  preferences: CustomerPreferences;
  browsingSummary: CustomerBrowsingSummary;
  catalogOptions: CatalogPreferenceOptions;
  settings: AppSettings;
  wishlistIds: number[];
  onToggleWishlist: (productId: number) => Promise<void>;
  onSavePreferences: (prefs: Omit<CustomerPreferences, 'updatedAt'>) => Promise<void>;
  onFeedback: (productId: number, feedback: 'like' | 'dismiss' | 'clear') => Promise<void>;
  onClearHistory: (payload: {
    clearViews?: boolean;
    clearSearches?: boolean;
    resetDismissed?: boolean;
  }) => Promise<void>;
}

const SIGNAL_STYLES: Record<string, string> = {
  preference: 'bg-brand-50 text-brand-700 border-brand-200',
  browsing: 'bg-sky-50 text-sky-800 border-sky-200',
  search: 'bg-violet-50 text-violet-800 border-violet-200',
  wishlist: 'bg-rose-50 text-rose-700 border-rose-200',
  purchase: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  offer: 'bg-amber-50 text-amber-800 border-amber-200',
  rating: 'bg-amber-50 text-amber-800 border-amber-200',
};

export function CustomerRecommendationsPanel({
  recommendations,
  topCategories,
  preferences,
  browsingSummary,
  catalogOptions,
  settings,
  wishlistIds,
  onToggleWishlist,
  onSavePreferences,
  onFeedback,
  onClearHistory,
}: CustomerRecommendationsPanelProps) {
  const hasSavedPrefs =
    preferences.preferredCategories.length > 0 ||
    preferences.preferredSizes.length > 0 ||
    preferences.preferredColors.length > 0 ||
    preferences.minPrice > 0 ||
    preferences.maxPrice > 0 ||
    preferences.preferDiscounts;

  const [prefsOpen, setPrefsOpen] = useState(!hasSavedPrefs);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(preferences.preferredCategories);
  const [selectedSizes, setSelectedSizes] = useState<string[]>(preferences.preferredSizes);
  const [selectedColors, setSelectedColors] = useState<string[]>(preferences.preferredColors);
  const [minPrice, setMinPrice] = useState<string>(preferences.minPrice > 0 ? String(preferences.minPrice) : '');
  const [maxPrice, setMaxPrice] = useState<string>(preferences.maxPrice > 0 ? String(preferences.maxPrice) : '');
  const [preferDiscounts, setPreferDiscounts] = useState<boolean>(preferences.preferDiscounts);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [busyProductId, setBusyProductId] = useState<number | null>(null);
  const [clearingBusy, setClearingBusy] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('الكل');

  useEffect(() => {
    setSelectedCategories(preferences.preferredCategories);
    setSelectedSizes(preferences.preferredSizes);
    setSelectedColors(preferences.preferredColors);
    setMinPrice(preferences.minPrice > 0 ? String(preferences.minPrice) : '');
    setMaxPrice(preferences.maxPrice > 0 ? String(preferences.maxPrice) : '');
    setPreferDiscounts(preferences.preferDiscounts);
  }, [preferences]);

  function toggleValue(list: string[], value: string, setter: (next: string[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((v) => v !== value));
    } else {
      setter([...list, value]);
    }
  }

  async function handleSubmitPreferences(e: React.FormEvent) {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const parsedMin = Math.max(0, parseFloat(minPrice) || 0);
      const parsedMax = Math.max(0, parseFloat(maxPrice) || 0);
      await onSavePreferences({
        preferredCategories: selectedCategories,
        preferredSizes: selectedSizes,
        preferredColors: selectedColors,
        minPrice: parsedMin,
        maxPrice: parsedMax,
        preferDiscounts,
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleResetPreferences() {
    setSelectedCategories([]);
    setSelectedSizes([]);
    setSelectedColors([]);
    setMinPrice('');
    setMaxPrice('');
    setPreferDiscounts(false);
    setSavingPrefs(true);
    try {
      await onSavePreferences({
        preferredCategories: [],
        preferredSizes: [],
        preferredColors: [],
        minPrice: 0,
        maxPrice: 0,
        preferDiscounts: false,
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleProductFeedback(productId: number, feedback: 'like' | 'dismiss' | 'clear') {
    setBusyProductId(productId);
    try {
      await onFeedback(productId, feedback);
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleClear(payload: {
    clearViews?: boolean;
    clearSearches?: boolean;
    resetDismissed?: boolean;
  }) {
    setClearingBusy(true);
    try {
      await onClearHistory(payload);
    } finally {
      setClearingBusy(false);
    }
  }

  const availableRecCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const r of recommendations) {
      if (r.product.category) cats.add(r.product.category);
    }
    return ['الكل', ...cats];
  }, [recommendations]);

  const filteredRecs = useMemo(() => {
    if (categoryFilter === 'الكل') return recommendations;
    return recommendations.filter((r) => r.product.category === categoryFilter);
  }, [recommendations, categoryFilter]);

  useEffect(() => {
    if (categoryFilter !== 'الكل' && !availableRecCategories.includes(categoryFilter)) {
      setCategoryFilter('الكل');
    }
  }, [availableRecCategories, categoryFilter]);

  return (
    <div className="space-y-6">
      {/* Engine Status & Preferences Toggle */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span>محرك الاقتراحات الذكي حسب تصفحك وتفضيلاتك</span>
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            يُرتّب المحرك المنتجات تلقائياً بناءً على تفضيلاتك المخزنة ({selectedCategories.length} أقسام،{' '}
            {selectedSizes.length} مقاسات، {selectedColors.length} ألوان) بالإضافة إلى{' '}
            <strong className="text-slate-800">{browsingSummary.totalViews}</strong> مشاهدة و{' '}
            <strong className="text-slate-800">{browsingSummary.recentSearches.length}</strong> عمليات بحث أخيرة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {browsingSummary.dismissedCount > 0 && (
            <button
              type="button"
              disabled={clearingBusy}
              onClick={() => void handleClear({ resetDismissed: true })}
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إظهار المخفي ({browsingSummary.dismissedCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrefsOpen((v) => !v)}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              prefsOpen
                ? 'bg-[#13111C] text-white'
                : 'bg-brand-600 hover:bg-brand-700 text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{prefsOpen ? 'إخفاء محرر التفضيلات' : 'تخصيص تفضيلاتي'}</span>
          </button>
        </div>
      </div>

      {/* Stored Customer Preferences Editor */}
      {prefsOpen && (
        <form
          onSubmit={handleSubmitPreferences}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">تفضيلات التسوق المخزنة في قاعدة البيانات</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                اختر أقسامك ومقاساتك وألوانك وميزانيتك ليُعيد المحرك ترتيب الاقتراحات فوراً بما يطابق ذوقك.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleResetPreferences()}
                className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold"
              >
                إعادة تعيين
              </button>
              <button
                type="submit"
                disabled={savingPrefs}
                className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPrefs ? 'جاري التحديث...' : 'حفظ التفضيلات وتحديث المقترحات'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Preferred Categories */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">الأقسام المفضلة</label>
              <div className="flex flex-wrap gap-2">
                {catalogOptions.categories.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleValue(selectedCategories, cat, setSelectedCategories)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-[#13111C] text-white border-[#13111C]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Preferred Sizes */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">المقاسات المفضلة</label>
              <div className="flex flex-wrap gap-2">
                {catalogOptions.sizes.map((sz) => {
                  const active = selectedSizes.includes(sz);
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => toggleValue(selectedSizes, sz, setSelectedSizes)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-colors ${
                        active
                          ? 'bg-brand-600 text-white border-brand-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Preferred Colors */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">الألوان المفضلة</label>
              <div className="flex flex-wrap gap-2">
                {catalogOptions.colors.map((col) => {
                  const active = selectedColors.includes(col);
                  return (
                    <button
                      key={col}
                      type="button"
                      onClick={() => toggleValue(selectedColors, col, setSelectedColors)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-[#13111C] text-white border-[#13111C]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {col}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Budget & Offers */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                نطاق السعر المفضل ({settings.currency})
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    placeholder={`الحد الأدنى (${settings.currency})`}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder={`الحد الأقصى (${settings.currency})`}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferDiscounts}
                  onChange={(e) => setPreferDiscounts(e.target.checked)}
                  className="w-4 h-4 accent-brand-600"
                />
                <span className="text-xs font-semibold text-slate-700">
                  إعطاء أولوية أعلى للمنتجات التي عليها عروض وتخفيضات حالية
                </span>
              </label>
            </div>
          </div>
        </form>
      )}

      {/* Ranked Recommendations Grid */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              منتجات مقترحة خصيصاً لك ({filteredRecs.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {topCategories.length > 0
                ? `أبرز الأقسام المتوافقة مع نشاطك وتفضيلاتك: ${topCategories.join(' · ')}`
                : 'تصفّح المنتجات في المتجر أو حدد تفضيلاتك أعلاه لرفع دقة الاقتراحات'}
            </p>
          </div>

          {availableRecCategories.length > 2 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {availableRecCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#13111C] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredRecs.length === 0 ? (
          <div className="py-12 text-center space-y-3 bg-slate-50 rounded-xl border border-slate-200/80">
            <p className="text-xs text-slate-500">لا توجد منتجات مقترحة متوفرة ضمن هذا التصفية حالياً.</p>
            <div className="flex items-center justify-center gap-2">
              {categoryFilter !== 'الكل' && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('الكل')}
                  className="px-3.5 py-2 rounded-xl bg-[#13111C] text-white text-xs font-bold"
                >
                  عرض جميع الأقسام
                </button>
              )}
              {browsingSummary.dismissedCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClear({ resetDismissed: true })}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold"
                >
                  إعادة إظهار المنتجات المخفية
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRecs.map((item) => {
              const p = item.product;
              const effectivePrice = getEffectivePrice(p);
              const isWish = wishlistIds.includes(p.id);
              const isLiked = item.userFeedback === 'like';
              const matchPct = item.matchPercent ?? 82;
              const isBusy = busyProductId === p.id;

              return (
                <div
                  key={p.id}
                  className="border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between bg-slate-50/40 hover:border-slate-300 transition-colors"
                >
                  <div>
                    <Link
                      to={`/product/${encodeURIComponent(p.code)}`}
                      className="block h-48 bg-white border-b border-slate-100 relative"
                    >
                      <ProductVisual
                        image={p.image}
                        name={p.name}
                        category={p.category}
                        subType={p.subType}
                        color={p.color}
                        code={p.code}
                      />
                    </Link>

                    <div className="p-4 space-y-2.5">
                      {/* Match Percent + Average Rating */}
                      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                        <span className="font-bold text-emerald-700 font-mono">
                          تطابق {matchPct}%
                        </span>
                        {(item.ratingCount ?? p.ratingCount ?? 0) > 0 ? (
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-700">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                            <span>{(item.avgRating ?? p.avgRating ?? 0).toFixed(1)}</span>
                            <span className="text-slate-400 font-sans font-medium">
                              ({item.ratingCount ?? p.ratingCount})
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">جديد التقييم</span>
                        )}
                      </div>

                      <div className="h-1 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand-600 rounded-full"
                          style={{ width: `${matchPct}%` }}
                        />
                      </div>

                      <Link
                        to={`/product/${encodeURIComponent(p.code)}`}
                        className="text-sm font-extrabold text-slate-900 hover:text-brand-700 line-clamp-1 block"
                      >
                        {p.name}
                      </Link>

                      <p className="text-[11px] text-slate-500">
                        {p.category} · المقاس {p.size} · {p.color}
                      </p>

                      <p className="text-xs font-semibold text-brand-700 leading-snug">{item.reason}</p>

                      {item.signals && item.signals.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {item.signals.slice(0, 2).map((sig, idx) => (
                            <span
                              key={`${p.id}-sig-${idx}`}
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                SIGNAL_STYLES[sig.type] || 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {sig.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                      <span className="font-extrabold text-sm text-slate-900">
                        {effectivePrice.toFixed(2)} {settings.currency}
                      </span>
                      {effectivePrice < p.price && (
                        <span className="text-[11px] text-slate-400 line-through">
                          {p.price.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onToggleWishlist(p.id)}
                        className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                          isWish
                            ? 'bg-rose-50 border-rose-200 text-rose-600'
                            : 'bg-white border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200'
                        }`}
                        title={isWish ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                        aria-label={isWish ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isWish ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleProductFeedback(p.id, isLiked ? 'clear' : 'like')}
                        className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                          isLiked
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-500 hover:text-emerald-700 hover:border-emerald-200'
                        }`}
                        title={isLiked ? 'إلغاء الإعجاب' : 'اقترح المزيد من هذا النمط'}
                        aria-label="اقترح المزيد من هذا النمط"
                      >
                        <ThumbsUp className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleProductFeedback(p.id, 'dismiss')}
                        className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 inline-flex items-center justify-center transition-colors"
                        title="غير مهتم بهذا الاقتراح"
                        aria-label="غير مهتم بهذا الاقتراح"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </button>

                      <Link
                        to={`/product/${encodeURIComponent(p.code)}`}
                        className="px-3 h-8 rounded-lg bg-[#13111C] hover:bg-brand-600 text-white text-[11px] font-bold inline-flex items-center justify-center transition-colors"
                      >
                        عرض
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Browsing & Search History powering the Engine */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recently Viewed Products */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-sky-600" />
                <span>سجل تصفحك الأخير ({browsingSummary.recentViewed.length})</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                آخر القطع التي استعرضتها في المتجر والتي يعتمد عليها محرك الاقتراحات.
              </p>
            </div>
            {browsingSummary.totalViews > 0 && (
              <button
                type="button"
                disabled={clearingBusy}
                onClick={() => void handleClear({ clearViews: true })}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-500 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>مسح سجل المشاهدات</span>
              </button>
            )}
          </div>

          {browsingSummary.recentViewed.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
              لم تتصفح أي منتجات بعد أثناء تسجيل دخولك. ابدأ باستعراض المتجر ليتم تخصيص اقتراحاتك تلقائياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {browsingSummary.recentViewed.map((rv) => (
                <Link
                  key={rv.product.id}
                  to={`/product/${encodeURIComponent(rv.product.code)}`}
                  className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 hover:border-brand-500 bg-slate-50/50 transition-colors"
                >
                  <div className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                    <ProductVisual
                      image={rv.product.image}
                      name={rv.product.name}
                      category={rv.product.category}
                      subType={rv.product.subType}
                      color={rv.product.color}
                      code={rv.product.code}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{rv.product.name}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {rv.product.category} · {rv.product.size} · {rv.product.color}
                    </p>
                    <div className="flex items-center justify-between mt-1 text-[11px]">
                      <span className="font-mono font-extrabold text-brand-700">
                        {getEffectivePrice(rv.product).toFixed(2)} {settings.currency}
                      </span>
                      <span className="text-slate-400 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {rv.viewCount} {rv.viewCount === 1 ? 'مشاهدة' : 'مشاهدات'}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Searches & Inferred Taste Summary */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Search className="w-4 h-4 text-violet-600" />
                <span>عمليات البحث وملخص اهتماماتك</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                العبارات والسمات المستنتجة من نشاطك داخل المتجر.
              </p>
            </div>
            {browsingSummary.recentSearches.length > 0 && (
              <button
                type="button"
                disabled={clearingBusy}
                onClick={() => void handleClear({ clearSearches: true })}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-500 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>مسح البحث</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <p className="text-[11px] font-bold text-slate-500 mb-1.5">آخر عبارات البحث</p>
              {browsingSummary.recentSearches.length === 0 ? (
                <p className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3 border border-slate-100">
                  لا توجد عبارات بحث مسجلة لحسابك حتى الآن.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {browsingSummary.recentSearches.map((sr, i) => (
                    <span
                      key={`${sr.query}-${i}`}
                      className="px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 text-xs font-bold"
                    >
                      {sr.query}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[11px] font-bold text-slate-500">الألوان الأكثر تفاعلاً</p>
                <p className="text-xs font-extrabold text-slate-800 mt-1">
                  {browsingSummary.topColors.length > 0 ? browsingSummary.topColors.join('، ') : 'غير محدد بعد'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[11px] font-bold text-slate-500">المقاسات الأكثر تفاعلاً</p>
                <p className="text-xs font-extrabold text-slate-800 font-mono mt-1">
                  {browsingSummary.topSizes.length > 0 ? browsingSummary.topSizes.join(' · ') : 'غير محدد بعد'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
