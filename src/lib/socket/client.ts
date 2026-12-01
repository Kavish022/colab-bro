"use client";

import { io, type Socket } from "socket.io-client";
import { createClient } from "@/lib/supabase/client";

let socketInstance: Socket | null = null;

export function getColabSocket(): Socket {
  if (!socketInstance) {
    const targetUrl =
      process.env.NEXT_PUBLIC_SOCKET_URL?.trim().replace(/\/+$/, "") ||
      undefined;
    const supabase = createClient();

    socketInstance = io(targetUrl, {
      path: "/api/socket",
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
      transports: ["websocket", "polling"],
      auth: (cb) => {
        void supabase.auth
          .getSession()
          .then(({ data }) =>
            cb({ token: data.session?.access_token ?? "" })
          )
          .catch(() => cb({ token: "" }));
      },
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
