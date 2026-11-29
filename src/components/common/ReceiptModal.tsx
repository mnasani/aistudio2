import { useState } from 'react';
import { FileDown, Printer, X } from 'lucide-react';
import type { AppSettings, Invoice } from '../../types';
import { exportSingleInvoicePdf } from '../../lib/pdfExport';
import { useToast } from '../../context/ToastContext';
import { BrandLogo } from './BrandLogo';

interface ReceiptModalProps {
  invoice: Invoice | null;
  settings: AppSettings;
  onClose: () => void;
}

export function ReceiptModal({ invoice, settings, onClose }: ReceiptModalProps) {
  const { showToast } = useToast();
  const [exportingPdf, setExportingPdf] = useState(false);

  if (!invoice) return null;

  const returnedAmount = Number(invoice.returnedAmount ?? 0);
  const netPaid = Number(Math.max(0, invoice.total - returnedAmount).toFixed(2));
  const hasReturns = returnedAmount > 0 || invoice.status !== 'مكتملة';

  async function handleDownloadPdf() {
    if (!invoice || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportSingleInvoicePdf(invoice, settings);
      showToast(`تم تصدير الفاتورة ${invoice.id} بصيغة PDF`, 'success');
    } catch {
      showToast('تعذر تصدير الفاتورة إلى ملف PDF', 'error');
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-slate-200">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between no-print">
          <h3 className="font-bold text-slate-900 text-sm">معاينة الفاتورة</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 transition-colors p-1"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div id="printable-receipt" className="p-6 overflow-y-auto space-y-4 text-sm bg-white">
          <div className="text-center border-b border-dashed border-slate-300 pb-4">
            <div className="inline-flex items-center justify-center gap-2.5">
              <BrandLogo size="sm" alt={`شعار ${settings.storeName}`} />
              <h2 className="text-2xl font-extrabold text-slate-900">{settings.storeName}</h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">فاتورة مبيعات ضريبية مبسطة</p>
            {invoice.status === 'مسترجعة' && (
              <p className="text-xs font-bold text-rose-600 mt-1.5">فاتورة مسترجعة بالكامل (تم رد المبلغ)</p>
            )}
            {invoice.status === 'مسترجعة جزئياً' && (
              <p className="text-xs font-bold text-amber-700 mt-1.5">
                فاتورة مسترجعة جزئياً (تم رد {returnedAmount.toFixed(2)} {settings.currency})
              </p>
            )}
          </div>

          <div className="text-xs space-y-1.5 text-slate-600 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between">
              <span>رقم الفاتورة:</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{invoice.id}</span>
            </div>
            <div className="flex justify-between">
              <span>التاريخ:</span>
              <span className="tabular-nums">{invoice.date}</span>
            </div>
            <div className="flex justify-between">
              <span>العميل:</span>
              <span className="font-semibold text-slate-900">{invoice.customer}</span>
            </div>
            <div className="flex justify-between">
              <span>طريقة الدفع:</span>
              <span>{invoice.paymentMethod}</span>
            </div>
            {invoice.cashierName && (
              <div className="flex justify-between">
                <span>المحاسب:</span>
                <span>{invoice.cashierName}</span>
              </div>
            )}
          </div>

          <table className="w-full text-xs text-right border-b border-dashed border-slate-300">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200">
                <th className="py-1.5 font-semibold">الصنف</th>
                <th className="py-1.5 text-center font-semibold">الكمية</th>
                <th className="py-1.5 text-left font-semibold">الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((item, i) => {
                const retQty = item.returnedQty ?? 0;
                return (
                  <tr key={`${item.code}-${i}`}>
                    <td className="py-2">
                      <div className="font-bold text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.size} · {item.color}
                      </div>
                      {retQty > 0 && (
                        <div className="text-[11px] font-semibold text-rose-600 mt-0.5 tabular-nums">
                          مسترجع: {retQty} من {item.qty}
                        </div>
                      )}
                    </td>
                    <td className="py-2 text-center font-mono font-semibold tabular-nums">{item.qty}</td>
                    <td className="py-2 text-left font-mono font-semibold tabular-nums">
                      {(item.price * item.qty).toFixed(2)} {settings.currency}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="space-y-1.5 text-xs pt-1 tabular-nums">
            <div className="flex justify-between text-slate-600">
              <span>المجموع الفرعي:</span>
              <span className="font-mono">
                {invoice.subtotal.toFixed(2)} {settings.currency}
              </span>
            </div>
            {invoice.discount > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>
                  الخصم{invoice.couponCode ? ` (كوبون ${invoice.couponCode})` : ''}:
                </span>
                <span className="font-mono">
                  -{invoice.discount.toFixed(2)} {settings.currency}
                </span>
              </div>
            )}
            {(invoice.loyaltyPointsUsed || 0) > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>نقاط ولاء مستبدلة:</span>
                <span className="font-mono font-semibold">{invoice.loyaltyPointsUsed} نقطة</span>
              </div>
            )}
            {(invoice.loyaltyPointsEarned || 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>نقاط ولاء مكتسبة:</span>
                <span className="font-mono font-semibold">+{invoice.loyaltyPointsEarned} نقطة</span>
              </div>
            )}
            <div
              className={`flex justify-between pt-2 border-t border-slate-200 ${
                hasReturns ? 'text-xs font-bold text-slate-700' : 'text-base font-extrabold text-slate-900'
              }`}
            >
              <span>الإجمالي المدفوع:</span>
              <span className="font-mono">
                {invoice.total.toFixed(2)} {settings.currency}
              </span>
            </div>

            {hasReturns && (
              <>
                <div className="flex justify-between text-rose-600 font-bold">
                  <span>إجمالي المرتجعات:</span>
                  <span className="font-mono">
                    -{returnedAmount.toFixed(2)} {settings.currency}
                  </span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>صافي الفاتورة بعد المرتجع:</span>
                  <span className="font-mono">
                    {netPaid.toFixed(2)} {settings.currency}
                  </span>
                </div>
              </>
            )}
          </div>

          {(invoice.returns?.length ?? 0) > 0 && (
            <div className="pt-3 border-t border-dashed border-slate-300 space-y-2 text-[11px]">
              <p className="font-bold text-slate-700">تفاصيل عمليات المرتجع:</p>
              {invoice.returns?.map((ret) => (
                <div key={ret.id} className="bg-slate-50 rounded-lg p-2 space-y-0.5 tabular-nums">
                  <div className="flex justify-between font-semibold text-slate-800">
                    <span className="font-mono">{ret.id}</span>
                    <span className="font-mono text-rose-600">
                      -{ret.amount.toFixed(2)} {settings.currency}
                    </span>
                  </div>
                  <div className="text-slate-500">{ret.date}</div>
                  <div className="text-slate-700">
                    {ret.items.map((it) => `${it.name} (×${it.qty})`).join('، ')}
                  </div>
                  {ret.reason && <div className="text-slate-500">السبب: {ret.reason}</div>}
                </div>
              ))}
            </div>
          )}

          <div className="text-center pt-4 border-t border-dashed border-slate-300 text-[11px] text-slate-500 space-y-1">
            <p className="font-bold text-slate-700">شكراً لتسوقكم من {settings.storeName}</p>
            <p>{settings.receiptFooter}</p>
          </div>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-200 flex gap-2.5 no-print">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exportingPdf}
            className="flex-1 py-2.5 px-3.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" />
            <span>{exportingPdf ? 'جاري التصدير...' : 'تصدير PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 py-2.5 px-3.5 bg-[#13111C] hover:bg-[#1E1B2E] text-white font-bold rounded-xl text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-sm transition-colors whitespace-nowrap shrink-0"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
