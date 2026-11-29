import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock, FolderSearch, Search, Tag, X } from 'lucide-react';
import {
  CATEGORY_SUBTYPES,
  getProductPriceRange,
  type AppSettings,
  type Product,
  type ProductCategory,
} from '../../types';
import { SEO_SECTIONS } from '../../../shared/seo';
import { ProductVisual } from '../common/ProductVisual';

const RECENT_SEARCHES_KEY = 'modana_recent_searches_v1';

const POPULAR_TERMS = ['فستان', 'بليزر', 'قميص', 'حذاء رياضي', 'حقيبة', 'عباية'];

export function normalizeArabicText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

export interface CategorySearchSuggestion {
  id: string;
  label: string;
  parentLabel?: string;
  path: string;
  subType?: string;
  count: number;
  keywords: string;
}

function loadRecentSearches(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 5);
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2) return loadRecentSearches();
  const prev = loadRecentSearches().filter(
    (t) => normalizeArabicText(t) !== normalizeArabicText(clean)
  );
  const next = [clean, ...prev].slice(0, 5);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const cleanQuery = query.trim();
  if (!cleanQuery) return <>{text}</>;

  const lowerText = text.toLowerCase();
  const lowerQuery = cleanQuery.toLowerCase();
  const directIdx = lowerText.indexOf(lowerQuery);

  if (directIdx !== -1) {
    const end = directIdx + cleanQuery.length;
    return (
      <>
        {text.slice(0, directIdx)}
        <mark className="bg-brand-100 text-brand-900 rounded-xs px-0.5 font-extrabold">
          {text.slice(directIdx, end)}
        </mark>
        {text.slice(end)}
      </>
    );
  }

  return <>{text}</>;
}

interface StoreQuickSearchProps {
  products: Product[];
  settings: AppSettings;
  value: string;
  onChange: (value: string) => void;
  onSelectProduct: (product: Product) => void;
  onSelectCategory: (path: string, subType?: string) => void;
  onSubmitSearch: (query: string) => void;
  placeholder?: string;
  className?: string;
  dropdownAlign?: 'start' | 'end' | 'stretch';
  showQuickHints?: boolean;
}

type FlatSuggestion =
  | { kind: 'category'; item: CategorySearchSuggestion }
  | { kind: 'product'; item: Product };

