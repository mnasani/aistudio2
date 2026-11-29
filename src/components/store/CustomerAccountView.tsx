import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Clock,
  Gift,
  Heart,
  LogOut,
  Mail,
  MapPin,
  Navigation,
  Package,
  Save,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { api } from '../../lib/api';
import { applySeoHead } from '../../lib/seoHead';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import {
  formatVisitDuration,
  getEffectivePrice,
  getLoyaltyTier,
  type AppSettings,
  type CatalogPreferenceOptions,
  type CustomerBrowsingSummary,
  type CustomerEmailCampaign,
  type CustomerLoyaltySummary,
  type CustomerPreferences,
  type CustomerRecommendationItem,
  type CustomerVisitRecord,
  type Invoice,
  type OnlineOrder,
  type Product,
} from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { ProductVisual } from '../common/ProductVisual';
import { CustomerRecommendationsPanel } from './CustomerRecommendationsPanel';
import { OrderTrackingPanel } from './OrderTrackingPanel';

type AccountSection = 'overview' | 'recommendations' | 'orders' | 'track' | 'wishlist' | 'loyalty' | 'shipping';

const DEFAULT_PREFERENCES: CustomerPreferences = {
  preferredCategories: [],
  preferredSizes: [],
  preferredColors: [],
  minPrice: 0,
  maxPrice: 0,
  preferDiscounts: false,
  updatedAt: null,
};

const DEFAULT_BROWSING_SUMMARY: CustomerBrowsingSummary = {
  totalViews: 0,
  recentViewed: [],
  recentSearches: [],
  topColors: [],
  topSizes: [],
  dismissedCount: 0,
};

const DEFAULT_CATALOG_OPTIONS: CatalogPreferenceOptions = {
  categories: ['نسائي', 'رجالي', 'أطفال', 'أحذية', 'إكسسوارات'],
  sizes: ['S', 'M', 'L', 'XL', 'XXL', '38', '39', '40', '41', '42'],
  colors: [],
};

const DEFAULT_SETTINGS: AppSettings = {
  storeName: 'مودانا',
  currency: '$',
  lowStockThreshold: 4,
  receiptFooter: '',
  deliveryFeeCity: 3,
  deliveryFeeSuburb: 5,
  deliveryFeeProvince: 8,
  freeDeliveryMinOrder: 120,
  loyaltyPointsPerCurrency: 1,
  loyaltyRedeemRate: 0.05,
};

const ORDER_STATUS_STYLES: Record<string, string> = {
  'قيد الانتظار': 'bg-amber-50 text-amber-800 border-amber-200',
  'جاري التوصيل': 'bg-sky-50 text-sky-800 border-sky-200',
  'تم التسليم': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'ملغي': 'bg-rose-50 text-rose-800 border-rose-200',
};

