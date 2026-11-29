import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  KeyRound,
  Lock,
  PauseCircle,
  PlayCircle,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_GROUPS,
  getDefaultPermissionsForRole,
  type PermissionKey,
} from '../../../shared/permissions';
import type { SafeUser, UserRole } from '../../types';

interface PermissionsTabProps {
  users: SafeUser[];
  onRefresh: () => void;
}

const ROLE_PRESETS: {
  id: string;
  label: string;
  role: UserRole;
  description: string;
  permissions: PermissionKey[];
}[] = [
  {
    id: 'cashier_basic',
    label: 'كاشير مقيّد (بيع فقط)',
    role: 'كاشير ومبيعات',
    description: 'نقطة البيع وعرض الفواتير فقط — بدون خصم يدوي أو مرتجع أو حذف فواتير أو تقارير مالية',
    permissions: ['pos.sell', 'invoices.view', 'inventory.view', 'customers.view'],
  },
  {
    id: 'cashier_standard',
    label: 'كاشير ومبيعات معتمد',
    role: 'كاشير ومبيعات',
    description: 'البيع والخصم والمرتجعات والعملاء والدعم — مع منع حذف الفواتير وحجب التقارير المالية',
    permissions: getDefaultPermissionsForRole('كاشير ومبيعات'),
  },
  {
    id: 'warehouse_standard',
    label: 'مسؤول مخازن وتوصيل',
    role: 'مسؤول مخزن وتوصيل',
    description: 'تحديث المخزون وتزويد الكميات وإدارة التوصيل وتقرير الطلب — بدون تقارير مالية أو حذف',
    permissions: getDefaultPermissionsForRole('مسؤول مخزن وتوصيل'),
  },
];

const KEY_RESTRICTIONS: { key: PermissionKey; allowedLabel: string; blockedLabel: string }[] = [
  { key: 'invoices.delete', allowedLabel: 'حذف الفواتير: مسموح', blockedLabel: 'حذف الفواتير: ممنوع' },
  { key: 'reports.financial', allowedLabel: 'التقارير المالية: متاح', blockedLabel: 'التقارير المالية: مقيّد' },
  { key: 'accounting.view', allowedLabel: 'المحاسبة والخزينة: متاح', blockedLabel: 'المحاسبة: مقيّد' },
  { key: 'inventory.delete', allowedLabel: 'حذف المنتجات: مسموح', blockedLabel: 'حذف المنتجات: ممنوع' },
];

