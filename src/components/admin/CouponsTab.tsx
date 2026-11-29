import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Pencil,
  Percent,
  Plus,
  Power,
  Search,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { AppSettings, Coupon, DiscountKind } from '../../types';

interface CouponsTabProps {
  coupons: Coupon[];
  settings: AppSettings;
  canManage: boolean;
  isAdmin: boolean;
  onRefresh: () => void;
}

export function CouponsTab({ coupons, settings, canManage, isAdmin, onRefresh }: CouponsTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<DiscountKind>('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [minOrder, setMinOrder] = useState('0');
  const [maxUses, setMaxUses] = useState('0');
  const [expiresAt, setExpiresAt] = useState('');
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const todayIso = new Date().toISOString().split('T')[0];

  const isExpired = (c: Coupon) => Boolean(c.expiresAt && c.expiresAt < todayIso);
  const isExhausted = (c: Coupon) => c.maxUses > 0 && c.usedCount >= c.maxUses;
  const isEffectivelyActive = (c: Coupon) => c.active && !isExpired(c) && !isExhausted(c);

  const activeCount = useMemo(() => coupons.filter(isEffectivelyActive).length, [coupons]);
  const totalUses = useMemo(() => coupons.reduce((sum, c) => sum + c.usedCount, 0), [coupons]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons.filter((c) => {
      const matchQ = !q || c.code.toLowerCase().includes(q);
      const effective = isEffectivelyActive(c);
      const matchStatus =
        statusFilter === 'all' || (statusFilter === 'active' ? effective : !effective);
      return matchQ && matchStatus;
    });
  }, [coupons, search, statusFilter]);

  function openCreate() {
    setEditing(null);
    setCode('');
    setDiscountType('percent');
    setDiscountValue('10');
    setMinOrder('0');
    setMaxUses('0');
    setExpiresAt('');
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(c: Coupon) {
    setEditing(c);
    setCode(c.code);
    setDiscountType(c.discountType);
    setDiscountValue(String(c.discountValue));
    setMinOrder(String(c.minOrder));
    setMaxUses(String(c.maxUses));
    setExpiresAt(c.expiresAt || '');
    setActive(c.active);
    setModalOpen(true);
  }

  function generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    setCode(`MODANA-${suffix}`);
  }

  async function handleCopy(cCode: string) {
    try {
      await navigator.clipboard.writeText(cCode);
      showToast(`تم نسخ الكود ${cCode}`, 'success');
    } catch {
      showToast(`الكود: ${cCode}`, 'info');
    }
  }

  async function handleToggleActive(c: Coupon) {
    setBusyId(c.id);
    try {
      await api.updateCoupon(c.id, {
        code: c.code,
        discountType: c.discountType,
        discountValue: c.discountValue,
        minOrder: c.minOrder,
        maxUses: c.maxUses,
        expiresAt: c.expiresAt,
        active: !c.active,
      });
      showToast(c.active ? `تم إيقاف الكوبون ${c.code}` : `تم تفعيل الكوبون ${c.code}`, 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث حالة الكوبون', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const val = parseFloat(discountValue);
    const min = Math.max(0, parseFloat(minOrder) || 0);
    const max = Math.max(0, parseInt(maxUses, 10) || 0);

    if (!Number.isFinite(val) || val <= 0) {
      showToast('أدخل قيمة خصم أكبر من صفر', 'error');
      return;
    }
    if (discountType === 'percent' && val > 100) {
      showToast('نسبة الخصم لا يمكن أن تتجاوز 100%', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        discountType,
        discountValue: val,
        minOrder: min,
        maxUses: max,
        expiresAt: expiresAt.trim(),
        active,
      };
      if (editing) {
        await api.updateCoupon(editing.id, payload);
        showToast(`تم تحديث الكوبون ${payload.code}`, 'success');
      } else {
        await api.createCoupon(payload);
        showToast(`تم إنشاء الكوبون ${payload.code}`, 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الكوبون', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(c: Coupon) {
    setBusyId(c.id);
    try {
      await api.deleteCoupon(c.id);
      showToast(`تم حذف الكوبون ${c.code}`, 'info');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الكوبون', 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي الكوبونات</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1 tabular-nums">{coupons.length}</p>
          </div>
          <Ticket className="w-6 h-6 text-brand-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">الكوبونات الفعالة حالياً</p>
            <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1 tabular-nums">{activeCount}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">مرات الاستخدام المسجلة</p>
            <p className="text-2xl font-extrabold font-mono text-sky-700 mt-1 tabular-nums">{totalUses}</p>
          </div>
          <Percent className="w-6 h-6 text-sky-600" />
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بكود الكوبون..."
              className="w-full pr-10 pl-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'active', label: 'الفعالة' },
                { id: 'inactive', label: 'الموقوفة / المنتهية' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء كوبون خصم</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="py-3 px-4 font-semibold">كود الكوبون</th>
                <th className="py-3 px-4 font-semibold">قيمة الخصم</th>
                <th className="py-3 px-4 font-semibold">الحد الأدنى للطلب</th>
                <th className="py-3 px-4 font-semibold">الاستخدام</th>
                <th className="py-3 px-4 font-semibold">تاريخ الانتهاء</th>
                <th className="py-3 px-4 font-semibold">الحالة</th>
                <th className="py-3 px-4 font-semibold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                    لا توجد كوبونات خصم مطابقة للبحث.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const expired = isExpired(c);
                  const exhausted = isExhausted(c);
                  const statusLabel = !c.active
                    ? 'موقوف'
                    : expired
                    ? 'منتهي الصلاحية'
                    : exhausted
                    ? 'مكتمل العدد'
                    : 'فعّال';
                  const statusTone =
                    statusLabel === 'فعّال'
                      ? 'text-emerald-700'
                      : statusLabel === 'موقوف'
                      ? 'text-slate-500'
                      : 'text-rose-600';

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-slate-900 tracking-wide">
                            {c.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(c.code)}
                            className="p-1 text-slate-400 hover:text-brand-600 rounded-md hover:bg-slate-100 transition-colors"
                            aria-label="نسخ الكود"
                            title="نسخ الكود"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-brand-700 tabular-nums whitespace-nowrap">
                        {c.discountType === 'percent'
                          ? `${c.discountValue}%`
                          : `${c.discountValue.toFixed(2)} ${settings.currency}`}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {c.minOrder > 0 ? `${c.minOrder.toFixed(2)} ${settings.currency}` : 'بدون حد أدنى'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {c.maxUses > 0 ? `${c.usedCount} / ${c.maxUses}` : `${c.usedCount} / غير محدود`}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {c.expiresAt || 'مفتوح'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`text-xs font-bold ${statusTone}`}>{statusLabel}</span>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {canManage && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => handleToggleActive(c)}
                                className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                                  c.active
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                                }`}
                                title={c.active ? 'إيقاف الكوبون' : 'تفعيل الكوبون'}
                                aria-label={c.active ? 'إيقاف الكوبون' : 'تفعيل الكوبون'}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => openEdit(c)}
                                className="w-8 h-8 rounded-lg border border-slate-200 hover:border-brand-600 text-slate-600 hover:text-brand-600 inline-flex items-center justify-center"
                                aria-label="تعديل الكوبون"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleDelete(c)}
                              className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center"
                              aria-label="حذف الكوبون"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-base">
                {editing ? 'تعديل كوبون الخصم' : 'إنشاء كوبون خصم جديد'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">كود الكوبون (أحرف إنجليزية وأرقام)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    placeholder="MODANA15"
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold uppercase focus:outline-none focus:border-brand-600"
                  />
                  <button
                    type="button"
                    onClick={generateCode}
                    className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap"
                  >
                    توليد تلقائي
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">نوع الخصم</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountKind)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:border-brand-600"
                  >
                    <option value="percent">نسبة مئوية (%)</option>
                    <option value="fixed">مبلغ ثابت ({settings.currency})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    قيمة الخصم {discountType === 'percent' ? '(%)' : `(${settings.currency})`}
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    max={discountType === 'percent' ? 100 : 100000}
                    step="any"
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الحد الأدنى للطلب ({settings.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={minOrder}
                    onChange={(e) => setMinOrder(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">الحد الأقصى للاستخدام (0 = مفتوح)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ الانتهاء (اختياري)</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                  />
                </div>
                <label className="flex items-center gap-2 py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="w-4 h-4 accent-brand-600"
                  />
                  <span className="text-xs font-bold text-slate-800">الكوبون فعّال للاستخدام</span>
                </label>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {submitting ? 'جاري الحفظ...' : editing ? 'حفظ التعديلات' : 'إنشاء الكوبون'}
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
