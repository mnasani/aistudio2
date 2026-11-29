import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, getAuthToken, isConnectionFailure, setNetworkReporter } from '../lib/api';
import {
  loadOfflineQueue,
  saveOfflineQueue,
  type OfflineQueuedOperation,
  type QueuedOnlineOrderPayload,
  type QueuedPosCheckoutPayload,
} from '../lib/offline';
import { useToast } from './ToastContext';

export type ConnectionStatus = 'online' | 'offline' | 'db_unreachable' | 'checking';

interface NetworkContextValue {
  status: ConnectionStatus;
  isBrowserOnline: boolean;
  isDbReachable: boolean;
  isOfflineMode: boolean;
  lastCheckedAt: string | null;
  lastSyncedAt: string | null;
  pendingQueue: OfflineQueuedOperation[];
  syncing: boolean;
  syncVersion: number;
  checkNow: (silent?: boolean) => Promise<boolean>;
  enqueuePosSale: (params: {
    id: string;
    summary: string;
    total: number;
    currency: string;
    payload: QueuedPosCheckoutPayload;
  }) => void;
  enqueueOnlineOrder: (params: {
    id: string;
    summary: string;
    total: number;
    currency: string;
    payload: QueuedOnlineOrderPayload;
  }) => void;
  removeQueuedItem: (id: string) => void;
  syncNow: (silent?: boolean) => Promise<{ synced: number; remaining: number }>;
}

