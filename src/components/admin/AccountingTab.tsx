import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, Plus, Scale, X } from 'lucide-react';
import { api, exportToCsv } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { AppSettings, Transaction, TransactionType } from '../../types';

interface AccountingTabProps {
  transactions: Transaction[];
  settings: AppSettings;
  isAdmin: boolean;
  onRefresh: () => void;
}

export function AccountingTab({ transactions, settings, isAdmin, onRefresh }: AccountingTabProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'الكل' | TransactionType>('الكل');
  const [modalOpen, setModalOpen] = useState(false);

  const [type, setType] = useState<TransactionType>('صادر');
  const [category, setCategory] = useState('بضائع ومشتريات');
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const totalIn = transactions.filter((t) => t.type === 'وارد').reduce((s, t) => s + t.amount, 0);
  const totalOut = transactions.filter((t) => t.type === 'صادر').reduce((s, t) => s + t.amount, 0);
  const netBalance = totalIn - totalOut;

  const filtered = transactions.filter((t) => filter === 'الكل' || t.type === filter);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createTransaction({
        type,
        category,
        desc,
        amount: Number(amount),
      });
      setModalOpen(false);
      setAmount('');
      setDesc('');
      showToast('تم تسجيل القيد المالي بنجاح', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ القيد', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportCsv() {
    exportToCsv(
      `modana_accounting_${new Date().toISOString().split('T')[0]}.csv`,
      ['رقم القيد', 'التاريخ', 'النوع', 'التصنيف', 'البيان', 'المبلغ'],
      filtered.map((t) => [t.id, t.date, t.type, t.category, t.desc, t.type === 'وارد' ? t.amount : -t.amount])
    );
    showToast('تم تصدير السجل المحاسبي بصيغة CSV', 'success');
  }

  return (
    <div className="space-y-6">
      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي المبالغ الواردة</p>
            <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1">
              {totalIn.toFixed(2)} {settings.currency}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">مبيعات الكاشير · التوصيل · إيرادات</p>
          </div>
          <ArrowDownLeft className="w-6 h-6 text-emerald-600" />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">إجمالي المبالغ الصادرة</p>
            <p className="text-2xl font-extrabold font-mono text-rose-700 mt-1">
              {totalOut.toFixed(2)} {settings.currency}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">توريد بضائع · مصاريف · مرتجعات</p>
          </div>
          <ArrowUpRight className="w-6 h-6 text-rose-600" />
        </div>

        <div className="bg-[#13111C] text-white rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-300">صافي رصيد الخزينة</p>
            <p className="text-2xl font-extrabold font-mono mt-1">
              {netBalance.toFixed(2)} {settings.currency}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">الوارد مطروحاً منه الصادر</p>
          </div>
          <Scale className="w-6 h-6 text-brand-400" />
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['الكل', 'وارد', 'صادر'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilter(t)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                filter === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'الكل' ? 'جميع الحركات' : t === 'وارد' ? 'الوارد (+)' : 'الصادر (-)'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-[#13111C] hover:bg-brand-600 text-white text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل حركة مالية</span>
            </button>
          )}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="py-3 px-4 font-semibold">رقم القيد</th>
                <th className="py-3 px-4 font-semibold">التاريخ</th>
                <th className="py-3 px-4 font-semibold">النوع</th>
                <th className="py-3 px-4 font-semibold">التصنيف</th>
                <th className="py-3 px-4 font-semibold">البيان / التفاصيل</th>
                <th className="py-3 px-4 font-semibold">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                    لا توجد قيود مالية
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const isIn = t.type === 'وارد';
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700">{t.id}</td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">{t.date}</td>
                      <td className="py-3 px-4">
                        <span className={`text-xs font-bold ${isIn ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {isIn ? 'وارد (+)' : 'صادر (-)'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-800">{t.category}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{t.desc}</td>
                      <td
                        className={`py-3 px-4 font-mono font-bold tabular-nums whitespace-nowrap ${
                          isIn ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {t.amount.toFixed(2)} {settings.currency}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Transaction Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-base">تسجيل قيد مالي جديد</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">نوع الحركة المالية</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as TransactionType)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:border-brand-600"
                >
                  <option value="صادر">مبلغ صادر (مصروفات / شراء بضاعة)</option>
                  <option value="وارد">مبلغ وارد (إيراد إضافي / رأس مال)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">التصنيف</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                  >
                    <option value="بضائع ومشتريات">بضائع ومشتريات</option>
                    <option value="إيجار وفواتير">إيجار وفواتير</option>
                    <option value="رواتب وأجور">رواتب وأجور</option>
                    <option value="تغليف وشحن">تغليف وشحن</option>
                    <option value="إيرادات أخرى">إيرادات أخرى</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ ({settings.currency})</label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">البيان / الوصف</label>
                <input
                  type="text"
                  required
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="مثال: فاتورة شراء تشكيلة جديدة"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-brand-600"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-[#13111C] hover:bg-brand-600 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors"
                >
                  {submitting ? 'جاري الحفظ...' : 'حفظ القيد المحاسبي'}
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
