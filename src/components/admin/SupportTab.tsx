import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Headphones,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  Send,
  UserRound,
} from 'lucide-react';
import { api, buildSupportWsUrl, getAuthToken } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { SupportConversation, SupportMessage, SupportMode, SupportStatus } from '../../types';

interface SupportTabProps {
  conversations: SupportConversation[];
  onConversationsChange: (next: SupportConversation[]) => void;
}

type InboxFilter = 'all' | 'human' | 'auto' | 'closed';

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function SupportTab({ conversations, onConversationsChange }: SupportTabProps) {
  const { showToast } = useToast();

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => conversations[0]?.id ?? null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [replyDraft, setReplyDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingConv, setUpdatingConv] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const upsertConversation = useCallback(
    (updated: SupportConversation) => {
      const current = conversationsRef.current;
      const exists = current.some((c) => c.id === updated.id);
      const next = exists
        ? current.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...current];
      next.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
      onConversationsChange(next);
    },
    [onConversationsChange]
  );

  const appendUniqueMessages = useCallback((incoming: SupportMessage[]) => {
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev];
      for (const m of incoming) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          next.push(m);
        }
      }
      return next;
    });
  }, []);

  const loadThread = useCallback(
    async (convId: string) => {
      setLoadingThread(true);
      try {
        const res = await api.getAdminSupportConversation(convId);
        setMessages(res.messages);
        upsertConversation(res.conversation);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر تحميل سجل المحادثة', 'error');
      } finally {
        setLoadingThread(false);
      }
    },
    [showToast, upsertConversation]
  );

  // Select first conversation automatically if none selected
  useEffect(() => {
    if (!selectedId && conversations.length > 0) {
      setSelectedId(conversations[0].id);
    }
  }, [conversations, selectedId]);

  useEffect(() => {
    if (selectedId) {
      void loadThread(selectedId);
    } else {
      setMessages([]);
    }
  }, [selectedId, loadThread]);

  // Real-time WebSocket subscription for Admin Support Desk
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    function connect() {
      if (disposed || !token) return;
      ws = new WebSocket(buildSupportWsUrl({ role: 'admin', token }));

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type: string;
            conversation?: SupportConversation;
            message?: SupportMessage;
          };

          if (payload.type === 'support:conversation_created' && payload.conversation) {
            upsertConversation(payload.conversation);
          } else if (payload.type === 'support:conversation_updated' && payload.conversation) {
            upsertConversation(payload.conversation);
          } else if (payload.type === 'support:message' && payload.conversation && payload.message) {
            upsertConversation(payload.conversation);
            if (selectedIdRef.current === payload.conversation.id) {
              appendUniqueMessages([payload.message]);
            }
          }
        } catch {
          // ignore invalid frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        reconnectTimer = window.setTimeout(() => {
          connect();
          void api
            .getAdminSupportConversations()
            .then((res) => {
              if (!disposed) onConversationsChange(res.conversations);
            })
            .catch(() => {});
        }, 3500);
      };
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [appendUniqueMessages, onConversationsChange, upsertConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId]
  );

  const stats = useMemo(() => {
    let humanOpen = 0;
    let autoOpen = 0;
    let unreadTotal = 0;
    let closedCount = 0;
    for (const c of conversations) {
      unreadTotal += c.unreadAdmin || 0;
      if (c.status === 'closed') {
        closedCount += 1;
      } else if (c.mode === 'human') {
        humanOpen += 1;
      } else {
        autoOpen += 1;
      }
    }
    return { total: conversations.length, humanOpen, autoOpen, unreadTotal, closedCount };
  }, [conversations]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === 'human' && (c.mode !== 'human' || c.status === 'closed')) return false;
      if (filter === 'auto' && (c.mode !== 'auto' || c.status === 'closed')) return false;
      if (filter === 'closed' && c.status !== 'closed') return false;
      if (
        q &&
        !c.customerName.toLowerCase().includes(q) &&
        !c.customerPhone.toLowerCase().includes(q) &&
        !c.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [conversations, filter, search]);

  async function handleSendReply() {
    const text = replyDraft.trim();
    if (!text || !selectedConversation || sending) return;
    setSending(true);
    setReplyDraft('');
    try {
      const res = await api.sendAdminSupportMessage(selectedConversation.id, text);
      upsertConversation(res.conversation);
      appendUniqueMessages(res.messages);
    } catch (err) {
      setReplyDraft(text);
      showToast(err instanceof Error ? err.message : 'تعذر إرسال الرد', 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleUpdateConversation(payload: { mode?: SupportMode; status?: SupportStatus }) {
    if (!selectedConversation || updatingConv) return;
    setUpdatingConv(true);
    try {
      const res = await api.updateAdminSupportConversation(selectedConversation.id, payload);
      upsertConversation(res.conversation);
      if (res.messages.length > 0) {
        appendUniqueMessages(res.messages);
      }
      if (payload.mode) {
        showToast(
          payload.mode === 'human'
            ? 'تم تحويل المحادثة إلى وضع الدردشة العادية'
            : 'تمت إعادة المحادثة إلى وضع الرد الآلي',
          'info'
        );
      } else if (payload.status) {
        showToast(
          payload.status === 'closed' ? 'تم إغلاق المحادثة بنجاح' : 'تمت إعادة فتح المحادثة',
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث حالة المحادثة', 'error');
    } finally {
      setUpdatingConv(false);
    }
  }

  const filterButtons: { id: InboxFilter; label: string }[] = [
    { id: 'all', label: 'الكل' },
    { id: 'human', label: 'دردشة مباشرة' },
    { id: 'auto', label: 'رد آلي' },
    { id: 'closed', label: 'مغلقة' },
  ];

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">إجمالي المحادثات</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">دردشة مباشرة نشطة</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{stats.humanOpen}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">في وضع الرد الآلي</p>
          <p className="text-2xl font-extrabold text-brand-700 mt-1 tabular-nums">{stats.autoOpen}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-slate-500">رسائل غير مقروءة</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-1 tabular-nums">{stats.unreadTotal}</p>
        </div>
      </div>

      {/* Two-column Support Desk Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
        {/* Right panel: Conversations list (سجل المحادثات) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden max-h-[640px]">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم العميل أو رقم المحادثة..."
                className="w-full pr-8 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {filterButtons.map((btn) => {
                const active = filter === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setFilter(btn.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                      active ? 'bg-[#13111C] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredConversations.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">لا توجد محادثات مطابقة</div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`w-full text-right p-3.5 transition-colors block ${
                      isSelected ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">{conv.customerName}</span>
                      <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                        {formatDate(conv.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="font-mono text-[10px] text-slate-400">{conv.id}</span>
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
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <p className="text-xs text-slate-500 truncate">{conv.lastMessage || 'لا توجد رسائل'}</p>
                      {conv.unreadAdmin > 0 && (
                        <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold font-mono flex items-center justify-center shrink-0 tabular-nums">
                          {conv.unreadAdmin}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Left panel: Active conversation thread */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden max-h-[640px]">
          {!selectedConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400 space-y-2">
              <MessageSquare className="w-8 h-8 text-slate-300" />
              <p className="text-sm font-bold text-slate-600">اختر محادثة من سجل المحادثات لعرضها والرد عليها</p>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-extrabold text-sm text-slate-900">{selectedConversation.customerName}</h3>
                    <span className="font-mono text-xs text-slate-500">{selectedConversation.id}</span>
                    <span
                      className={`text-xs font-bold ${
                        selectedConversation.status === 'closed'
                          ? 'text-slate-400'
                          : selectedConversation.mode === 'human'
                            ? 'text-emerald-700'
                            : 'text-brand-700'
                      }`}
                    >
                      ·{' '}
                      {selectedConversation.status === 'closed'
                        ? 'مغلقة'
                        : selectedConversation.mode === 'human'
                          ? 'دردشة مباشرة'
                          : 'وضع الرد الآلي'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-3 flex-wrap">
                    {selectedConversation.customerPhone && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Phone className="w-3 h-3" />
                        {selectedConversation.customerPhone}
                      </span>
                    )}
                    {selectedConversation.assignedAgent && (
                      <span>الموظف المسؤول: {selectedConversation.assignedAgent}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedConversation.status === 'open' && (
                    <button
                      type="button"
                      disabled={updatingConv}
                      onClick={() =>
                        handleUpdateConversation({
                          mode: selectedConversation.mode === 'auto' ? 'human' : 'auto',
                        })
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        selectedConversation.mode === 'auto'
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-white border border-slate-200 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {selectedConversation.mode === 'auto' ? (
                        <>
                          <Headphones className="w-3.5 h-3.5" />
                          <span>تحويل لدردشة عادية</span>
                        </>
                      ) : (
                        <>
                          <Bot className="w-3.5 h-3.5" />
                          <span>إعادة للرد الآلي</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={updatingConv}
                    onClick={() =>
                      handleUpdateConversation({
                        status: selectedConversation.status === 'open' ? 'closed' : 'open',
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    {selectedConversation.status === 'open' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-500" />
                        <span>إغلاق</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5 text-brand-600" />
                        <span>إعادة فتح</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Messages list */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
                {loadingThread ? (
                  <div className="py-12 text-center text-xs text-slate-400">جاري تحميل المحادثة...</div>
                ) : (
                  messages.map((msg) => {
                    if (msg.senderType === 'system') {
                      return (
                        <div key={msg.id} className="py-1 text-center">
                          <span className="inline-block px-3 py-1 rounded-lg bg-slate-200/70 text-[11px] font-semibold text-slate-600">
                            {msg.body}
                          </span>
                        </div>
                      );
                    }

                    const isAgent = msg.senderType === 'agent';
                    const isBot = msg.senderType === 'bot';

                    return (
                      <div key={msg.id} className={`flex flex-col ${isAgent ? 'items-start' : 'items-end'}`}>
                        <div className="flex items-center gap-1 mb-0.5 text-[10px] text-slate-500 px-1">
                          {isAgent ? (
                            <Headphones className="w-3 h-3 text-emerald-600" />
                          ) : isBot ? (
                            <Bot className="w-3 h-3 text-brand-600" />
                          ) : (
                            <UserRound className="w-3 h-3 text-slate-500" />
                          )}
                          <span className="font-semibold">{msg.senderName}</span>
                          <span className="tabular-nums">· {formatTime(msg.createdAt)}</span>
                        </div>

                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                            isAgent
                              ? 'bg-[#13111C] text-white rounded-tr-sm'
                              : isBot
                                ? 'bg-brand-50 border border-brand-200 text-slate-800 rounded-tl-sm'
                                : 'bg-white border border-slate-200 text-slate-900 rounded-tl-sm'
                          }`}
                        >
                          {msg.body}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Admin reply composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendReply();
                }}
                className="p-3 bg-white border-t border-slate-200 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  maxLength={2000}
                  placeholder={
                    selectedConversation.mode === 'auto'
                      ? 'اكتب رداً لتولي المحادثة وتحويلها تلقائياً لدردشة مباشرة...'
                      : 'اكتب ردك المباشر للعميل...'
                  }
                  className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
                <button
                  type="submit"
                  disabled={sending || !replyDraft.trim()}
                  className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'جاري الإرسال...' : 'إرسال'}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
