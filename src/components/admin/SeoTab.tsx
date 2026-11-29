import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_SEO_GLOBAL,
  formatSeoTitle,
  type SeoGlobalConfig,
  type SeoPageConfig,
  type SeoRobotsDirective,
} from '../../../shared/seo';

type SeoViewMode = 'sections' | 'global' | 'files';

function getCharHealth(len: number, min: number, max: number): { label: string; color: string } {
  if (len === 0) return { label: 'فارغ', color: 'text-rose-600' };
  if (len < min) return { label: `قصير (${len})`, color: 'text-amber-600' };
  if (len > max) return { label: `طويل (${len})`, color: 'text-rose-600' };
  return { label: `مثالي (${len})`, color: 'text-emerald-700' };
}

export function SeoTab() {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<SeoViewMode>('sections');
  const [loading, setLoading] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [savingPage, setSavingPage] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [globalForm, setGlobalForm] = useState<SeoGlobalConfig>(DEFAULT_SEO_GLOBAL);
  const [pages, setPages] = useState<SeoPageConfig[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('home');

  const [pageForm, setPageForm] = useState<{
    title: string;
    description: string;
    keywords: string;
    ogImage: string;
    robots: SeoRobotsDirective;
    canonicalUrl: string;
  }>({
    title: '',
    description: '',
    keywords: '',
    ogImage: '',
    robots: 'index, follow',
    canonicalUrl: '',
  });

  const [robotsPreview, setRobotsPreview] = useState<string>('');
  const [sitemapPreview, setSitemapPreview] = useState<string>('');
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const pageImgInputRef = useRef<HTMLInputElement | null>(null);
  const globalImgInputRef = useRef<HTMLInputElement | null>(null);

  const loadSeoData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminSeo();
      setGlobalForm(data.global);
      setPages(data.pages);
      const current = data.pages.find((p) => p.slug === selectedSlug) || data.pages[0];
      if (current) {
        setSelectedSlug(current.slug);
        setPageForm({
          title: current.title,
          description: current.description,
          keywords: current.keywords,
          ogImage: current.ogImage,
          robots: current.robots,
          canonicalUrl: current.canonicalUrl,
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل إعدادات SEO', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedSlug, showToast]);

  const loadCrawlerFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const [robotsRes, sitemapRes] = await Promise.all([
        fetch('/robots.txt', { cache: 'no-store' }),
        fetch('/sitemap.xml', { cache: 'no-store' }),
      ]);
      const [robotsText, sitemapText] = await Promise.all([robotsRes.text(), sitemapRes.text()]);
      setRobotsPreview(robotsText);
      setSitemapPreview(sitemapText);
    } catch {
      showToast('تعذر جلب معاينة robots.txt و sitemap.xml', 'error');
    } finally {
      setLoadingFiles(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadSeoData();
  }, [loadSeoData]);

  useEffect(() => {
    if (viewMode === 'files') {
      void loadCrawlerFiles();
    }
  }, [viewMode, loadCrawlerFiles]);

  const selectedPage = useMemo(
    () => pages.find((p) => p.slug === selectedSlug) || null,
    [pages, selectedSlug]
  );

  function handleSelectPage(page: SeoPageConfig) {
    setSelectedSlug(page.slug);
    setPageForm({
      title: page.title,
      description: page.description,
      keywords: page.keywords,
      ogImage: page.ogImage,
      robots: page.robots,
      canonicalUrl: page.canonicalUrl,
    });
  }

  async function handleSavePage(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPage) return;
    setSavingPage(true);
    try {
      const res = await api.updateSeoPage(selectedPage.slug, pageForm);
      setPages(res.pages);
      showToast(`تم حفظ إعدادات SEO لقسم "${selectedPage.label}" بنجاح`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'فشل حفظ إعدادات القسم', 'error');
    } finally {
      setSavingPage(false);
    }
  }

  async function handleSaveGlobal(e: React.FormEvent) {
    e.preventDefault();
    setSavingGlobal(true);
    try {
      const res = await api.updateSeoGlobal(globalForm);
      setGlobalForm(res.global);
      showToast('تم تحديث إعدادات تحسين محركات البحث العامة بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'فشل حفظ الإعدادات العامة', 'error');
    } finally {
      setSavingGlobal(false);
    }
  }

  async function handleImageUpload(file: File | undefined, target: 'page' | 'global') {
    if (!file) return;
    setUploadingImage(true);
    try {
      const res = await api.uploadProductImage(file);
      if (target === 'page') {
        setPageForm((prev) => ({ ...prev, ogImage: res.url }));
      } else {
        setGlobalForm((prev) => ({ ...prev, defaultOgImage: res.url }));
      }
      showToast('تم رفع صورة المشاركة الاجتماعية بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر رفع الصورة', 'error');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleCopy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast('تعذر النسخ إلى الحافظة', 'error');
    }
  }

  const originDisplay = useMemo(() => {
    if (globalForm.siteUrl.trim()) return globalForm.siteUrl.replace(/\/+$/, '');
    return typeof window !== 'undefined' ? window.location.origin : 'https://modana.store';
  }, [globalForm.siteUrl]);

  const previewTitle = formatSeoTitle(pageForm.title, globalForm.titleTemplate, globalForm.siteName);
  const previewPath = selectedPage ? selectedPage.path : '/';
  const previewUrl = pageForm.canonicalUrl.trim()
    ? pageForm.canonicalUrl.trim().startsWith('http')
      ? pageForm.canonicalUrl.trim()
      : `${originDisplay}${pageForm.canonicalUrl.trim().startsWith('/') ? '' : '/'}${pageForm.canonicalUrl.trim()}`
    : `${originDisplay}${previewPath}`;

  const titleHealth = getCharHealth(previewTitle.length, 25, 62);
  const descHealth = getCharHealth(pageForm.description.trim().length, 110, 165);
  const indexedPagesCount = pages.filter((p) => !p.robots.includes('noindex')).length;

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        جاري تحميل إعدادات تحسين محركات البحث (SEO)...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Overview & Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-extrabold text-slate-900">إدارة تحسين محركات البحث والأرشفة (SEO)</h3>
          </div>
          <p className="text-xs text-slate-500">
            تحكّم بعناوين ووصف ووسوم المشاركة لكل مسار من مسارات المتجر ({pages.length} أقسام،{' '}
            <span className="font-bold text-slate-700">{indexedPagesCount} مفهرسة</span>) مع تحديث تلقائي لـ
            Sitemap و Robots و Schema.org.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            {(
              [
                { id: 'sections', label: 'أقسام المتجر والروابط', icon: Search },
                { id: 'global', label: 'الإعدادات العامة', icon: Settings2 },
                { id: 'files', label: 'Sitemap & Robots', icon: FileCode2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {!globalForm.allowIndexing && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-950 font-semibold">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            الأرشفة متوقفة حالياً على مستوى الموقع بالكامل (noindex). لتفعيل ظهور الأقسام في جوجل، فعّل خيار السماح بالأرشفة من تبويب «الإعدادات العامة».
          </span>
        </div>
      )}

      {/* VIEW 1: PER-SECTION ROUTES SEO EDITOR */}
      {viewMode === 'sections' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Sections Router List */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-900">مسارات الأقسام القابلة للأرشفة</span>
              <span className="text-[11px] font-mono font-bold text-slate-500">{pages.length} مسار</span>
            </div>
            <div className="divide-y divide-slate-100">
              {pages.map((page) => {
                const active = page.slug === selectedSlug;
                const isNoIndex = !globalForm.allowIndexing || page.robots.includes('noindex');
                return (
                  <button
                    key={page.slug}
                    type="button"
                    onClick={() => handleSelectPage(page)}
                    className={`w-full text-right px-4 py-3 transition-colors flex items-start justify-between gap-3 ${
                      active ? 'bg-brand-50/70 border-r-4 border-brand-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <p className={`text-xs font-bold truncate ${active ? 'text-brand-800' : 'text-slate-900'}`}>
                        {page.label}
                      </p>
                      <p dir="ltr" className="text-[11px] font-mono text-slate-500 text-right truncate">
                        {page.path}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-bold whitespace-nowrap shrink-0 ${
                        isNoIndex ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {isNoIndex ? 'غير مفهرس' : 'مفهرس'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section Editor + Google Preview */}
          <div className="lg:col-span-8 space-y-5">
            {selectedPage && (
              <>
                {/* Live Google Search Snippet Preview */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-brand-600" />
                      <span>معاينة نتيجة البحث في جوجل (Google Snippet)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(previewUrl, 'preview-url')}
                      className="text-[11px] font-bold text-slate-600 hover:text-brand-700 flex items-center gap-1"
                    >
                      {copiedKey === 'preview-url' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ الرابط</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <p dir="ltr" className="text-[11px] text-emerald-800 font-mono truncate text-right">
                      {previewUrl}
                    </p>
                    <h4 className="text-base font-bold text-[#1a0dab] leading-snug line-clamp-1">
                      {previewTitle || 'عنوان الصفحة'}
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {pageForm.description || globalForm.defaultDescription}
                    </p>
                  </div>
                </div>

                {/* Section Form */}
                <form
                  onSubmit={handleSavePage}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900">{selectedPage.label}</h4>
                      <p dir="ltr" className="text-xs font-mono text-slate-500 text-right">
                        {selectedPage.path}
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={savingPage}
                      className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingPage ? 'جاري الحفظ...' : 'حفظ إعدادات القسم'}</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-bold text-slate-700">عنوان الصفحة (Meta Title)</label>
                      <span className={`text-[11px] font-bold tabular-nums ${titleHealth.color}`}>
                        {titleHealth.label} · الموصى به 30–60 حرف
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={pageForm.title}
                      onChange={(e) => setPageForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-bold text-slate-700">الوصف التعريفي (Meta Description)</label>
                      <span className={`text-[11px] font-bold tabular-nums ${descHealth.color}`}>
                        {descHealth.label} · الموصى به 120–160 حرف
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      required
                      maxLength={320}
                      value={pageForm.description}
                      onChange={(e) => setPageForm((p) => ({ ...p, description: e.target.value }))}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      الكلمات المفتاحية (Keywords — مفصولة بفاصلة)
                    </label>
                    <input
                      type="text"
                      maxLength={400}
                      value={pageForm.keywords}
                      onChange={(e) => setPageForm((p) => ({ ...p, keywords: e.target.value }))}
                      placeholder="ملابس نسائية, فساتين, عبايات, مودانا"
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-brand-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">توجيه محركات البحث (Robots)</label>
                      <select
                        value={pageForm.robots}
                        onChange={(e) =>
                          setPageForm((p) => ({ ...p, robots: e.target.value as SeoRobotsDirective }))
                        }
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:bg-white focus:border-brand-600"
                      >
                        <option value="index, follow">index, follow (أرشفة وتتبع الروابط)</option>
                        <option value="noindex, follow">noindex, follow (عدم أرشفة الصفحة فقط)</option>
                        <option value="noindex, nofollow">noindex, nofollow (منع الأرشفة والتتبع)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        الرابط الأساسي (Canonical URL — اختياري)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={300}
                        value={pageForm.canonicalUrl}
                        onChange={(e) => setPageForm((p) => ({ ...p, canonicalUrl: e.target.value }))}
                        placeholder={selectedPage.path}
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      صورة المشاركة الاجتماعية (OpenGraph / Twitter Image)
                    </label>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={500}
                        value={pageForm.ogImage}
                        onChange={(e) => setPageForm((p) => ({ ...p, ogImage: e.target.value }))}
                        placeholder={globalForm.defaultOgImage || DEFAULT_OG_IMAGE}
                        className="flex-1 min-w-[200px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
                      />
                      <input
                        ref={pageImgInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleImageUpload(e.target.files?.[0], 'page');
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => pageImgInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingImage ? 'جاري الرفع...' : 'رفع صورة'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: GLOBAL SEO SETTINGS */}
      {viewMode === 'global' && (
        <form
          onSubmit={handleSaveGlobal}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 max-w-4xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900">إعدادات محركات البحث العامة والبيانات المهيكلة</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                تُطبّق هذه الإعدادات على صفحات المنتجات والروابط الافتراضية وبطاقات المشاركة في الشبكات الاجتماعية.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingGlobal}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingGlobal ? 'جاري الحفظ...' : 'حفظ الإعدادات العامة'}</span>
            </button>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold text-slate-900">السماح لمحركات البحث بأرشفة المتجر</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                عند التفعيل تُدرَج جميع الأقسام والمنتجات المتوفرة في sitemap.xml مع إبقاء لوحة التحكم محجوبة تلقائياً.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={globalForm.allowIndexing}
                onChange={(e) => setGlobalForm((g) => ({ ...g, allowIndexing: e.target.checked }))}
                className="w-4 h-4 accent-brand-600 rounded"
              />
              <span className="text-xs font-bold text-slate-800">
                {globalForm.allowIndexing ? 'مفعّل' : 'متوقف'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">اسم الموقع (Site Name)</label>
              <input
                type="text"
                required
                maxLength={80}
                value={globalForm.siteName}
                onChange={(e) => setGlobalForm((g) => ({ ...g, siteName: e.target.value }))}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                قالب العنوان (استخدم {'{title}'} و {'{site}'})
              </label>
              <input
                type="text"
                dir="ltr"
                required
                maxLength={120}
                value={globalForm.titleTemplate}
                onChange={(e) => setGlobalForm((g) => ({ ...g, titleTemplate: e.target.value }))}
                placeholder="{title}"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                رابط النطاق الأساسي (Site URL — لروابط Canonical و Sitemap)
              </label>
              <input
                type="url"
                dir="ltr"
                maxLength={240}
                value={globalForm.siteUrl}
                onChange={(e) => setGlobalForm((g) => ({ ...g, siteUrl: e.target.value }))}
                placeholder="https://modana-shop.com"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                رمز التحقق من Google Search Console (اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                maxLength={120}
                value={globalForm.googleVerification}
                onChange={(e) => setGlobalForm((g) => ({ ...g, googleVerification: e.target.value }))}
                placeholder="google-site-verification token"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">حساب X / Twitter (اختياري)</label>
              <input
                type="text"
                dir="ltr"
                maxLength={60}
                value={globalForm.twitterHandle}
                onChange={(e) => setGlobalForm((g) => ({ ...g, twitterHandle: e.target.value }))}
                placeholder="@modana_shop"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                هاتف المتجر في البيانات المهيكلة (Schema.org — اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                maxLength={40}
                value={globalForm.organizationPhone}
                onChange={(e) => setGlobalForm((g) => ({ ...g, organizationPhone: e.target.value }))}
                placeholder="+966500000000"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">الوصف الافتراضي للمتجر</label>
            <textarea
              rows={3}
              required
              maxLength={320}
              value={globalForm.defaultDescription}
              onChange={(e) => setGlobalForm((g) => ({ ...g, defaultDescription: e.target.value }))}
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed focus:outline-none focus:bg-white focus:border-brand-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">الكلمات المفتاحية الافتراضية</label>
            <input
              type="text"
              maxLength={400}
              value={globalForm.defaultKeywords}
              onChange={(e) => setGlobalForm((g) => ({ ...g, defaultKeywords: e.target.value }))}
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-brand-600"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">صورة المشاركة الافتراضية (Default OG Image)</label>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                {globalForm.defaultOgImage ? (
                  <img
                    src={globalForm.defaultOgImage}
                    alt="صورة المشاركة الافتراضية"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <input
                type="text"
                dir="ltr"
                maxLength={500}
                value={globalForm.defaultOgImage}
                onChange={(e) => setGlobalForm((g) => ({ ...g, defaultOgImage: e.target.value }))}
                placeholder={DEFAULT_OG_IMAGE}
                className="flex-1 min-w-[200px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:bg-white focus:border-brand-600"
              />
              <input
                ref={globalImgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleImageUpload(e.target.files?.[0], 'global');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => globalImgInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingImage ? 'جاري الرفع...' : 'رفع صورة'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* VIEW 3: LIVE ROBOTS.TXT & SITEMAP.XML PREVIEW */}
      {viewMode === 'files' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">ملف robots.txt المباشر</h4>
                <p dir="ltr" className="text-[11px] font-mono text-slate-500 text-right">
                  {originDisplay}/robots.txt
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(robotsPreview, 'robots')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 flex items-center gap-1"
                >
                  {copiedKey === 'robots' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>نسخ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadCrawlerFiles()}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                  aria-label="تحديث"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
            <pre
              dir="ltr"
              className="p-4 text-xs font-mono text-slate-800 bg-slate-50/40 overflow-x-auto max-h-96 leading-relaxed"
            >
              {robotsPreview || 'جاري التحميل...'}
            </pre>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">خريطة الموقع sitemap.xml المباشرة</h4>
                <p dir="ltr" className="text-[11px] font-mono text-slate-500 text-right">
                  {originDisplay}/sitemap.xml
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(sitemapPreview, 'sitemap')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 flex items-center gap-1"
              >
                {copiedKey === 'sitemap' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>نسخ XML</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="p-4 text-[11px] font-mono text-slate-800 bg-slate-50/40 overflow-auto max-h-96 leading-relaxed"
            >
              {sitemapPreview || 'جاري التحميل...'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