export function StoreQuickSearch({
  products,
  settings,
  value,
  onChange,
  onSelectProduct,
  onSelectCategory,
  onSubmitSearch,
  placeholder = 'ابحث باسم المنتج، التصنيف، اللون أو كود القطعة...',
  className = '',
  dropdownAlign = 'stretch',
  showQuickHints = true,
}: StoreQuickSearchProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());

  // Press "/" anywhere outside form inputs to focus quick search
  useEffect(() => {
    function handleGlobalKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    }
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Build searchable catalog of main categories + sub-types with live product counts
  const categoryCatalog = useMemo<CategorySearchSuggestion[]>(() => {
    const entries: CategorySearchSuggestion[] = [];

    const sectionDefinitions: {
      slug: string;
      label: string;
      path: string;
      keywords: string;
      match: (p: Product) => boolean;
    }[] = [
      {
        slug: 'women',
        label: 'ملابس نسائية',
        path: '/section/women',
        keywords: 'نسائي نسائية حريمي سيدات بنات ملابس',
        match: (p) => p.category === 'نسائي',
      },
      {
        slug: 'men',
        label: 'ملابس رجالية',
        path: '/section/men',
        keywords: 'رجالي رجالية شبابي ملابس',
        match: (p) => p.category === 'رجالي',
      },
      {
        slug: 'kids',
        label: 'ملابس أطفال',
        path: '/section/kids',
        keywords: 'اطفال أطفال ولادي بناتي اطفال ملابس',
        match: (p) => p.category === 'أطفال',
      },
      {
        slug: 'shoes',
        label: 'الأحذية',
        path: '/section/shoes',
        keywords: 'احذية أحذية حذاء شوز جزم كعب رياضي سنيكرز',
        match: (p) => p.category === 'أحذية',
      },
      {
        slug: 'accessories',
        label: 'الإكسسوارات والحقائب',
        path: '/section/accessories',
        keywords: 'اكسسوارات إكسسوارات حقائب شنط ساعات نظارات وشاح',
        match: (p) => p.category === 'إكسسوارات',
      },
      {
        slug: 'offers',
        label: 'التخفيضات والعروض',
        path: '/section/offers',
        keywords: 'تخفيضات عروض خصم خصومات سيل',
        match: (p) =>
          (p.badge === 'عرض' && p.discountPercent > 0) ||
          Boolean(p.variants?.some((v) => v.discountPercent > 0)),
      },
    ];

    for (const sec of sectionDefinitions) {
      const count = products.filter(sec.match).length;
      entries.push({
        id: `sec-${sec.slug}`,
        label: sec.label,
        path: sec.path,
        count,
        keywords: `${sec.label} ${sec.keywords}`,
      });
    }

    const categoryPathMap: Record<ProductCategory, string> = {
      نسائي: '/section/women',
      رجالي: '/section/men',
      أطفال: '/section/kids',
      أحذية: '/section/shoes',
      إكسسوارات: '/section/accessories',
    };

    for (const cat of Object.keys(CATEGORY_SUBTYPES) as ProductCategory[]) {
      for (const sub of CATEGORY_SUBTYPES[cat]) {
        const count = products.filter((p) => p.category === cat && p.subType === sub).length;
        if (count === 0) continue;
        entries.push({
          id: `sub-${cat}-${sub}`,
          label: sub,
          parentLabel: cat,
          path: categoryPathMap[cat],
          subType: sub,
          count,
          keywords: `${sub} ${cat}`,
        });
      }
    }

    return entries;
  }, [products]);

  const normalizedQuery = useMemo(() => normalizeArabicText(value), [value]);

  // Live filtered categories
  const matchedCategories = useMemo(() => {
    if (!normalizedQuery) return [];
    return categoryCatalog
      .filter((c) => {
        const hay = normalizeArabicText(`${c.label} ${c.parentLabel || ''} ${c.keywords}`);
        return hay.includes(normalizedQuery);
      })
      .sort((a, b) => {
        const aStarts = normalizeArabicText(a.label).startsWith(normalizedQuery) ? 1 : 0;
        const bStarts = normalizeArabicText(b.label).startsWith(normalizedQuery) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        return b.count - a.count;
      })
      .slice(0, 5);
  }, [categoryCatalog, normalizedQuery]);

  // Live filtered products
  const { matchedProducts, totalMatchingProducts } = useMemo(() => {
    if (!normalizedQuery) {
      return { matchedProducts: [] as Product[], totalMatchingProducts: 0 };
    }

    const scored: { product: Product; score: number }[] = [];
    for (const p of products) {
      const normName = normalizeArabicText(p.name);
      const normCat = normalizeArabicText(p.category);
      const normSub = normalizeArabicText(p.subType || '');
      const normColor = normalizeArabicText(p.color || '');
      const normCode = normalizeArabicText(p.code || '');
      const variantMatch = Boolean(
        p.variants?.some(
          (v) =>
            normalizeArabicText(v.color).includes(normalizedQuery) ||
            normalizeArabicText(v.size).includes(normalizedQuery)
        )
      );

      let score = 0;
      if (normName.startsWith(normalizedQuery)) score = 100;
      else if (normName.includes(normalizedQuery)) score = 80;
      else if (normCode === normalizedQuery) score = 95;
      else if (normCode.includes(normalizedQuery)) score = 70;
      else if (normSub.includes(normalizedQuery)) score = 60;
      else if (normCat.includes(normalizedQuery)) score = 55;
      else if (normColor.includes(normalizedQuery) || variantMatch) score = 45;

      if (score > 0) {
        scored.push({
          product: p,
          score: score + Math.min(10, (p.soldCount || 0) * 0.1) + (p.stock > 0 ? 5 : 0),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return {
      matchedProducts: scored.slice(0, 6).map((s) => s.product),
      totalMatchingProducts: scored.length,
    };
  }, [products, normalizedQuery]);

  const flatSuggestions = useMemo<FlatSuggestion[]>(() => {
    return [
      ...matchedCategories.map((item) => ({ kind: 'category' as const, item })),
      ...matchedProducts.map((item) => ({ kind: 'product' as const, item })),
    ];
  }, [matchedCategories, matchedProducts]);

  // Reset highlighted index when results change
  useEffect(() => {
    setActiveIdx(-1);
  }, [normalizedQuery]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  function handlePickProduct(product: Product) {
    if (value.trim().length >= 2) {
      setRecentSearches(saveRecentSearch(value));
    }
    setOpen(false);
    onSelectProduct(product);
  }

  function handlePickCategory(cat: CategorySearchSuggestion) {
    setOpen(false);
    onChange('');
    onSelectCategory(cat.path, cat.subType);
  }

  function handleConfirmSearch(queryText = value) {
    const clean = queryText.trim();
    if (clean.length >= 2) {
      setRecentSearches(saveRecentSearch(clean));
    }
    onChange(clean);
    setOpen(false);
    onSubmitSearch(clean);
  }

  function removeRecent(term: string) {
    const next = recentSearches.filter((t) => t !== term);
    setRecentSearches(next);
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setOpen(false);
      setFocused(false);
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      if (flatSuggestions.length > 0) {
        setActiveIdx((prev) => (prev + 1) % flatSuggestions.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatSuggestions.length > 0) {
        setActiveIdx((prev) => (prev <= 0 ? flatSuggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (open && activeIdx >= 0 && activeIdx < flatSuggestions.length) {
        const picked = flatSuggestions[activeIdx];
        if (picked.kind === 'category') handlePickCategory(picked.item);
        else handlePickProduct(picked.item);
        return;
      }
      handleConfirmSearch(value);
    }
  }

  const quickBrowseSections = useMemo(
    () =>
      SEO_SECTIONS.filter((s) =>
        ['women', 'men', 'kids', 'shoes', 'accessories', 'offers'].includes(s.slug)
      ),
    []
  );

  const dropdownPositionClass =
    dropdownAlign === 'start'
      ? 'right-0 w-full sm:w-[460px]'
      : dropdownAlign === 'end'
      ? 'left-0 w-full sm:w-[460px]'
      : 'inset-x-0 w-full';

  const hasQuery = normalizedQuery.length > 0;
  const hasAnyResults = matchedCategories.length > 0 || matchedProducts.length > 0;
  const showDualColumns = matchedCategories.length > 0 && matchedProducts.length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Refined Boutique Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleConfirmSearch(value);
        }}
        className={`group flex items-center gap-2 p-1.5 rounded-2xl border transition-all duration-200 ${
          focused || open
            ? 'bg-white border-brand-500 shadow-lg shadow-slate-900/[0.06] ring-4 ring-brand-500/10'
            : 'bg-slate-50/90 hover:bg-white border-slate-200 hover:border-slate-300'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
            focused || open
              ? 'bg-brand-600 text-white'
              : 'bg-white border border-slate-200/80 text-slate-500 group-hover:text-brand-600'
          }`}
        >
          <Search className="w-4 h-4" />
        </div>

        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label="بحث سريع في المنتجات والتصنيفات"
          value={value}
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent px-1 py-1.5 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        {/* Quiet inline match count while typing */}
        {hasQuery && (
          <span className="hidden sm:inline text-[11px] font-mono font-semibold text-slate-500 tabular-nums whitespace-nowrap px-1">
            {totalMatchingProducts} نتيجة
          </span>
        )}

        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            aria-label="مسح البحث"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <button
          type="submit"
          className="px-4 sm:px-5 h-9 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
        >
          بحث
        </button>
      </form>

      {/* Quiet Editorial Quick-Search Suggestions Row */}
      {showQuickHints && !hasQuery && (
        <div className="mt-2 px-1 flex items-center gap-x-2.5 gap-y-1 flex-wrap text-xs text-slate-500">
          <span className="text-[11px] font-semibold text-slate-400">عمليات بحث شائعة:</span>
          {POPULAR_TERMS.map((term, idx) => (
            <span key={term} className="inline-flex items-center gap-2.5">
              {idx > 0 && (
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  onChange(term);
                  setOpen(true);
                  inputRef.current?.focus();
                }}
                className="text-xs font-medium text-slate-600 hover:text-brand-700 hover:underline underline-offset-4 transition-colors"
              >
                {term}
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Live Autocomplete Popover */}
      {open && (
        <div
          role="listbox"
          aria-label="اقتراحات البحث الفورية"
          className={`absolute top-full mt-2 z-50 ${dropdownPositionClass} bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden`}
        >
          {!hasQuery ? (
            <div className="p-4 space-y-4">
              {recentSearches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>عمليات البحث الأخيرة</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((term) => (
                      <div
                        key={term}
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => handleConfirmSearch(term)}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-brand-700 hover:bg-white transition-colors"
                        >
                          {term}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRecent(term)}
                          aria-label={`حذف ${term}`}
                          className="px-1.5 py-1 text-slate-400 hover:text-rose-600 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-brand-600" />
                  <span>تصفح سريع حسب القسم</span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {quickBrowseSections.map((sec) => (
                    <button
                      key={sec.slug}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onChange('');
                        onSelectCategory(sec.path);
                      }}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-brand-50/50 hover:border-brand-300 text-xs font-bold text-slate-700 hover:text-brand-800 transition-colors text-right"
                    >
                      <span className="truncate">{sec.label}</span>
                      <ArrowLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : !hasAnyResults ? (
            <div className="p-7 text-center space-y-2">
              <FolderSearch className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">
                لم نعثر على نتائج مطابقة لـ «{value.trim()}»
              </p>
              <p className="text-xs text-slate-500">
                جرّب البحث باسم القطعة (مثل: فستان، بليزر، حذاء، حقيبة) أو باسم القسم أو اللون.
              </p>
            </div>
          ) : (
            <div>
              <div
                className={`max-h-[65vh] overflow-y-auto ${
                  showDualColumns
                    ? 'grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-slate-100'
                    : 'divide-y divide-slate-100'
                }`}
              >
                {/* Matched Categories Section */}
                {matchedCategories.length > 0 && (
                  <div
                    className={`p-3.5 space-y-2 bg-slate-50/60 ${
                      showDualColumns ? 'md:col-span-4' : ''
                    }`}
                  >
                    <p className="px-2 text-[11px] font-bold text-slate-500 inline-flex items-center gap-1.5">
                      <Tag className="w-3 h-3 text-brand-600" />
                      <span>التصنيفات المطابقة</span>
                    </p>
                    <div className="space-y-1">
                      {matchedCategories.map((cat, idx) => {
                        const highlighted = activeIdx === idx;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="option"
                            aria-selected={highlighted}
                            onMouseEnter={() => setActiveIdx(idx)}
                            onClick={() => handlePickCategory(cat)}
                            className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-right transition-colors ${
                              highlighted
                                ? 'bg-brand-50 text-brand-900'
                                : 'hover:bg-white text-slate-800'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="text-xs font-bold block truncate">
                                <HighlightMatch text={cat.label} query={value} />
                              </span>
                              {cat.parentLabel && (
                                <span className="text-[11px] text-slate-400">
                                  في {cat.parentLabel}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                              {cat.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Matched Products Section */}
                {matchedProducts.length > 0 && (
                  <div
                    className={`p-3.5 space-y-2 ${
                      showDualColumns ? 'md:col-span-8' : ''
                    }`}
                  >
                    <div className="px-2 flex items-center justify-between text-[11px] font-bold text-slate-500">
                      <span>المنتجات المقترحة</span>
                      <span className="font-mono tabular-nums">{totalMatchingProducts} نتيجة</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {matchedProducts.map((p, pIdx) => {
                        const flatIndex = matchedCategories.length + pIdx;
                        const highlighted = activeIdx === flatIndex;
                        const range = getProductPriceRange(p);
                        const outOfStock = p.stock <= 0;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            role="option"
                            aria-selected={highlighted}
                            onMouseEnter={() => setActiveIdx(flatIndex)}
                            onClick={() => handlePickProduct(p)}
                            className={`w-full p-2 rounded-xl border flex items-center gap-3 text-right transition-colors ${
                              highlighted
                                ? 'border-brand-200 bg-brand-50/70'
                                : 'border-transparent hover:border-slate-200 hover:bg-slate-50/80'
                            }`}
                          >
                            <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                              <ProductVisual
                                image={p.image}
                                name={p.name}
                                category={p.category}
                                subType={p.subType}
                                color={p.color}
                                compact
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-extrabold text-slate-900 truncate">
                                <HighlightMatch text={p.name} query={value} />
                              </p>
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                {p.category}
                                {p.subType ? ` · ${p.subType}` : ''}
                              </p>
                              <div className="flex items-center gap-2 mt-1 tabular-nums">
                                <span className="text-xs font-mono font-extrabold text-brand-700">
                                  {range.hasRange
                                    ? `من ${range.minPrice.toFixed(2)}`
                                    : range.minPrice.toFixed(2)}{' '}
                                  {settings.currency}
                                </span>
                                {outOfStock ? (
                                  <span className="text-[10px] font-bold text-rose-600">نفد</span>
                                ) : range.maxDiscount > 0 ? (
                                  <span className="text-[10px] font-mono font-bold text-rose-600">
                                    -{range.maxDiscount}%
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer: View All Matching Products + Keyboard Hints */}
              {totalMatchingProducts > 0 && (
                <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="hidden sm:inline text-[11px] text-slate-400">
                    ↑↓ للتنقل · Enter للفتح · Esc للإغلاق
                  </span>
                  <button
                    type="button"
                    onClick={() => handleConfirmSearch(value)}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <span>عرض جميع النتائج ({totalMatchingProducts})</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
