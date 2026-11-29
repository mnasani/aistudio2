import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  Eye,
  FileDown,
  History,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { api, exportToCsv } from '../../lib/api';
import { exportInvoicesReportPdf, exportSingleInvoicePdf } from '../../lib/pdfExport';
import { useToast } from '../../context/ToastContext';
import type { AppSettings, Invoice, InvoiceStatus } from '../../types';

interface InvoicesTabProps {
  invoices: Invoice[];
  settings: AppSettings;
  canRefund: boolean;
  canDelete: boolean;
  onViewReceipt: (invoice: Invoice) => void;
  onRefresh: () => void;
}

type StatusFilter = 'الكل' | InvoiceStatus;

function calculateReturnPreview(invoice: Invoice, selectedQtys: Record<number, number>) {
  let selectedPieces = 0;
  let grossReturned = 0;
  let allRemainingSelected = true;
  let totalRemainingBefore = 0;

  for (const item of invoice.items) {
    const itemId = item.id ?? 0;
    const returnedBefore = item.returnedQty ?? 0;
    const remaining = Math.max(0, item.qty - returnedBefore);
    totalRemainingBefore += remaining;

    const chosen = Math.min(remaining, Math.max(0, selectedQtys[itemId] || 0));
    selectedPieces += chosen;
    grossReturned += item.price * chosen;

    if (returnedBefore + chosen < item.qty) {
      allRemainingSelected = false;
    }
  }

  grossReturned = Number(grossReturned.toFixed(2));
  const alreadyReturned = Number(invoice.returnedAmount ?? 0);
  const remainingRefundable = Number(Math.max(0, invoice.total - alreadyReturned).toFixed(2));

  if (selectedPieces === 0) {
    return {
      selectedPieces: 0,
      totalRemainingBefore,
      grossReturned: 0,
      discountShare: 0,
      refundAmount: 0,
      willBeFullReturn: false,
    };
  }

  let refundAmount: number;
  if (allRemainingSelected) {
    refundAmount = remainingRefundable;
  } else {
    const netRatio = invoice.subtotal > 0 ? invoice.total / invoice.subtotal : 0;
    refundAmount = Math.min(remainingRefundable, Number((grossReturned * netRatio).toFixed(2)));
  }

  const discountShare = Number(Math.max(0, grossReturned - refundAmount).toFixed(2));

  return {
    selectedPieces,
    totalRemainingBefore,
    grossReturned,
    discountShare,
    refundAmount,
    willBeFullReturn: allRemainingSelected,
  };
}

