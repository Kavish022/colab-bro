import { after } from "next/server";
import type { Server as SocketIOServer } from "socket.io";

const globalForIo = globalThis as unknown as {
  __colabIo?: SocketIOServer;
};

export function setSocketServer(io: SocketIOServer) {
  globalForIo.__colabIo = io;
}

export function getSocketServer(): SocketIOServer | null {
  return globalForIo.__colabIo ?? null;
}

export type RealtimeRelayCommand =
  | {
      kind: "emit";
      room: string;
      event: string;
      payload: unknown;
    }
  | {
      kind: "revokeWorkspaceAccess";
      userId: string;
      workspaceId: string;
    }
  | {
      kind: "revokeClusterAccess";
      userId: string;
      clusterId: string;
    };

export async function executeLocalRealtimeEmit(
  command: RealtimeRelayCommand
): Promise<boolean> {
  const io = getSocketServer();
  if (!io) return false;

  if (command.kind === "emit") {
    io.to(command.room).emit(command.event, command.payload);
    return true;
  }

  if (command.kind === "revokeWorkspaceAccess") {
    const sockets = await io.in(`user:${command.userId}`).fetchSockets();
    for (const sock of sockets) {
      sock.leave(`workspace:${command.workspaceId}`);
      for (const room of sock.rooms) {
        if (
          room.startsWith("channel:") ||
          room.startsWith("cluster:") ||
          room.startsWith("whiteboard:")
        ) {
          sock.leave(room);
        }
      }
      sock.emit("access:revoked", { workspaceId: command.workspaceId });
    }
    return true;
  }

  const sockets = await io.in(`user:${command.userId}`).fetchSockets();
  for (const sock of sockets) {
    sock.leave(`cluster:${command.clusterId}`);
    sock.emit("cluster:revoked", { clusterId: command.clusterId });
  }
  return true;
}

function getRemoteSocketEndpoint(): { url: string; secret: string } | null {
  const rawUrl = (
    process.env.SOCKET_INTERNAL_URL ?? process.env.NEXT_PUBLIC_SOCKET_URL
  )?.trim();
  if (!rawUrl) return null;
  const cleanBase = rawUrl.replace(/\/+$/, "");
  return {
    url: `${cleanBase}/internal/emit`,
    secret: process.env.SOCKET_INTERNAL_SECRET ?? "",
  };
}

async function sendRemoteRelay(command: RealtimeRelayCommand): Promise<void> {
  const target = getRemoteSocketEndpoint();
  if (!target) return;

  try {
    const res = await fetch(target.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(target.secret ? { "x-internal-secret": target.secret } : {}),
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn(
        `[Realtime Relay] Remote socket server responded ${res.status}`
      );
    }
  } catch (err) {
    console.warn(
      "[Realtime Relay] Failed to push event to remote socket server:",
      (err as Error).message
    );
  }
}

function dispatchRelay(command: RealtimeRelayCommand) {
  if (getSocketServer()) {
    void executeLocalRealtimeEmit(command);
    return;
  }

  const promise = sendRemoteRelay(command);
  try {
    // Keeps Vercel serverless functions alive until relay completes
    after(() => promise);
  } catch {
    void promise;
  }
}

export const realtimeEmitter = {
  toWorkspace(workspaceId: string, event: string, payload: unknown) {
    dispatchRelay({
      kind: "emit",
      room: `workspace:${workspaceId}`,
      event,
      payload,
    });
  },

  toChannel(channelId: string, event: string, payload: unknown) {
    dispatchRelay({
      kind: "emit",
      room: `channel:${channelId}`,
      event,
      payload,
    });
  },

  toCluster(clusterId: string, event: string, payload: unknown) {
    dispatchRelay({
      kind: "emit",
      room: `cluster:${clusterId}`,
      event,
      payload,
    });
  },

  toUser(userId: string, event: string, payload: unknown) {
    dispatchRelay({
      kind: "emit",
      room: `user:${userId}`,
      event,
      payload,
    });
  },

  async revokeUserWorkspaceAccess(userId: string, workspaceId: string) {
    const command: RealtimeRelayCommand = {
      kind: "revokeWorkspaceAccess",
      userId,
      workspaceId,
    };
    const handledLocally = await executeLocalRealtimeEmit(command);
    if (!handledLocally) {
      await sendRemoteRelay(command);
    }
  },

  async revokeUserClusterAccess(userId: string, clusterId: string) {
    const command: RealtimeRelayCommand = {
      kind: "revokeClusterAccess",
      userId,
      clusterId,
    };
    const handledLocally = await executeLocalRealtimeEmit(command);
    if (!handledLocally) {
      await sendRemoteRelay(command);
    }
  },
};