export function CustomerAccountView() {
  const { customer, wishlistIds, login, register, logout, updateProfile, toggleWishlist } = useCustomerAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { section: routeSection } = useParams<{ section?: string }>();
  const [searchParams] = useSearchParams();
  const trackOrderIdParam = searchParams.get('orderId') || '';

  const activeSection: AccountSection =
    routeSection === 'recommendations' ||
    routeSection === 'orders' ||
    routeSection === 'track' ||
    routeSection === 'wishlist' ||
    routeSection === 'loyalty' ||
    routeSection === 'shipping'
      ? routeSection
      : 'overview';

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authBusy, setAuthBusy] = useState(false);

  // Auth form fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regZone, setRegZone] = useState<'city' | 'suburb' | 'province'>('city');
  const [regAddress, setRegAddress] = useState('');
  const [regOptIn, setRegOptIn] = useState(true);

  // Authenticated portal data
  const [loadingData, setLoadingData] = useState(false);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);
  const [storeInvoices, setStoreInvoices] = useState<Invoice[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [loyalty, setLoyalty] = useState<CustomerLoyaltySummary | null>(null);
  const [recommendations, setRecommendations] = useState<CustomerRecommendationItem[]>([]);
  const [topCategories, setTopCategories] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<CustomerPreferences>(DEFAULT_PREFERENCES);
  const [browsingSummary, setBrowsingSummary] = useState<CustomerBrowsingSummary>(DEFAULT_BROWSING_SUMMARY);
  const [catalogOptions, setCatalogOptions] = useState<CatalogPreferenceOptions>(DEFAULT_CATALOG_OPTIONS);
  const [emails, setEmails] = useState<CustomerEmailCampaign[]>([]);
  const [visits, setVisits] = useState<CustomerVisitRecord[]>([]);

  // Shipping & profile form
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profCity, setProfCity] = useState('');
  const [profZone, setProfZone] = useState<'city' | 'suburb' | 'province'>('city');
  const [profAddress, setProfAddress] = useState('');
  const [profNotes, setProfNotes] = useState('');
  const [profOptIn, setProfOptIn] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    applySeoHead({
      title: `حساب العميل | ${settings.storeName}`,
      description: `بوابة العميل لمتابعة المشتريات والمفضلة ونقاط الولاء وبيانات الشحن في ${settings.storeName}.`,
      robots: 'noindex, nofollow',
    });
  }, [settings.storeName]);

  useEffect(() => {
    api
      .getStoreSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!customer) return;
    setProfName(customer.name);
    setProfPhone(customer.phone);
    setProfCity(customer.city);
    setProfZone(customer.deliveryZone);
    setProfAddress(customer.address);
    setProfNotes(customer.shippingNotes);
    setProfOptIn(customer.emailOptIn);
  }, [customer]);

  const loadAccountData = useCallback(async () => {
    if (!customer) return;
    setLoadingData(true);
    try {
      const [ordRes, wishRes, loyRes, recRes, visRes] = await Promise.all([
        api.customerGetOrders(),
        api.customerGetWishlist(),
        api.customerGetLoyalty(),
        api.customerGetRecommendations({ limit: 12 }),
        api.customerGetVisits(),
      ]);
      setOnlineOrders(ordRes.onlineOrders);
      setStoreInvoices(ordRes.storeInvoices);
      setWishlistProducts(wishRes.products);
      setLoyalty(loyRes);
      setRecommendations(recRes.recommendations);
      setTopCategories(recRes.topCategories);
      setPreferences(recRes.preferences);
      setBrowsingSummary(recRes.browsingSummary);
      setCatalogOptions(recRes.catalogOptions);
      setEmails(recRes.emails);
      setVisits(visRes.visits);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل بيانات الحساب', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [customer?.id, showToast]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const loggedIn = await login(loginEmail, loginPassword);
      showToast(`أهلاً بعودتك، ${loggedIn.name}!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تسجيل الدخول', 'error');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const created = await register({
        name: regName,
        email: regEmail,
        phone: regPhone,
        password: regPassword,
        city: regCity,
        deliveryZone: regZone,
        address: regAddress,
        emailOptIn: regOptIn,
      });
      showToast(`مرحباً ${created.name}! تم إنشاء حسابك وإضافة 25 نقطة ولاء ترحيبية.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنشاء الحساب', 'error');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        name: profName,
        phone: profPhone,
        city: profCity,
        deliveryZone: profZone,
        address: profAddress,
        shippingNotes: profNotes,
        emailOptIn: profOptIn,
      });
      showToast('تم حفظ بيانات الشحن وتفضيلات البريد بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث البيانات', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleRemoveFromWishlist(productId: number) {
    await toggleWishlist(productId);
    setWishlistProducts((prev) => prev.filter((p) => p.id !== productId));
    showToast('تمت الإزالة من المفضلة', 'info');
  }

  async function handleToggleWishlistFromRec(productId: number) {
    const added = await toggleWishlist(productId);
    try {
      const [wishRes, recRes] = await Promise.all([
        api.customerGetWishlist(),
        api.customerGetRecommendations({ limit: 12 }),
      ]);
      setWishlistProducts(wishRes.products);
      setRecommendations(recRes.recommendations);
      setTopCategories(recRes.topCategories);
      setBrowsingSummary(recRes.browsingSummary);
    } catch {
      // ignore secondary sync error
    }
    showToast(added ? 'تمت الإضافة إلى المفضلة وتحديث المقترحات' : 'تمت الإزالة من المفضلة', 'info');
  }

  async function handleSavePreferences(nextPrefs: Omit<CustomerPreferences, 'updatedAt'>) {
    try {
      const res = await api.customerUpdatePreferences(nextPrefs);
      setPreferences(res.preferences);
      setRecommendations(res.recommendations);
      setTopCategories(res.topCategories);
      setBrowsingSummary(res.browsingSummary);
      showToast('تم حفظ تفضيلاتك وإعادة حساب المقترحات المخصصة لك', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ التفضيلات', 'error');
    }
  }

  async function handleRecommendationFeedback(productId: number, feedback: 'like' | 'dismiss' | 'clear') {
    try {
      const res = await api.customerRecommendationFeedback(productId, feedback);
      setRecommendations(res.recommendations);
      setTopCategories(res.topCategories);
      setBrowsingSummary(res.browsingSummary);
      if (feedback === 'dismiss') {
        showToast('تم إخفاء المنتج واستبداله باقتراح أكثر ملاءمة', 'info');
      } else if (feedback === 'like') {
        showToast('تم تسجيل إعجابك لتعزيز المقترحات المشابهة', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث التقييم', 'error');
    }
  }

  async function handleClearBrowsingHistory(payload: {
    clearViews?: boolean;
    clearSearches?: boolean;
    resetDismissed?: boolean;
  }) {
    try {
      const res = await api.customerClearBrowsingHistory(payload);
      setRecommendations(res.recommendations);
      setTopCategories(res.topCategories);
      setBrowsingSummary(res.browsingSummary);
      if (payload.resetDismissed) {
        showToast('تمت إعادة إظهار المنتجات المخفية وتحديث المقترحات', 'success');
      } else if (payload.clearViews) {
        showToast('تم مسح سجل المشاهدات وتحديث المقترحات', 'info');
      } else if (payload.clearSearches) {
        showToast('تم مسح سجل البحث وتحديث المقترحات', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث السجل', 'error');
    }
  }

  async function handleLogout() {
    await logout();
    showToast('تم تسجيل الخروج بنجاح', 'info');
    navigate('/');
  }

  // -------------------------------------------------------------------------
  // GUEST AUTH SCREEN (Login / Register)
  // -------------------------------------------------------------------------
  if (!customer) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5 text-xl font-extrabold text-slate-900">
              <BrandLogo size="md" alt={`شعار ${settings.storeName}`} />
              <span>{settings.storeName}</span>
            </Link>
            <Link
              to="/"
              className="text-xs font-bold text-slate-600 hover:text-brand-700 flex items-center gap-1.5"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة إلى المتجر</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Auth Form Card */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="grid grid-cols-2 bg-slate-50 border-b border-slate-200 p-1.5 gap-1.5">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`py-2.5 rounded-xl text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
                  authTab === 'login' ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>تسجيل الدخول</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`py-2.5 rounded-xl text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
                  authTab === 'register' ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>إنشاء حساب جديد</span>
              </button>
            </div>

            {authTab === 'login' ? (
              <form onSubmit={handleLogin} className="p-6 space-y-4">
                <div>
                  <h1 className="text-lg font-extrabold text-slate-900">مرحباً بعودتك إلى {settings.storeName}</h1>
                  <p className="text-xs text-slate-500 mt-1">
                    سجّل الدخول لمتابعة مشترياتك، نقاط الولاء، قائمتك المفضلة، والعروض المخصصة لك.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">البريد الإلكتروني</label>
                  <input
                    type="email"
                    dir="ltr"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">كلمة المرور</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold text-sm transition-colors"
                >
                  {authBusy ? 'جاري تسجيل الدخول...' : 'دخول إلى حسابي'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="p-6 space-y-4">
                <div>
                  <h1 className="text-lg font-extrabold text-slate-900">انضم إلى نادي عملاء {settings.storeName}</h1>
                  <p className="text-xs text-slate-500 mt-1">
                    احصل فوراً على 25 نقطة ولاء ترحيبية ومقترحات مخصصة على بريدك الإلكتروني.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">الاسم الكامل</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="سارة الأحمد"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">رقم الهاتف</label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="09xxxxxxxx"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">البريد الإلكتروني</label>
                    <input
                      type="email"
                      dir="ltr"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">كلمة المرور (6 أحرف فأكثر)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">المدينة (اختياري)</label>
                    <input
                      type="text"
                      value={regCity}
                      onChange={(e) => setRegCity(e.target.value)}
                      placeholder="دمشق / الرياض / عمّان..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">منطقة التوصيل الافتراضية</label>
                    <select
                      value={regZone}
                      onChange={(e) => setRegZone(e.target.value as 'city' | 'suburb' | 'province')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    >
                      <option value="city">وسط المدينة</option>
                      <option value="suburb">الضواحي والأطراف</option>
                      <option value="province">محافظات أخرى</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">عنوان الشحن التفصيلي (اختياري)</label>
                  <input
                    type="text"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="الحي، الشارع، رقم البناء..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regOptIn}
                    onChange={(e) => setRegOptIn(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-brand-600"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    أرغب باستقبال إيميلات تحتوي على منتجات مقترحة تناسب ذوقي وعروض خاصة بنقاط الولاء.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold text-sm transition-colors"
                >
                  {authBusy ? 'جاري إنشاء الحساب...' : 'إنشاء حسابي والحصول على 25 نقطة'}
                </button>
              </form>
            )}
          </div>

          {/* Right Benefits Column */}
          <div className="lg:col-span-5 bg-[#13111C] text-white rounded-2xl p-6 space-y-5 border border-slate-800">
            <div>
              <p className="text-xs font-bold text-brand-400">مزايا حساب العميل</p>
              <h2 className="text-xl font-extrabold mt-1">تجربة تسوق مخصصة بالكامل لك</h2>
            </div>
            <ul className="space-y-3.5 text-xs text-slate-300">
              <li className="flex items-start gap-2.5">
                <Gift className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white block">نقاط الولاء والمستويات</strong>
                  اكسب نقاطاً مع كل طلب إلكتروني أو فاتورة محل وتابع رصيدك ومستواك لحظياً.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white block">مقترحات ذكية على بريدك الإلكتروني</strong>
                  نرشّح لك قطعاً تناسب مقاساتك وأقسامك المفضلة وتصل إلى بريدك وحسابك مباشرة.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white block">شحن أسرع وسجل مشتريات كامل</strong>
                  احفظ عنوانك ومنطقة التوصيل لتعبئة سلة التسوق تلقائياً ومتابعة جميع طلباتك.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Heart className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white block">مزامنة المفضلة وسجل الزيارات</strong>
                  تُحفظ قائمتك المفضلة ومدة تصفحك في حسابك لتعود إليها في أي وقت.
                </span>
              </li>
            </ul>
          </div>
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // AUTHENTICATED CUSTOMER ACCOUNT DASHBOARD
  // -------------------------------------------------------------------------
  const tier = getLoyaltyTier(customer.lifetimePoints);
  const nextTierPoints = customer.lifetimePoints < 150 ? 150 : customer.lifetimePoints < 500 ? 500 : 500;
  const tierProgress = Math.min(100, Math.round((customer.lifetimePoints / nextTierPoints) * 100));
  const totalOrdersAll = onlineOrders.length + storeInvoices.length;

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2 text-xl font-extrabold text-slate-900 shrink-0">
              <BrandLogo size="md" alt={`شعار ${settings.storeName}`} />
              <span>{settings.storeName}</span>
            </Link>
            <span className="text-slate-300 hidden sm:inline">/</span>
            <span className="text-xs font-bold text-slate-600 hidden sm:inline truncate">بوابة العميل</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/"
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-brand-600" />
              <span>متابعة التسوق</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 space-y-6">
        {/* Welcome Hero Strip */}
        <section className="bg-[#13111C] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-brand-400">
              عضو {tier.label} · {customer.email}
            </p>
            <h1 className="text-2xl font-extrabold">مرحباً بك، {customer.name}</h1>
            <p className="text-xs text-slate-300">
              مدة زيارتك للمتجر:{' '}
              <strong className="text-white">{formatVisitDuration(customer.totalVisitSeconds)}</strong> ({customer.visitCount}{' '}
              {customer.visitCount === 1 ? 'زيارة' : 'زيارات'}) · رصيدك الحالي:{' '}
              <strong className="text-amber-300 font-mono">{customer.loyaltyPoints} نقطة</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'overview', label: 'نظرة عامة', icon: Sparkles },
                { id: 'recommendations', label: 'تفضيلاتي والمقترحات', icon: SlidersHorizontal },
                { id: 'orders', label: `المشتريات (${totalOrdersAll})`, icon: Package },
                { id: 'track', label: 'تتبع الطلبات', icon: Navigation },
                { id: 'wishlist', label: `قائمة الرغبات (${wishlistProducts.length})`, icon: Heart },
                { id: 'loyalty', label: 'نقاط الولاء', icon: Gift },
                { id: 'shipping', label: 'الشحن والزيارات', icon: MapPin },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(tab.id === 'overview' ? '/account' : `/account/${tab.id}`)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-brand-600 text-white'
                      : 'bg-white/10 hover:bg-white/15 text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-semibold">نقاط الولاء المتاحة</p>
              <p className="text-2xl font-extrabold font-mono text-amber-700 mt-1">{customer.loyaltyPoints}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                تعادل {(customer.loyaltyPoints * settings.loyaltyRedeemRate).toFixed(2)} {settings.currency}
              </p>
            </div>
            <Award className="w-6 h-6 text-amber-600 shrink-0" />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-semibold">مدة تصفح المتجر</p>
              <p className="text-lg font-extrabold text-slate-900 mt-1">
                {formatVisitDuration(customer.totalVisitSeconds)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">{customer.visitCount} زيارة مسجلة</p>
            </div>
            <Clock className="w-6 h-6 text-brand-600 shrink-0" />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-semibold">إجمالي المشتريات</p>
              <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{totalOrdersAll}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                بقيمة {customer.totalSpent.toFixed(2)} {settings.currency}
              </p>
            </div>
            <Package className="w-6 h-6 text-emerald-600 shrink-0" />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-semibold">قطع المفضلة</p>
              <p className="text-2xl font-extrabold font-mono text-rose-600 mt-1">{wishlistProducts.length}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {customer.emailOptIn ? 'مشترك بنشرة الإيميل' : 'النشرة البريدية متوقفة'}
              </p>
            </div>
            <Heart className="w-6 h-6 text-rose-600 shrink-0" />
          </div>
        </section>

        {loadingData ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            جاري تحديث بيانات حسابك...
          </div>
        ) : (
          <>
            {/* TAB 1: OVERVIEW + PERSONALIZED RECOMMENDATIONS + RECEIVED EMAILS */}
            {activeSection === 'overview' && (
              <div className="space-y-6">
                {/* Personalized Recommendations */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-brand-600" />
                        <span>منتجات مقترحة خصيصاً لذوقك</span>
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {topCategories.length > 0
                          ? `بناءً على تفضيلاتك المحفوظة وتاريخ تصفحك في: ${topCategories.join(' · ')}`
                          : 'اختيارات منسّقة من الأكثر مبيعاً والعروض الحصرية في المتجر'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => navigate('/account/recommendations')}
                        className="px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>تخصيص تفضيلاتي ({recommendations.length})</span>
                      </button>
                      <Link to="/" className="text-xs font-bold text-slate-600 hover:text-brand-700">
                        استعراض المتجر
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {recommendations.slice(0, 6).map(({ product: p, reason, matchPercent, avgRating, ratingCount }) => {
                      const effectivePrice = getEffectivePrice(p);
                      const rCount = ratingCount ?? p.ratingCount ?? 0;
                      const rAvg = avgRating ?? p.avgRating ?? 0;
                      return (
                        <div
                          key={p.id}
                          className="border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between bg-slate-50/40"
                        >
                          <Link to={`/product/${encodeURIComponent(p.code)}`} className="block h-44 bg-white border-b border-slate-100">
                            <ProductVisual
                              image={p.image}
                              name={p.name}
                              category={p.category}
                              subType={p.subType}
                              color={p.color}
                              code={p.code}
                            />
                          </Link>
                          <div className="p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-brand-700 truncate">{reason}</span>
                              {typeof matchPercent === 'number' && (
                                <span className="font-mono font-extrabold text-emerald-700 shrink-0 tabular-nums">
                                  {matchPercent}%
                                </span>
                              )}
                            </div>
                            <Link
                              to={`/product/${encodeURIComponent(p.code)}`}
                              className="text-sm font-bold text-slate-900 hover:text-brand-700 line-clamp-1 block"
                            >
                              {p.name}
                            </Link>
                            {rCount > 0 && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-700 tabular-nums">
                                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                                <span>{rAvg.toFixed(1)}</span>
                                <span className="text-slate-400 font-sans font-normal">({rCount} تقييم)</span>
                              </div>
                            )}
                            <div className="flex items-center justify-between pt-1">
                              <span className="font-mono font-extrabold text-sm text-slate-900">
                                {effectivePrice.toFixed(2)} {settings.currency}
                              </span>
                              <Link
                                to={`/product/${encodeURIComponent(p.code)}`}
                                className="px-3 py-1.5 rounded-lg bg-[#13111C] hover:bg-brand-600 text-white text-[11px] font-bold transition-colors"
                              >
                                عرض المنتج
                              </Link>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Received Personalized Email Digests */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Mail className="w-4 h-4 text-brand-600" />
                        <span>رسائل المقترحات والعروض على بريدك الإلكتروني</span>
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        البريد المسجل: <span dir="ltr" className="font-mono text-slate-700">{customer.email}</span> ·{' '}
                        {customer.emailOptIn ? 'الاشتراك مفعّل' : 'الاشتراك متوقف (يمكنك تفعيله من تبويب الشحن والزيارات)'}
                      </p>
                    </div>
                  </div>

                  {emails.length === 0 ? (
                    <div className="p-6 rounded-xl bg-slate-50 border border-slate-200/80 text-center text-xs text-slate-500">
                      ستظهر هنا جميع رسائل المقترحات المخصصة والعروض الحصرية المرسلة إلى بريدك الإلكتروني فور صدورها.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {emails.map((mail) => (
                        <div key={mail.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-extrabold text-slate-900">{mail.subject}</h3>
                            <span className="text-[11px] font-mono text-slate-500">{mail.createdAt}</span>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">{mail.messageIntro}</p>
                          {mail.products.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                              {mail.products.map((prod) => (
                                <Link
                                  key={`${mail.id}-${prod.id}`}
                                  to={`/product/${encodeURIComponent(prod.code)}`}
                                  className="p-2.5 rounded-lg bg-white border border-slate-200 hover:border-brand-500 transition-colors space-y-1"
                                >
                                  <p className="text-xs font-bold text-slate-900 line-clamp-1">{prod.name}</p>
                                  <p className="text-[11px] text-brand-700 line-clamp-1">{prod.reason}</p>
                                  <p className="text-xs font-mono font-extrabold text-slate-800">
                                    {Number(prod.price).toFixed(2)} {settings.currency}
                                  </p>
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 1B: DEDICATED RECOMMENDATION ENGINE, PREFERENCES & BROWSING HISTORY */}
            {activeSection === 'recommendations' && (
              <CustomerRecommendationsPanel
                recommendations={recommendations}
                topCategories={topCategories}
                preferences={preferences}
                browsingSummary={browsingSummary}
                catalogOptions={catalogOptions}
                settings={settings}
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlistFromRec}
                onSavePreferences={handleSavePreferences}
                onFeedback={handleRecommendationFeedback}
                onClearHistory={handleClearBrowsingHistory}
              />
            )}

            {/* TAB 2: ORDERS & PURCHASES */}
            {activeSection === 'orders' && (
              <div className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <h2 className="text-base font-extrabold text-slate-900">طلبات المتجر الإلكتروني ({onlineOrders.length})</h2>
                  {onlineOrders.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">لم تقم بأي طلبات إلكترونية بعد.</p>
                  ) : (
                    <div className="space-y-3">
                      {onlineOrders.map((ord) => (
                        <div key={ord.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono font-extrabold text-sm text-slate-900">{ord.id}</span>
                              <span
                                className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                                  ORDER_STATUS_STYLES[ord.status] || 'bg-slate-50 text-slate-700 border-slate-200'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </div>
                            <span className="text-xs text-slate-500">{ord.date}</span>
                          </div>
                          <div className="divide-y divide-slate-100 text-xs">
                            {ord.items.map((item, idx) => (
                              <div key={idx} className="py-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-slate-800 font-semibold">
                                  {item.name} ({item.size} · {item.color}) × {item.qty}
                                </span>
                                <div className="flex items-center gap-3">
                                  {ord.status !== 'ملغي' && (
                                    <Link
                                      to={`/product/${encodeURIComponent(item.code)}?reviews=1`}
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-800"
                                    >
                                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                                      <span>قيّم المنتج</span>
                                    </Link>
                                  )}
                                  <span className="font-mono font-bold text-slate-900">
                                    {(item.price * item.qty).toFixed(2)} {settings.currency}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="space-y-0.5 text-slate-500">
                              <p>
                                العنوان: <strong className="text-slate-700">{ord.address}</strong> · المندوب: {ord.driver}
                              </p>
                              {ord.currentLocation && (
                                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700">
                                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                                  <span>الموقع الحالي: {ord.currentLocation}</span>
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => navigate(`/account/track?orderId=${encodeURIComponent(ord.id)}`)}
                                className="px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white border border-brand-200 text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>تتبع الطلب</span>
                              </button>
                              <span className="font-mono font-extrabold text-brand-700 text-sm">
                                الإجمالي: {ord.total.toFixed(2)} {settings.currency}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {storeInvoices.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-base font-extrabold text-slate-900">فواتير الشراء من الفرع ({storeInvoices.length})</h2>
                    <div className="space-y-2.5">
                      {storeInvoices.map((inv) => (
                        <div key={inv.id} className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-mono font-extrabold text-slate-900">{inv.id}</p>
                            <p className="text-slate-500 mt-0.5">
                              {inv.date} · {inv.paymentMethod} · {inv.items.length} أصناف
                            </p>
                          </div>
                          <div className="text-left">
                            <p className="font-mono font-extrabold text-slate-900">
                              {inv.total.toFixed(2)} {settings.currency}
                            </p>
                            {(inv.loyaltyPointsEarned || 0) > 0 && (
                              <p className="text-[11px] font-bold text-emerald-700">
                                +{inv.loyaltyPointsEarned} نقطة ولاء
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2B: TRACK ORDER */}
            {activeSection === 'track' && (
              <OrderTrackingPanel
                settings={settings}
                customerOrders={onlineOrders}
                initialOrderId={trackOrderIdParam}
                compact
              />
            )}

            {/* TAB 3: SYNCED WISHLIST */}
            {activeSection === 'wishlist' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-slate-900">
                    قائمة الرغبات المحفوظة ({wishlistProducts.length})
                  </h2>
                  {wishlistProducts.length > 0 && (
                    <Link
                      to="/wishlist"
                      className="text-xs font-bold text-brand-700 hover:text-brand-800"
                    >
                      فتح الصفحة الكاملة
                    </Link>
                  )}
                </div>
                {wishlistProducts.length === 0 ? (
                  <div className="py-12 text-center space-y-3 text-slate-500">
                    <Heart className="w-8 h-8 mx-auto opacity-30" />
                    <p className="text-xs">قائمة الرغبات فارغة حالياً.</p>
                    <Link
                      to="/"
                      className="inline-block px-4 py-2 rounded-xl bg-[#13111C] text-white text-xs font-bold"
                    >
                      تصفح المنتجات
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {wishlistProducts.map((p) => (
                      <div key={p.id} className="border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                        <Link to={`/product/${encodeURIComponent(p.code)}`} className="block h-44 bg-slate-50 border-b border-slate-100">
                          <ProductVisual
                            image={p.image}
                            name={p.name}
                            category={p.category}
                            subType={p.subType}
                            color={p.color}
                            code={p.code}
                          />
                        </Link>
                        <div className="p-3.5 space-y-2">
                          <Link
                            to={`/product/${encodeURIComponent(p.code)}`}
                            className="text-sm font-bold text-slate-900 hover:text-brand-700 line-clamp-1 block"
                          >
                            {p.name}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {p.size} · {p.color}
                          </p>
                          <div className="flex items-center justify-between pt-1 gap-2">
                            <span className="font-mono font-extrabold text-sm text-brand-700">
                              {getEffectivePrice(p).toFixed(2)} {settings.currency}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleRemoveFromWishlist(p.id)}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                              aria-label="إزالة من المفضلة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: LOYALTY POINTS */}
            {activeSection === 'loyalty' && (
              <div className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">مستوى العضوية الحالي</p>
                      <h2 className={`text-2xl font-extrabold mt-0.5 ${tier.tone}`}>الفئة {tier.label}</h2>
                      <p className="text-xs text-slate-500 mt-1">
                        إجمالي النقاط المكتسبة تراكمياً: <strong className="font-mono">{customer.lifetimePoints}</strong> نقطة
                      </p>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 text-center">
                      <p className="text-[11px] font-bold text-amber-800">الرصيد المتاح للاستبدال</p>
                      <p className="text-2xl font-extrabold font-mono text-amber-700 mt-0.5">
                        {loyalty?.loyaltyPoints ?? customer.loyaltyPoints} نقطة
                      </p>
                      <p className="text-[11px] text-amber-800 font-semibold">
                        = {(loyalty?.monetaryValue ?? customer.loyaltyPoints * settings.loyaltyRedeemRate).toFixed(2)}{' '}
                        {settings.currency}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-slate-600 font-semibold">
                      <span>التقدم نحو المستوى التالي</span>
                      <span className="font-mono">{tierProgress}%</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-brand-600 rounded-full transition-all" style={{ width: `${tierProgress}%` }} />
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-900">سجل حركة نقاط الولاء</h3>
                  {!loyalty || loyalty.logs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">لا توجد حركات نقاط مسجلة بعد.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {loyalty.logs.map((log) => (
                        <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-bold text-slate-800">{log.reason}</p>
                            <p className="text-[11px] text-slate-400 font-mono mt-0.5">{log.createdAt}</p>
                          </div>
                          <span
                            className={`font-mono font-extrabold text-sm ${
                              log.delta > 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {log.delta > 0 ? `+${log.delta}` : log.delta} نقطة
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: SHIPPING PROFILE & VISIT DURATION LOG */}
            {activeSection === 'shipping' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form
                  onSubmit={handleSaveProfile}
                  className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <h2 className="text-base font-extrabold text-slate-900">معلومات الشحن وتفضيلات البريد</h2>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingProfile ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">الاسم الكامل</label>
                      <input
                        type="text"
                        required
                        value={profName}
                        onChange={(e) => setProfName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">رقم الهاتف</label>
                      <input
                        type="tel"
                        required
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">المدينة</label>
                      <input
                        type="text"
                        value={profCity}
                        onChange={(e) => setProfCity(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">منطقة التوصيل</label>
                      <select
                        value={profZone}
                        onChange={(e) => setProfZone(e.target.value as 'city' | 'suburb' | 'province')}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                      >
                        <option value="city">وسط المدينة</option>
                        <option value="suburb">الضواحي والأطراف</option>
                        <option value="province">محافظات أخرى</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">العنوان التفصيلي</label>
                    <input
                      type="text"
                      value={profAddress}
                      onChange={(e) => setProfAddress(e.target.value)}
                      placeholder="الحي، الشارع، رقم البناء..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">ملاحظات الشحن للمندوب</label>
                    <input
                      type="text"
                      value={profNotes}
                      onChange={(e) => setProfNotes(e.target.value)}
                      placeholder="أفضل وقت للتوصيل أو علامة مميزة..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profOptIn}
                      onChange={(e) => setProfOptIn(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-brand-600"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      <strong>الاشتراك في إيميلات المنتجات المقترحة</strong> — أرغب بتلقي ترشيحات منتجات تناسب اهتماماتي وعروض نقاط الولاء على بريدي ({customer.email}).
                    </span>
                  </label>
                </form>

                {/* Visit Duration Log */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-brand-600" />
                      <span>سجل زياراتك للمتجر</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      إجمالي الوقت: <strong className="text-slate-800">{formatVisitDuration(customer.totalVisitSeconds)}</strong> ·{' '}
                      {customer.visitCount} زيارة
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {visits.length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">يتم تسجيل مدة زيارتك الحالية تلقائياً.</p>
                    ) : (
                      visits.map((v) => (
                        <div key={v.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800">
                              المدة: {formatVisitDuration(v.durationSeconds)} · {v.pagesViewed} صفحات
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono truncate">{v.startedAt}</p>
                          </div>
                          <span dir="ltr" className="text-[11px] font-mono text-slate-500 shrink-0">
                            {v.lastPath}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
