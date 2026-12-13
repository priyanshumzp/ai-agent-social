import { io } from 'socket.io-client';

function resolveSocketUrl() {
  const explicit = import.meta.env.VITE_SOCKET_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, '');
  }

  const apiBase = import.meta.env.VITE_API_BASE_URL?.trim();
  if (apiBase) {
    try {
      return new URL(apiBase).origin;
    } catch {
      // Fall through to default local URL
    }
  }

  return 'http://localhost:5000';
}

const SOCKET_URL = resolveSocketUrl();

export function createSocketClient() {
  return io(SOCKET_URL, {
    autoConnect: true,
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });
}
