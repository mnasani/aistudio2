import { useEffect, useRef, useState } from 'react';
import {
  CloudUpload,
  Database,
  DatabaseZap,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useNetwork } from '../../context/NetworkContext';
import { formatTimeArabic } from '../../lib/offline';

interface NetworkStatusIndicatorProps {
  /** Compact style for dark footers or light toolbars */
  surface?: 'light' | 'dark';
  /** Optional callback triggered after a successful manual check or sync */
  onRefreshData?: () => void;
}

export function NetworkStatusIndicator({ surface = 'light', onRefreshData }: NetworkStatusIndicatorProps) {
  const {
    status,
    isBrowserOnline,
    isDbReachable,
    lastCheckedAt,
    lastSyncedAt,
    pendingQueue,
    syncing,
    checkNow,
    syncNow,
    removeQueuedItem,
  } = useNetwork();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const isChecking = status === 'checking';
  const label =
    status === 'online'
      ? 'متصل'
      : status === 'offline'
      ? 'أوفلاين'
      : status === 'db_unreachable'
      ? 'تعذر الوصول للقاعدة'
      : 'جاري الفحص...';

  const buttonClasses =
    surface === 'dark'
      ? status === 'online'
        ? 'border-white/15 bg-white/[0.06] text-emerald-300 hover:bg-white/[0.12]'
        : status === 'offline'
        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
        : 'border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
      : status === 'online'
      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
      : status === 'offline'
      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100/80'
      : status === 'db_unreachable'
      ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100/80'
      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100';

  async function handleManualCheck() {
    const ok = await checkNow(false);
    if (ok && onRefreshData) {
      onRefreshData();
    }
  }

  async function handleManualSync() {
    const res = await syncNow(false);
    if (res.synced > 0 && onRefreshData) {
      onRefreshData();
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`حالة الشبكة وقاعدة البيانات: ${label}`}
        className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors tabular-nums ${buttonClasses}`}
      >
        {status === 'online' ? (
          <Wifi className="w-3.5 h-3.5 shrink-0" />
        ) : status === 'offline' ? (
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
        ) : status === 'db_unreachable' ? (
          <DatabaseZap className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
        )}
        <span className="hidden sm:inline">{label}</span>
        {pendingQueue.length > 0 && (
          <span className="font-mono text-[11px] font-extrabold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-md">
            {pendingQueue.length}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="تفاصيل الاتصال والمزامنة"
          className={`absolute left-0 w-80 sm:w-96 bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden text-right ${
            surface === 'dark' ? 'bottom-11' : 'top-11'
          }`}
        >
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold text-slate-900">حالة الشبكة وقاعدة البيانات</h4>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3.5 text-xs">
            {/* Connection & Database Readout */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                <span className="text-[11px] text-slate-500 block">اتصال الشبكة</span>
                <div
                  className={`font-bold flex items-center gap-1.5 ${
                    isBrowserOnline ? 'text-emerald-700' : 'text-amber-800'
                  }`}
                >
                  {isBrowserOnline ? (
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isBrowserOnline ? 'متصل' : 'غير متصل'}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                <span className="text-[11px] text-slate-500 block">قاعدة البيانات (SQLite)</span>
                <div
                  className={`font-bold flex items-center gap-1.5 ${
                    isDbReachable ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {isDbReachable ? (
                    <Database className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <DatabaseZap className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isDbReachable ? 'متاحة' : 'غير متاحة'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums border-t border-slate-100 pt-2.5">
              <span>آخر فحص للاتصال:</span>
              <span className="font-mono font-semibold text-slate-700">{formatTimeArabic(lastCheckedAt)}</span>
            </div>

            {lastSyncedAt && (
              <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>آخر مزامنة للعمليات:</span>
                <span className="font-mono font-semibold text-emerald-700">{formatTimeArabic(lastSyncedAt)}</span>
              </div>
            )}

            {/* Offline Queue Section */}
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800">
                  العمليات المحفوظة محلياً ({pendingQueue.length})
                </span>
                {pendingQueue.length > 0 && (
                  <button
                    type="button"
                    disabled={syncing || !isDbReachable}
                    onClick={handleManualSync}
                    className="px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-45 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <CloudUpload className="w-3 h-3" />
                    <span>{syncing ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
                  </button>
                )}
              </div>

              {pendingQueue.length === 0 ? (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  لا توجد عمليات معلّقة. عند انقطاع الشبكة أو تعذر الوصول لقاعدة البيانات، تُحفظ فواتير الكاشير وطلبات المتجر محلياً وتُرفع تلقائياً فور عودة الاتصال.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {pendingQueue.map((item) => (
                    <div key={item.id} className="p-2.5 flex items-start justify-between gap-2 bg-white">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-slate-800 truncate">{item.summary}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {item.id} · {item.total.toFixed(2)} {item.currency}
                        </div>
                        {item.lastError && (
                          <div className="text-[10px] text-rose-600 font-semibold">{item.lastError}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeQueuedItem(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 shrink-0"
                        title="حذف من قائمة الانتظار"
                        aria-label="حذف العملية من قائمة الانتظار"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                disabled={isChecking}
                onClick={handleManualCheck}
                className="flex-1 py-2 px-3 rounded-xl bg-[#13111C] hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>{isChecking ? 'جاري فحص الاتصال...' : 'فحص الاتصال الآن'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
