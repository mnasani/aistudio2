import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermissions, timingSafeStringCompare } from '../auth.ts';
import { db, getAppSettings } from '../db.ts';
import { buildWelcomeMessage, generateAutoReply } from '../supportBot.ts';
import { broadcastSupportEvent } from '../supportWs.ts';

export const publicSupportRouter = Router();
export const adminSupportRouter = Router();

function mapConversation(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    customerName: String(row.customer_name || 'زائر المتجر'),
    customerPhone: String(row.customer_phone || ''),
    mode: String(row.mode) === 'human' ? ('human' as const) : ('auto' as const),
    status: String(row.status) === 'closed' ? ('closed' as const) : ('open' as const),
    assignedAgent: String(row.assigned_agent || ''),
    unreadAdmin: Number(row.unread_admin ?? 0),
    unreadCustomer: Number(row.unread_customer ?? 0),
    lastMessage: String(row.last_message || ''),
    lastMessageAt: String(row.last_message_at || row.created_at || ''),
    createdAt: String(row.created_at || ''),
  };
}

function mapMessage(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    conversationId: String(row.conversation_id),
    senderType: String(row.sender_type) as 'customer' | 'bot' | 'agent' | 'system',
    senderName: String(row.sender_name || ''),
    body: String(row.body || ''),
    createdAt: String(row.created_at || ''),
  };
}

