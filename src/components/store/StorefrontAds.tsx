import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Image as ImageIcon } from 'lucide-react';
import type { AppSettings, Product, StorefrontAd } from '../../types';
import { useToast } from '../../context/ToastContext';

interface AdActionProps {
  ad: StorefrontAd;
  products: Product[];
  onOpenProduct: (product: Product) => void;
}

function isSafeExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeInternalPath(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//') && !url.includes('\\');
}

function AdMediaFrame({
  image,
  alt,
  tone = 'dark',
  className = '',
}: {
  image: string;
  alt: string;
  tone?: 'dark' | 'light' | 'brand';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [image]);

  if (image && !failed) {
    return (
      <img
        src={image}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const fallbackBg =
    tone === 'light'
      ? 'bg-gradient-to-br from-slate-100 via-stone-100 to-slate-200 text-slate-400'
      : tone === 'brand'
      ? 'bg-gradient-to-br from-brand-700 via-brand-800 to-[#13111C] text-white/40'
      : 'bg-gradient-to-br from-[#1C1929] via-[#13111C] to-slate-900 text-white/30';

  return (
    <div className={`w-full h-full flex items-center justify-center ${fallbackBg} ${className}`}>
      <ImageIcon className="w-10 h-10 opacity-60" />
    </div>
  );
}

function AdCtaControl({
  ad,
  products,
  onOpenProduct,
  className,
}: AdActionProps & { className: string }) {
  const navigate = useNavigate();

  if (ad.targetType === 'none') return null;

  const label = ad.ctaLabel?.trim() || 'تسوق الآن';

  if (ad.targetType === 'product' && ad.targetProductId) {
    const linked = products.find((p) => p.id === ad.targetProductId);
    if (linked) {
      return (
        <button
          type="button"
          onClick={() => onOpenProduct(linked)}
          className={className}
        >
          <span>{label}</span>
          <ArrowLeft className="w-4 h-4 shrink-0" />
        </button>
      );
    }
    if (ad.targetProductCode) {
      return (
        <Link to={`/product/${encodeURIComponent(ad.targetProductCode)}`} className={className}>
          <span>{label}</span>
          <ArrowLeft className="w-4 h-4 shrink-0" />
        </Link>
      );
    }
  }

  if (ad.targetType === 'section' && isSafeInternalPath(ad.targetUrl)) {
    return (
      <button
        type="button"
        onClick={() => navigate(ad.targetUrl)}
        className={className}
      >
        <span>{label}</span>
        <ArrowLeft className="w-4 h-4 shrink-0" />
      </button>
    );
  }

  if (ad.targetType === 'custom_url') {
    if (isSafeInternalPath(ad.targetUrl)) {
      return (
        <Link to={ad.targetUrl} className={className}>
          <span>{label}</span>
          <ArrowLeft className="w-4 h-4 shrink-0" />
        </Link>
      );
    }
    if (isSafeExternalUrl(ad.targetUrl)) {
      return (
        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={className}
        >
          <span>{label}</span>
          <ArrowLeft className="w-4 h-4 shrink-0" />
        </a>
      );
    }
  }

  return null;
}

function PromoCodeCopyButton({
  code,
  variant = 'dark',
}: {
  code: string;
  variant?: 'dark' | 'light';
}) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!code.trim()) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code.trim());
      setCopied(true);
      showToast(`تم نسخ كود الخصم ${code.trim()}`, 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(`كود الخصم: ${code.trim()}`, 'info');
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap border ${
        variant === 'light'
          ? 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
          : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
      }`}
      title="نسخ كود الخصم"
    >
      <span className="opacity-75">كود الخصم:</span>
      <span className="font-mono tracking-wider font-extrabold">{code}</span>
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 opacity-75" />}
    </button>
  );
}

// ---------------------------------------------------------------------------
// 1. HERO HEADER ADVERTISING SLIDER
// ---------------------------------------------------------------------------
interface HeroAdSliderProps {
  slides: StorefrontAd[];
  products: Product[];
  settings: AppSettings;
  onOpenProduct: (product: Product) => void;
}

const SLIDE_INTERVAL_MS = 6500;

export function HeroAdSlider({ slides, products, settings, onOpenProduct }: HeroAdSliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [interacting, setInteracting] = useState(false);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || interacting) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [slides.length, safeIndex, interacting]);

  if (slides.length === 0) return null;

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  return (
    <section
      aria-label="العروض والحملات المميزة"
      className="bg-[#13111C] text-white border-b border-slate-800 relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Editorial Copy Column with Simultaneous Smooth Crossfade */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="grid">
              {slides.map((slide, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <div
                    key={slide.id}
                    aria-hidden={!isActive}
                    className={`col-start-1 row-start-1 space-y-4 transition-all duration-700 ease-out ${
                      isActive
                        ? 'opacity-100 translate-y-0 visible z-10'
                        : 'opacity-0 translate-y-3 invisible pointer-events-none z-0'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-brand-400">
                      <span>{slide.kicker || `بوتيك ${settings.storeName} · تشكيلة الموسم`}</span>
                      {slides.length > 1 && (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {String(idx + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
                          </span>
                        </>
                      )}
                    </div>

                    <h1 className="text-3xl sm:text-5xl font-extrabold leading-[1.18] text-balance max-w-xl">
                      {slide.title}
                    </h1>

                    {slide.subtitle && (
                      <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-lg">
                        {slide.subtitle}
                      </p>
                    )}

                    <div
                      className="flex flex-wrap items-center gap-3 pt-2"
                      onMouseEnter={() => setInteracting(true)}
                      onMouseLeave={() => setInteracting(false)}
                    >
                      <AdCtaControl
                        ad={slide}
                        products={products}
                        onOpenProduct={onOpenProduct}
                        className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-sm font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                      />
                      <PromoCodeCopyButton code={slide.promoCode} variant="dark" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Clean Slide Indicators & Prev/Next Controls */}
            {slides.length > 1 && (
              <div
                className="flex items-center justify-between gap-4 pt-4 border-t border-white/10"
                onMouseEnter={() => setInteracting(true)}
                onMouseLeave={() => setInteracting(false)}
              >
                <div className="flex items-center gap-2 flex-1 max-w-xs" role="tablist" aria-label="شرائح العرض">
                  {slides.map((s, idx) => {
                    const active = idx === safeIndex;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`عرض الشريحة ${idx + 1}: ${s.title}`}
                        onClick={() => setActiveIndex(idx)}
                        className="py-2 flex-1 group focus:outline-none"
                      >
                        <span
                          className={`block h-1.5 rounded-full transition-colors duration-500 ${
                            active ? 'bg-brand-500' : 'bg-white/20 group-hover:bg-white/35'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="الإعلان السابق"
                    className="w-10 h-10 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="الإعلان التالي"
                    className="w-10 h-10 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Dedicated Campaign Visual Column with Silky Stacked Crossfade */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#1B1827] aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[340px]">
              {slides.map((slide, idx) => {
                const isActive = idx === safeIndex;
                const slideProduct = slide.targetProductId
                  ? products.find((p) => p.id === slide.targetProductId) || null
                  : null;
                return (
                  <div
                    key={slide.id}
                    aria-hidden={!isActive}
                    className={`absolute inset-0 transition-all duration-1000 ease-in-out will-change-transform ${
                      isActive
                        ? 'opacity-100 scale-100 z-10'
                        : 'opacity-0 scale-[1.05] z-0 pointer-events-none'
                    }`}
                  >
                    <AdMediaFrame image={slide.image} alt={slide.title} tone="dark" />
                    {slideProduct && (
                      <button
                        type="button"
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => onOpenProduct(slideProduct)}
                        onMouseEnter={() => setInteracting(true)}
                        onMouseLeave={() => setInteracting(false)}
                        className="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-right flex items-end justify-between gap-4 group"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-slate-300">
                            {slideProduct.category} · {slideProduct.code}
                          </p>
                          <p className="text-sm sm:text-base font-bold text-white truncate group-hover:text-brand-300 transition-colors">
                            {slideProduct.name}
                          </p>
                        </div>
                        <div className="text-left shrink-0 tabular-nums">
                          <span className="text-base font-extrabold font-mono text-white block leading-none">
                            {(slide.targetProductEffectivePrice ?? slideProduct.price).toFixed(2)} {settings.currency}
                          </span>
                          {Boolean(slide.targetProductDiscountPercent && slide.targetProductDiscountPercent > 0) && (
                            <span className="text-[11px] font-mono text-rose-300 font-bold">
                              وفر {slide.targetProductDiscountPercent}%
                            </span>
                          )}
                        </div>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 2. FIXED ZONE 1: TOP SPOTLIGHT BANNER (Above Catalog Toolbar)
// ---------------------------------------------------------------------------
export function HomeTopSpotlightAd({
  ad,
  products,
  settings,
  onOpenProduct,
}: {
  ad: StorefrontAd | null;
  products: Product[];
  settings: AppSettings;
  onOpenProduct: (product: Product) => void;
}) {
  if (!ad) return null;

  const isLight = ad.themeTone === 'light';
  const isBrand = ad.themeTone === 'brand';

  const containerTone = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : isBrand
    ? 'bg-brand-700 border-brand-800 text-white'
    : 'bg-[#13111C] border-slate-800 text-white';

  const subtitleTone = isLight ? 'text-slate-600' : isBrand ? 'text-brand-100' : 'text-slate-300';
  const kickerTone = isLight ? 'text-brand-700' : isBrand ? 'text-white/85' : 'text-brand-400';
  const ctaTone = isLight
    ? 'px-5 py-2.5 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap'
    : isBrand
    ? 'px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap'
    : 'px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap';

  return (
    <section
      aria-label={ad.title}
      className={`rounded-2xl border overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch ${containerTone}`}
    >
      <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-center space-y-4">
        {ad.kicker && (
          <p className={`text-xs font-bold tracking-wide ${kickerTone}`}>{ad.kicker}</p>
        )}
        <h2 className="text-xl sm:text-2xl font-extrabold leading-snug text-balance">
          {ad.title}
        </h2>
        {ad.subtitle && (
          <p className={`text-xs sm:text-sm leading-relaxed ${subtitleTone}`}>{ad.subtitle}</p>
        )}

        {ad.targetProductName && ad.targetProductEffectivePrice !== undefined && (
          <div
            className={`text-xs flex items-center gap-2 pt-1 tabular-nums ${
              isLight ? 'text-slate-600' : 'text-slate-300'
            }`}
          >
            <span className="font-semibold truncate">{ad.targetProductName}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-mono font-extrabold text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {ad.targetProductEffectivePrice.toFixed(2)} {settings.currency}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <AdCtaControl ad={ad} products={products} onOpenProduct={onOpenProduct} className={ctaTone} />
          <PromoCodeCopyButton code={ad.promoCode} variant={isLight ? 'light' : 'dark'} />
        </div>
      </div>

      <div className="lg:col-span-7 relative min-h-[220px] lg:min-h-[260px]">
        <AdMediaFrame image={ad.image} alt={ad.title} tone={ad.themeTone} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 3. FIXED ZONE 2: MID-GRID SHOWCASE (1 Wide or 2 Side-by-Side Editorial Cards)
// ---------------------------------------------------------------------------
export function HomeMidDuoAds({
  ads,
  products,
  settings,
  onOpenProduct,
}: {
  ads: StorefrontAd[];
  products: Product[];
  settings: AppSettings;
  onOpenProduct: (product: Product) => void;
}) {
  const visible = ads.slice(0, 2);
  if (visible.length === 0) return null;

  return (
    <section
      aria-label="عروض مختارة"
      className={`grid grid-cols-1 ${visible.length === 2 ? 'md:grid-cols-2' : ''} gap-6 my-2`}
    >
      {visible.map((ad) => (
        <article
          key={ad.id}
          className="relative rounded-2xl overflow-hidden border border-slate-200 bg-[#13111C] min-h-[260px] sm:min-h-[300px] flex flex-col justify-end group"
        >
          <div className="absolute inset-0">
            <AdMediaFrame
              image={ad.image}
              alt={ad.title}
              tone={ad.themeTone}
              className="transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/10" />
          </div>

          <div className="relative z-10 p-6 sm:p-7 text-white space-y-2.5">
            {ad.kicker && (
              <p className="text-xs font-semibold text-brand-300 tracking-wide">{ad.kicker}</p>
            )}
            <h3 className="text-xl sm:text-2xl font-extrabold leading-snug text-balance max-w-lg">
              {ad.title}
            </h3>
            {ad.subtitle && (
              <p className="text-xs sm:text-sm text-slate-200 line-clamp-2 max-w-lg leading-relaxed">
                {ad.subtitle}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <AdCtaControl
                  ad={ad}
                  products={products}
                  onOpenProduct={onOpenProduct}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-brand-50 text-slate-900 text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                />
                <PromoCodeCopyButton code={ad.promoCode} variant="dark" />
              </div>

              {ad.targetProductEffectivePrice !== undefined && (
                <span className="text-sm font-mono font-extrabold text-white tabular-nums">
                  {ad.targetProductEffectivePrice.toFixed(2)} {settings.currency}
                </span>
              )}
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 4. FIXED ZONE 3: CLOSING CAMPAIGN BANNER (Below Product Grid)
// ---------------------------------------------------------------------------
export function HomeBottomBannerAd({
  ad,
  products,
  settings,
  onOpenProduct,
}: {
  ad: StorefrontAd | null;
  products: Product[];
  settings: AppSettings;
  onOpenProduct: (product: Product) => void;
}) {
  if (!ad) return null;

  return (
    <section
      aria-label={ad.title}
      className="relative rounded-2xl overflow-hidden border border-slate-200 bg-[#13111C] min-h-[240px] sm:min-h-[280px] flex items-center"
    >
      <div className="absolute inset-0">
        <AdMediaFrame image={ad.image} alt={ad.title} tone={ad.themeTone} />
        <div className="absolute inset-0 bg-gradient-to-l from-black/85 via-black/60 to-black/25" />
      </div>

      <div className="relative z-10 p-7 sm:p-10 max-w-2xl text-white space-y-3.5">
        {ad.kicker && (
          <p className="text-xs font-semibold text-brand-300 tracking-wide">{ad.kicker}</p>
        )}
        <h2 className="text-2xl sm:text-3xl font-extrabold leading-snug text-balance">
          {ad.title}
        </h2>
        {ad.subtitle && (
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-xl">
            {ad.subtitle}
          </p>
        )}
        {ad.targetProductName && ad.targetProductEffectivePrice !== undefined && (
          <p className="text-xs text-slate-200 tabular-nums">
            {ad.targetProductName} ·{' '}
            <strong className="font-mono text-white">
              {ad.targetProductEffectivePrice.toFixed(2)} {settings.currency}
            </strong>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <AdCtaControl
            ad={ad}
            products={products}
            onOpenProduct={onOpenProduct}
            className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          />
          <PromoCodeCopyButton code={ad.promoCode} variant="dark" />
        </div>
      </div>
    </section>
  );
}
