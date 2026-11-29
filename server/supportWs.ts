import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { getSessionUser, timingSafeStringCompare } from './auth.ts';
import { db } from './db.ts';
import { userHasPermission } from '../shared/permissions.ts';

interface TaggedSocket extends WebSocket {
  isAlive?: boolean;
  clientRole?: 'admin' | 'customer';
  conversationId?: string;
}

const adminSockets = new Set<TaggedSocket>();
const customerRooms = new Map<string, Set<TaggedSocket>>();

let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function safeSend(socket: WebSocket, payload: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(payload);
    } catch {
      // ignore closed socket send errors
    }
  }
}

export function broadcastSupportEvent(
  event:
    | { type: 'support:message'; conversation: Record<string, unknown>; message: Record<string, unknown> }
    | { type: 'support:conversation_updated'; conversation: Record<string, unknown> }
    | { type: 'support:conversation_created'; conversation: Record<string, unknown> },
  conversationId?: string
): void {
  const encoded = JSON.stringify(event);

  for (const sock of adminSockets) {
    safeSend(sock, encoded);
  }

  if (conversationId && event.type !== 'support:conversation_created') {
    const room = customerRooms.get(conversationId);
    if (room) {
      for (const sock of room) {
        safeSend(sock, encoded);
      }
    }
  }
}

export function attachSupportWebSocketServer(httpServer: HttpServer): void {
  if (wss) return;

  wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (socket: TaggedSocket) => {
    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('close', () => {
      if (socket.clientRole === 'admin') {
        adminSockets.delete(socket);
      } else if (socket.clientRole === 'customer' && socket.conversationId) {
        const room = customerRooms.get(socket.conversationId);
        if (room) {
          room.delete(socket);
          if (room.size === 0) {
            customerRooms.delete(socket.conversationId);
          }
        }
      }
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

    // Only handle our dedicated support WebSocket path; ignore other paths (e.g. Vite)
    if (parsedUrl.pathname !== '/ws/support') {
      return;
    }

    const role = parsedUrl.searchParams.get('role');
    const token = (parsedUrl.searchParams.get('token') || '').trim();

    if (role === 'admin') {
      const sessionUser = token ? getSessionUser(token) : null;
      if (!sessionUser || !userHasPermission(sessionUser, 'support.manage')) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      wss!.handleUpgrade(req, socket, head, (ws) => {
        const tagged = ws as TaggedSocket;
        tagged.clientRole = 'admin';
        adminSockets.add(tagged);
        wss!.emit('connection', tagged, req);
        safeSend(tagged, JSON.stringify({ type: 'support:connected', role: 'admin' }));
      });
      return;
    }

    if (role === 'customer') {
      const conversationId = (parsedUrl.searchParams.get('conversationId') || '').trim();
      if (!conversationId || !token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const row = db
        .prepare('SELECT session_token FROM support_conversations WHERE id = ?')
        .get(conversationId) as { session_token: string } | undefined;

      if (!row || !timingSafeStringCompare(row.session_token, token)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      wss!.handleUpgrade(req, socket, head, (ws) => {
        const tagged = ws as TaggedSocket;
        tagged.clientRole = 'customer';
        tagged.conversationId = conversationId;
        let room = customerRooms.get(conversationId);
        if (!room) {
          room = new Set();
          customerRooms.set(conversationId, room);
        }
        room.add(tagged);
        wss!.emit('connection', tagged, req);
        safeSend(
          tagged,
          JSON.stringify({ type: 'support:connected', role: 'customer', conversationId })
        );
      });
      return;
    }

    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
  });

  heartbeatTimer = setInterval(() => {
    if (!wss) return;
    for (const client of wss.clients) {
      const tagged = client as TaggedSocket;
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
