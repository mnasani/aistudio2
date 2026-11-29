import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  Eye,
  Heart,
  PackageSearch,
  RefreshCw,
  Ruler,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  User,
} from 'lucide-react';
import { api, isConnectionFailure } from '../../lib/api';
import { loadStoredCart, saveStoredCart } from '../../lib/cartStorage';
import { MAX_COMPARE_ITEMS, loadCompareIds, saveCompareIds } from '../../lib/compareStorage';
import { loadStorefrontCache, saveStorefrontCache } from '../../lib/offline';
import { applySeoHead, resolveAbsoluteClientUrl } from '../../lib/seoHead';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useNetwork } from '../../context/NetworkContext';
import { useToast } from '../../context/ToastContext';
import {
  CATEGORY_SUBTYPES,
  getCartKey,
  getEffectivePrice,
  getProductPriceRange,
  getVariantPricing,
  isProductBestSeller,
  type AppSettings,
  type AttributeSizeGroup,
  type CartItem,
  type Product,
  type ProductCategory,
  type ProductVariant,
  type SeoGlobalConfig,
  type SeoPageConfig,
  type StorefrontAd,
  type StorefrontMainSection,
} from '../../types';
import {
  DEFAULT_SEO_GLOBAL,
  SEO_SECTIONS,
  findSectionBySlug,
  formatSeoTitle,
  getPathForSelection,
} from '../../../shared/seo';
import { ProductVisual } from '../common/ProductVisual';
import { BrandLogo } from '../common/BrandLogo';
import { OfflineBanner } from '../common/OfflineBanner';
import { NetworkStatusIndicator } from '../common/NetworkStatusIndicator';
import { CartDrawer } from './CartDrawer';
import { CompareDrawer, CompareFloatingDock } from './CompareDrawer';
import { ProductQuickView } from './ProductQuickView';
import {
  HeroAdSlider,
  HomeBottomBannerAd,
  HomeMidDuoAds,
  HomeTopSpotlightAd,
} from './StorefrontAds';
import { SizeGuideModal, WishlistModal, type SizeGuideTabKey } from './StoreModals';
import { StoreQuickSearch, normalizeArabicText } from './StoreQuickSearch';
import { SupportChatWidget } from './SupportChatWidget';

type MainSection = StorefrontMainSection;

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