function getConversationById(id: string) {
  const row = db.prepare('SELECT * FROM support_conversations WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapConversation(row) : null;
}

function getMessagesForConversation(conversationId: string) {
  const rows = db
    .prepare('SELECT * FROM support_messages WHERE conversation_id = ? ORDER BY id ASC')
    .all(conversationId) as Record<string, unknown>[];
  return rows.map(mapMessage);
}

function verifyCustomerToken(conversationId: string, token: string): Record<string, unknown> | null {
  if (!conversationId || !token) return null;
  const row = db.prepare('SELECT * FROM support_conversations WHERE id = ?').get(conversationId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  const stored = String(row.session_token || '');
  if (!stored || !timingSafeStringCompare(stored, token)) return null;
  return row;
}

function insertMessage(
  conversationId: string,
  senderType: 'customer' | 'bot' | 'agent' | 'system',
  senderName: string,
  body: string
) {
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO support_messages (conversation_id, sender_type, sender_name, body, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(conversationId, senderType, senderName, body, nowIso);
  const row = db
    .prepare('SELECT * FROM support_messages WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  return mapMessage(row);
}

// ===========================================================================
// PUBLIC CUSTOMER SUPPORT ENDPOINTS (/api/support/*)
// ===========================================================================
const createConversationSchema = z.object({
  customerName: z.string().trim().max(80).optional().default(''),
  customerPhone: z.string().trim().max(30).optional().default(''),
  initialMessage: z.string().trim().max(1000).optional().default(''),
});

publicSupportRouter.post('/conversations', (req, res) => {
  const parsed = createConversationSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المحادثة غير صالحة' });
    return;
  }

  const customerName = parsed.data.customerName || 'زائر المتجر';
  const customerPhone = parsed.data.customerPhone || '';
  const initialMessage = parsed.data.initialMessage || '';
  const settings = getAppSettings();
  const botName = `المساعد الآلي - ${settings.storeName}`;

  const convId = 'CHAT-' + Math.floor(100000 + Math.random() * 900000);
  const sessionToken = crypto.randomBytes(24).toString('hex');
  const nowIso = new Date().toISOString();
  const welcomeBody = buildWelcomeMessage(settings.storeName);

  const created = db.transaction(() => {
    db.prepare(`
      INSERT INTO support_conversations
        (id, session_token, customer_name, customer_phone, mode, status, assigned_agent, unread_admin, unread_customer, last_message, last_message_at, created_at)
      VALUES (?, ?, ?, ?, 'auto', 'open', '', 0, 0, ?, ?, ?)
    `).run(convId, sessionToken, customerName, customerPhone, welcomeBody, nowIso, nowIso);

    const welcomeMsg = insertMessage(convId, 'bot', botName, welcomeBody);
    const messages = [welcomeMsg];

    if (initialMessage) {
      const custMsg = insertMessage(convId, 'customer', customerName, initialMessage);
      messages.push(custMsg);

      const auto = generateAutoReply(initialMessage);
      const nextMode = auto.escalateToHuman ? 'human' : 'auto';
      const botReply = insertMessage(convId, 'bot', botName, auto.reply);
      messages.push(botReply);

      if (auto.escalateToHuman) {
        messages.push(
          insertMessage(
            convId,
            'system',
            'النظام',
            'تم تحويل المحادثة من الرد الآلي إلى الدردشة المباشرة مع فريق الدعم.'
          )
        );
      }

      db.prepare(`
        UPDATE support_conversations
        SET mode = ?, unread_admin = unread_admin + 1, last_message = ?, last_message_at = ?
        WHERE id = ?
      `).run(nextMode, initialMessage, custMsg.createdAt, convId);
    }

    return {
      conversation: getConversationById(convId)!,
      messages,
    };
  })();

  broadcastSupportEvent({ type: 'support:conversation_created', conversation: created.conversation });

  res.status(201).json({
    conversation: created.conversation,
    sessionToken,
    messages: created.messages,
  });
});

// Validate a customer's locally stored conversation tokens and return their history
const historySchema = z.object({
  sessions: z
    .array(
      z.object({
        id: z.string().trim().min(3).max(40),
        token: z.string().trim().min(10).max(120),
      })
    )
    .max(30),
});

publicSupportRouter.post('/conversations/history', (req, res) => {
  const parsed = historySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات سجل المحادثات غير صالحة' });
    return;
  }

  const validated: ReturnType<typeof mapConversation>[] = [];
  const seen = new Set<string>();
  for (const s of parsed.data.sessions) {
    if (seen.has(s.id)) continue;
    const row = verifyCustomerToken(s.id, s.token);
    if (row) {
      seen.add(s.id);
      validated.push(mapConversation(row));
    }
  }

  validated.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  res.json({ conversations: validated });
});

publicSupportRouter.get('/conversations/:id', (req, res) => {
  const convId = String(req.params.id || '').trim();
  const token = String(req.header('X-Support-Token') || '').trim();
  const row = verifyCustomerToken(convId, token);
  if (!row) {
    res.status(403).json({ error: 'تعذر التحقق من صلاحية الوصول لهذه المحادثة' });
    return;
  }

  if (Number(row.unread_customer ?? 0) > 0) {
    db.prepare('UPDATE support_conversations SET unread_customer = 0 WHERE id = ?').run(convId);
  }

  const conversation = getConversationById(convId)!;
  const messages = getMessagesForConversation(convId);
  res.json({ conversation, messages });
});

const customerMessageSchema = z.object({
  body: z.string().trim().min(1, 'الرسالة فارغة').max(1500, 'الرسالة طويلة جداً'),
});

publicSupportRouter.post('/conversations/:id/messages', (req, res) => {
  const convId = String(req.params.id || '').trim();
  const token = String(req.header('X-Support-Token') || '').trim();
  const row = verifyCustomerToken(convId, token);
  if (!row) {
    res.status(403).json({ error: 'تعذر التحقق من صلاحية الوصول لهذه المحادثة' });
    return;
  }

  if (String(row.status) === 'closed') {
    res.status(400).json({ error: 'تم إغلاق هذه المحادثة، يمكنك بدء محادثة جديدة' });
    return;
  }

  const parsed = customerMessageSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'الرسالة غير صالحة' });
    return;
  }

  const body = parsed.data.body;
  const customerName = String(row.customer_name || 'زائر المتجر');
  const currentMode = String(row.mode) === 'human' ? 'human' : 'auto';
  const settings = getAppSettings();
  const botName = `المساعد الآلي - ${settings.storeName}`;

  const result = db.transaction(() => {
    const newMessages: ReturnType<typeof mapMessage>[] = [];
    const custMsg = insertMessage(convId, 'customer', customerName, body);
    newMessages.push(custMsg);

    let nextMode = currentMode;
    let lastPreview = body;
    let lastAt = custMsg.createdAt;

    if (currentMode === 'auto') {
      const auto = generateAutoReply(body);
      const botMsg = insertMessage(convId, 'bot', botName, auto.reply);
      newMessages.push(botMsg);
      lastAt = botMsg.createdAt;

      if (auto.escalateToHuman) {
        nextMode = 'human';
        const sysMsg = insertMessage(
          convId,
          'system',
          'النظام',
          'تم تحويل المحادثة من الرد الآلي إلى الدردشة المباشرة مع فريق الدعم.'
        );
        newMessages.push(sysMsg);
        lastAt = sysMsg.createdAt;
      }
    }

    db.prepare(`
      UPDATE support_conversations
      SET mode = ?,
          unread_admin = unread_admin + 1,
          unread_customer = 0,
          last_message = ?,
          last_message_at = ?
      WHERE id = ?
    `).run(nextMode, lastPreview, lastAt, convId);

    return {
      conversation: getConversationById(convId)!,
      messages: newMessages,
    };
  })();

  for (const msg of result.messages) {
    broadcastSupportEvent(
      { type: 'support:message', conversation: result.conversation, message: msg },
      convId
    );
  }

  res.status(201).json(result);
});

