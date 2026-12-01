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

export const realtimeEmitter = {
  toWorkspace(workspaceId: string, event: string, payload: unknown) {
    getSocketServer()?.to(`workspace:${workspaceId}`).emit(event, payload);
  },

  toChannel(channelId: string, event: string, payload: unknown) {
    getSocketServer()?.to(`channel:${channelId}`).emit(event, payload);
  },

  toCluster(clusterId: string, event: string, payload: unknown) {
    getSocketServer()?.to(`cluster:${clusterId}`).emit(event, payload);
  },

  toUser(userId: string, event: string, payload: unknown) {
    getSocketServer()?.to(`user:${userId}`).emit(event, payload);
  },

  async revokeUserWorkspaceAccess(userId: string, workspaceId: string) {
    const io = getSocketServer();
    if (!io) return;

    const sockets = await io.in(`user:${userId}`).fetchSockets();
    for (const sock of sockets) {
      sock.leave(`workspace:${workspaceId}`);
      for (const room of sock.rooms) {
        if (
          room.startsWith(`channel:`) ||
          room.startsWith(`cluster:`) ||
          room.startsWith(`whiteboard:`)
        ) {
          sock.leave(room);
        }
      }
      sock.emit("access:revoked", { workspaceId });
    }
  },

  async revokeUserClusterAccess(userId: string, clusterId: string) {
    const io = getSocketServer();
    if (!io) return;

    const sockets = await io.in(`user:${userId}`).fetchSockets();
    for (const sock of sockets) {
      sock.leave(`cluster:${clusterId}`);
      sock.emit("cluster:revoked", { clusterId });
    }
  },
};
