import { useState } from 'react';
import { CloudUpload, DatabaseZap, RefreshCw, WifiOff } from 'lucide-react';
import { useNetwork } from '../../context/NetworkContext';

interface OfflineBannerProps {
  /** Whether the current view is rendering fallback cached data */
  usingCachedData?: boolean;
  cachedAt?: string | null;
  onRetry?: () => void;
}

export function OfflineBanner({ usingCachedData = false, cachedAt, onRetry }: OfflineBannerProps) {
  const { status, pendingQueue, syncing, isDbReachable, checkNow, syncNow } = useNetwork();
  const [retrying, setRetrying] = useState(false);

  const showOffline = status === 'offline';
  const showDbUnreachable = status === 'db_unreachable';
  const hasPending = pendingQueue.length > 0;

  if (!showOffline && !showDbUnreachable && !hasPending) {
    return null;
  }

  async function handleRetry() {
    setRetrying(true);
    try {
      const ok = await checkNow(false);
      if (ok && onRetry) {
        onRetry();
      }
    } finally {
      setRetrying(false);
    }
  }

  async function handleSync() {
    const res = await syncNow(false);
    if (res.synced > 0 && onRetry) {
      onRetry();
    }
  }

  const cachedTimeText = cachedAt
    ? new Date(cachedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    : null;

  const containerTone = showDbUnreachable
    ? 'bg-rose-50 border-rose-200 text-rose-950'
    : showOffline
    ? 'bg-amber-50 border-amber-200 text-amber-950'
    : 'bg-sky-50 border-sky-200 text-sky-950';

  return (
    <div
      role="alert"
      className={`px-4 md:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 ${containerTone}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {showDbUnreachable ? (
          <DatabaseZap className="w-4 h-4 text-rose-600 shrink-0" />
        ) : showOffline ? (
          <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
        ) : (
          <CloudUpload className="w-4 h-4 text-sky-700 shrink-0" />
        )}

        <p className="font-semibold leading-snug tabular-nums">
          {showOffline ? (
            <>
              <strong className="font-extrabold">أنت تعمل في وضع الأوفلاين:</strong> انقطع الاتصال بالشبكة. يتم عرض آخر
              بيانات محفوظة
              {cachedTimeText ? ` (${cachedTimeText})` : ''} وحفظ المبيعات والطلبات محلياً لحين عودة الاتصال.
            </>
          ) : showDbUnreachable ? (
            <>
              <strong className="font-extrabold">تعذر الوصول إلى قاعدة البيانات المحلية:</strong>{' '}
              {usingCachedData
                ? `تم تحميل آخر نسخة محفوظة محلياً${cachedTimeText ? ` (${cachedTimeText})` : ''} لضمان استمرار العمل.`
                : 'يمكنك متابعة العمل في وضع الأوفلاين وسيتم مزامنة العمليات تلقائياً عند استعادة الاتصال.'}
            </>
          ) : (
            <>
              <strong className="font-extrabold">
                توجد {pendingQueue.length} {pendingQueue.length === 1 ? 'عملية محفوظة' : 'عمليات محفوظة'} من وضع
                الأوفلاين
              </strong>{' '}
              بانتظار المزامنة مع قاعدة البيانات المحلية.
            </>
          )}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {hasPending && isDbReachable && (
          <button
            type="button"
            disabled={syncing}
            onClick={handleSync}
            className="px-3 py-1.5 rounded-lg bg-[#13111C] hover:bg-brand-600 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>{syncing ? 'جاري المزامنة...' : `مزامنة الآن (${pendingQueue.length})`}</span>
          </button>
        )}

        {(showOffline || showDbUnreachable) && (
          <button
            type="button"
            disabled={retrying}
            onClick={handleRetry}
            className={`px-3 py-1.5 rounded-lg text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 ${
              showDbUnreachable ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'جاري الفحص...' : 'إعادة المحاولة'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
