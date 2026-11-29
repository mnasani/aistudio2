import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { getSessionUser } from './auth.ts';
import { db } from './db.ts';
import { userHasAnyPermission, type PermissionKey } from '../shared/permissions.ts';

export type AdminNotificationType = 'new_order' | 'order_attention' | 'order_status' | 'stock_alert';
export type AdminNotificationSeverity = 'critical' | 'warning' | 'high' | 'info';

export interface AdminNotificationRecord {
  id: number;
  type: AdminNotificationType;
  severity: AdminNotificationSeverity;
  title: string;
  message: string;
  orderId: string | null;
  orderStatus: string;
  meta: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

interface TaggedAdminSocket extends WebSocket {
  isAlive?: boolean;
  userId?: number;
  canViewOrders?: boolean;
  canViewInventory?: boolean;
}

const adminNotificationSockets = new Set<TaggedAdminSocket>();
let adminWss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

const ALLOWED_WS_PERMISSIONS: PermissionKey[] = [
  'orders.view',
  'orders.manage',
  'inventory.view',
  'inventory.manage',
];

function safeSend(socket: WebSocket, payload: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(payload);
    } catch {
      // Ignore closed socket send errors
    }
  }
}

export function mapAdminNotificationRow(row: Record<string, unknown>): AdminNotificationRecord {
  let meta: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(String(row.meta_json || '{}'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      meta = parsed as Record<string, unknown>;
    }
  } catch {
    meta = {};
  }

  return {
    id: Number(row.id),
    type: String(row.type) as AdminNotificationType,
    severity: String(row.severity || 'info') as AdminNotificationSeverity,
    title: String(row.title || ''),
    message: String(row.message || ''),
    orderId: row.order_id ? String(row.order_id) : null,
    orderStatus: String(row.order_status || ''),
    meta,
    isRead: Number(row.is_read) === 1,
    createdAt: String(row.created_at || ''),
  };
}

export function listAdminNotifications(limit = 60): AdminNotificationRecord[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = db
    .prepare('SELECT * FROM admin_notifications ORDER BY id DESC LIMIT ?')
    .all(safeLimit) as Record<string, unknown>[];
  return rows.map(mapAdminNotificationRow);
}

export function createAdminNotification(input: {
  type: AdminNotificationType;
  severity: AdminNotificationSeverity;
  title: string;
  message: string;
  orderId?: string | null;
  orderStatus?: string;
  meta?: Record<string, unknown>;
  order?: Record<string, unknown>;
}): AdminNotificationRecord {
  const nowIso = new Date().toISOString();
  const metaJson = JSON.stringify(input.meta ?? {});
  const info = db
    .prepare(
      `INSERT INTO admin_notifications (type, severity, title, message, order_id, order_status, meta_json, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      input.type,
      input.severity,
      input.title,
      input.message,
      input.orderId ?? null,
      input.orderStatus ?? '',
      metaJson,
      nowIso
    );

  // Keep table tidy (retain latest 300 notifications)
  db.prepare(
    `DELETE FROM admin_notifications
     WHERE id NOT IN (SELECT id FROM admin_notifications ORDER BY id DESC LIMIT 300)`
  ).run();

  const row = db
    .prepare('SELECT * FROM admin_notifications WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  const notification = mapAdminNotificationRow(row);
  const isOrderScoped = input.type !== 'stock_alert';
  const encoded = JSON.stringify({
    type: 'admin:notification',
    notification,
    ...(input.order ? { order: input.order } : {}),
  });

  for (const sock of adminNotificationSockets) {
    if (isOrderScoped && !sock.canViewOrders) continue;
    if (!isOrderScoped && !sock.canViewInventory) continue;
    safeSend(sock, encoded);
  }

  return notification;
}

export function broadcastAdminOrderEvent(
  eventType: 'order:created' | 'order:updated',
  order: Record<string, unknown>
): void {
  const encoded = JSON.stringify({
    type: eventType,
    order,
  });
  for (const sock of adminNotificationSockets) {
    if (!sock.canViewOrders) continue;
    safeSend(sock, encoded);
  }
}

export function broadcastNotificationSync(payload: {
  action: 'read' | 'read_all' | 'delete';
  id?: number;
}): void {
  const encoded = JSON.stringify({
    type: 'admin:notifications_sync',
    ...payload,
  });
  for (const sock of adminNotificationSockets) {
    safeSend(sock, encoded);
  }
}

export function markAdminNotificationRead(id: number): AdminNotificationRecord | null {
  const existing = db
    .prepare('SELECT * FROM admin_notifications WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE id = ?').run(id);
  const updated = db
    .prepare('SELECT * FROM admin_notifications WHERE id = ?')
    .get(id) as Record<string, unknown>;
  broadcastNotificationSync({ action: 'read', id });
  return mapAdminNotificationRow(updated);
}

export function markAllAdminNotificationsRead(): void {
  db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE is_read = 0').run();
  broadcastNotificationSync({ action: 'read_all' });
}

export function deleteAdminNotification(id: number): boolean {
  const result = db.prepare('DELETE FROM admin_notifications WHERE id = ?').run(id);
  if (result.changes > 0) {
    broadcastNotificationSync({ action: 'delete', id });
    return true;
  }
  return false;
}

export function attachAdminNotificationsWebSocketServer(httpServer: HttpServer): void {
  if (adminWss) return;

  adminWss = new WebSocketServer({ noServer: true });

  adminWss.on('connection', (socket: TaggedAdminSocket) => {
    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('close', () => {
      adminNotificationSockets.delete(socket);
    });
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
    const rawUrl = req.url || '';
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, 'http://localhost');
    } catch {
      return;
    }

    // Only handle our dedicated admin notifications WebSocket path
    if (parsedUrl.pathname !== '/ws/admin') {
      return;
    }

    const token = (parsedUrl.searchParams.get('token') || '').trim();
    const sessionUser = token ? getSessionUser(token) : null;
    if (!sessionUser || !userHasAnyPermission(sessionUser, ALLOWED_WS_PERMISSIONS)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    adminWss!.handleUpgrade(req, socket, head, (ws) => {
      const tagged = ws as TaggedAdminSocket;
      tagged.userId = sessionUser.id;
      tagged.canViewOrders = userHasAnyPermission(sessionUser, ['orders.view', 'orders.manage']);
      tagged.canViewInventory = userHasAnyPermission(sessionUser, ['inventory.view', 'inventory.manage']);
      adminNotificationSockets.add(tagged);
      adminWss!.emit('connection', tagged, req);
      safeSend(
        tagged,
        JSON.stringify({
          type: 'admin:connected',
          userId: sessionUser.id,
        })
      );
    });
  });

  heartbeatTimer = setInterval(() => {
    if (!adminWss) return;
    for (const client of adminWss.clients) {
      const tagged = client as TaggedAdminSocket;
      if (tagged.isAlive === false) {
        tagged.terminate();
        continue;
      }
      tagged.isAlive = false;
      try {
        tagged.ping();
      } catch {
        tagged.terminate();
      }
    }
  }, 30_000);
  heartbeatTimer.unref();
}