export function PermissionsTab({ users, onRefresh }: PermissionsTabProps) {
  const { user: currentUser, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'الكل' | UserRole>('الكل');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SafeUser | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('كاشير ومبيعات');
  const [isActive, setIsActive] = useState(true);
  const [selectedPermissions, setSelectedPermissions] = useState<Set<PermissionKey>>(
    () => new Set(getDefaultPermissionsForRole('كاشير ومبيعات'))
  );
  const [saving, setSaving] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState<number | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<SafeUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isCurrentSystemAdmin = currentUser?.role === 'مدير النظام';

  const stats = useMemo(() => {
    const total = users.length;
    const cashiers = users.filter((u) => u.role === 'كاشير ومبيعات').length;
    const warehouse = users.filter((u) => u.role === 'مسؤول مخزن وتوصيل').length;
    const suspended = users.filter((u) => !u.isActive).length;
    return { total, cashiers, warehouse, suspended };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'الكل' && u.role !== roleFilter) return false;
      if (q && !u.fullName.toLowerCase().includes(q) && !u.username.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [users, searchQuery, roleFilter]);

  function openCreateModal(presetRole: UserRole = 'كاشير ومبيعات') {
    setEditingUser(null);
    setFullName('');
    setUsername('');
    setPassword('');
    setRole(presetRole);
    setIsActive(true);
    setSelectedPermissions(new Set(getDefaultPermissionsForRole(presetRole)));
    setModalOpen(true);
  }

  function openEditModal(u: SafeUser) {
    setEditingUser(u);
    setFullName(u.fullName);
    setUsername(u.username);
    setPassword('');
    setRole(u.role);
    setIsActive(u.isActive);
    setSelectedPermissions(
      new Set(u.role === 'مدير النظام' ? ALL_PERMISSION_KEYS : u.permissions)
    );
    setModalOpen(true);
  }

  function handleRoleChange(nextRole: UserRole) {
    setRole(nextRole);
    if (nextRole === 'مدير النظام') {
      setSelectedPermissions(new Set(ALL_PERMISSION_KEYS));
    } else if (!editingUser || editingUser.role !== nextRole) {
      setSelectedPermissions(new Set(getDefaultPermissionsForRole(nextRole)));
    }
  }

  function applyPreset(preset: (typeof ROLE_PRESETS)[number]) {
    setRole(preset.role);
    setSelectedPermissions(new Set(preset.permissions));
  }

  function togglePermission(key: PermissionKey) {
    if (role === 'مدير النظام') return;
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function toggleGroup(groupKeys: PermissionKey[]) {
    if (role === 'مدير النظام') return;
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      const allSelected = groupKeys.every((k) => next.has(k));
      if (allSelected) {
        groupKeys.forEach((k) => next.delete(k));
      } else {
        groupKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  }

  function clearSensitivePermissions() {
    if (role === 'مدير النظام') return;
    const sensitiveKeys = new Set<PermissionKey>(
      PERMISSION_GROUPS.flatMap((g) => g.items.filter((i) => i.sensitive).map((i) => i.key))
    );
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      sensitiveKeys.forEach((k) => next.delete(k));
      return next;
    });
  }

  async function handleSubmitUser(e: React.FormEvent) {
    e.preventDefault();
    const permsArray =
      role === 'مدير النظام' ? [...ALL_PERMISSION_KEYS] : Array.from(selectedPermissions);

    if (role !== 'مدير النظام' && permsArray.length === 0) {
      showToast('يرجى تحديد صلاحية واحدة على الأقل للموظف', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        const res = await api.updateUser(editingUser.id, {
          fullName: fullName.trim(),
          username: username.trim(),
          password: password.trim() || undefined,
          role,
          permissions: permsArray,
          isActive,
        });
        refreshUser(res.user);
        showToast(`تم تحديث حساب وصلاحيات "${res.user.fullName}" بنجاح`, 'success');
      } else {
        const res = await api.createUser({
          fullName: fullName.trim(),
          username: username.trim(),
          password: password.trim(),
          role,
          permissions: permsArray,
          isActive,
        });
        showToast(`تم إنشاء الحساب الفرعي "${res.user.fullName}" بنجاح`, 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ بيانات الموظف', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(u: SafeUser) {
    if (currentUser?.id === u.id) {
      showToast('لا يمكنك تعطيل حسابك النشط حالياً', 'warning');
      return;
    }
    setTogglingUserId(u.id);
    try {
      await api.updateUser(u.id, {
        fullName: u.fullName,
        username: u.username,
        role: u.role,
        permissions: u.permissions,
        isActive: !u.isActive,
      });
      showToast(
        u.isActive
          ? `تم إيقاف حساب "${u.fullName}" وإنهاء جلساته النشطة`
          : `تم إعادة تفعيل حساب "${u.fullName}" بنجاح`,
        u.isActive ? 'warning' : 'success'
      );
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تغيير حالة الحساب', 'error');
    } finally {
      setTogglingUserId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteUser) return;
    setDeleting(true);
    try {
      await api.deleteUser(confirmDeleteUser.id);
      showToast(`تم حذف حساب "${confirmDeleteUser.fullName}" نهائياً`, 'info');
      setConfirmDeleteUser(null);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف المستخدم', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Quick Create Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-extrabold text-slate-900">
              إدارة الحسابات الفرعية وصلاحيات الموظفين
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            أنشئ حسابات مستقلة لموظفي الكاشير والمخازن وحدد بدقة ما يُسمح لكل موظف بالوصول إليه، مثل منع حذف الفواتير أو حجب التقارير المالية والأرباح.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openCreateModal('كاشير ومبيعات')}
            className="px-4 py-2.5 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة حساب كاشير</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('مسؤول مخزن وتوصيل')}
            className="px-4 py-2.5 rounded-xl border border-slate-300 hover:border-brand-600 hover:text-brand-700 bg-white text-slate-800 text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة مسؤول مخازن</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي الحسابات</p>
            <p className="text-xl font-extrabold font-mono text-slate-900 mt-1">{stats.total}</p>
          </div>
          <Users className="w-5 h-5 text-slate-400" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">موظفو الكاشير والمبيعات</p>
            <p className="text-xl font-extrabold font-mono text-brand-700 mt-1">{stats.cashiers}</p>
          </div>
          <Shield className="w-5 h-5 text-brand-500" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">مسؤولو المخازن والتوصيل</p>
            <p className="text-xl font-extrabold font-mono text-slate-900 mt-1">{stats.warehouse}</p>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">الحسابات الموقوفة</p>
            <p className={`text-xl font-extrabold font-mono mt-1 ${stats.suspended > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
              {stats.suspended}
            </p>
          </div>
          <Lock className="w-5 h-5 text-rose-500" />
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['الكل', 'مدير النظام', 'كاشير ومبيعات', 'مسؤول مخزن وتوصيل'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                roleFilter === r
                  ? 'bg-[#13111C] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث بالاسم أو اسم المستخدم..."
            className="w-full pr-9 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-brand-600"
          />
        </div>
      </div>

      {/* Staff Accounts Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {filteredUsers.length === 0 ? (
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-400">
            لا توجد حسابات مطابقة لنتائج البحث
          </div>
        ) : (
          filteredUsers.map((u) => {
            const isCurrent = currentUser?.id === u.id;
            const isSysAdmin = u.role === 'مدير النظام';
            const permsSet = new Set<PermissionKey>(isSysAdmin ? ALL_PERMISSION_KEYS : u.permissions);
            const canEditTarget = !isSysAdmin || isCurrentSystemAdmin;

            return (
              <div
                key={u.id}
                className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  u.isActive ? 'border-slate-200' : 'border-rose-200 bg-rose-50/20'
                }`}
              >
                <div className="space-y-3">
                  {/* Top identity row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-extrabold text-slate-900 truncate">{u.fullName}</h4>
                        {isCurrent && (
                          <span className="text-[11px] font-bold text-emerald-700">· جلستك الحالية</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-700">@{u.username}</span>
                        <span>·</span>
                        <span className="font-semibold text-slate-700">{u.role}</span>
                        <span>·</span>
                        <span className={`font-bold ${u.isActive ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {u.isActive ? 'نشط' : 'موقوف'}
                        </span>
                      </p>
                    </div>

                    <div className="text-left shrink-0 tabular-nums">
                      <span className="text-xs font-mono font-extrabold text-slate-900">
                        {permsSet.size} / {ALL_PERMISSION_KEYS.length}
                      </span>
                      <p className="text-[10px] text-slate-400">صلاحية مفعّلة</p>
                    </div>
                  </div>

                  {/* Sensitive Restrictions Audit Grid */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                    {KEY_RESTRICTIONS.map((item) => {
                      const granted = permsSet.has(item.key);
                      return (
                        <div
                          key={item.key}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                            granted
                              ? 'bg-emerald-50/60 border-emerald-200/70 text-emerald-800'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          {granted ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <Lock className="w-3 h-3 text-rose-500 shrink-0" />
                          )}
                          <span className="truncate">{granted ? item.allowedLabel : item.blockedLabel}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Summary of allowed groups */}
                  <div className="text-[11px] text-slate-500 leading-relaxed">
                    <span className="font-bold text-slate-700">الأقسام المتاحة: </span>
                    {PERMISSION_GROUPS.map((group) => {
                      const count = group.items.filter((i) => permsSet.has(i.key)).length;
                      if (count === 0) return null;
                      return `${group.title} (${count}/${group.items.length})`;
                    })
                      .filter(Boolean)
                      .join(' · ') || 'لا توجد صلاحيات مفعّلة'}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!canEditTarget}
                    onClick={() => openEditModal(u)}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-brand-600 disabled:opacity-40 text-white text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>تخصيص الصلاحيات والبيانات</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {!isCurrent && canEditTarget && (
                      <button
                        type="button"
                        disabled={togglingUserId === u.id}
                        onClick={() => handleToggleActive(u)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                          u.isActive
                            ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                            : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {u.isActive ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>إيقاف مؤقت</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>إعادة تفعيل</span>
                          </>
                        )}
                      </button>
                    )}

                    {!isCurrent && users.length > 1 && canEditTarget && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUser(u)}
                        className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-rose-600 inline-flex items-center justify-center transition-colors"
                        aria-label={`حذف ${u.fullName}`}
                        title="حذف الحساب نهائياً"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Sub-Account & Permissions Matrix Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  {editingUser ? `تعديل صلاحيات: ${editingUser.fullName}` : 'إنشاء حساب موظف جديد وتحديد صلاحياته'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  يتم تطبيق الصلاحيات فوراً على الخادم ولوحة التحكم بمجرد الحفظ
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

            {/* Modal Form Body */}
            <form onSubmit={handleSubmitUser} className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Account Credentials Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">الاسم الكامل للموظف</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثال: أحمد الكاشير"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">اسم المستخدم (للدخول)</label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="cashier.ahmed"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-left focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {editingUser ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)' : 'كلمة المرور'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">الدور الوظيفي</label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                  >
                    <option value="كاشير ومبيعات">كاشير ومبيعات (حساب فرعي)</option>
                    <option value="مسؤول مخزن وتوصيل">مسؤول مخزن وتوصيل (حساب فرعي)</option>
                    {isCurrentSystemAdmin && <option value="مدير النظام">مدير النظام (صلاحيات كاملة)</option>}
                  </select>
                </div>
              </div>

              {/* Active Status Toggle */}
              {(!editingUser || editingUser.id !== currentUser?.id) && (
                <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-900">حالة الحساب (تفعيل الدخول)</p>
                    <p className="text-[11px] text-slate-500">
                      عند إيقاف التفعيل يُمنع الموظف من الدخول فوراً وتُنهى أي جلسة مفتوحة له
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                </label>
              )}

              {/* Permissions Matrix */}
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900">مصفوفة الصلاحيات التفصيلية</h4>
                    <p className="text-xs text-slate-500">
                      {role === 'مدير النظام'
                        ? 'حساب مدير النظام يمتلك كافة الصلاحيات تلقائياً (20/20).'
                        : `تم اختيار ${selectedPermissions.size} من أصل ${ALL_PERMISSION_KEYS.length} صلاحية`}
                    </p>
                  </div>

                  {role !== 'مدير النظام' && (
                    <button
                      type="button"
                      onClick={clearSensitivePermissions}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>تعطيل جميع الصلاحيات الحساسة</span>
                    </button>
                  )}
                </div>

                {/* Quick Presets */}
                {role !== 'مدير النظام' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {ROLE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className="p-3 rounded-xl border border-slate-200 hover:border-brand-500 hover:bg-brand-50/40 text-right transition-colors space-y-1"
                      >
                        <p className="text-xs font-bold text-slate-900">{preset.label}</p>
                        <p className="text-[11px] text-slate-500 leading-snug">{preset.description}</p>
                      </button>
                    ))}
                  </div>
                )}

                {/* Grouped Checkboxes */}
                <div className="space-y-3">
                  {PERMISSION_GROUPS.map((group) => {
                    const groupKeys = group.items.map((i) => i.key);
                    const selectedInGroup = groupKeys.filter((k) =>
                      role === 'مدير النظام' ? true : selectedPermissions.has(k)
                    ).length;
                    const allInGroup = selectedInGroup === groupKeys.length;

                    return (
                      <div key={group.id} className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                          <div>
                            <h5 className="text-xs font-extrabold text-slate-900">{group.title}</h5>
                            <p className="text-[11px] text-slate-500">{group.subtitle}</p>
                          </div>
                          {role !== 'مدير النظام' && (
                            <button
                              type="button"
                              onClick={() => toggleGroup(groupKeys)}
                              className="text-[11px] font-bold text-brand-700 hover:text-brand-800 whitespace-nowrap"
                            >
                              {allInGroup ? 'إلغاء القسم' : 'تحديد القسم'} ({selectedInGroup}/{groupKeys.length})
                            </button>
                          )}
                        </div>

                        <div className="divide-y divide-slate-100">
                          {group.items.map((item) => {
                            const checked = role === 'مدير النظام' || selectedPermissions.has(item.key);
                            return (
                              <label
                                key={item.key}
                                className={`px-4 py-2.5 flex items-start justify-between gap-3 transition-colors ${
                                  role === 'مدير النظام'
                                    ? 'opacity-70 cursor-not-allowed'
                                    : 'cursor-pointer hover:bg-slate-50/80'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-slate-900">{item.label}</span>
                                    {item.sensitive && (
                                      <span className="text-[10px] font-bold text-rose-600">· صلاحية حساسة</span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-0.5">{item.description}</p>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={role === 'مدير النظام'}
                                  onChange={() => togglePermission(item.key)}
                                  className="mt-1 w-4 h-4 accent-brand-600 rounded shrink-0"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sticky-feeling Modal Actions */}
              <div className="flex gap-2 pt-3 border-t border-slate-200">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {saving ? 'جاري الحفظ...' : editingUser ? 'حفظ التعديلات والصلاحيات' : 'إنشاء الحساب وتفعيل الصلاحيات'}
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-rose-600">
                <Trash2 className="w-5 h-5" />
                <h3 className="font-extrabold text-base text-slate-900">تأكيد حذف الحساب</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                هل أنت متأكد من حذف حساب الموظف{' '}
                <strong className="text-slate-900">{confirmDeleteUser.fullName}</strong> (
                <span className="font-mono">{confirmDeleteUser.username}</span>) نهائياً؟ سيتم إنهاء أي جلسة مفتوحة له فوراً.
              </p>
              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition-colors"
                >
                  {deleting ? 'جاري الحذف...' : 'نعم، حذف الحساب'}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteUser(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