export function InvoicesTab({ invoices, settings, canRefund, canDelete, onViewReceipt, onRefresh }: InvoicesTabProps) {
  const { showToast } = useToast();
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('الكل');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state for partial/full return or history inspection
  const [activeReturnInvoice, setActiveReturnInvoice] = useState<Invoice | null>(null);
  const [returnModalMode, setReturnModalMode] = useState<'return' | 'history'>('return');
  const [selectedQtys, setSelectedQtys] = useState<Record<number, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [exportingReportPdf, setExportingReportPdf] = useState(false);
  const [exportingInvoiceId, setExportingInvoiceId] = useState<string | null>(null);
  const [deleteConfirmInvoice, setDeleteConfirmInvoice] = useState<Invoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState(false);

  async function handleConfirmDeleteInvoice() {
    if (!deleteConfirmInvoice) return;
    setDeletingInvoice(true);
    try {
      await api.deleteInvoice(deleteConfirmInvoice.id);
      showToast(`تم حذف الفاتورة ${deleteConfirmInvoice.id} وإعادة كمياتها المتبقية للمخزون`, 'info');
      setDeleteConfirmInvoice(null);
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الفاتورة', 'error');
    } finally {
      setDeletingInvoice(false);
    }
  }

  const summary = useMemo(() => {
    let netSales = 0;
    let totalRefunded = 0;
    let partialCount = 0;
    let fullCount = 0;

    for (const inv of invoices) {
      const refunded = Number(inv.returnedAmount ?? 0);
      totalRefunded += refunded;
      if (inv.status === 'مسترجعة') {
        fullCount += 1;
      } else {
        netSales += Math.max(0, inv.total - refunded);
        if (inv.status === 'مسترجعة جزئياً') {
          partialCount += 1;
        }
      }
    }

    return {
      totalInvoices: invoices.length,
      netSales: Number(netSales.toFixed(2)),
      totalRefunded: Number(totalRefunded.toFixed(2)),
      partialCount,
      fullCount,
    };
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (dateFilter && inv.rawDate !== dateFilter) return false;
      if (statusFilter !== 'الكل' && inv.status !== statusFilter) return false;
      if (q && !inv.id.toLowerCase().includes(q) && !inv.customer.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [invoices, dateFilter, statusFilter, searchQuery]);

  const preview = useMemo(() => {
    if (!activeReturnInvoice) return null;
    return calculateReturnPreview(activeReturnInvoice, selectedQtys);
  }, [activeReturnInvoice, selectedQtys]);

  function openReturnModal(inv: Invoice, mode: 'return' | 'history' = 'return') {
    const initial: Record<number, number> = {};
    for (const item of inv.items) {
      if (item.id) initial[item.id] = 0;
    }
    setActiveReturnInvoice(inv);
    setReturnModalMode(mode);
    setSelectedQtys(initial);
    setReturnReason('');
  }

  function closeReturnModal() {
    if (submittingReturn) return;
    setActiveReturnInvoice(null);
    setSelectedQtys({});
    setReturnReason('');
  }

  function updateItemReturnQty(itemId: number, delta: number, maxQty: number) {
    setSelectedQtys((prev) => {
      const current = prev[itemId] || 0;
      const next = Math.min(maxQty, Math.max(0, current + delta));
      return { ...prev, [itemId]: next };
    });
  }

  function selectAllRemaining() {
    if (!activeReturnInvoice) return;
    const next: Record<number, number> = {};
    for (const item of activeReturnInvoice.items) {
      if (!item.id) continue;
      next[item.id] = Math.max(0, item.qty - (item.returnedQty ?? 0));
    }
    setSelectedQtys(next);
  }

  function clearAllSelections() {
    if (!activeReturnInvoice) return;
    const next: Record<number, number> = {};
    for (const item of activeReturnInvoice.items) {
      if (item.id) next[item.id] = 0;
    }
    setSelectedQtys(next);
  }

  async function handleSubmitReturn() {
    if (!activeReturnInvoice || !preview || preview.selectedPieces === 0) return;

    const payloadItems = activeReturnInvoice.items
      .filter((item) => item.id && (selectedQtys[item.id] || 0) > 0)
      .map((item) => ({
        itemId: item.id as number,
        qty: selectedQtys[item.id as number],
      }));

    if (payloadItems.length === 0) {
      showToast('يرجى تحديد قطعة واحدة على الأقل للاسترجاع', 'error');
      return;
    }

    setSubmittingReturn(true);
    try {
      const res = await api.returnInvoice(activeReturnInvoice.id, {
        items: payloadItems,
        reason: returnReason.trim(),
      });
      const kind = res.invoice.status === 'مسترجعة' ? 'مرتجع كلي' : 'مرتجع جزئي';
      showToast(
        `تم تنفيذ ${kind} للفاتورة ${activeReturnInvoice.id} بمبلغ ${res.returnRecord.amount.toFixed(2)} ${settings.currency} وإعادة القطع للمخزون`,
        'success'
      );
      setActiveReturnInvoice(null);
      setSelectedQtys({});
      setReturnReason('');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تنفيذ عملية المرتجع', 'error');
    } finally {
      setSubmittingReturn(false);
    }
  }

  function handleExportCsv() {
    exportToCsv(
      `modana_invoices_${new Date().toISOString().split('T')[0]}.csv`,
      [
        'رقم الفاتورة',
        'التاريخ',
        'العميل',
        'إجمالي القطع',
        'القطع المسترجعة',
        'طريقة الدفع',
        'الإجمالي الأصلي',
        'المبلغ المسترد',
        'صافي الفاتورة',
        'الحالة',
      ],
      filtered.map((inv) => {
        const totalQty = inv.items.reduce((s, i) => s + i.qty, 0);
        const returnedQty = inv.items.reduce((s, i) => s + (i.returnedQty ?? 0), 0);
        const refunded = Number(inv.returnedAmount ?? 0);
        const net = Number(Math.max(0, inv.total - refunded).toFixed(2));
        return [
          inv.id,
          inv.date,
          inv.customer,
          totalQty,
          returnedQty,
          inv.paymentMethod,
          inv.total,
          refunded,
          net,
          inv.status,
        ];
      })
    );
    showToast('تم تصدير سجل الفواتير والمرتجعات بصيغة CSV', 'success');
  }

  async function handleExportReportPdf() {
    if (filtered.length === 0) {
      showToast('لا توجد فواتير مطابقة لتصديرها', 'info');
      return;
    }
    setExportingReportPdf(true);
    try {
      await exportInvoicesReportPdf(filtered, settings, {
        statusFilter,
        dateFilter,
        searchQuery,
      });
      showToast(`تم تصدير ${filtered.length} فاتورة في ملف PDF`, 'success');
    } catch {
      showToast('تعذر تصدير سجل الفواتير إلى ملف PDF', 'error');
    } finally {
      setExportingReportPdf(false);
    }
  }

  async function handleExportSinglePdf(inv: Invoice) {
    if (exportingInvoiceId) return;
    setExportingInvoiceId(inv.id);
    try {
      await exportSingleInvoicePdf(inv, settings);
      showToast(`تم تصدير الفاتورة ${inv.id} بصيغة PDF`, 'success');
    } catch {
      showToast('تعذر تصدير الفاتورة إلى ملف PDF', 'error');
    } finally {
      setExportingInvoiceId(null);
    }
  }

  const statusTabs: StatusFilter[] = ['الكل', 'مكتملة', 'مسترجعة جزئياً', 'مسترجعة'];

  return (
    <div className="space-y-5">
      {/* Compact KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">إجمالي الفواتير</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{summary.totalInvoices}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">صافي المبيعات بعد المرتجعات</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1 font-mono tabular-nums">
            {summary.netSales.toFixed(2)} <span className="text-xs font-sans font-bold">{settings.currency}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">إجمالي المبالغ المستردة</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-1 font-mono tabular-nums">
            {summary.totalRefunded.toFixed(2)} <span className="text-xs font-sans font-bold">{settings.currency}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">حالة المرتجعات</p>
          <div className="mt-1.5 flex items-baseline gap-3 tabular-nums">
            <span className="text-sm font-extrabold text-amber-700">{summary.partialCount} جزئي</span>
            <span className="text-slate-300">·</span>
            <span className="text-sm font-extrabold text-rose-600">{summary.fullCount} كلي</span>
          </div>
        </div>
      </div>

      {/* Filters & actions bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {statusTabs.map((tab) => {
              const active = statusFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#13111C] text-white'
                      : 'bg-slate-100 hover:bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث برقم الفاتورة أو العميل..."
                className="pr-8 pl-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 w-48 sm:w-56 focus:outline-none focus:border-brand-600"
              />
            </div>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                مسح التاريخ
              </button>
            )}
            <button
              type="button"
              onClick={handleExportReportPdf}
              disabled={exportingReportPdf || filtered.length === 0}
              className="px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingReportPdf ? 'جاري التصدير...' : 'تصدير PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير CSV</span>
            </button>
          </div>
        </div>
        {!canDelete && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>حذف الفواتير نهائياً مقيّد لهذا الحساب وفق صلاحيات الإدارة.</span>
          </div>
        )}
      </div>

      {/* Invoices table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="py-3 px-4 font-semibold">رقم الفاتورة</th>
                <th className="py-3 px-4 font-semibold">التاريخ والوقت</th>
                <th className="py-3 px-4 font-semibold">العميل</th>
                <th className="py-3 px-4 font-semibold">القطع</th>
                <th className="py-3 px-4 font-semibold">الدفع</th>
                <th className="py-3 px-4 font-semibold">الحالة</th>
                <th className="py-3 px-4 font-semibold">الصافي / الإجمالي</th>
                <th className="py-3 px-4 font-semibold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400 text-xs">
                    لا توجد فواتير مطابقة للفلتر المحدد
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const totalItems = inv.items.reduce((s, i) => s + i.qty, 0);
                  const returnedItems = inv.items.reduce((s, i) => s + (i.returnedQty ?? 0), 0);
                  const remainingItems = Math.max(0, totalItems - returnedItems);
                  const returnedAmount = Number(inv.returnedAmount ?? 0);
                  const netTotal = Number(Math.max(0, inv.total - returnedAmount).toFixed(2));
                  const isFullyReturned = inv.status === 'مسترجعة';
                  const isPartiallyReturned = inv.status === 'مسترجعة جزئياً';
                  const hasReturns = (inv.returns?.length ?? 0) > 0 || returnedAmount > 0;

                  const statusClass = isFullyReturned
                    ? 'text-rose-600'
                    : isPartiallyReturned
                      ? 'text-amber-700'
                      : 'text-emerald-700';

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-slate-800 whitespace-nowrap">
                        {inv.id}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">{inv.date}</td>
                      <td className="py-3 px-4 text-xs font-bold text-slate-900">{inv.customer}</td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums whitespace-nowrap">
                        {returnedItems > 0 ? (
                          <div>
                            <span className="font-bold text-slate-900">{remainingItems}</span>
                            <span className="text-slate-400"> / {totalItems}</span>
                            <div className="text-[11px] font-sans text-rose-600">مسترجع: {returnedItems}</div>
                          </div>
                        ) : (
                          <span className="text-slate-700 font-semibold">{totalItems}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{inv.paymentMethod}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-xs font-bold ${statusClass}`}>{inv.status}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                        {isFullyReturned ? (
                          <div>
                            <div className="font-bold text-slate-400 line-through">
                              {inv.total.toFixed(2)} {settings.currency}
                            </div>
                            <div className="text-[11px] font-sans text-rose-600">
                              رد: {returnedAmount.toFixed(2)} {settings.currency}
                            </div>
                          </div>
                        ) : isPartiallyReturned ? (
                          <div>
                            <div className="font-extrabold text-slate-900">
                              {netTotal.toFixed(2)} {settings.currency}
                            </div>
                            <div className="text-[11px] font-sans text-amber-700">
                              الأصل {inv.total.toFixed(2)} · رد -{returnedAmount.toFixed(2)}
                            </div>
                          </div>
                        ) : (
                          <span className="font-extrabold text-slate-900">
                            {inv.total.toFixed(2)} {settings.currency}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewReceipt(inv)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-brand-600 text-slate-700 hover:text-brand-700 text-xs font-bold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض</span>
                          </button>

                          <button
                            type="button"
                            disabled={exportingInvoiceId === inv.id}
                            onClick={() => handleExportSinglePdf(inv)}
                            title="تصدير هذه الفاتورة بصيغة PDF"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-brand-600 text-slate-700 hover:text-brand-700 disabled:opacity-50 text-xs font-bold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            <span>{exportingInvoiceId === inv.id ? '...' : 'PDF'}</span>
                          </button>

                          {hasReturns && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(inv, 'history')}
                              title="عرض سجل المرتجعات لهذه الفاتورة"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>السجل</span>
                            </button>
                          )}

                          {canRefund && !isFullyReturned && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(inv, 'return')}
                              title="تنفيذ مرتجع جزئي أو كلي لهذه الفاتورة"
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isPartiallyReturned ? 'مرتجع إضافي' : 'مرتجع'}</span>
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmInvoice(inv)}
                              title="حذف الفاتورة نهائياً"
                              className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center transition-colors shrink-0"
                              aria-label={`حذف الفاتورة ${inv.id}`}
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

      {/* Delete Invoice Confirmation Modal */}
      {deleteConfirmInvoice && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-rose-600">
                <Trash2 className="w-5 h-5" />
                <h3 className="font-extrabold text-base text-slate-900">تأكيد حذف الفاتورة</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                هل أنت متأكد من حذف الفاتورة{' '}
                <strong className="font-mono text-slate-900">{deleteConfirmInvoice.id}</strong> للعميل{' '}
                <strong className="text-slate-900">{deleteConfirmInvoice.customer}</strong>؟ سيتم إرجاع الكميات غير المسترجعة للمخزون وحذف القيود المرتبطة بها نهائياً.
              </p>
              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  disabled={deletingInvoice}
                  onClick={handleConfirmDeleteInvoice}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition-colors"
                >
                  {deletingInvoice ? 'جاري الحذف...' : 'نعم، حذف الفاتورة'}
                </button>
                <button
                  type="button"
                  disabled={deletingInvoice}
                  onClick={() => setDeleteConfirmInvoice(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Partial / Full Return & History Modal */}
      {activeReturnInvoice && preview && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal header */}
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  {returnModalMode === 'history'
                    ? `سجل مرتجعات الفاتورة ${activeReturnInvoice.id}`
                    : `مرتجع جزئي / كلي — ${activeReturnInvoice.id}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  العميل: <span className="font-bold text-slate-700">{activeReturnInvoice.customer}</span> ·{' '}
                  {activeReturnInvoice.date}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReturnModal}
                disabled={submittingReturn}
                className="text-slate-400 hover:text-slate-700 p-1 transition-colors"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode switcher if invoice has both returnable items and previous return history */}
            {canRefund &&
              activeReturnInvoice.status !== 'مسترجعة' &&
              (activeReturnInvoice.returns?.length ?? 0) > 0 && (
                <div className="px-5 pt-3 bg-white border-b border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReturnModalMode('return')}
                    className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
                      returnModalMode === 'return'
                        ? 'border-brand-600 text-brand-700'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    إجراء مرتجع جديد
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnModalMode('history')}
                    className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap tabular-nums ${
                      returnModalMode === 'history'
                        ? 'border-brand-600 text-brand-700'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    سجل المرتجعات السابقة ({activeReturnInvoice.returns?.length ?? 0})
                  </button>
                </div>
              )}

            {/* Modal body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {returnModalMode === 'return' ? (
                <>
                  {/* Quick select actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <div className="text-xs text-slate-600 tabular-nums">
                      حدد القطع والكميات المراد استرجاعها (المتبقي القابل للاسترجاع:{' '}
                      <span className="font-bold text-slate-900">{preview.totalRemainingBefore} قطعة</span>)
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={selectAllRemaining}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:text-rose-700 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>تحديد الكل (مرتجع كلي)</span>
                      </button>
                      <button
                        type="button"
                        onClick={clearAllSelections}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>إلغاء التحديد</span>
                      </button>
                    </div>
                  </div>

                  {/* Invoice items list */}
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {activeReturnInvoice.items.map((item, idx) => {
                      const itemId = item.id ?? 0;
                      const returnedBefore = item.returnedQty ?? 0;
                      const remaining = Math.max(0, item.qty - returnedBefore);
                      const chosen = itemId ? selectedQtys[itemId] || 0 : 0;
                      const isDisabled = remaining === 0 || !itemId;

                      return (
                        <div
                          key={`${itemId || item.code}-${idx}`}
                          className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            chosen > 0 ? 'bg-rose-50/40' : 'bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 text-sm">{item.name}</span>
                              <span className="font-mono text-[11px] text-slate-400">{item.code}</span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                              <span>
                                {item.size} · {item.color}
                              </span>
                              <span className="font-mono font-semibold text-slate-700">
                                {item.price.toFixed(2)} {settings.currency} / قطعة
                              </span>
                              <span>مباع: {item.qty}</span>
                              {returnedBefore > 0 && (
                                <span className="text-rose-600 font-semibold">مسترجع سابقاً: {returnedBefore}</span>
                              )}
                              <span className="font-semibold text-slate-700">متبقي: {remaining}</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            {isDisabled ? (
                              <span className="text-xs font-bold text-slate-400">تم استرجاعه بالكامل</span>
                            ) : (
                              <>
                                {chosen > 0 && (
                                  <span className="text-xs font-mono font-bold text-rose-700 tabular-nums">
                                    {(chosen * item.price).toFixed(2)} {settings.currency}
                                  </span>
                                )}
                                <div className="inline-flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => updateItemReturnQty(itemId, -1, remaining)}
                                    disabled={chosen <= 0}
                                    className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 transition-colors"
                                    aria-label="تقليل الكمية المسترجعة"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="w-9 text-center font-mono text-xs font-extrabold text-slate-900 tabular-nums">
                                    {chosen}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateItemReturnQty(itemId, 1, remaining)}
                                    disabled={chosen >= remaining}
                                    className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 transition-colors"
                                    aria-label="زيادة الكمية المسترجعة"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Reason input */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      سبب المرتجع (اختياري)
                    </label>
                    <input
                      type="text"
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      maxLength={240}
                      placeholder="مثال: مقاس غير مناسب، تبديل موديل، رغبة العميل..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                    />
                  </div>

                  {/* Live refund preview card */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span>عدد القطع المختارة للاسترجاع:</span>
                      <span className="font-bold text-slate-900">{preview.selectedPieces} قطعة</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>قيمة القطع المختارة:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {preview.grossReturned.toFixed(2)} {settings.currency}
                      </span>
                    </div>
                    {activeReturnInvoice.discount > 0 && preview.selectedPieces > 0 && (
                      <div className="flex justify-between text-amber-700">
                        <span>تسوية حصة الخصم النسبية على الفاتورة:</span>
                        <span className="font-mono font-semibold">
                          -{preview.discountShare.toFixed(2)} {settings.currency}
                        </span>
                      </div>
                    )}
                    {preview.selectedPieces > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>حالة الفاتورة بعد التنفيذ:</span>
                        <span
                          className={`font-bold ${preview.willBeFullReturn ? 'text-rose-600' : 'text-amber-700'}`}
                        >
                          {preview.willBeFullReturn ? 'مسترجعة بالكامل' : 'مسترجعة جزئياً'}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center pt-2.5 border-t border-slate-200 text-sm font-extrabold text-slate-900">
                      <span>المبلغ المسترد الفعلي للعميل:</span>
                      <span className="font-mono text-base text-rose-700">
                        {preview.refundAmount.toFixed(2)} {settings.currency}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                /* Return history view */
                <div className="space-y-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-3 gap-3 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 block">إجمالي الفاتورة الأصلي</span>
                      <span className="font-mono font-bold text-slate-900 mt-0.5 block">
                        {activeReturnInvoice.total.toFixed(2)} {settings.currency}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">إجمالي المبالغ المستردة</span>
                      <span className="font-mono font-bold text-rose-600 mt-0.5 block">
                        {(activeReturnInvoice.returnedAmount ?? 0).toFixed(2)} {settings.currency}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">صافي الفاتورة</span>
                      <span className="font-mono font-bold text-emerald-700 mt-0.5 block">
                        {Math.max(0, activeReturnInvoice.total - (activeReturnInvoice.returnedAmount ?? 0)).toFixed(2)}{' '}
                        {settings.currency}
                      </span>
                    </div>
                  </div>

                  {(activeReturnInvoice.returns?.length ?? 0) === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      تم استرجاع هذه الفاتورة بالكامل قبل تفعيل سجل التفصيل لكل عملية مرتجع.
                    </div>
                  ) : (
                    activeReturnInvoice.returns?.map((ret) => (
                      <div key={ret.id} className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                          <div className="text-xs">
                            <span className="font-mono font-bold text-slate-800">{ret.id}</span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-slate-500 tabular-nums">{ret.date}</span>
                            {ret.processedBy && (
                              <>
                                <span className="text-slate-400 mx-1.5">·</span>
                                <span className="text-slate-600">بواسطة: {ret.processedBy}</span>
                              </>
                            )}
                          </div>
                          <span className="font-mono text-xs font-extrabold text-rose-600 tabular-nums">
                            -{ret.amount.toFixed(2)} {settings.currency}
                          </span>
                        </div>

                        <div className="space-y-1">
                          {ret.items.map((it, idx) => (
                            <div
                              key={`${ret.id}-${it.itemId}-${idx}`}
                              className="flex items-center justify-between text-xs text-slate-700 tabular-nums"
                            >
                              <span>
                                <span className="font-bold">{it.name}</span>{' '}
                                <span className="text-slate-400">
                                  ({it.size} · {it.color})
                                </span>
                              </span>
                              <span className="font-mono font-semibold text-slate-800">
                                {it.qty} × {it.unitPrice.toFixed(2)} {settings.currency}
                              </span>
                            </div>
                          ))}
                        </div>

                        {ret.reason && (
                          <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                            السبب: <span className="text-slate-700 font-semibold">{ret.reason}</span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Modal footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={closeReturnModal}
                disabled={submittingReturn}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap"
              >
                إغلاق
              </button>
              {returnModalMode === 'return' && (
                <button
                  type="button"
                  onClick={handleSubmitReturn}
                  disabled={submittingReturn || preview.selectedPieces === 0}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {submittingReturn
                      ? 'جاري تنفيذ المرتجع...'
                      : preview.willBeFullReturn
                        ? 'تأكيد المرتجع الكلي'
                        : 'تأكيد المرتجع الجزئي'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