export function StorefrontView() {
  const { showToast } = useToast();
  const { syncVersion } = useNetwork();
  const {
    customer,
    wishlistIds: wishlist,
    toggleWishlist: toggleAccountWishlist,
    clearWishlist,
    refreshCustomer,
  } = useCustomerAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { slug: routeSlug, code: routeProductCode } = useParams<{ slug?: string; code?: string }>();

  const [products, setProducts] = useState<Product[]>([]);
  const [sizeGroups, setSizeGroups] = useState<AttributeSizeGroup[]>([]);
  const [ads, setAds] = useState<StorefrontAd[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [seoGlobal, setSeoGlobal] = useState<SeoGlobalConfig>(DEFAULT_SEO_GLOBAL);
  const [seoPages, setSeoPages] = useState<SeoPageConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [usingCachedData, setUsingCachedData] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  const activeSectionDef = useMemo(() => {
    if (routeSlug) {
      return findSectionBySlug(routeSlug.toLowerCase()) || SEO_SECTIONS[0];
    }
    return SEO_SECTIONS[0];
  }, [routeSlug]);

  const mainSection: MainSection = activeSectionDef.mainSection;
  const subCategory: string = activeSectionDef.subCategory;

  const [subType, setSubType] = useState<string>('الكل');
  const [search, setSearch] = useState('');
  const [sizeFilter, setSizeFilter] = useState('الكل');
  const [sortBy, setSortBy] = useState<'default' | 'bestseller' | 'rating' | 'price-asc' | 'price-desc' | 'discount'>('default');

  const [cart, setCart] = useState<CartItem[]>(() => loadStoredCart());
  const [compareIds, setCompareIds] = useState<number[]>(() => loadCompareIds());

  useEffect(() => {
    saveStoredCart(cart);
  }, [cart]);

  useEffect(() => {
    saveCompareIds(compareIds);
  }, [compareIds]);

  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [sizeGuideTab, setSizeGuideTab] = useState<SizeGuideTabKey>('clothing');
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const lastTrackedSearchRef = useRef<string>('');
  const lastSectionPathRef = useRef<string>('/');
  const pendingSubTypeRef = useRef<string | null>(null);
  const catalogSectionRef = useRef<HTMLDivElement | null>(null);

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
    } else if (mainSection === 'أحذية') {
      setSizeGuideTab('shoes_women');
    } else if (subType.includes('بنطلون')) {
      setSizeGuideTab('pants');
    } else {
      setSizeGuideTab('clothing');
    }
    setSizeGuideOpen(true);
  }

  function scrollToCatalog() {
    window.requestAnimationFrame(() => {
      catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function handleQuickSelectCategory(path: string, targetSubType?: string) {
    pendingSubTypeRef.current = targetSubType || 'الكل';
    if (location.pathname === path) {
      setSubType(pendingSubTypeRef.current);
      pendingSubTypeRef.current = null;
    } else {
      navigate(path);
    }
    scrollToCatalog();
  }

  function handleQuickSubmitSearch(query: string) {
    setSearch(query);
    if (query.trim() && location.pathname !== '/') {
      navigate('/');
    }
    scrollToCatalog();
  }

  // Reset subType whenever route section changes (preserving explicit selection from quick search)
  useEffect(() => {
    if (pendingSubTypeRef.current) {
      setSubType(pendingSubTypeRef.current);
      pendingSubTypeRef.current = null;
    } else {
      setSubType('الكل');
    }
    if (location.pathname === '/' || location.pathname.startsWith('/section/')) {
      lastSectionPathRef.current = location.pathname;
    }
  }, [location.pathname]);

  // Sync /product/:code route with ProductQuickView
  useEffect(() => {
    if (!routeProductCode) {
      setQuickViewProduct(null);
      return;
    }
    const decoded = decodeURIComponent(routeProductCode).trim().toLowerCase();
    const found = products.find((p) => p.code.toLowerCase() === decoded) || null;
    setQuickViewProduct(found);
    if (found) {
      void api.trackProductView(found.id, 'quick_view');
    }
  }, [routeProductCode, products]);

  function openProductQuickView(product: Product, openReviews = false) {
    setQuickViewProduct(product);
    navigate(`/product/${encodeURIComponent(product.code)}${openReviews ? '?reviews=1' : ''}`);
  }

  function closeProductQuickView() {
    setQuickViewProduct(null);
    if (location.pathname.startsWith('/product/')) {
      navigate(lastSectionPathRef.current || '/');
    }
  }

  async function loadStoreData() {
    setLoading(true);
    try {
      const [prodRes, setRes, seoRes, attrRes, adsRes] = await Promise.all([
        api.getStoreProducts(),
        api.getStoreSettings(),
        api.getStoreSeo().catch(() => null),
        api.getStoreAttributes().catch(() => null),
        api.getStoreAds().catch(() => null),
      ]);
      setProducts(prodRes.products);
      setSettings(setRes.settings);
      if (seoRes) {
        setSeoGlobal(seoRes.global);
        setSeoPages(seoRes.pages);
      }
      if (attrRes) {
        setSizeGroups(attrRes.sizeGroups);
      }
      if (adsRes) {
        setAds(adsRes.ads);
      }
      setUsingCachedData(false);
      setCachedAt(new Date().toISOString());
      saveStorefrontCache(prodRes.products, setRes.settings);
    } catch (err) {
      if (isConnectionFailure(err)) {
        const cached = loadStorefrontCache();
        if (cached) {
          setProducts(cached.products);
          setSettings(cached.settings);
          setUsingCachedData(true);
          setCachedAt(cached.cachedAt);
          showToast('تعذر الوصول لقاعدة البيانات — تم عرض آخر نسخة محفوظة من المتجر', 'warning');
          return;
        }
      }
      showToast('تعذر تحميل بيانات المتجر من قاعدة البيانات', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStoreData();
  }, []);

  useEffect(() => {
    if (syncVersion > 0) {
      loadStoreData();
    }
  }, [syncVersion]);

  // Synchronize document <head> SEO tags, OpenGraph, Twitter Card, Canonical, and Schema.org JSON-LD
  useEffect(() => {
    const siteName = seoGlobal.siteName || settings.storeName;
    const origin = seoGlobal.siteUrl.trim()
      ? seoGlobal.siteUrl.replace(/\/+$/, '')
      : typeof window !== 'undefined'
      ? window.location.origin
      : '';

    if (location.pathname === '/track-order') {
      applySeoHead({
        title: formatSeoTitle('تتبع طلبك', seoGlobal.titleTemplate, siteName),
        description: `تابع حالة طلبك والتوصيل مباشرةً من متجر ${siteName} باستخدام رقم الطلب ورقم الهاتف.`,
        keywords: `تتبع الطلب, شحن, توصيل, ${siteName}`,
        robots: seoGlobal.allowIndexing ? 'index, follow' : 'noindex, nofollow',
        canonicalUrl: `${origin}/track-order`,
        siteName,
        ogImage: seoGlobal.defaultOgImage,
        twitterHandle: seoGlobal.twitterHandle,
        googleVerification: seoGlobal.googleVerification,
      });
      return;
    }

    if (routeProductCode && quickViewProduct) {
      const effectivePrice = getEffectivePrice(quickViewProduct);
      const title = formatSeoTitle(
        `${quickViewProduct.name} (${quickViewProduct.category})`,
        seoGlobal.titleTemplate,
        siteName
      );
      const description = `اطلب ${quickViewProduct.name} بلون ${quickViewProduct.color} ومقاس ${quickViewProduct.size} من قسم ${quickViewProduct.category} في ${siteName} بسعر ${effectivePrice.toFixed(2)} ${settings.currency}.`;
      const canonicalUrl = `${origin}/product/${encodeURIComponent(quickViewProduct.code)}`;
      const ogImage = resolveAbsoluteClientUrl(
        quickViewProduct.image || seoGlobal.defaultOgImage,
        seoGlobal.siteUrl
      );
      const catSectionPath =
        quickViewProduct.category === 'أحذية'
          ? '/section/shoes'
          : quickViewProduct.category === 'إكسسوارات'
          ? '/section/accessories'
          : getPathForSelection('ملابس', quickViewProduct.category);

      applySeoHead({
        title,
        description,
        keywords: `${quickViewProduct.name}, ${quickViewProduct.category}, ${quickViewProduct.subType}, ${quickViewProduct.color}, ${siteName}`,
        robots: seoGlobal.allowIndexing ? 'index, follow' : 'noindex, nofollow',
        canonicalUrl,
        siteName,
        ogType: 'product',
        ogImage,
        twitterHandle: seoGlobal.twitterHandle,
        googleVerification: seoGlobal.googleVerification,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: quickViewProduct.name,
            sku: quickViewProduct.code,
            category: quickViewProduct.category,
            color: quickViewProduct.color,
            image: [ogImage],
            description,
            brand: { '@type': 'Brand', name: siteName },
            offers: {
              '@type': 'Offer',
              url: canonicalUrl,
              priceCurrency: settings.currency === '$' ? 'USD' : settings.currency,
              price: effectivePrice.toFixed(2),
              availability:
                quickViewProduct.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: siteName, item: `${origin}/` },
              { '@type': 'ListItem', position: 2, name: quickViewProduct.category, item: `${origin}${catSectionPath}` },
              { '@type': 'ListItem', position: 3, name: quickViewProduct.name, item: canonicalUrl },
            ],
          },
        ],
      });
      return;
    }

    const pageConfig = seoPages.find((p) => p.slug === activeSectionDef.slug);
    const rawTitle = pageConfig?.title || activeSectionDef.defaultTitle;
    const title = formatSeoTitle(rawTitle, seoGlobal.titleTemplate, siteName);
    const description = pageConfig?.description || activeSectionDef.defaultDescription || seoGlobal.defaultDescription;
    const keywords = pageConfig?.keywords || activeSectionDef.defaultKeywords || seoGlobal.defaultKeywords;
    const ogImage = pageConfig?.ogImage || seoGlobal.defaultOgImage;
    const robots = seoGlobal.allowIndexing ? pageConfig?.robots || 'index, follow' : 'noindex, nofollow';
    const canonicalUrl = pageConfig?.canonicalUrl?.trim()
      ? resolveAbsoluteClientUrl(pageConfig.canonicalUrl.trim(), seoGlobal.siteUrl)
      : `${origin}${activeSectionDef.path}`;

    const jsonLd: Record<string, unknown>[] =
      activeSectionDef.slug === 'home'
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'ClothingStore',
              name: siteName,
              url: `${origin}/`,
              image: resolveAbsoluteClientUrl(ogImage, seoGlobal.siteUrl),
              description,
              ...(seoGlobal.organizationPhone ? { telephone: seoGlobal.organizationPhone } : {}),
            },
          ]
        : [
            {
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              name: title,
              description,
              url: canonicalUrl,
              isPartOf: { '@type': 'WebSite', name: siteName, url: `${origin}/` },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: siteName, item: `${origin}/` },
                { '@type': 'ListItem', position: 2, name: activeSectionDef.label, item: canonicalUrl },
              ],
            },
          ];

    applySeoHead({
      title,
      description,
      keywords,
      robots,
      canonicalUrl,
      siteName,
      ogType: 'website',
      ogImage,
      twitterHandle: seoGlobal.twitterHandle,
      googleVerification: seoGlobal.googleVerification,
      jsonLd,
    });
  }, [
    location.pathname,
    routeProductCode,
    quickViewProduct,
    activeSectionDef,
    seoGlobal,
    seoPages,
    settings.storeName,
    settings.currency,
  ]);

  // Debounced storefront search tracking for the Admin Inventory Demand Report
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed.length < 2) return;
    const normalizedKey = trimmed.toLowerCase();
    if (normalizedKey === lastTrackedSearchRef.current) return;

    const timer = window.setTimeout(() => {
      lastTrackedSearchRef.current = normalizedKey;
      void api.trackProductSearch(trimmed);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [search]);

  function selectMainSection(sec: MainSection, sub = 'الكل', type = 'الكل') {
    setSubType(type);
    const targetPath = getPathForSelection(sec, sub);
    if (location.pathname !== targetPath) {
      navigate(targetPath);
    }
  }

  const availableTypes = useMemo(() => {
    let targetCat: ProductCategory | null = null;
    if (mainSection === 'أحذية') targetCat = 'أحذية';
    else if (mainSection === 'إكسسوارات') targetCat = 'إكسسوارات';
    else if (subCategory !== 'الكل' && subCategory in CATEGORY_SUBTYPES) {
      targetCat = subCategory as ProductCategory;
    }
    return targetCat ? ['الكل', ...CATEGORY_SUBTYPES[targetCat]] : [];
  }, [mainSection, subCategory]);

  const availableFilterSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.variants && p.variants.length > 0) {
        for (const v of p.variants) {
          if (v.size) set.add(v.size);
        }
      } else if (p.size) {
        set.add(p.size);
      }
    }
    const letterOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
    return Array.from(set).sort((a, b) => {
      const ai = letterOrder.indexOf(a);
      const bi = letterOrder.indexOf(b);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      const an = Number(a);
      const bn = Number(b);
      if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
      return a.localeCompare(b, 'ar');
    });
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = normalizeArabicText(search);
    const list = products.filter((p) => {
      const hasAnyDiscount =
        (p.badge === 'عرض' && p.discountPercent > 0) ||
        Boolean(p.variants?.some((v) => v.discountPercent > 0));
      let matchMain = true;
      if (mainSection === 'ملابس') matchMain = ['نسائي', 'رجالي', 'أطفال'].includes(p.category);
      else if (mainSection === 'أحذية') matchMain = p.category === 'أحذية';
      else if (mainSection === 'إكسسوارات') matchMain = p.category === 'إكسسوارات';
      else if (mainSection === 'الأكثر مبيعاً') matchMain = isProductBestSeller(p);
      else if (mainSection === 'تخفيضات') matchMain = hasAnyDiscount;

      const matchSub = subCategory === 'الكل' || p.category === subCategory;
      const matchType = subType === 'الكل' || p.subType === subType;
      const matchSize =
        sizeFilter === 'الكل' ||
        p.size === sizeFilter ||
        Boolean(p.variants?.some((v) => v.size === sizeFilter));
      const matchSearch =
        !q ||
        normalizeArabicText(p.name).includes(q) ||
        normalizeArabicText(p.category).includes(q) ||
        normalizeArabicText(p.color).includes(q) ||
        normalizeArabicText(p.code).includes(q) ||
        Boolean(p.subType && normalizeArabicText(p.subType).includes(q)) ||
        Boolean(
          p.variants?.some(
            (v) => normalizeArabicText(v.color).includes(q) || normalizeArabicText(v.size).includes(q)
          )
        );

      return matchMain && matchSub && matchType && matchSize && matchSearch;
    });

    const sorted = [...list];
    if ((mainSection === 'الأكثر مبيعاً' && sortBy === 'default') || sortBy === 'bestseller') {
      sorted.sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0));
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0) || (b.ratingCount || 0) - (a.ratingCount || 0));
    } else if (sortBy === 'price-asc') {
      sorted.sort((a, b) => getProductPriceRange(a).minPrice - getProductPriceRange(b).minPrice);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => getProductPriceRange(b).minPrice - getProductPriceRange(a).minPrice);
    } else if (sortBy === 'discount') {
      sorted.sort((a, b) => getProductPriceRange(b).maxDiscount - getProductPriceRange(a).maxDiscount);
    }
    return sorted;
  }, [products, mainSection, subCategory, subType, sizeFilter, search, sortBy]);

  function addToCart(product: Product, explicitVariant?: ProductVariant | null) {
    if (product.stock <= 0) return;

    // If product has multiple variants and user clicked directly on grid card, open QuickView to pick size & color
    if (explicitVariant === undefined && product.variants && product.variants.length > 1) {
      openProductQuickView(product);
      return;
    }

    const chosenVariant =
      explicitVariant ?? (product.variants && product.variants.length === 1 ? product.variants[0] : null);

    const maxStock = chosenVariant ? chosenVariant.stock : product.stock;
    if (maxStock <= 0) {
      showToast('عذراً، هذا المقاس/اللون غير متوفر حالياً', 'error');
      return;
    }

    const pricing = getVariantPricing(product, chosenVariant);
    const key = getCartKey(product.id, chosenVariant?.id ?? null);
    const sizeLabel = chosenVariant ? chosenVariant.size : product.size;
    const colorLabel = chosenVariant ? chosenVariant.color : product.color;

    setCart((prev) => {
      const existing = prev.find((item) => (item.cartKey || getCartKey(item.id, item.variantId)) === key);
      if (existing) {
        if (existing.qty >= maxStock) {
          showToast('عذراً، هذه أقصى كمية متوفرة في المخزون لهذا الخيار', 'error');
          return prev;
        }
        return prev.map((item) =>
          (item.cartKey || getCartKey(item.id, item.variantId)) === key ? { ...item, qty: item.qty + 1 } : item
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
    showToast(`تمت إضافة "${product.name}" (${sizeLabel} · ${colorLabel}) إلى السلة`, 'success');
    void api.trackProductView(product.id, 'cart');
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

  function toggleWishlist(productId: number) {
    void toggleAccountWishlist(productId).then((added) => {
      showToast(added ? 'تم الحفظ في قائمة الرغبات' : 'تمت الإزالة من قائمة الرغبات', 'info');
    });
  }

  function handleClearWishlist() {
    void clearWishlist().then(() => {
      showToast('تم مسح قائمة الرغبات بالكامل', 'info');
    });
  }

  function toggleCompare(productId: number) {
    setCompareIds((prev) => {
      if (prev.includes(productId)) {
        showToast('تمت إزالة المنتج من قائمة المقارنة', 'info');
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= MAX_COMPARE_ITEMS) {
        showToast(`الحد الأقصى للمقارنة هو ${MAX_COMPARE_ITEMS} منتجات — أزل منتجاً أولاً`, 'warning');
        return prev;
      }
      const next = [...prev, productId];
      showToast(
        next.length >= 2
          ? `تمت الإضافة للمقارنة (${next.length}/${MAX_COMPARE_ITEMS}) — يمكنك فتح قائمة المقارنة الآن`
          : 'تمت إضافة المنتج للمقارنة — أضف منتجاً ثانياً للمقارنة جنباً إلى جنب',
        'success'
      );
      return next;
    });
  }

  function addToCompare(productId: number) {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev;
      if (prev.length >= MAX_COMPARE_ITEMS) {
        showToast(`الحد الأقصى للمقارنة هو ${MAX_COMPARE_ITEMS} منتجات`, 'warning');
        return prev;
      }
      return [...prev, productId];
    });
  }

  function removeFromCompare(productId: number) {
    setCompareIds((prev) => prev.filter((id) => id !== productId));
  }

  function clearCompare() {
    setCompareIds([]);
    showToast('تم مسح قائمة المقارنة', 'info');
  }

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const wishlistedProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return wishlist.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  }, [products, wishlist]);

  const comparedProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return compareIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  }, [products, compareIds]);

  const sectionHeading = useMemo(() => {
    if (mainSection === 'الكل') {
      return subCategory === 'الكل'
        ? 'تشكيلة الموسم الكاملة'
        : `قسم ${subCategory}${subType !== 'الكل' ? ` — ${subType}` : ''}`;
    }
    if (mainSection === 'ملابس') {
      return subCategory === 'الكل'
        ? 'قسم الملابس'
        : `ملابس ${subCategory}${subType !== 'الكل' ? ` — ${subType}` : ''}`;
    }
    if (mainSection === 'أحذية') return `قسم الأحذية${subType !== 'الكل' ? ` — ${subType}` : ''}`;
    if (mainSection === 'إكسسوارات') return `الإكسسوارات والحقائب${subType !== 'الكل' ? ` — ${subType}` : ''}`;
    if (mainSection === 'الأكثر مبيعاً') return 'الأكثر مبيعاً وطلباً';
    return 'عروض التخفيضات الحصرية';
  }, [mainSection, subCategory, subType]);

  const isHomePage = activeSectionDef.slug === 'home';
  const heroSlides = useMemo(() => ads.filter((a) => a.slot === 'hero_slider'), [ads]);
  const topSpotlightAd = useMemo(
    () => ads.find((a) => a.slot === 'home_top_spotlight') ?? null,
    [ads]
  );
  const midDuoAds = useMemo(
    () => ads.filter((a) => a.slot === 'home_mid_duo').slice(0, 2),
    [ads]
  );
  const bottomBannerAd = useMemo(
    () => ads.find((a) => a.slot === 'home_bottom_banner') ?? null,
    [ads]
  );
  const showMidDuoInline =
    isHomePage && midDuoAds.length > 0 && !search.trim() && sizeFilter === 'الكل' && filteredProducts.length > 0;

  function renderProductCard(p: Product) {
    const outOfStock = p.stock <= 0;
    const priceRange = getProductPriceRange(p);
    const hasOffer = priceRange.maxDiscount > 0;
    const isBest = isProductBestSeller(p);
    const isFav = wishlist.includes(p.id);
    const isCompared = compareIds.includes(p.id);
    const hasMultiVariants = Boolean(p.variants && p.variants.length > 1);
    const variantSizes = p.variants?.length
      ? Array.from(new Set(p.variants.map((v) => v.size)))
      : [];
    const variantColors = p.variants?.length
      ? Array.from(
          new Map(p.variants.map((v) => [v.color, v.colorHex || '#64748B'])).entries()
        )
      : [];
    const sizeSummary =
      variantSizes.length > 1
        ? `${variantSizes[0]} - ${variantSizes[variantSizes.length - 1]}`
        : variantSizes[0] || p.size;

    return (
      <article
        key={p.id}
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md group"
      >
        <div>
          <div className="h-60 relative overflow-hidden border-b border-slate-100">
            <Link
              to={`/product/${encodeURIComponent(p.code)}`}
              onClick={(e) => {
                e.preventDefault();
                openProductQuickView(p);
              }}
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
            </Link>

            {/* Action icon overlay */}
            <div className="absolute top-3 left-3 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => toggleWishlist(p.id)}
                aria-label={isFav ? 'إزالة من قائمة الرغبات' : 'حفظ في قائمة الرغبات'}
                title={isFav ? 'إزالة من قائمة الرغبات' : 'حفظ في قائمة الرغبات'}
                className={`w-8 h-8 rounded-full bg-white/95 border border-slate-200/80 flex items-center justify-center transition-colors ${
                  isFav ? 'text-rose-600' : 'text-slate-500 hover:text-rose-600'
                }`}
              >
                <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => openProductQuickView(p)}
                aria-label="معاينة سريعة"
                title="معاينة سريعة"
                className="w-8 h-8 rounded-full bg-white/95 border border-slate-200/80 flex items-center justify-center text-slate-600 hover:text-brand-600 transition-colors"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => toggleCompare(p.id)}
                aria-label={isCompared ? 'إزالة من المقارنة' : 'إضافة للمقارنة'}
                title={isCompared ? 'إزالة من المقارنة' : 'إضافة للمقارنة'}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                  isCompared
                    ? 'bg-brand-600 border-brand-600 text-white'
                    : 'bg-white/95 border-slate-200/80 text-slate-600 hover:text-brand-600'
                }`}
              >
                <Scale className="w-4 h-4" />
              </button>
            </div>

            {outOfStock && (
              <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center text-white text-sm font-bold">
                نفدت الكمية
              </div>
            )}
          </div>

          <div className="p-4 space-y-1.5">
            {/* Clean unboxed metadata with middot separators */}
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="truncate">
                {p.category}
                {p.subType ? ` · ${p.subType}` : ''}
              </span>
              {hasOffer ? (
                <span className="font-bold text-rose-600 whitespace-nowrap">
                  {hasMultiVariants ? `حتى -${priceRange.maxDiscount}%` : `-${priceRange.maxDiscount}%`}
                </span>
              ) : isBest ? (
                <span className="font-bold text-amber-700 whitespace-nowrap">الأكثر مبيعاً</span>
              ) : p.badge === 'جديد' ? (
                <span className="font-bold text-emerald-700 whitespace-nowrap">جديد</span>
              ) : null}
            </div>

            <h3 className="font-bold text-slate-900 text-base leading-snug line-clamp-1">
              <Link
                to={`/product/${encodeURIComponent(p.code)}`}
                onClick={(e) => {
                  e.preventDefault();
                  openProductQuickView(p);
                }}
                className="hover:text-brand-700 transition-colors text-right"
              >
                {p.name}
              </Link>
            </h3>

            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate font-mono text-[11px]">
                  {variantSizes.length > 1 ? `مقاسات ${sizeSummary}` : `المقاس ${sizeSummary}`}
                </span>
                {variantColors.length > 0 ? (
                  <span className="inline-flex items-center gap-1 shrink-0" title={variantColors.map(([c]) => c).join('، ')}>
                    <span>·</span>
                    {variantColors.slice(0, 4).map(([colName, hex]) => (
                      <span
                        key={colName}
                        className="w-2.5 h-2.5 rounded-full border border-slate-300"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    {variantColors.length > 4 && (
                      <span className="text-[10px] font-mono text-slate-400">+{variantColors.length - 4}</span>
                    )}
                  </span>
                ) : (
                  <span className="truncate">· {p.color}</span>
                )}
              </div>
              {(p.ratingCount || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => openProductQuickView(p, true)}
                  title="عرض تقييمات وآراء المشترين"
                  className="inline-flex items-center gap-1 font-mono font-bold text-amber-700 hover:text-brand-700 shrink-0 tabular-nums transition-colors"
                >
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                  <span>{(p.avgRating || 0).toFixed(1)}</span>
                  <span className="text-slate-400 font-normal">({p.ratingCount})</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-3">
          <div className="tabular-nums">
            <span className="text-base font-extrabold font-mono text-slate-900 block leading-none">
              {priceRange.hasRange && <span className="text-[11px] font-sans font-semibold text-slate-500 ml-1">من</span>}
              {priceRange.minPrice.toFixed(2)} {settings.currency}
            </span>
            {!hasMultiVariants && hasOffer && (
              <span className="text-xs font-mono text-slate-400 line-through">
                {p.price.toFixed(2)} {settings.currency}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => addToCart(p)}
            className="px-3.5 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 disabled:bg-slate-100 disabled:text-slate-400 text-white text-xs font-bold transition-colors whitespace-nowrap"
          >
            {hasMultiVariants ? 'اختر المقاس' : 'أضف للسلة'}
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-slate-900">
      {/* Clean Single-Row Boutique Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Brand logo + wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-brand-700 transition-colors"
          >
            <BrandLogo size="md" alt={`شعار ${settings.storeName}`} />
            <span>{settings.storeName}</span>
          </Link>

          {/* Zone 2: Clean single-line text navigation (Desktop) */}
          <nav
            aria-label="التنقل الرئيسي للأقسام"
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-semibold text-slate-600"
          >
            {(
              [
                { id: 'الكل', label: 'الرئيسية', to: '/' },
                { id: 'ملابس', label: 'الملابس', to: '/section/clothing' },
                { id: 'أحذية', label: 'الأحذية', to: '/section/shoes' },
                { id: 'إكسسوارات', label: 'الإكسسوارات', to: '/section/accessories' },
                { id: 'تخفيضات', label: 'التخفيضات', to: '/section/offers' },
              ] as { id: MainSection; label: string; to: string }[]
            ).map((item) => {
              const active = mainSection === item.id;
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  className={`h-16 inline-flex items-center whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'text-slate-900 border-brand-600 font-bold'
                      : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Uncluttered User Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              to="/track-order"
              title="تتبع طلبك"
              aria-label="تتبع طلبك"
              className="p-2 sm:px-2.5 sm:py-2 rounded-xl text-slate-600 hover:text-brand-700 hover:bg-slate-100/80 text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <PackageSearch className="w-4 h-4 text-brand-600" />
              <span className="hidden xl:inline">تتبع طلبك</span>
            </Link>

            <button
              type="button"
              onClick={() => setWishlistOpen(true)}
              title="قائمة الرغبات"
              aria-label={`قائمة الرغبات (${wishlist.length})`}
              className="relative p-2 rounded-xl text-slate-600 hover:text-rose-600 hover:bg-rose-50/70 transition-colors flex items-center justify-center shrink-0"
            >
              <Heart className={`w-4 h-4 sm:w-5 sm:h-5 ${wishlist.length > 0 ? 'text-rose-600 fill-rose-600' : ''}`} />
              {wishlist.length > 0 && (
                <span className="absolute -top-0.5 -left-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-extrabold flex items-center justify-center tabular-nums">
                  {wishlist.length}
                </span>
              )}
            </button>

            <Link
              to="/account"
              className="px-2.5 py-2 rounded-xl text-slate-700 hover:text-brand-700 hover:bg-slate-100/80 text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <User className="w-4 h-4 text-brand-600" />
              <span className="hidden sm:inline">{customer ? customer.name.split(' ')[0] : 'حسابي'}</span>
            </Link>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              title="سلة التسوق"
              aria-label={`سلة التسوق (${cartCount})`}
              className="relative p-2 rounded-xl text-slate-600 hover:text-brand-700 hover:bg-slate-100/80 transition-colors flex items-center justify-center shrink-0"
            >
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-brand-600" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -left-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-brand-600 text-white text-[10px] font-mono font-extrabold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Compact Mobile-Only Section Links */}
        <nav
          aria-label="أقسام المتجر للجوال"
          className="md:hidden border-t border-slate-100 px-4 h-10 flex items-center gap-5 text-xs font-semibold text-slate-600 overflow-x-auto no-scrollbar"
        >
          {(
            [
              { id: 'الكل', label: 'الرئيسية', to: '/' },
              { id: 'ملابس', label: 'الملابس', to: '/section/clothing' },
              { id: 'أحذية', label: 'الأحذية', to: '/section/shoes' },
              { id: 'إكسسوارات', label: 'الإكسسوارات', to: '/section/accessories' },
              { id: 'تخفيضات', label: 'التخفيضات', to: '/section/offers' },
            ] as { id: MainSection; label: string; to: string }[]
          ).map((item) => {
            const active = mainSection === item.id;
            return (
              <Link
                key={item.id}
                to={item.to}
                className={`h-10 inline-flex items-center whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active ? 'text-slate-900 border-brand-600 font-bold' : 'border-transparent'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Offline / Database Unreachable Alert Strip */}
      <OfflineBanner
        usingCachedData={usingCachedData}
        cachedAt={cachedAt}
        onRetry={loadStoreData}
      />

      {/* Section 1: Hero Advertising Slider (when active on Home) or Editorial Boutique Hero */}
      {isHomePage && heroSlides.length > 0 ? (
        <HeroAdSlider
          slides={heroSlides}
          products={products}
          settings={settings}
          onOpenProduct={(prod) => openProductQuickView(prod)}
        />
      ) : (
        <section className="bg-[#13111C] text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
              <p className="text-xs font-semibold tracking-wide text-brand-400">تشكيلة 2026 · بوتيك {settings.storeName}</p>
              <h1 className="text-3xl sm:text-5xl font-extrabold leading-[1.2] text-balance max-w-2xl">
                {activeSectionDef.slug === 'home'
                  ? 'أناقة يومية مصممة لكل أفراد العائلة'
                  : sectionHeading}
              </h1>
              <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-xl">
                {activeSectionDef.slug === 'home'
                  ? 'تصفح أحدث موديلات الملابس النسائية والرجالية والأطفال، إلى جانب الأحذية والإكسسوارات المختارة بعناية مع توصيل سريع ودفع عند الاستلام.'
                  : seoPages.find((p) => p.slug === activeSectionDef.slug)?.description ||
                    activeSectionDef.defaultDescription}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/section/women"
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-sm font-bold transition-colors flex items-center gap-2 whitespace-nowrap"
                >
                  <span>تصفح التشكيلة</span>
                  <ArrowLeft className="w-4 h-4" />
                </Link>
                <Link
                  to="/section/bestsellers"
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  الأكثر مبيعاً
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3 content-center">
              {[
                { title: 'ملابس نسائي', sub: 'فساتين · بنطلون · كنزات', to: '/section/women' },
                { title: 'ملابس رجالي', sub: 'قمصان · بليزر · جينز', to: '/section/men' },
                { title: 'ملابس أطفال', sub: 'أطقم · فساتين بناتي', to: '/section/kids' },
                { title: 'أحذية وإكسسوارات', sub: 'أحذية · حقائب · ساعات', to: '/section/shoes' },
              ].map((card) => (
                <Link
                  key={card.title}
                  to={card.to}
                  className="text-right p-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 transition-colors flex flex-col justify-between min-h-[104px]"
                >
                  <span className="text-sm font-bold text-white">{card.title}</span>
                  <span className="text-xs text-slate-300 mt-2">{card.sub}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Catalog Toolbar & Product Grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 w-full space-y-6">
        {/* Fixed Ad Zone 1: Top Spotlight Banner (auto-hidden when inactive/empty) */}
        {isHomePage && topSpotlightAd && (
          <HomeTopSpotlightAd
            ad={topSpotlightAd}
            products={products}
            settings={settings}
            onOpenProduct={(prod) => openProductQuickView(prod)}
          />
        )}

        {/* Crawl-friendly Breadcrumb Bar on Section Pages */}
        {activeSectionDef.slug !== 'home' && (
          <nav aria-label="مسار التنقل" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link to="/" className="hover:text-brand-700 font-semibold transition-colors">
              الرئيسية
            </Link>
            <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-bold text-slate-800">{activeSectionDef.label}</span>
          </nav>
        )}

        {/* Filter, Sort & Upgraded Quick Search Toolbar */}
        <div
          ref={catalogSectionRef}
          className="scroll-mt-24 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Segmented Category Filter (crawlable links) */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
              {(
                [
                  { cat: 'الكل', to: '/' },
                  { cat: 'نسائي', to: '/section/women' },
                  { cat: 'رجالي', to: '/section/men' },
                  { cat: 'أطفال', to: '/section/kids' },
                  { cat: 'أحذية', to: '/section/shoes' },
                  { cat: 'إكسسوارات', to: '/section/accessories' },
                ] as const
              ).map(({ cat, to }) => {
                const active =
                  (mainSection === 'الكل' && subCategory === cat) ||
                  (mainSection === 'ملابس' && subCategory === cat) ||
                  (mainSection === cat && subCategory === 'الكل');
                return (
                  <Link
                    key={cat}
                    to={to}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </Link>
                );
              })}
            </div>

            {/* Utility Controls: Size, Sort & Size Guide */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                aria-label="تصفية حسب المقاس"
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand-500"
              >
                <option value="الكل">كل المقاسات</option>
                {availableFilterSizes.map((sz) => (
                  <option key={sz} value={sz}>
                    مقاس {sz}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="ترتيب المنتجات"
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand-500"
              >
                <option value="default">الترتيب الافتراضي</option>
                <option value="bestseller">الأكثر مبيعاً</option>
                <option value="rating">الأعلى تقييماً</option>
                <option value="price-asc">الأقل سعراً</option>
                <option value="price-desc">الأعلى سعراً</option>
                <option value="discount">الأكثر خصماً</option>
              </select>

              <button
                type="button"
                onClick={() => openContextSizeGuide()}
                className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Ruler className="w-3.5 h-3.5 text-brand-600" />
                <span>المقاسات</span>
              </button>

              <button
                type="button"
                onClick={() => setCompareOpen(true)}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  comparedProducts.length > 0
                    ? 'border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Scale className="w-3.5 h-3.5 text-brand-600" />
                <span>مقارنة</span>
                {comparedProducts.length > 0 && (
                  <span className="font-mono font-extrabold tabular-nums">
                    ({comparedProducts.length})
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Upgraded Quick Search Bar directly underneath Filter & Sort controls */}
          <div className="pt-3.5 border-t border-slate-100">
            <StoreQuickSearch
              products={products}
              settings={settings}
              value={search}
              onChange={setSearch}
              onSelectProduct={(prod) => openProductQuickView(prod)}
              onSelectCategory={handleQuickSelectCategory}
              onSubmitSearch={handleQuickSubmitSearch}
              className="w-full"
              dropdownAlign="stretch"
              showQuickHints
            />
          </div>

          {availableTypes.length > 0 && (
            <div className="pt-3 border-t border-slate-100 flex items-center gap-2 overflow-x-auto">
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">التصنيف الفرعي:</span>
              {availableTypes.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSubType(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    subType === t
                      ? 'bg-[#13111C] text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Section Heading & Count */}
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xl font-extrabold text-slate-900">{sectionHeading}</h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">{filteredProducts.length} منتج</span>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-2xl overflow-hidden animate-pulse">
                <div className="h-60 bg-slate-100" />
                <div className="p-4 space-y-3">
                  <div className="h-3 bg-slate-100 rounded w-1/3" />
                  <div className="h-4 bg-slate-100 rounded w-3/4" />
                  <div className="h-8 bg-slate-100 rounded w-full mt-2" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl py-16 text-center space-y-3">
            <p className="text-sm font-bold text-slate-700">لا توجد منتجات مطابقة لخيارات البحث الحالية</p>
            <button
              type="button"
              onClick={() => {
                selectMainSection('الكل');
                setSearch('');
                setSizeFilter('الكل');
              }}
              className="px-4 py-2 rounded-lg bg-[#13111C] text-white text-xs font-bold"
            >
              إعادة عرض جميع المنتجات
            </button>
          </div>
        ) : showMidDuoInline ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {filteredProducts.slice(0, 4).map((p) => renderProductCard(p))}
            </div>

            {/* Fixed Ad Zone 2: Mid-Grid Showcase (1 wide or 2 side-by-side cards) */}
            <HomeMidDuoAds
              ads={midDuoAds}
              products={products}
              settings={settings}
              onOpenProduct={(prod) => openProductQuickView(prod)}
            />

            {filteredProducts.length > 4 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {filteredProducts.slice(4).map((p) => renderProductCard(p))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {filteredProducts.map((p) => renderProductCard(p))}
          </div>
        )}

        {/* Fixed Ad Zone 3: Closing Campaign Banner (auto-hidden when inactive/empty) */}
        {isHomePage && bottomBannerAd && (
          <HomeBottomBannerAd
            ad={bottomBannerAd}
            products={products}
            settings={settings}
            onOpenProduct={(prod) => openProductQuickView(prod)}
          />
        )}
      </main>

      {/* Section 3: Craftsmanship & Store Promises */}
      <section className="bg-white border-t border-slate-200 py-10 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="flex items-start gap-3.5">
            <RefreshCw className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm text-slate-900">استبدال واسترجاع مرن</h4>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                إمكانية استبدال المقاس أو الموديل خلال 7 أيام من تاريخ الاستلام بكل سهولة.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <Truck className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm text-slate-900">توصيل سريع وتتبع فوري</h4>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                الدفع عند الاستلام مع إمكانية متابعة حالة الشحنة عبر رقم الطلب.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <ShieldCheck className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm text-slate-900">خامات مختارة بعناية</h4>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                فحص جودة لكل قطعة قبل التغليف لضمان مطابقة المقاس واللون.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer with crawlable section links */}
      <footer className="bg-[#13111C] text-slate-400 py-7 px-4 border-t border-slate-800">
        <div className="max-w-7xl mx-auto space-y-5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs border-b border-slate-800/80 pb-4">
            <span className="font-bold text-slate-300">أقسام المتجر:</span>
            {SEO_SECTIONS.map((sec) => (
              <Link key={sec.slug} to={sec.path} className="hover:text-white transition-colors">
                {sec.label}
              </Link>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2">
              <BrandLogo size="xs" alt={`شعار ${settings.storeName}`} />
              <p>© {new Date().getFullYear()} بوتيك {settings.storeName} — جميع الحقوق محفوظة</p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <NetworkStatusIndicator surface="dark" onRefreshData={loadStoreData} />
              <Link to="/account" className="hover:text-white transition-colors">
                {customer ? 'حسابي ونقاط الولاء' : 'تسجيل دخول العملاء'}
              </Link>
              <Link to="/wishlist" className="hover:text-white transition-colors">
                قائمة الرغبات
              </Link>
              <Link to="/track-order" className="hover:text-white transition-colors">
                تتبع الطلب
              </Link>
              <button type="button" onClick={() => openContextSizeGuide()} className="hover:text-white transition-colors">
                دليل المقاسات
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Drawers & Modals */}
      <CartDrawer
        open={cartOpen}
        items={cart}
        settings={settings}
        customer={customer}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onClearCart={() => setCart([])}
        onOrderComplete={() => {
          loadStoreData();
          if (customer) void refreshCustomer();
        }}
      />
      <ProductQuickView
        product={quickViewProduct}
        settings={settings}
        isWishlisted={quickViewProduct ? wishlist.includes(quickViewProduct.id) : false}
        isCompared={quickViewProduct ? compareIds.includes(quickViewProduct.id) : false}
        defaultOpenReviews={new URLSearchParams(location.search).get('reviews') === '1'}
        onClose={closeProductQuickView}
        onAddToCart={addToCart}
        onToggleWishlist={toggleWishlist}
        onToggleCompare={toggleCompare}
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
      <WishlistModal
        open={wishlistOpen}
        products={wishlistedProducts}
        settings={settings}
        isLoggedIn={Boolean(customer)}
        onClose={() => setWishlistOpen(false)}
        onRemove={toggleWishlist}
        onClearAll={handleClearWishlist}
        onMoveToCart={addToCart}
        onOpenProduct={(prod) => openProductQuickView(prod)}
      />
      <CompareFloatingDock
        items={comparedProducts}
        open={compareOpen}
        onOpen={() => setCompareOpen(true)}
        onRemove={removeFromCompare}
        onClearAll={clearCompare}
      />
      <CompareDrawer
        open={compareOpen}
        items={comparedProducts}
        allProducts={products}
        wishlistIds={wishlist}
        settings={settings}
        onClose={() => setCompareOpen(false)}
        onAdd={addToCompare}
        onRemove={removeFromCompare}
        onClearAll={clearCompare}
        onAddToCart={addToCart}
        onToggleWishlist={toggleWishlist}
        onOpenProduct={(prod) => openProductQuickView(prod)}
      />
      <SizeGuideModal
        open={sizeGuideOpen}
        initialTab={sizeGuideTab}
        sizeGroups={sizeGroups}
        onClose={() => setSizeGuideOpen(false)}
      />
      <SupportChatWidget settings={settings} />
    </div>
  );
}