const customerModeSchema = z.object({
  mode: z.enum(['auto', 'human']),
});

publicSupportRouter.patch('/conversations/:id/mode', (req, res) => {
  const convId = String(req.params.id || '').trim();
  const token = String(req.header('X-Support-Token') || '').trim();
  const row = verifyCustomerToken(convId, token);
  if (!row) {
    res.status(403).json({ error: 'تعذر التحقق من صلاحية الوصول لهذه المحادثة' });
    return;
  }

  if (String(row.status) === 'closed') {
    res.status(400).json({ error: 'المحادثة مغلقة' });
    return;
  }

  const parsed = customerModeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'وضع المحادثة غير صالح' });
    return;
  }

  const nextMode = parsed.data.mode;
  const prevMode = String(row.mode) === 'human' ? 'human' : 'auto';
  if (nextMode === prevMode) {
    res.json({ conversation: getConversationById(convId)!, systemMessage: null });
    return;
  }

  const result = db.transaction(() => {
    const noticeText =
      nextMode === 'human'
        ? 'تم تحويل المحادثة من وضع الرد الآلي إلى الدردشة المباشرة مع فريق الدعم.'
        : 'تمت إعادة تفعيل وضع الرد الآلي للمحادثة.';

    const sysMsg = insertMessage(convId, 'system', 'النظام', noticeText);
    db.prepare(`
      UPDATE support_conversations
      SET mode = ?,
          unread_admin = CASE WHEN ? = 'human' THEN unread_admin + 1 ELSE unread_admin END,
          last_message_at = ?
      WHERE id = ?
    `).run(nextMode, nextMode, sysMsg.createdAt, convId);

    return {
      conversation: getConversationById(convId)!,
      systemMessage: sysMsg,
    };
  })();

  broadcastSupportEvent(
    { type: 'support:message', conversation: result.conversation, message: result.systemMessage },
    convId
  );

  res.json(result);
});

// ===========================================================================
// ADMIN SUPPORT INBOX ENDPOINTS (/api/admin/support/*)
// ===========================================================================
adminSupportRouter.use(requireAuth, requirePermissions('support.manage'));

adminSupportRouter.get('/conversations', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM support_conversations ORDER BY last_message_at DESC')
    .all() as Record<string, unknown>[];
  res.json({ conversations: rows.map(mapConversation) });
});

adminSupportRouter.get('/conversations/:id', (req, res) => {
  const convId = String(req.params.id || '').trim();
  const existing = getConversationById(convId);
  if (!existing) {
    res.status(404).json({ error: 'المحادثة غير موجودة' });
    return;
  }

  if (existing.unreadAdmin > 0) {
    db.prepare('UPDATE support_conversations SET unread_admin = 0 WHERE id = ?').run(convId);
  }

  const conversation = getConversationById(convId)!;
  const messages = getMessagesForConversation(convId);
  broadcastSupportEvent({ type: 'support:conversation_updated', conversation }, convId);
  res.json({ conversation, messages });
});

const adminMessageSchema = z.object({
  body: z.string().trim().min(1, 'يرجى كتابة نص الرد').max(2000, 'الرسالة طويلة جداً'),
});

