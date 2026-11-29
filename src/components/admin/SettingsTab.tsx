import React, { useEffect, useState } from 'react';
import { Database, Download, Settings, ShieldCheck, Upload } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { AppSettings } from '../../types';

interface SettingsTabProps {
  settings: AppSettings;
  canManageSettings: boolean;
  canManageUsers: boolean;
  usersCount: number;
  onOpenPermissions?: () => void;
  onRefresh: () => void;
}

export function SettingsTab({
  settings,
  canManageSettings,
  canManageUsers,
  usersCount,
  onOpenPermissions,
  onRefresh,
}: SettingsTabProps) {
  const { showToast } = useToast();

  const [storeName, setStoreName] = useState(settings.storeName);
  const [currency, setCurrency] = useState(settings.currency);
  const [lowStockThreshold, setLowStockThreshold] = useState(settings.lowStockThreshold);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter);
  const [deliveryFeeCity, setDeliveryFeeCity] = useState(settings.deliveryFeeCity);
  const [deliveryFeeSuburb, setDeliveryFeeSuburb] = useState(settings.deliveryFeeSuburb);
  const [deliveryFeeProvince, setDeliveryFeeProvince] = useState(settings.deliveryFeeProvince);
  const [savingSettings, setSavingSettings] = useState(false);

  const [dbStats, setDbStats] = useState<{
    fileName: string;
    sizeBytes: number;
    counts: { products: number; invoices: number; orders: number; transactions: number; customers: number };
  } | null>(null);

  const [importingDb, setImportingDb] = useState(false);

  useEffect(() => {
    setStoreName(settings.storeName);
    setCurrency(settings.currency);
    setLowStockThreshold(settings.lowStockThreshold);
    setReceiptFooter(settings.receiptFooter);
    setDeliveryFeeCity(settings.deliveryFeeCity);
    setDeliveryFeeSuburb(settings.deliveryFeeSuburb);
    setDeliveryFeeProvince(settings.deliveryFeeProvince);
  }, [settings]);

  useEffect(() => {
    if (!canManageSettings) return;
    api
      .getAdminSettings()
      .then((res) => setDbStats(res.dbStats))
      .catch(() => {});
  }, [settings, canManageSettings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.updateSettings({
        ...settings,
        storeName: storeName.trim(),
        currency: currency.trim(),
        lowStockThreshold: Number(lowStockThreshold) || 4,
        receiptFooter: receiptFooter.trim(),
        deliveryFeeCity: Number(deliveryFeeCity) || 0,
        deliveryFeeSuburb: Number(deliveryFeeSuburb) || 0,
        deliveryFeeProvince: Number(deliveryFeeProvince) || 0,
      });
      showToast('تم حفظ الإعدادات العامة في SQLite بنجاح', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleExportSqlite() {
    try {
      const blob = await api.exportDatabase();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `modana_shop_db_${new Date().toISOString().split('T')[0]}.sqlite`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('تم تحميل ملف قاعدة بيانات SQLite بنجاح', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر التصدير', 'error');
    }
  }

  async function handleImportSqlite(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingDb(true);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const res = await api.importDatabase(btoa(binary));
      showToast(`تم استيراد ${res.imported.products} منتج و ${res.imported.transactions} قيد مالي بنجاح`, 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'الملف غير صالح', 'error');
    } finally {
      setImportingDb(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6">
      {/* Shortcut banner to Dedicated Permissions Tab */}
      {canManageUsers && onOpenPermissions && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">إدارة الحسابات الفرعية والصلاحيات</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                عدد الحسابات المسجلة: <strong className="font-mono text-slate-800">{usersCount}</strong> · يمكنك إنشاء حسابات الكاشير والمخازن وتخصيص الصلاحيات التفصيلية لكل موظف.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPermissions}
            className="px-4 py-2.5 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            فتح إدارة الصلاحيات والموظفين
          </button>
        </div>
      )}

      {/* General Settings */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
          <Settings className="w-4 h-4 text-brand-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">الإعدادات العامة للمتجر والتوصيل</h3>
            <p className="text-xs text-slate-500">تخصيص اسم المتجر، العملة، حد التنبيه، وأجور التوصيل</p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">اسم المتجر</label>
              <input
                type="text"
                required
                disabled={!canManageSettings}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">رمز العملة</label>
              <input
                type="text"
                required
                disabled={!canManageSettings}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">حد التنبيه</label>
              <input
                type="number"
                min={1}
                required
                disabled={!canManageSettings}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">توصيل المدينة</label>
              <input
                type="number"
                min={0}
                step="0.5"
                required
                disabled={!canManageSettings}
                value={deliveryFeeCity}
                onChange={(e) => setDeliveryFeeCity(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">توصيل الضواحي</label>
              <input
                type="number"
                min={0}
                step="0.5"
                required
                disabled={!canManageSettings}
                value={deliveryFeeSuburb}
                onChange={(e) => setDeliveryFeeSuburb(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">توصيل المحافظات</label>
              <input
                type="number"
                min={0}
                step="0.5"
                required
                disabled={!canManageSettings}
                value={deliveryFeeProvince}
                onChange={(e) => setDeliveryFeeProvince(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نص تذييل الفاتورة المطبوعة</label>
            <input
              type="text"
              disabled={!canManageSettings}
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm disabled:opacity-60"
            />
          </div>

          {canManageSettings && (
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full sm:w-auto px-6 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
            >
              {savingSettings ? 'جاري الحفظ...' : 'حفظ الإعدادات العامة'}
            </button>
          )}
        </form>
      </div>

      {/* Local SQLite Database Card */}
      <div className="bg-[#13111C] text-white rounded-2xl p-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-brand-400" />
            <h3 className="text-base font-extrabold">
              قاعدة البيانات المحلية SQLite ({dbStats?.fileName || 'modana_shop_db'})
            </h3>
          </div>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            يتم حفظ جميع الجداول (المنتجات، الفواتير، الطلبات، العملاء، الحسابات والصلاحيات، والقيود المحاسبية) مباشرة في ملف قاعدة بيانات SQLite محلي على الخادم مع دعم النسخ الاحتياطي والاستيراد.
          </p>
          {dbStats && (
            <p className="text-xs text-slate-400 font-mono tabular-nums pt-1">
              الحجم: {(dbStats.sizeBytes / 1024).toFixed(1)} KB · المنتجات: {dbStats.counts.products} · الفواتير:{' '}
              {dbStats.counts.invoices} · الطلبات: {dbStats.counts.orders} · العملاء: {dbStats.counts.customers}
            </p>
          )}
        </div>

        {canManageSettings && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleExportSqlite}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>تحميل نسخة (.sqlite)</span>
            </button>

            <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs transition-colors flex items-center gap-2 whitespace-nowrap">
              <Upload className="w-4 h-4 text-brand-400" />
              <span>{importingDb ? 'جاري الاستيراد...' : 'استيراد ملف (.sqlite)'}</span>
              <input
                type="file"
                accept=".sqlite,.db,.sqlite3"
                disabled={importingDb}
                onChange={handleImportSqlite}
                className="hidden"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
