import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Headphones,
  History,
  MessageCircle,
  Plus,
  Send,
  UserRound,
  X,
} from 'lucide-react';
import { api, buildSupportWsUrl } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { AppSettings, SupportConversation, SupportMessage, SupportMode } from '../../types';

interface SupportChatWidgetProps {
  settings: AppSettings;
}

interface StoredSession {
  id: string;
  token: string;
}

const STORAGE_KEY = 'modana_support_sessions_v1';

const QUICK_PROMPTS = [
  'كم تكلفة التوصيل؟',
  'ما هي سياسة الاستبدال والمرتجع؟',
  'هل توجد كوبونات خصم حالياً؟',
  'كيف أتتبع طلبي؟',
  'كيف تعمل نقاط الولاء؟',
];

function loadStoredSessions(): StoredSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StoredSession =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as StoredSession).id === 'string' &&
          typeof (item as StoredSession).token === 'string'
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

function saveStoredSessions(sessions: StoredSession[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

function formatMessageTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function SupportChatWidget({ settings }: SupportChatWidgetProps) {
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'start' | 'chat' | 'history'>('start');

  const [sessions, setSessions] = useState<StoredSession[]>(() => loadStoredSessions());
  const [historyList, setHistoryList] = useState<SupportConversation[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [activeConversation, setActiveConversation] = useState<SupportConversation | null>(null);
  const [activeToken, setActiveToken] = useState<string>('');
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [unreadBadge, setUnreadBadge] = useState(0);

  // Start form fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [starting, setStarting] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const appendUniqueMessages = useCallback((incoming: SupportMessage[]) => {
    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const merged = [...prev];
      for (const msg of incoming) {
        if (!existingIds.has(msg.id)) {
          existingIds.add(msg.id);
          merged.push(msg);
        }
      }
      return merged;
    });
  }, []);

  const refreshHistory = useCallback(async (currentSessions: StoredSession[]) => {
    if (currentSessions.length === 0) {
      setHistoryList([]);
      setUnreadBadge(0);
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await api.getSupportHistory(currentSessions);
      setHistoryList(res.conversations);
      const totalUnread = res.conversations.reduce((s, c) => s + (c.unreadCustomer || 0), 0);
      setUnreadBadge(totalUnread);
    } catch {
      // keep silent if offline
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const openExistingConversation = useCallback(
    async (convId: string, token: string) => {
      try {
        const res = await api.getCustomerSupportConversation(convId, token);
        setActiveConversation(res.conversation);
        setActiveToken(token);
        setMessages(res.messages);
        setView('chat');
        setHistoryList((prev) =>
          prev.map((c) => (c.id === convId ? { ...res.conversation, unreadCustomer: 0 } : c))
        );
        setUnreadBadge((prev) => Math.max(0, prev - (res.conversation.unreadCustomer || 0)));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر فتح المحادثة', 'error');
      }
    },
    [showToast]
  );

  // Load history summaries once on mount if this customer has previous sessions
  useEffect(() => {
    if (sessions.length > 0) {
      void refreshHistory(sessions);
    }
  }, [sessions, refreshHistory]);

  // Auto-open most recent open conversation the first time user opens widget
  const handleToggleWidget = useCallback(() => {
    setOpen((prevOpen) => {
      const nextOpen = !prevOpen;
      if (nextOpen) {
        setUnreadBadge(0);
        if (!activeConversation && sessions.length > 0) {
          void (async () => {
            try {
              const res = await api.getSupportHistory(sessions);
              setHistoryList(res.conversations);
              const latestOpen = res.conversations.find((c) => c.status === 'open') || res.conversations[0];
              if (latestOpen) {
                const match = sessions.find((s) => s.id === latestOpen.id);
                if (match) {
                  await openExistingConversation(match.id, match.token);
                  return;
                }
              }
              setView('start');
            } catch {
              setView('start');
            }
          })();
        }
      }
      return nextOpen;
    });
  }, [activeConversation, sessions, openExistingConversation]);

  // Real-time WebSocket subscription for the active conversation
  useEffect(() => {
    if (!activeConversation || !activeToken) return;

    let disposed = false;
    const convId = activeConversation.id;

    function connect() {
      if (disposed) return;
      const wsUrl = buildSupportWsUrl({
        role: 'customer',
        conversationId: convId,
        token: activeToken,
      });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type: string;
            conversation?: SupportConversation;
            message?: SupportMessage;
          };
          if (payload.type === 'support:message' && payload.message && payload.conversation) {
            setActiveConversation(payload.conversation);
            appendUniqueMessages([payload.message]);
            setHistoryList((prev) => {
              const exists = prev.some((c) => c.id === payload.conversation!.id);
              return exists
                ? prev.map((c) => (c.id === payload.conversation!.id ? payload.conversation! : c))
                : [payload.conversation!, ...prev];
            });
            if (!open && payload.message.senderType === 'agent') {
              setUnreadBadge((n) => n + 1);
            }
          } else if (payload.type === 'support:conversation_updated' && payload.conversation) {
            setActiveConversation(payload.conversation);
            setHistoryList((prev) =>
              prev.map((c) => (c.id === payload.conversation!.id ? payload.conversation! : c))
            );
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        reconnectTimerRef.current = window.setTimeout(() => {
          connect();
          void api
            .getCustomerSupportConversation(convId, activeToken)
            .then((res) => {
              if (disposed) return;
              setActiveConversation(res.conversation);
              appendUniqueMessages(res.messages);
            })
            .catch(() => {});
        }, 3500);
      };
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [activeConversation?.id, activeToken, appendUniqueMessages, open]);

  // Auto-scroll to latest message when chat is visible
  useEffect(() => {
    if (open && view === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, view]);

  async function handleStartConversation(initialMsg = '') {
    setStarting(true);
    try {
      const res = await api.createSupportConversation({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        initialMessage: initialMsg.trim(),
      });
      const nextSessions = [{ id: res.conversation.id, token: res.sessionToken }, ...sessions];
      setSessions(nextSessions);
      saveStoredSessions(nextSessions);
      setActiveConversation(res.conversation);
      setActiveToken(res.sessionToken);
      setMessages(res.messages);
      setHistoryList((prev) => [res.conversation, ...prev]);
      setView('chat');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر بدء محادثة الدعم', 'error');
    } finally {
      setStarting(false);
    }
  }

  async function handleSendMessage(customText?: string) {
    const text = (customText ?? draft).trim();
    if (!text || !activeConversation || !activeToken || sending) return;

    setSending(true);
    if (!customText) setDraft('');
    try {
      const res = await api.sendCustomerSupportMessage(activeConversation.id, activeToken, text);
      setActiveConversation(res.conversation);
      appendUniqueMessages(res.messages);
      setHistoryList((prev) =>
        prev.map((c) => (c.id === res.conversation.id ? res.conversation : c))
      );
    } catch (err) {
      if (!customText) setDraft(text);
      showToast(err instanceof Error ? err.message : 'تعذر إرسال الرسالة', 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleSwitchMode(targetMode: SupportMode) {
    if (!activeConversation || !activeToken || switchingMode) return;
    setSwitchingMode(true);
    try {
      const res = await api.switchCustomerSupportMode(activeConversation.id, activeToken, targetMode);
      setActiveConversation(res.conversation);
      if (res.systemMessage) {
        appendUniqueMessages([res.systemMessage]);
      }
      setHistoryList((prev) =>
        prev.map((c) => (c.id === res.conversation.id ? res.conversation : c))
      );
      showToast(
        targetMode === 'human'
          ? 'تم تحويل المحادثة للدردشة المباشرة مع فريق الدعم'
          : 'تمت إعادة تفعيل الرد الآلي',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تغيير وضع المحادثة', 'error');
    } finally {
      setSwitchingMode(false);
    }
  }

  return (
    <>
      {/* Floating Support Chat Trigger Button */}
      <button
        type="button"
        onClick={handleToggleWidget}
        aria-label="دردشة مع الدعم"
        className="fixed bottom-5 left-5 z-40 h-14 px-4 rounded-2xl bg-[#13111C] hover:bg-[#1E1B2E] text-white shadow-xl border border-white/10 flex items-center gap-2.5 transition-transform hover:-translate-y-0.5"
      >
        <div className="relative flex items-center justify-center">
          {open ? <X className="w-5 h-5" /> : <MessageCircle className="w-5 h-5 text-brand-400" />}
          {!open && unreadBadge > 0 && (
            <span className="absolute -top-2 -right-2 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold font-mono flex items-center justify-center tabular-nums">
              {unreadBadge}
            </span>
          )}
        </div>
        <span className="text-xs font-bold whitespace-nowrap hidden sm:inline">
          {open ? 'إغلاق الدعم' : 'الدعم الفوري'}
        </span>
      </button>

      {/* Support Chat Panel */}
      {open && (
        <div className="fixed bottom-22 left-5 z-40 w-[calc(100vw-2.5rem)] sm:w-[400px] h-[560px] max-h-[80vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-[#13111C] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand-600/20 border border-brand-500/30 flex items-center justify-center shrink-0">
                {activeConversation?.mode === 'human' ? (
                  <Headphones className="w-4 h-4 text-brand-400" />
                ) : (
                  <Bot className="w-4 h-4 text-brand-400" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold leading-tight truncate">
                  دعم {settings.storeName}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                  {view === 'history'
                    ? 'سجل المحادثات السابقة'
                    : activeConversation
                      ? activeConversation.mode === 'human'
                        ? 'دردشة مباشرة مع موظف الدعم'
                        : 'وضع الرد الآلي الفوري'
                      : 'رد آلي فوري أو دردشة مع موظف'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (view === 'history') {
                    setView(activeConversation ? 'chat' : 'start');
                  } else {
                    setView('history');
                    void refreshHistory(sessions);
                  }
                }}
                title="سجل المحادثات"
                className={`p-2 rounded-lg text-xs font-bold transition-colors ${
                  view === 'history' ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <History className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveConversation(null);
                  setActiveToken('');
                  setMessages([]);
                  setView('start');
                }}
                title="محادثة جديدة"
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق نافذة الدعم"
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mode Toggle Bar (when inside an open conversation) */}
          {view === 'chat' && activeConversation && activeConversation.status === 'open' && (
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5 truncate">
                {activeConversation.mode === 'human' ? (
                  <>
                    <Headphones className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="text-emerald-700 truncate">وضع الدردشة العادية مع الدعم</span>
                  </>
                ) : (
                  <>
                    <Bot className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <span className="text-slate-700 truncate">وضع الرد الآلي مفعل</span>
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={switchingMode}
                onClick={() => handleSwitchMode(activeConversation.mode === 'auto' ? 'human' : 'auto')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeConversation.mode === 'auto'
                    ? 'bg-brand-600 hover:bg-brand-700 text-white'
                    : 'bg-white border border-slate-200 hover:bg-slate-100 text-slate-700'
                }`}
              >
                {switchingMode
                  ? 'جاري التحويل...'
                  : activeConversation.mode === 'auto'
                    ? 'تحويل لدردشة عادية'
                    : 'العودة للرد الآلي'}
              </button>
            </div>
          )}

          {/* VIEW 1: START NEW CONVERSATION */}
          {view === 'start' && (
            <div className="flex-1 overflow-y-auto p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-600 leading-relaxed">
                  مرحباً بك في <span className="font-bold text-slate-900">{settings.storeName}</span>! ابدأ محادثة
                  الآن للحصول على ردود آلية فورية، ويمكنك التحويل للتحدث مع موظف دعم مباشر في أي لحظة.
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الاسم (اختياري)</label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="مثال: سارة الأحمد"
                      maxLength={80}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف (اختياري)</label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="09xxxxxxxx"
                      maxLength={30}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 font-mono focus:outline-none focus:border-brand-600"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-500">أو ابدأ مباشرة بسؤال سريع:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.slice(0, 3).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={starting}
                        onClick={() => handleStartConversation(prompt)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-brand-50 border border-slate-200 hover:border-brand-300 text-[11px] font-semibold text-slate-700 hover:text-brand-700 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => handleStartConversation()}
                  className="w-full py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                >
                  {starting ? 'جاري فتح المحادثة...' : 'بدء محادثة جديدة'}
                </button>
                {sessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('history');
                      void refreshHistory(sessions);
                    }}
                    className="w-full py-2 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>عرض سجل المحادثات السابقة ({sessions.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* VIEW 2: CONVERSATION HISTORY */}
          {view === 'history' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/60">
              {loadingHistory ? (
                <div className="py-12 text-center text-xs text-slate-400">جاري تحميل سجل المحادثات...</div>
              ) : historyList.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-xs text-slate-500">لا توجد محادثات محفوظة على هذا الجهاز بعد.</p>
                  <button
                    type="button"
                    onClick={() => setView('start')}
                    className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold"
                  >
                    بدء أول محادثة
                  </button>
                </div>
              ) : (
                historyList.map((conv) => {
                  const match = sessions.find((s) => s.id === conv.id);
                  const isActive = activeConversation?.id === conv.id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => match && openExistingConversation(match.id, match.token)}
                      className={`w-full text-right p-3 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-brand-50/60 border-brand-400'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">{conv.id}</span>
                        <span
                          className={`text-[11px] font-bold ${
                            conv.status === 'closed'
                              ? 'text-slate-400'
                              : conv.mode === 'human'
                                ? 'text-emerald-700'
                                : 'text-brand-700'
                          }`}
                        >
                          {conv.status === 'closed'
                            ? 'مغلقة'
                            : conv.mode === 'human'
                              ? 'دردشة مباشرة'
                              : 'رد آلي'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed">
                        {conv.lastMessage || 'محادثة دعم'}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                        <span>{formatShortDate(conv.lastMessageAt)}</span>
                        {conv.unreadCustomer > 0 && (
                          <span className="text-rose-600 font-bold">{conv.unreadCustomer} رسالة جديدة</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* VIEW 3: ACTIVE CHAT THREAD */}
          {view === 'chat' && activeConversation && (
            <>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/70">
                {messages.map((msg) => {
                  if (msg.senderType === 'system') {
                    return (
                      <div key={msg.id} className="py-1 text-center">
                        <span className="inline-block px-3 py-1 rounded-lg bg-slate-200/70 text-[11px] font-semibold text-slate-600">
                          {msg.body}
                        </span>
                      </div>
                    );
                  }

                  const isCustomer = msg.senderType === 'customer';
                  const isAgent = msg.senderType === 'agent';

                  return (
                    <div key={msg.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
                      <div className="flex items-center gap-1 mb-0.5 text-[10px] text-slate-500 px-1">
                        {isCustomer ? (
                          <UserRound className="w-3 h-3" />
                        ) : isAgent ? (
                          <Headphones className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Bot className="w-3 h-3 text-brand-600" />
                        )}
                        <span className="font-semibold">{msg.senderName}</span>
                        <span className="tabular-nums">· {formatMessageTime(msg.createdAt)}</span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                          isCustomer
                            ? 'bg-[#13111C] text-white rounded-tr-sm'
                            : isAgent
                              ? 'bg-emerald-50 border border-emerald-200 text-slate-900 rounded-tl-sm'
                              : 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm'
                        }`}
                      >
                        {msg.body}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick replies strip when in automated mode */}
              {activeConversation.status === 'open' && activeConversation.mode === 'auto' && (
                <div className="px-3 py-2 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending}
                      onClick={() => handleSendMessage(q)}
                      className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-brand-50 border border-slate-200 hover:border-brand-300 text-[11px] font-semibold text-slate-700 hover:text-brand-700 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {/* Composer */}
              {activeConversation.status === 'closed' ? (
                <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-semibold text-slate-500">تم إغلاق هذه المحادثة</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConversation(null);
                      setActiveToken('');
                      setMessages([]);
                      setView('start');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-bold whitespace-nowrap"
                  >
                    محادثة جديدة
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendMessage();
                  }}
                  className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={1500}
                    placeholder={
                      activeConversation.mode === 'human'
                        ? 'اكتب رسالتك لموظف الدعم...'
                        : 'اسأل المساعد الآلي أو اطلب موظفاً...'
                    }
                    className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label="إرسال"
                    className="w-9 h-9 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
