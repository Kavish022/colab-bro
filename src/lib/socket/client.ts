"use client";

import { io, type Socket } from "socket.io-client";

let socketInstance: Socket | null = null;

export function getColabSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      path: "/api/socket",
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
      transports: ["websocket", "polling"],
    });
  }
  return socketInstance;
}

export function resetColabSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
