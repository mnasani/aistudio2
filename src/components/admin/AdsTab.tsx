import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Link2,
  Megaphone,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { SEO_SECTIONS } from '../../../shared/seo';
import {
  AD_SLOT_DEFINITIONS,
  type AdSlotKey,
  type AdTargetType,
  type AdThemeTone,
  type AppSettings,
  type Product,
  type StorefrontAd,
  type StorefrontAdInput,
} from '../../types';

interface AdsTabProps {
  products: Product[];
  settings: AppSettings;
  canManage: boolean;
}

const EMPTY_FORM: StorefrontAdInput = {
  slot: 'hero_slider',
  title: '',
  subtitle: '',
  kicker: '',
  ctaLabel: 'تسوق الآن',
  image: '',
  targetType: 'product',
  targetProductId: null,
  targetUrl: '/section/offers',
  promoCode: '',
  themeTone: 'dark',
  active: true,
  sortOrder: 1,
  startsAt: '',
  endsAt: '',
};

export function AdsTab({ products, settings, canManage }: AdsTabProps) {
  const { showToast } = useToast();
  const [ads, setAds] = useState<StorefrontAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState<AdSlotKey | 'all'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<StorefrontAdInput>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [productQuery, setProductQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadAds() {
    setLoading(true);
    try {
      const res = await api.getAdminAds();
      setAds(res.ads);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل الإعلانات', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAds();
  }, []);

  const slotCounts = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const map: Record<AdSlotKey, { total: number; visible: number }> = {
      hero_slider: { total: 0, visible: 0 },
      home_top_spotlight: { total: 0, visible: 0 },
      home_mid_duo: { total: 0, visible: 0 },
      home_bottom_banner: { total: 0, visible: 0 },
    };
    for (const ad of ads) {
      map[ad.slot].total += 1;
      const inWindow =
        ad.active &&
        (!ad.startsAt || ad.startsAt <= today) &&
        (!ad.endsAt || ad.endsAt >= today);
      if (inWindow) map[ad.slot].visible += 1;
    }
    return map;
  }, [ads]);

  const filteredAds = useMemo(() => {
    if (selectedSlot === 'all') return ads;
    return ads.filter((a) => a.slot === selectedSlot);
  }, [ads, selectedSlot]);

  const filteredProductsForPicker = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, productQuery]);

  function openCreateModal(slot: AdSlotKey = 'hero_slider') {
    const nextOrder = ads.filter((a) => a.slot === slot).length + 1;
    setEditingId(null);
    setProductQuery('');
    setForm({
      ...EMPTY_FORM,
      slot,
      themeTone: slot === 'home_top_spotlight' ? 'light' : 'dark',
      sortOrder: nextOrder,
      targetProductId: products[0]?.id ?? null,
    });
    setModalOpen(true);
  }

  function openEditModal(ad: StorefrontAd) {
    setEditingId(ad.id);
    setProductQuery('');
    setForm({
      slot: ad.slot,
      title: ad.title,
      subtitle: ad.subtitle,
      kicker: ad.kicker,
      ctaLabel: ad.ctaLabel,
      image: ad.image,
      targetType: ad.targetType,
      targetProductId: ad.targetProductId,
      targetUrl: ad.targetUrl,
      promoCode: ad.promoCode,
      themeTone: ad.themeTone,
      active: ad.active,
      sortOrder: ad.sortOrder,
      startsAt: ad.startsAt,
      endsAt: ad.endsAt,
    });
    setModalOpen(true);
  }

  async function handleImageUpload(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('يرجى اختيار صورة بصيغة JPG أو PNG أو WEBP', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('الحد الأقصى لحجم صورة الإعلان هو 5 ميجابايت', 'error');
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploadProductImage(file);
      setForm((prev) => ({ ...prev, image: res.url }));
      showToast('تم رفع الصورة الإعلانية الخاصة بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر رفع الصورة', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast('يرجى إدخال عنوان الإعلان', 'error');
      return;
    }
    if (form.targetType === 'product' && !form.targetProductId) {
      showToast('يرجى اختيار المنتج المرتبط بالإعلان', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload: StorefrontAdInput = {
        ...form,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        kicker: form.kicker.trim(),
        ctaLabel: form.ctaLabel.trim() || 'تسوق الآن',
        promoCode: form.promoCode.trim().toUpperCase(),
        targetProductId: form.targetType === 'product' ? form.targetProductId : null,
        targetUrl:
          form.targetType === 'section' || form.targetType === 'custom_url'
            ? form.targetUrl.trim()
            : '',
      };

      if (editingId) {
        const res = await api.updateAdminAd(editingId, payload);
        setAds(res.ads);
        showToast('تم تحديث الإعلان بنجاح', 'success');
      } else {
        const res = await api.createAdminAd(payload);
        setAds(res.ads);
        showToast('تمت إضافة الإعلان ونشره في المنطقة المحددة', 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الإعلان', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(ad: StorefrontAd) {
    try {
      const res = await api.toggleAdminAd(ad.id, !ad.active);
      setAds(res.ads);
      showToast(ad.active ? 'تم إخفاء الإعلان من الواجهة' : 'تم تفعيل ظهور الإعلان في المتجر', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تغيير حالة الإعلان', 'error');
    }
  }

  async function handleDelete(ad: StorefrontAd) {
    try {
      const res = await api.deleteAdminAd(ad.id);
      setAds(res.ads);
      showToast('تم حذف الإعلان بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الإعلان', 'error');
    }
  }

  const activeSlotMeta = AD_SLOT_DEFINITIONS.find((s) => s.key === form.slot) || AD_SLOT_DEFINITIONS[0];

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-brand-600" />
            <span>المناطق الإعلانية الثابتة وسلايدر الهيدر</span>
          </h3>
          <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
            أضف إعلانات بصور ترويجية خاصة مستقلة عن صور المنتجات. كل منطقة تظهر تلقائياً عند تفعيل إعلان بها، وتختفي بالكامل دون ترك أي فراغ عند إيقافها أو إفراغها.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => openCreateModal(selectedSlot === 'all' ? 'hero_slider' : selectedSlot)}
            className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة إعلان جديد</span>
          </button>
        )}
      </div>

      {/* Fixed 4-Zone Visual Selector */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {AD_SLOT_DEFINITIONS.map((slotDef, index) => {
          const stats = slotCounts[slotDef.key];
          const isSelected = selectedSlot === slotDef.key;
          const isVisibleNow = stats.visible > 0;
          return (
            <div
              key={slotDef.key}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isSelected
                  ? 'bg-brand-50/40 border-brand-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-400">
                    {index === 0 ? 'HEADER' : `ZONE 0${index}`}
                  </span>
                  <span
                    className={`font-bold ${
                      isVisibleNow ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {isVisibleNow ? `ظاهر (${stats.visible})` : 'مخفي تلقائياً'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedSlot(isSelected ? 'all' : slotDef.key)}
                  className="text-right block w-full"
                >
                  <h4 className="text-sm font-extrabold text-slate-900 leading-snug">
                    {slotDef.shortLabel}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed line-clamp-2">
                    {slotDef.locationNote}
                  </p>
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSlot(isSelected ? 'all' : slotDef.key)}
                  className="text-[11px] font-bold text-slate-600 hover:text-brand-700 whitespace-nowrap"
                >
                  {isSelected ? 'عرض كل المناطق' : `عرض (${stats.total})`}
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(slotDef.key)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-brand-600 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                  >
                    + إضافة هنا
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <button
            type="button"
            onClick={() => setSelectedSlot('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              selectedSlot === 'all' ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الكل ({ads.length})
          </button>
          {AD_SLOT_DEFINITIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSelectedSlot(s.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                selectedSlot === s.key ? 'bg-[#13111C] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s.shortLabel} ({slotCounts[s.key].total})
            </button>
          ))}
        </div>
      </div>

      {/* Ads List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          جاري تحميل الإعلانات...
        </div>
      ) : filteredAds.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-14 px-6 text-center space-y-3">
          <Layers className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">لا توجد إعلانات في هذه المنطقة حالياً</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            تبقى هذه المنطقة مخفية تماماً في واجهة المتجر حتى تضيف إعلاناً وتفعّله.
          </p>
          {canManage && (
            <button
              type="button"
              onClick={() => openCreateModal(selectedSlot === 'all' ? 'hero_slider' : selectedSlot)}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء أول إعلان هنا</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredAds.map((ad) => {
            const slotInfo = AD_SLOT_DEFINITIONS.find((s) => s.key === ad.slot);
            return (
              <div
                key={ad.id}
                className={`bg-white border rounded-2xl overflow-hidden flex flex-col sm:flex-row transition-colors ${
                  ad.active ? 'border-slate-200' : 'border-slate-200 opacity-75'
                }`}
              >
                {/* Dedicated Ad Image Preview */}
                <div className="sm:w-48 h-40 sm:h-auto shrink-0 bg-slate-100 relative overflow-hidden">
                  {ad.image ? (
                    <img
                      src={ad.image}
                      alt={ad.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                      <ImageIcon className="w-6 h-6" />
                      <span className="text-[11px]">بدون صورة</span>
                    </div>
                  )}
                </div>

                {/* Ad Details */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-brand-700 truncate">
                        {slotInfo?.shortLabel} · ترتيب #{ad.sortOrder}
                      </span>
                      <span
                        className={`font-bold whitespace-nowrap ${
                          ad.active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {ad.active ? 'مفعّل وظاهر' : 'مخفي'}
                      </span>
                    </div>

                    <h4 className="text-sm font-extrabold text-slate-900 line-clamp-1">{ad.title}</h4>
                    {ad.subtitle && (
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{ad.subtitle}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Link2 className="w-3 h-3 text-slate-400" />
                        {ad.targetType === 'product'
                          ? `منتج: ${ad.targetProductName || `#${ad.targetProductId}`}`
                          : ad.targetType === 'section'
                          ? `قسم: ${ad.targetUrl}`
                          : ad.targetType === 'custom_url'
                          ? `رابط: ${ad.targetUrl}`
                          : 'عرض فقط'}
                      </span>
                      {ad.promoCode && (
                        <span className="font-mono font-bold text-slate-700">كود: {ad.promoCode}</span>
                      )}
                      {(ad.startsAt || ad.endsAt) && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          {ad.startsAt || '...'} → {ad.endsAt || '...'}
                        </span>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggle(ad)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 ${
                          ad.active
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {ad.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{ad.active ? 'إخفاء' : 'تفعيل'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(ad)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ad)}
                          aria-label="حذف الإعلان"
                          className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Ad Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  {editingId ? 'تعديل الإعلان' : 'إعداد إعلان جديد'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ارفع صورة ترويجية خاصة منفصلة عن صورة المنتج الأساسي وحدد المنطقة الثابتة
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
              {/* Fixed Slot Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">المنطقة الإعلانية الثابتة *</label>
                  <select
                    value={form.slot}
                    onChange={(e) => setForm((prev) => ({ ...prev, slot: e.target.value as AdSlotKey }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-brand-600"
                  >
                    {AD_SLOT_DEFINITIONS.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    المقاس الموصى به: {activeSlotMeta.recommendedSize}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">الترتيب</label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={form.sortOrder}
                    onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: Number(e.target.value || 0) }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              {/* Dedicated Campaign Image Uploader */}
              <div className="space-y-2 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-900">
                      الصورة الإعلانية الخاصة (مستقلة عن صورة المنتج)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      JPG / PNG / WEBP — بحد أقصى 5 ميجابايت
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'جاري الرفع...' : form.image ? 'تغيير الصورة' : 'رفع صورة إعلانية'}</span>
                    </button>
                    {form.image && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, image: '' }))}
                        className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold"
                      >
                        إزالة
                      </button>
                    )}
                  </div>
                </div>

                {form.image ? (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-[16/7] bg-slate-900">
                    <img
                      src={form.image}
                      alt="معاينة صورة الإعلان"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-7 rounded-xl border border-dashed border-slate-300 hover:border-brand-500 bg-white text-slate-500 hover:text-brand-700 text-xs font-semibold flex flex-col items-center justify-center gap-1.5 transition-colors"
                  >
                    <ImageIcon className="w-6 h-6 opacity-70" />
                    <span>اضغط لاختيار ورفع صورة ترويجية خاصة لهذا الإعلان</span>
                  </button>
                )}

                <input
                  type="text"
                  value={form.image}
                  onChange={(e) => setForm((prev) => ({ ...prev, image: e.target.value }))}
                  placeholder="أو الصق رابط صورة مباشر (https://... أو /uploads/...)"
                  dir="ltr"
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-mono text-slate-600 focus:outline-none focus:border-brand-600"
                />
              </div>

              {/* Copy Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">العنوان الرئيسي للإعلان *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="مثال: تشكيلة الأحذية الجديدة بخصم 20% لفترة محدودة"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">عنوان فرعي علوي (اختياري)</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.kicker}
                    onChange={(e) => setForm((prev) => ({ ...prev, kicker: e.target.value }))}
                    placeholder="مثال: عرض الأسبوع · حصرياً"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">نص زر الإجراء</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.ctaLabel}
                    onChange={(e) => setForm((prev) => ({ ...prev, ctaLabel: e.target.value }))}
                    placeholder="تسوق الآن"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">الوصف المختصر</label>
                  <textarea
                    rows={2}
                    maxLength={260}
                    value={form.subtitle}
                    onChange={(e) => setForm((prev) => ({ ...prev, subtitle: e.target.value }))}
                    placeholder="سطر أو سطرين يوضحان تفاصيل العرض أو المنتج الجديد..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              {/* Target Destination */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <label className="block text-xs font-extrabold text-slate-900">وجهة النقر على الإعلان</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'product', label: 'منتج محدد' },
                      { id: 'section', label: 'قسم في المتجر' },
                      { id: 'custom_url', label: 'رابط مخصص' },
                      { id: 'none', label: 'عرض فقط' },
                    ] as { id: AdTargetType; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          targetType: opt.id,
                          targetUrl:
                            opt.id === 'section' && !prev.targetUrl.startsWith('/section')
                              ? '/section/offers'
                              : prev.targetUrl,
                        }))
                      }
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        form.targetType === opt.id
                          ? 'bg-[#13111C] text-white border-[#13111C]'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {form.targetType === 'product' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                      placeholder="ابحث باسم المنتج أو الكود لتصفية القائمة..."
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-brand-600"
                    />
                    <select
                      value={form.targetProductId ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          targetProductId: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-brand-600"
                    >
                      <option value="">-- اختر المنتج المرتبط --</option>
                      {filteredProductsForPicker.map((p) => (
                        <option key={p.id} value={p.id}>
                          [{p.code}] {p.name} ({p.category}) — {p.price.toFixed(2)} {settings.currency}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {form.targetType === 'section' && (
                  <select
                    value={form.targetUrl || '/section/offers'}
                    onChange={(e) => setForm((prev) => ({ ...prev, targetUrl: e.target.value }))}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-brand-600"
                  >
                    {SEO_SECTIONS.map((sec) => (
                      <option key={sec.slug} value={sec.path}>
                        {sec.label} ({sec.path})
                      </option>
                    ))}
                  </select>
                )}

                {form.targetType === 'custom_url' && (
                  <input
                    type="text"
                    dir="ltr"
                    value={form.targetUrl}
                    onChange={(e) => setForm((prev) => ({ ...prev, targetUrl: e.target.value }))}
                    placeholder="/section/offers أو https://example.com"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-brand-600"
                  />
                )}
              </div>

              {/* Promo Code, Visual Tone & Optional Schedule */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">كود خصم للنسخ السريع (اختياري)</label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={32}
                    value={form.promoCode}
                    onChange={(e) => setForm((prev) => ({ ...prev, promoCode: e.target.value.toUpperCase() }))}
                    placeholder="MODANA10"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">نمط الألوان (للبانر العلوي)</label>
                  <select
                    value={form.themeTone}
                    onChange={(e) => setForm((prev) => ({ ...prev, themeTone: e.target.value as AdThemeTone }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-brand-600"
                  >
                    <option value="dark">داكن فخم (Charcoal)</option>
                    <option value="light">فاتح أنيق (أبيض)</option>
                    <option value="brand">لون العلامة التجارية</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">تاريخ بدء العرض (اختياري)</label>
                  <input
                    type="date"
                    value={form.startsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">تاريخ انتهاء العرض (اختياري)</label>
                  <input
                    type="date"
                    value={form.endsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, endsAt: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                  className="w-4 h-4 rounded accent-brand-600"
                />
                <span>تفعيل الإعلان وإظهاره في المتجر فوراً</span>
              </label>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {saving ? 'جاري الحفظ...' : editingId ? 'حفظ التعديلات' : 'حفظ ونشر الإعلان'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