const NetworkContext = createContext<NetworkContextValue | null>(null);

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();

  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
  );
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingQueue, setPendingQueue] = useState<OfflineQueuedOperation[]>(() => loadOfflineQueue());
  const [syncing, setSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);

  const statusRef = useRef<ConnectionStatus>(status);
  const syncingRef = useRef(false);
  const queueRef = useRef<OfflineQueuedOperation[]>(pendingQueue);
  const lastAlertRef = useRef<number>(0);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    queueRef.current = pendingQueue;
    saveOfflineQueue(pendingQueue);
  }, [pendingQueue]);

  const notifyThrottled = useCallback(
    (message: string, variant: 'warning' | 'error' | 'success' | 'info', minGapMs = 6000) => {
      const now = Date.now();
      if (now - lastAlertRef.current < minGapMs) return;
      lastAlertRef.current = now;
      showToast(message, variant);
    },
    [showToast]
  );

  const syncNow = useCallback(
    async (silent = false): Promise<{ synced: number; remaining: number }> => {
      if (syncingRef.current) {
        return { synced: 0, remaining: queueRef.current.length };
      }
      const current = queueRef.current;
      if (current.length === 0) {
        return { synced: 0, remaining: 0 };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!silent) {
          showToast('لا يمكن المزامنة حالياً — الجهاز غير متصل بالشبكة', 'warning');
        }
        return { synced: 0, remaining: current.length };
      }

      syncingRef.current = true;
      setSyncing(true);

      let synced = 0;
      const remaining: OfflineQueuedOperation[] = [];
      let hitConnectionLoss = false;
      let skippedAuthNeeded = 0;

      try {
        for (const op of current) {
          if (hitConnectionLoss) {
            remaining.push(op);
            continue;
          }

          if (op.kind === 'pos_checkout' && !getAuthToken()) {
            skippedAuthNeeded += 1;
            remaining.push({
              ...op,
              lastError: 'يتطلب تسجيل الدخول في لوحة الإدارة لمزامنة فاتورة الكاشير',
            });
            continue;
          }

          try {
            if (op.kind === 'pos_checkout') {
              await api.posCheckout(op.payload);
            } else {
              await api.createOnlineOrder(op.payload);
            }
            synced += 1;
          } catch (err) {
            if (isConnectionFailure(err)) {
              hitConnectionLoss = true;
              remaining.push({
                ...op,
                lastError: 'تعذر الوصول إلى قاعدة البيانات أثناء المزامنة',
              });
            } else {
              const msg = err instanceof Error ? err.message : 'تعذر مزامنة العملية';
              remaining.push({ ...op, lastError: msg });
            }
          }
        }

        setPendingQueue(remaining);

        if (synced > 0) {
          setLastSyncedAt(new Date().toISOString());
          setSyncVersion((v) => v + 1);
          showToast(
            synced === 1
              ? 'تمت مزامنة عملية أوفلاين واحدة مع قاعدة البيانات بنجاح'
              : `تمت مزامنة ${synced} عمليات أوفلاين مع قاعدة البيانات بنجاح`,
            'success'
          );
        } else if (!silent && skippedAuthNeeded > 0) {
          showToast('سجّل الدخول إلى لوحة الإدارة لمزامنة فواتير الكاشير المحفوظة', 'info');
        } else if (!silent && remaining.length > 0 && !hitConnectionLoss) {
          showToast('توجد عمليات تحتاج مراجعة قبل إتمام مزامنتها', 'warning');
        }
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }

      return { synced, remaining: remaining.length };
    },
    [showToast]
  );

  const checkNow = useCallback(
    async (silent = true): Promise<boolean> => {
      const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      setIsBrowserOnline(browserOnline);

      if (!browserOnline) {
        const prev = statusRef.current;
        setStatus('offline');
        if (prev === 'online' || !silent) {
          notifyThrottled(
            'انقطع الاتصال بالشبكة — تم تفعيل وضع الأوفلاين لضمان استمرار العمل',
            'warning',
            silent ? 8000 : 0
          );
        }
        return false;
      }

      if (!silent) {
        setStatus('checking');
      }

      const health = await api.checkHealth();
      setLastCheckedAt(new Date().toISOString());

      if (health.ok) {
        const wasDegraded = statusRef.current === 'offline' || statusRef.current === 'db_unreachable';
        setStatus('online');
        if (wasDegraded) {
          showToast('تمت استعادة الاتصال بقاعدة البيانات المحلية بنجاح', 'success');
          if (queueRef.current.length > 0) {
            void syncNow(true);
          } else {
            setSyncVersion((v) => v + 1);
          }
        } else if (!silent) {
          showToast('الاتصال بالشبكة وقاعدة البيانات يعمل بشكل طبيعي', 'success');
          if (queueRef.current.length > 0) {
            void syncNow(false);
          }
        }
        return true;
      }

      const prev = statusRef.current;
      setStatus('db_unreachable');
      if (prev === 'online' || !silent) {
        notifyThrottled(
          'تعذر الوصول إلى قاعدة البيانات المحلية — يعمل التطبيق الآن بوضع الأوفلاين',
          'warning',
          silent ? 8000 : 0
        );
      }
      return false;
    },
    [notifyThrottled, showToast, syncNow]
  );

  // Passive API reachability reporting
  useEffect(() => {
    setNetworkReporter((event) => {
      if (event.ok) {
        setLastCheckedAt(new Date().toISOString());
        if (statusRef.current !== 'online') {
          setStatus('online');
          showToast('تمت استعادة الاتصال بقاعدة البيانات بنجاح', 'success');
          if (queueRef.current.length > 0) {
            void syncNow(true);
          }
        }
        return;
      }

      const nextStatus: ConnectionStatus = event.reason === 'offline' ? 'offline' : 'db_unreachable';
      const prev = statusRef.current;
      setStatus(nextStatus);
      if (prev === 'online') {
        notifyThrottled(
          nextStatus === 'offline'
            ? 'انقطع الاتصال بالشبكة — يمكنك متابعة العمل في وضع الأوفلاين'
            : 'تعذر الوصول إلى قاعدة البيانات المحلية — تم حفظ الوضع للعمل أوفلاين',
          'warning'
        );
      }
    });
    return () => setNetworkReporter(null);
  }, [notifyThrottled, showToast, syncNow]);

  // Browser online/offline & focus listeners + adaptive health polling
  useEffect(() => {
    function handleOffline() {
      setIsBrowserOnline(false);
      setStatus('offline');
      notifyThrottled('انقطع الاتصال بالشبكة — تم تفعيل وضع الأوفلاين تلقائياً', 'warning', 4000);
    }

    function handleOnline() {
      setIsBrowserOnline(true);
      void checkNow(true);
    }

    function handleFocus() {
      void checkNow(true);
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);

    // Initial check on mount
    void checkNow(true);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
    };
  }, [checkNow, notifyThrottled]);

  useEffect(() => {
    const intervalMs = status === 'online' ? 30000 : 10000;
    const timer = window.setInterval(() => {
      void checkNow(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [status, checkNow]);

  const enqueuePosSale = useCallback(
    (params: {
      id: string;
      summary: string;
      total: number;
      currency: string;
      payload: QueuedPosCheckoutPayload;
    }) => {
      setPendingQueue((prev) => [
        ...prev,
        {
          id: params.id,
          kind: 'pos_checkout',
          createdAt: new Date().toISOString(),
          summary: params.summary,
          total: params.total,
          currency: params.currency,
          payload: params.payload,
        },
      ]);
    },
    []
  );

  const enqueueOnlineOrder = useCallback(
    (params: {
      id: string;
      summary: string;
      total: number;
      currency: string;
      payload: QueuedOnlineOrderPayload;
    }) => {
      setPendingQueue((prev) => [
        ...prev,
        {
          id: params.id,
          kind: 'online_order',
          createdAt: new Date().toISOString(),
          summary: params.summary,
          total: params.total,
          currency: params.currency,
          payload: params.payload,
        },
      ]);
    },
    []
  );

  const removeQueuedItem = useCallback((id: string) => {
    setPendingQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const isDbReachable = status === 'online';
  const isOfflineMode = status === 'offline' || status === 'db_unreachable';

  return (
    <NetworkContext.Provider
      value={{
        status,
        isBrowserOnline,
        isDbReachable,
        isOfflineMode,
        lastCheckedAt,
        lastSyncedAt,
        pendingQueue,
        syncing,
        syncVersion,
        checkNow,
        enqueuePosSale,
        enqueueOnlineOrder,
        removeQueuedItem,
        syncNow,
      }}
    >
      {children}
    </NetworkContext.Provider>
  );
}

export function useNetwork() {
  const ctx = useContext(NetworkContext);
  if (!ctx) throw new Error('useNetwork must be used inside NetworkProvider');
  return ctx;
}
