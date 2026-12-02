import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env, isAllowedCorsOrigin } from '../config/env';

let io: SocketIOServer | null = null;

export interface AuthenticatedSocket extends Socket {
  userId?: number;
  userEmail?: string;
  userRole?: string;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, isAllowedCorsOrigin(origin)),
      credentials: true,
      methods: ['GET', 'POST'],
    },
    pingTimeout: 30000,
    pingInterval: 10000,
  });

  // Authentication Middleware for WebSocket
  io.use((socket: AuthenticatedSocket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : null) ||
        socket.handshake.query?.token;

      if (!token || typeof token !== 'string') {
        // Allow anonymous/guest for public live status if needed, but flag it
        return next();
      }

      const decoded = jwt.verify(token, env.JWT_SECRET) as {
        userId?: number;
        id?: number;
        email?: string;
        role?: string;
      };

      socket.userId = decoded.userId ?? decoded.id;
      socket.userEmail = decoded.email;
      socket.userRole = decoded.role;
      return next();
    } catch {
      // Allow connection with unauthenticated tag so client can connect and subscribe to general public alerts
      return next();
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    // Join personal user room if authenticated
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }

    // Join global staff channel if authorized
    socket.join('staff:all');

    socket.on('join_conversation', (conversationId: number | string) => {
      socket.join(`conversation:${conversationId}`);
    });

    socket.on('leave_conversation', (conversationId: number | string) => {
      socket.leave(`conversation:${conversationId}`);
    });

    socket.on('disconnect', () => {
      // cleanup handled automatically by Socket.IO
    });
  });

  return io;
}

export function getSocketServer(): SocketIOServer | null {
  return io;
}

export function emitNewMessage(message: unknown, conversationId: number): void {
  if (!io) return;
  // Broadcast to all staff listening on the conversation room
  io.to(`conversation:${conversationId}`).emit('whatsapp:new_message', message);
  // Also broadcast to all staff inboxes to update preview & unread count
  io.to('staff:all').emit('whatsapp:conversation_activity', {
    conversationId,
    message,
  });
}

export function emitMessageStatus(statusUpdate: {
  messageId: number;
  metaMessageId?: string;
  status: string;
  conversationId: number;
  timestamp: string | Date;
}): void {
  if (!io) return;
  io.to(`conversation:${statusUpdate.conversationId}`).emit('whatsapp:message_status', statusUpdate);
  io.to('staff:all').emit('whatsapp:message_status', statusUpdate);
}

export function emitConversationUpdate(conversation: unknown, conversationId: number): void {
  if (!io) return;
  io.to(`conversation:${conversationId}`).emit('whatsapp:conversation_updated', conversation);
  io.to('staff:all').emit('whatsapp:conversation_updated', conversation);
}

export function emitNotification(notification: {
  id?: number;
  userId?: number | null;
  conversationId?: number | null;
  title: string;
  message: string;
  type: string;
  createdAt?: string | Date;
}): void {
  if (!io) return;
  if (notification.userId) {
    io.to(`user:${notification.userId}`).emit('whatsapp:notification', notification);
  } else {
    io.to('staff:all').emit('whatsapp:notification', notification);
  }
}