adminSupportRouter.post('/conversations/:id/messages', (req, res) => {
  const convId = String(req.params.id || '').trim();
  const existing = getConversationById(convId);
  if (!existing) {
    res.status(404).json({ error: 'المحادثة غير موجودة' });
    return;
  }

  const parsed = adminMessageSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'الرسالة غير صالحة' });
    return;
  }

  const agentName = req.user?.fullName || 'فريق الدعم';
  const body = parsed.data.body;

  const result = db.transaction(() => {
    const emitted: ReturnType<typeof mapMessage>[] = [];

    // If an admin replies while conversation is in 'auto' mode, automatically hand off to 'human' live chat
    if (existing.mode === 'auto') {
      emitted.push(
        insertMessage(
          convId,
          'system',
          'النظام',
          `انضم ${agentName} إلى المحادثة وتم التحويل إلى الدردشة المباشرة.`
        )
      );
    }

    const agentMsg = insertMessage(convId, 'agent', agentName, body);
    emitted.push(agentMsg);

    db.prepare(`
      UPDATE support_conversations
      SET mode = 'human',
          status = 'open',
          assigned_agent = ?,
          unread_admin = 0,
          unread_customer = unread_customer + 1,
          last_message = ?,
          last_message_at = ?
      WHERE id = ?
    `).run(agentName, body, agentMsg.createdAt, convId);

    return {
      conversation: getConversationById(convId)!,
      messages: emitted,
    };
  })();

  for (const msg of result.messages) {
    broadcastSupportEvent(
      { type: 'support:message', conversation: result.conversation, message: msg },
      convId
    );
  }

  res.status(201).json(result);
});

const adminUpdateConvSchema = z.object({
  mode: z.enum(['auto', 'human']).optional(),
  status: z.enum(['open', 'closed']).optional(),
});

adminSupportRouter.patch('/conversations/:id', (req, res) => {
  const convId = String(req.params.id || '').trim();
  const existing = getConversationById(convId);
  if (!existing) {
    res.status(404).json({ error: 'المحادثة غير موجودة' });
    return;
  }

  const parsed = adminUpdateConvSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات التحديث غير صالحة' });
    return;
  }

  const nextMode = parsed.data.mode ?? existing.mode;
  const nextStatus = parsed.data.status ?? existing.status;
  const agentName = req.user?.fullName || 'فريق الدعم';

  const result = db.transaction(() => {
    const emitted: ReturnType<typeof mapMessage>[] = [];

    if (nextMode !== existing.mode) {
      emitted.push(
        insertMessage(
          convId,
          'system',
          'النظام',
          nextMode === 'human'
            ? `قام ${agentName} بتحويل المحادثة إلى الدردشة المباشرة.`
            : `قام ${agentName} بإعادة المحادثة إلى وضع الرد الآلي.`
        )
      );
    }

    if (nextStatus !== existing.status) {
      emitted.push(
        insertMessage(
          convId,
          'system',
          'النظام',
          nextStatus === 'closed'
            ? `تم إغلاق المحادثة بواسطة ${agentName}.`
            : `تمت إعادة فتح المحادثة بواسطة ${agentName}.`
        )
      );
    }

    const lastAt = emitted.length > 0 ? emitted[emitted.length - 1].createdAt : existing.lastMessageAt;

    db.prepare(`
      UPDATE support_conversations
      SET mode = ?,
          status = ?,
          assigned_agent = CASE WHEN ? = 'human' AND assigned_agent = '' THEN ? ELSE assigned_agent END,
          unread_admin = 0,
          last_message_at = ?
      WHERE id = ?
    `).run(nextMode, nextStatus, nextMode, agentName, lastAt, convId);

    return {
      conversation: getConversationById(convId)!,
      messages: emitted,
    };
  })();

  if (result.messages.length > 0) {
    for (const msg of result.messages) {
      broadcastSupportEvent(
        { type: 'support:message', conversation: result.conversation, message: msg },
        convId
      );
    }
  } else {
    broadcastSupportEvent({ type: 'support:conversation_updated', conversation: result.conversation }, convId);
  }

  res.json(result);
});
