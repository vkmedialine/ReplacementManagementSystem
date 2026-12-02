import { useEffect, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

function getSocket(): Socket {
  if (!socketInstance) {
    const socketUrl = import.meta.env.VITE_WS_URL || window.location.origin;

    socketInstance = io(socketUrl, {
      auth: (cb) => {
        cb({ token: localStorage.getItem('scms_access_token') });
      },
      transports: ['polling', 'websocket'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });
  }
  return socketInstance;
}

export function useSocket() {
  const [socket, setSocket] = useState<Socket | null>(() => socketInstance);
  const [isConnected, setIsConnected] = useState<boolean>(() => socketInstance?.connected ?? false);

  useEffect(() => {
    const s = getSocket();
    setSocket(s);

    const onConnect = () => {
      setIsConnected(true);
      console.log('[Socket.IO] Connected to VK Medialine real-time gateway');
    };

    const onDisconnect = () => {
      setIsConnected(false);
      console.log('[Socket.IO] Disconnected from gateway');
    };

    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);

    if (s.connected) {
      setIsConnected(true);
    }

    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
    };
  }, []);

  const joinConversation = useCallback((conversationId: number | string) => {
    const s = socketInstance || getSocket();
    if (s.connected) {
      s.emit('join_conversation', conversationId);
    } else {
      s.once('connect', () => {
        s.emit('join_conversation', conversationId);
      });
    }
  }, []);

  const leaveConversation = useCallback((conversationId: number | string) => {
    const s = socketInstance || getSocket();
    if (s.connected) {
      s.emit('leave_conversation', conversationId);
    }
  }, []);

  return {
    socket,
    isConnected,
    joinConversation,
    leaveConversation,
  };
}
