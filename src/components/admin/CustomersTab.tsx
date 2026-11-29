import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Gift,
  Heart,
  Mail,
  Minus,
  Pencil,
  Plus,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  formatVisitDuration,
  getEffectivePrice,
  getLoyaltyTier,
  type AppSettings,
  type Customer,
  type CustomerEmailCampaign,
  type CustomerRecommendationItem,
  type LoyaltyLog,
} from '../../types';

interface CustomersTabProps {
  customers: Customer[];
  settings: AppSettings;
  canEdit: boolean;
  isAdmin: boolean;
  onRefresh: () => void;
}

export function CustomersTab({ customers, settings, canEdit, isAdmin, onRefresh }: CustomersTabProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'directory' | 'campaigns'>('directory');
  const [search, setSearch] = useState('');

  // Customer create/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Loyalty settings inline bar
  const [earnRate, setEarnRate] = useState(String(settings.loyaltyPointsPerCurrency));
  const [redeemRate, setRedeemRate] = useState(String(settings.loyaltyRedeemRate));
  const [savingLoyalty, setSavingLoyalty] = useState(false);

  // Loyalty points management modal
  const [pointsCustomer, setPointsCustomer] = useState<Customer | null>(null);
  const [pointsLogs, setPointsLogs] = useState<LoyaltyLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [adjustMode, setAdjustMode] = useState<'add' | 'deduct'>('add');
  const [adjustAmount, setAdjustAmount] = useState('25');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingPoints, setSavingPoints] = useState(false);

  // Subscriber email campaigns & personalized recommendations
  const [sendMode, setSendMode] = useState<'single' | 'all'>('single');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [emailSubject, setEmailSubject] = useState('اختيارات مخصصة لك من متجر مودانا');
  const [emailIntro, setEmailIntro] = useState(
    'اخترنا لك هذه التشكيلة بعناية بناءً على اهتماماتك ومفضلتك ومشترياتك الأخيرة، مع إمكانية الاستفادة من رصيد نقاط الولاء الخاص بك.'
  );
  const [sendingCampaign, setSendingCampaign] = useState(false);
  const [campaigns, setCampaigns] = useState<CustomerEmailCampaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [previewRecs, setPreviewRecs] = useState<CustomerRecommendationItem[]>([]);
  const [previewCategories, setPreviewCategories] = useState<string[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    setEarnRate(String(settings.loyaltyPointsPerCurrency));
    setRedeemRate(String(settings.loyaltyRedeemRate));
  }, [settings.loyaltyPointsPerCurrency, settings.loyaltyRedeemRate]);

  const subscribers = useMemo(
    () => customers.filter((c) => Boolean(c.email && c.email.trim()) && c.emailOptIn !== false),
    [customers]
  );

  const customersWithEmail = useMemo(
    () => customers.filter((c) => Boolean(c.email && c.email.trim())),
    [customers]
  );

  const registeredAccountsCount = useMemo(
    () => customers.filter((c) => Boolean(c.hasAccount)).length,
    [customers]
  );

  const totalVisitSecondsAll = useMemo(
    () => customers.reduce((sum, c) => sum + (c.totalVisitSeconds || 0), 0),
    [customers]
  );

  const totalVisitsCountAll = useMemo(
    () => customers.reduce((sum, c) => sum + (c.visitCount || 0), 0),
    [customers]
  );

  useEffect(() => {
    if (selectedCustomerId === null && customersWithEmail.length > 0) {
      setSelectedCustomerId((subscribers[0] || customersWithEmail[0]).id);
    }
  }, [customersWithEmail, subscribers, selectedCustomerId]);

  const loadCampaigns = useCallback(async () => {
    setLoadingCampaigns(true);
    try {
      const res = await api.getAdminEmailCampaigns();
      setCampaigns(res.campaigns);
    } catch {
      setCampaigns([]);
    } finally {
      setLoadingCampaigns(false);
    }
  }, []);

  const loadRecommendationPreview = useCallback(async (customerId: number) => {
    setLoadingPreview(true);
    try {
      const res = await api.getAdminCustomerRecommendations(customerId);
      setPreviewRecs(res.recommendations);
      setPreviewCategories(res.topCategories);
    } catch {
      setPreviewRecs([]);
      setPreviewCategories([]);
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'campaigns') {
      void loadCampaigns();
    }
  }, [subTab, loadCampaigns]);

  const previewTargetId = useMemo(() => {
    if (sendMode === 'single' && selectedCustomerId) return selectedCustomerId;
    if (subscribers.length > 0) return subscribers[0].id;
    return customersWithEmail[0]?.id ?? null;
  }, [sendMode, selectedCustomerId, subscribers, customersWithEmail]);

  useEffect(() => {
    if (subTab === 'campaigns' && previewTargetId) {
      void loadRecommendationPreview(previewTargetId);
    }
  }, [subTab, previewTargetId, loadRecommendationPreview]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalLoyaltyPoints = useMemo(
    () => customers.reduce((sum, c) => sum + (c.loyaltyPoints || 0), 0),
    [customers]
  );
  const totalLoyaltyValue = Number((totalLoyaltyPoints * settings.loyaltyRedeemRate).toFixed(2));

  function openCreate() {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setNotes(c.notes);
    setModalOpen(true);
  }

  function openCustomerEmailComposer(c: Customer) {
    setSendMode('single');
    setSelectedCustomerId(c.id);
    setSubTab('campaigns');
  }

  async function openPointsModal(c: Customer) {
    setPointsCustomer(c);
    setAdjustMode('add');
    setAdjustAmount('25');
    setAdjustReason('');
    setLoadingLogs(true);
    try {
      const res = await api.getCustomerLoyaltyLogs(c.id);
      setPointsLogs(res.logs);
    } catch {
      setPointsLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }

  async function handleAdjustPoints(e: React.FormEvent) {
    e.preventDefault();
    if (!pointsCustomer) return;
    const pts = parseInt(adjustAmount, 10);
    if (!Number.isInteger(pts) || pts <= 0) {
      showToast('أدخل عدداً صحيحاً من النقاط أكبر من صفر', 'error');
      return;
    }
    const delta = adjustMode === 'add' ? pts : -pts;
    const reason =
      adjustReason.trim() || (adjustMode === 'add' ? 'مكافأة ولاء من الإدارة' : 'تعديل وخصم رصيد نقاط');

    setSavingPoints(true);
    try {
      const res = await api.adjustCustomerPoints(pointsCustomer.id, { delta, reason });
      setPointsCustomer({
        ...pointsCustomer,
        loyaltyPoints: res.loyaltyPoints,
        lifetimePoints: res.lifetimePoints,
      });
      setAdjustReason('');
      const logsRes = await api.getCustomerLoyaltyLogs(pointsCustomer.id);
      setPointsLogs(logsRes.logs);
      showToast(
        adjustMode === 'add'
          ? `تمت إضافة ${pts} نقطة إلى رصيد ${pointsCustomer.name}`
          : `تم خصم ${pts} نقطة من رصيد ${pointsCustomer.name}`,
        'success'
      );
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تعديل النقاط', 'error');
    } finally {
      setSavingPoints(false);
    }
  }

  async function handleSaveLoyaltySettings(e: React.FormEvent) {
    e.preventDefault();
    const earn = parseFloat(earnRate);
    const redeem = parseFloat(redeemRate);
    if (!Number.isFinite(earn) || earn < 0 || !Number.isFinite(redeem) || redeem <= 0) {
      showToast('يرجى إدخال معدلات نقاط ولاء صالحة', 'error');
      return;
    }
    setSavingLoyalty(true);
    try {
      await api.updateLoyaltySettings({
        loyaltyPointsPerCurrency: earn,
        loyaltyRedeemRate: redeem,
      });
      showToast('تم تحديث قواعد برنامج نقاط الولاء', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ إعدادات الولاء', 'error');
    } finally {
      setSavingLoyalty(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editing) {
        await api.updateCustomer(editing.id, { name, phone, address, notes });
        showToast('تم تحديث بيانات العميل', 'success');
      } else {
        await api.createCustomer({ name, phone, address, notes });
        showToast('تمت إضافة العميل إلى الدليل', 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(c: Customer) {
    try {
      await api.deleteCustomer(c.id);
      showToast(`تم حذف العميل "${c.name}"`, 'info');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحذف', 'error');
    }
  }

  async function handleSendCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!emailSubject.trim()) {
      showToast('يرجى كتابة عنوان لرسالة المقترحات', 'error');
      return;
    }
    if (sendMode === 'single' && !selectedCustomerId) {
      showToast('اختر عميلاً لإرسال رسالة المقترحات له', 'error');
      return;
    }
    if (sendMode === 'all' && subscribers.length === 0) {
      showToast('لا يوجد مشتركون مفعلون في النشرة البريدية حالياً', 'error');
      return;
    }

    setSendingCampaign(true);
    try {
      const res = await api.sendAdminEmailCampaign({
        customerId: sendMode === 'single' ? selectedCustomerId ?? undefined : undefined,
        sendToAll: sendMode === 'all',
        subject: emailSubject.trim(),
        messageIntro: emailIntro.trim(),
      });
      showToast(
        res.sentCount === 1
          ? 'تم إرسال رسالة المقترحات المخصصة للعميل وحفظها في حسابه'
          : `تم إرسال ${res.sentCount} رسالة مقترحات مخصصة لجميع المشتركين`,
        'success'
      );
      await loadCampaigns();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إرسال حملة المقترحات', 'error');
    } finally {
      setSendingCampaign(false);
    }
  }

  const previewCustomer = useMemo(
    () => customers.find((c) => c.id === previewTargetId) || null,
    [customers, previewTargetId]
  );

  return (
    <div className="space-y-5">
      {/* Sub-navigation switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('directory')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
              subTab === 'directory'
                ? 'bg-[#13111C] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>دليل العملاء ومدة الزيارات</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('campaigns')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
              subTab === 'campaigns'
                ? 'bg-brand-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>إيميلات المشتركين والمقترحات</span>
            <span
              className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md ${
                subTab === 'campaigns' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {subscribers.length}
            </span>
          </button>
        </div>
        <div className="text-xs text-slate-500 px-2 tabular-nums">
          حسابات مسجلة: <strong className="font-mono text-slate-900">{registeredAccountsCount}</strong> · مشتركون في البريد:{' '}
          <strong className="font-mono text-brand-700">{subscribers.length}</strong>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي العملاء المسجلين</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1 tabular-nums">{customers.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              منهم {registeredAccountsCount} حساب عميل فعّال
            </p>
          </div>
          <Users className="w-6 h-6 text-brand-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">مشتركو إيميلات المقترحات</p>
            <p className="text-2xl font-extrabold font-mono text-brand-700 mt-1 tabular-nums">{subscribers.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">يستلمون ترشيحات مخصصة تلقائياً</p>
          </div>
          <Mail className="w-6 h-6 text-brand-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">مجموع نقاط الولاء المتاحة</p>
            <p className="text-2xl font-extrabold font-mono text-amber-700 mt-1 tabular-nums">
              {totalLoyaltyPoints.toLocaleString('en-US')} نقطة
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              تعادل {totalLoyaltyValue.toFixed(2)} {settings.currency} عند الاستبدال
            </p>
          </div>
          <Gift className="w-6 h-6 text-amber-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي وقت تصفح العملاء</p>
            <p className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {formatVisitDuration(totalVisitSecondsAll)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              عبر {totalVisitsCountAll.toLocaleString('en-US')} جلسة زيارة مسجلة
            </p>
          </div>
          <Clock className="w-6 h-6 text-emerald-600" />
        </div>
      </div>

      {subTab === 'directory' ? (
        <>
          {/* Loyalty Rules Configuration Bar */}
          <form
            onSubmit={handleSaveLoyaltySettings}
            className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-brand-600" />
                <span>قواعد برنامج نقاط الولاء</span>
              </h3>
              <p className="text-xs text-slate-500">
                يكتسب العميل النقاط تلقائياً مع كل فاتورة في الكاشير أو طلب أونلاين، ويمكنه متابعة رصيده من صفحة حسابه.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  نقاط لكل 1 {settings.currency}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  disabled={!isAdmin}
                  value={earnRate}
                  onChange={(e) => setEarnRate(e.target.value)}
                  className="w-28 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-brand-600 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  قيمة النقطة ({settings.currency})
                </label>
                <input
                  type="number"
                  min={0.001}
                  max={100}
                  step="0.01"
                  disabled={!isAdmin}
                  value={redeemRate}
                  onChange={(e) => setRedeemRate(e.target.value)}
                  className="w-28 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-brand-600 disabled:opacity-60"
                />
              </div>
              {isAdmin && (
                <button
                  type="submit"
                  disabled={savingLoyalty}
                  className="px-3.5 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingLoyalty ? 'حفظ...' : 'حفظ القواعد'}</span>
                </button>
              )}
            </div>
          </form>

          {/* Search & Add Customer */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم العميل أو البريد أو الهاتف..."
                className="w-full pr-10 pl-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
              />
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={openCreate}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة عميل</span>
              </button>
            )}
          </div>

          {/* Customers Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 font-semibold">العميل والحساب</th>
                    <th className="py-3 px-4 font-semibold">الهاتف</th>
                    <th className="py-3 px-4 font-semibold">مدة الزيارة والمفضلة</th>
                    <th className="py-3 px-4 font-semibold">الطلبات</th>
                    <th className="py-3 px-4 font-semibold">إجمالي المشتريات</th>
                    <th className="py-3 px-4 font-semibold">نقاط الولاء والمستوى</th>
                    <th className="py-3 px-4 font-semibold text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                        لا يوجد عملاء مسجلون بعد. يتم تسجيل العملاء تلقائياً عند إنشاء حساب أو الشراء من الكاشير والمتجر.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((c) => {
                      const tier = getLoyaltyTier(c.lifetimePoints || 0);
                      const valueMoney = Number(((c.loyaltyPoints || 0) * settings.loyaltyRedeemRate).toFixed(2));
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 text-xs">{c.name}</span>
                              {c.hasAccount && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700"
                                  title="يمتلك حساب عميل في المتجر"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>حساب</span>
                                </span>
                              )}
                            </div>
                            {c.email && (
                              <div className="text-[11px] font-mono text-slate-500 truncate max-w-[200px]" dir="ltr">
                                {c.email}
                              </div>
                            )}
                            {(c.city || c.address) && (
                              <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                                {[c.city, c.address].filter(Boolean).join(' - ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {c.phone || '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                              <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{formatVisitDuration(c.totalVisitSeconds || 0)}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                              <span>{c.visitCount || 0} زيارة</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Heart className="w-3 h-3 text-rose-500" />
                                {c.wishlistCount || 0} مفضلة
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs font-bold text-slate-800 tabular-nums">
                            {c.ordersCount}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs font-extrabold text-brand-700 tabular-nums whitespace-nowrap">
                            {c.totalSpent.toFixed(2)} {settings.currency}
                          </td>
                          <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-extrabold text-slate-900">
                                {c.loyaltyPoints || 0} نقطة
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className={`text-[11px] font-bold ${tier.tone}`}>{tier.label}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              قيمة الاستبدال: {valueMoney.toFixed(2)} {settings.currency}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {c.email && (
                                <button
                                  type="button"
                                  onClick={() => openCustomerEmailComposer(c)}
                                  className="px-2.5 h-8 rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                                  title="معاينة المقترحات وإرسال بريد مخصص"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>مقترحات</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openPointsModal(c)}
                                className="px-2.5 h-8 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                                title="إدارة نقاط الولاء وسجل الحركات"
                              >
                                <Gift className="w-3.5 h-3.5" />
                                <span>النقاط</span>
                              </button>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEdit(c)}
                                  className="w-8 h-8 rounded-lg border border-slate-200 hover:border-brand-600 text-slate-600 hover:text-brand-600 inline-flex items-center justify-center"
                                  aria-label="تعديل"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(c)}
                                  className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center"
                                  aria-label="حذف"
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
        </>
      ) : (
        /* Subscriber Email Campaigns & Personalized Product Recommendations */
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Campaign Composer */}
            <form
              onSubmit={handleSendCampaign}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Send className="w-4 h-4 text-brand-600" />
                  <span>إرسال إيميل مقترحات مخصصة للمشتركين</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  يقوم النظام تلقائياً باختيار أفضل المنتجات المناسبة لكل مشترك بناءً على مشترياته، مفضلته، وتصفحه في المتجر.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSendMode('single')}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    sendMode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  مشترك محدد
                </button>
                <button
                  type="button"
                  onClick={() => setSendMode('all')}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    sendMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  جميع المشتركين ({subscribers.length})
                </button>
              </div>

              {sendMode === 'single' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">اختر العميل المشترك</label>
                  {customersWithEmail.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                      لا يوجد عملاء ببريد إلكتروني مسجل بعد. عند تسجيل العميل من صفحة «حسابي» سيظهر هنا تلقائياً.
                    </div>
                  ) : (
                    <select
                      value={selectedCustomerId ?? ''}
                      onChange={(e) => setSelectedCustomerId(Number(e.target.value) || null)}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-brand-600"
                    >
                      {customersWithEmail.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.email}) — {c.loyaltyPoints || 0} نقطة
                          {c.emailOptIn === false ? ' [ألغى الاشتراك]' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">عنوان الرسالة البريدية</label>
                <input
                  type="text"
                  required
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="مثال: تشكيلة الموسم المختارة خصيصاً لك"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">نص الترحيب والمقدمة</label>
                <textarea
                  rows={3}
                  value={emailIntro}
                  onChange={(e) => setEmailIntro(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600 resize-none"
                />
              </div>

              {canEdit ? (
                <button
                  type="submit"
                  disabled={
                    sendingCampaign ||
                    (sendMode === 'single' ? !selectedCustomerId : subscribers.length === 0)
                  }
                  className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {sendingCampaign
                      ? 'جاري تجهيز وإرسال المقترحات...'
                      : sendMode === 'all'
                      ? `إرسال مقترحات مخصصة لـ ${subscribers.length} مشترك`
                      : 'إرسال رسالة المقترحات للعميل'}
                  </span>
                </button>
              ) : (
                <p className="text-xs text-slate-400 text-center">
                  لا تملك صلاحية تعديل العملاء لإرسال الحملات البريدية.
                </p>
              )}
            </form>

            {/* Live Personalized Preview */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand-600" />
                    <span>معاينة المنتجات المقترحة تلقائياً</span>
                  </h3>
                  {previewCustomer ? (
                    <p className="text-xs text-slate-500 mt-0.5">
                      للعميل: <strong className="text-slate-900">{previewCustomer.name}</strong> ({previewCustomer.email}) · رصيد الولاء:{' '}
                      <strong className="font-mono text-amber-700">{previewCustomer.loyaltyPoints || 0} نقطة</strong>
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400 mt-0.5">اختر عميلاً مسجلاً لمعاينة ترشيحاته المخصصة</p>
                  )}
                </div>
                {previewCategories.length > 0 && (
                  <div className="text-[11px] text-slate-500">
                    اهتمامات العميل:{' '}
                    <strong className="text-brand-700">{previewCategories.join('، ')}</strong>
                  </div>
                )}
              </div>

              {loadingPreview ? (
                <div className="py-12 text-center text-xs text-slate-400">جاري تحليل اهتمامات العميل...</div>
              ) : !previewCustomer ? (
                <div className="py-12 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                  بمجرد إنشاء العملاء لحساباتهم وتصفحهم للمتجر، ستظهر هنا المنتجات المرشحة لكل مشترك تلقائياً.
                </div>
              ) : previewRecs.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                  لا توجد منتجات متوفرة في المخزون للترشيح حالياً.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {previewRecs.slice(0, 4).map((item) => {
                    const effectivePrice = getEffectivePrice(item.product);
                    return (
                      <div
                        key={item.product.id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70"
                      >
                        <img
                          src={item.product.image}
                          alt={item.product.name}
                          className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs text-slate-900 truncate">{item.product.name}</div>
                          <div className="text-[11px] text-brand-700 font-semibold mt-0.5 truncate">
                            {item.reason}
                          </div>
                          <div className="flex items-center gap-2 mt-1 font-mono text-xs tabular-nums">
                            <span className="font-extrabold text-slate-900">
                              {effectivePrice.toFixed(2)} {settings.currency}
                            </span>
                            {effectivePrice < item.product.price && (
                              <span className="text-[11px] text-slate-400 line-through">
                                {item.product.price.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sent Email Campaigns Log */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">سجل إيميلات المقترحات المُرسلة</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  تظهر هذه الرسائل أيضاً مباشرة في صندوق رسائل المقترحات داخل حساب كل مشترك.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-500 tabular-nums">
                {campaigns.length} رسالة
              </span>
            </div>

            {loadingCampaigns ? (
              <div className="py-10 text-center text-xs text-slate-400">جاري تحميل سجل الإيميلات...</div>
            ) : campaigns.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                لم يتم إرسال أي حملة مقترحات بعد. اختر مشتركاً أو أرسل لجميع المشتركين من النموذج أعلاه.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {campaigns.map((camp) => (
                  <div key={camp.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">{camp.subject}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs font-semibold text-brand-700">
                          {camp.recipientName || 'عميل'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                          {camp.recipientEmail}
                        </span>
                      </div>
                      {camp.messageIntro && (
                        <p className="text-xs text-slate-500 line-clamp-1">{camp.messageIntro}</p>
                      )}
                      {camp.products.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {camp.products.map((p) => (
                            <span
                              key={p.id}
                              className="text-[11px] text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md font-medium"
                            >
                              {p.name} ({p.price.toFixed(2)} {settings.currency})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="text-left md:text-left shrink-0 text-[11px] text-slate-400 font-mono tabular-nums">
                      <div>{camp.createdAt}</div>
                      {camp.sentBy && <div className="font-sans text-slate-500">بواسطة: {camp.sentBy}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-base">
                {editing ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اسم العميل</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:border-brand-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">العنوان</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: عميل دائم، مقاس مفضل..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {submitting ? 'جاري الحفظ...' : 'حفظ البيانات'}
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

      {/* Loyalty Points Management & History Modal */}
      {pointsCustomer && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 text-base">نقاط ولاء العميل: {pointsCustomer.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  الرصيد الحالي:{' '}
                  <strong className="font-mono text-amber-700">{pointsCustomer.loyaltyPoints} نقطة</strong> · تعادل{' '}
                  <strong className="font-mono text-slate-900">
                    {(pointsCustomer.loyaltyPoints * settings.loyaltyRedeemRate).toFixed(2)} {settings.currency}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPointsCustomer(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {canEdit && (
                <form onSubmit={handleAdjustPoints} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">تعديل رصيد النقاط يدوياً</span>
                    <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setAdjustMode('add')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                          adjustMode === 'add' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        <Plus className="w-3 h-3" />
                        <span>إضافة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustMode('deduct')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                          adjustMode === 'deduct' ? 'bg-rose-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        <Minus className="w-3 h-3" />
                        <span>خصم</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      step="1"
                      required
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder="عدد النقاط"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-brand-600"
                    />
                    <input
                      type="text"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="السبب (مثال: مكافأة موسمية)"
                      className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingPoints}
                    className={`w-full py-2 rounded-xl text-white text-xs font-bold transition-colors disabled:opacity-60 ${
                      adjustMode === 'add' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {savingPoints
                      ? 'جاري التنفيذ...'
                      : adjustMode === 'add'
                      ? 'تأكيد إضافة النقاط'
                      : 'تأكيد خصم النقاط'}
                  </button>
                </form>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700">سجل حركات النقاط</h4>
                {loadingLogs ? (
                  <p className="text-xs text-slate-400 py-4 text-center">جاري تحميل السجل...</p>
                ) : pointsLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center bg-slate-50 rounded-xl border border-slate-100">
                    لا توجد حركات نقاط مسجلة لهذا العميل بعد.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {pointsLogs.map((log) => (
                      <div key={log.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">{log.reason}</p>
                          <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">{log.createdAt}</p>
                        </div>
                        <span
                          className={`font-mono font-extrabold whitespace-nowrap tabular-nums ${
                            log.delta >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {log.delta > 0 ? `+${log.delta}` : log.delta}
                        </span>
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
