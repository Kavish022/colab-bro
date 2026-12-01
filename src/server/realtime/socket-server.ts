import type { Server as HttpServer } from "node:http";
import * as Y from "yjs";
import { Server as SocketIOServer, type DefaultEventsMap, type Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import type { Profile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  authenticateSocketHandshake,
  authorizeChannelAccess,
  authorizeWorkspaceMember,
} from "@/server/middleware/core-auth";
import { channelService } from "@/server/services/channel.service";
import { directMessageService } from "@/server/services/dm.service";
import { outboxService } from "@/server/services/outbox.service";
import { getRedisClients } from "./redis";
import { heartbeatPresence, removeSocketPresence } from "./presence";
import { setSocketServer } from "./emitter";
import {
  applyBinaryUpdateToHub,
  getOrHydrateWhiteboardDoc,
  toUint8Array,
} from "./whiteboard-hub";

interface SocketData {
  profile: Profile;
  workspaces: Set<string>;
  calls: Set<string>;
  whiteboards: Set<string>;
}

type AuthedSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  SocketData
>;

function resolveCorsOrigin() {
  const configured = process.env.CORS_ORIGIN?.trim();
  if (!configured) return true;
  const allowList = configured
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return allowList.length > 0 ? allowList : true;
}

export async function initSocketServer(httpServer: HttpServer) {
  const io = new SocketIOServer(httpServer, {
    path: "/api/socket",
    cors: {
      origin: resolveCorsOrigin(),
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  const redis = getRedisClients();
  if (redis) {
    try {
      await Promise.all([redis.pub.connect(), redis.sub.connect()]);
      io.adapter(createAdapter(redis.pub, redis.sub));
      console.log("[Socket.IO] Attached Redis Pub/Sub adapter");
    } catch (err) {
      console.warn(
        "[Socket.IO] Redis connection failed, using in-memory adapter:",
        (err as Error).message
      );
    }
  }

  // Transactional Outbox safety sweep for guaranteed notification delivery
  setInterval(() => {
    void outboxService.flushPending();
  }, 5000);

  io.use(async (socket, next) => {
    try {
      const profile = await authenticateSocketHandshake({
        token: socket.handshake.auth?.token,
        cookieHeader: socket.handshake.headers.cookie,
      });
      if (!profile) {
        return next(new Error("Unauthorized"));
      }
      socket.data.profile = profile;
      socket.data.workspaces = new Set();
      socket.data.calls = new Set();
      socket.data.whiteboards = new Set();
      return next();
    } catch (err) {
      return next(err as Error);
    }
  });

  io.on("connection", (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    const profile = socket.data.profile;

    void socket.join(`user:${profile.id}`);

    socket.on(
      "workspace:join",
      async (
        payload: { workspaceId: string },
        ack?: (res: { ok: boolean; error?: string; presence?: unknown }) => void
      ) => {
        try {
          await authorizeWorkspaceMember(profile.id, payload.workspaceId);
          await socket.join(`workspace:${payload.workspaceId}`);
          socket.data.workspaces.add(payload.workspaceId);

          const presence = await heartbeatPresence(payload.workspaceId, {
            userId: profile.id,
            socketId: socket.id,
            name: profile.name,
            email: profile.email,
            color: profile.color,
            avatarUrl: profile.avatarUrl,
            status: "online",
            connectedAt: new Date().toISOString(),
          });

          io.to(`workspace:${payload.workspaceId}`).emit("presence:update", {
            workspaceId: payload.workspaceId,
            presence,
          });
          ack?.({ ok: true, presence });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on(
      "presence:heartbeat",
      async (payload: { workspaceId: string; status?: "online" | "away" }) => {
        if (!socket.data.workspaces.has(payload.workspaceId)) return;
        const presence = await heartbeatPresence(payload.workspaceId, {
          userId: profile.id,
          socketId: socket.id,
          name: profile.name,
          email: profile.email,
          color: profile.color,
          avatarUrl: profile.avatarUrl,
          status: payload.status ?? "online",
          connectedAt: new Date().toISOString(),
        });
        io.to(`workspace:${payload.workspaceId}`).emit("presence:update", {
          workspaceId: payload.workspaceId,
          presence,
        });
      }
    );

    socket.on("workspace:leave", async (payload: { workspaceId: string }) => {
      await socket.leave(`workspace:${payload.workspaceId}`);
      socket.data.workspaces.delete(payload.workspaceId);
      const presence = await removeSocketPresence(
        payload.workspaceId,
        profile.id,
        socket.id
      );
      io.to(`workspace:${payload.workspaceId}`).emit("presence:update", {
        workspaceId: payload.workspaceId,
        presence,
      });
    });

    socket.on(
      "channel:join",
      async (
        payload: { channelId: string },
        ack?: (res: { ok: boolean; error?: string; permissions?: unknown }) => void
      ) => {
        try {
          const auth = await authorizeChannelAccess(
            profile.id,
            payload.channelId
          );
          await socket.join(`channel:${payload.channelId}`);
          ack?.({ ok: true, permissions: auth.effectivePermissions });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on("channel:leave", async (payload: { channelId: string }) => {
      await socket.leave(`channel:${payload.channelId}`);
    });

    // Low-latency persistent WebSocket message send with atomic sequence & idempotency
    socket.on(
      "message:send",
      async (
        payload: {
          channelId: string;
          text: string;
          parentId?: string;
          clientMessageId?: string;
          mentions?: string[];
          attachmentIds?: string[];
        },
        ack?: (res: {
          ok: boolean;
          error?: string;
          message?: unknown;
        }) => void
      ) => {
        try {
          const message = await channelService.sendMessage(
            profile.id,
            payload.channelId,
            {
              text: payload.text,
              parentId: payload.parentId,
              clientMessageId: payload.clientMessageId,
              mentions: payload.mentions,
              attachmentIds: payload.attachmentIds,
            }
          );
          ack?.({ ok: true, message });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    // Global ungated direct messaging between any two users
    socket.on(
      "dm:send",
      async (
        payload: { recipientId: string; text: string },
        ack?: (res: { ok: boolean; error?: string; message?: unknown }) => void
      ) => {
        try {
          const message = await directMessageService.sendMessage(
            profile.id,
            payload.recipientId,
            payload.text
          );
          ack?.({ ok: true, message });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on("typing:start", (payload: { channelId: string }) => {
      if (!socket.rooms.has(`channel:${payload.channelId}`)) return;
      socket.to(`channel:${payload.channelId}`).emit("typing:update", {
        channelId: payload.channelId,
        userId: profile.id,
        name: profile.name,
        isTyping: true,
      });
    });

    socket.on("typing:stop", (payload: { channelId: string }) => {
      if (!socket.rooms.has(`channel:${payload.channelId}`)) return;
      socket.to(`channel:${payload.channelId}`).emit("typing:update", {
        channelId: payload.channelId,
        userId: profile.id,
        name: profile.name,
        isTyping: false,
      });
    });

    socket.on(
      "message:delivered",
      async (payload: { channelId: string; messageId: string }) => {
        try {
          await authorizeChannelAccess(profile.id, payload.channelId);
          await prisma.messageReceipt.upsert({
            where: {
              messageId_userId: {
                messageId: payload.messageId,
                userId: profile.id,
              },
            },
            update: {},
            create: {
              messageId: payload.messageId,
              userId: profile.id,
              status: "DELIVERED",
            },
          });
          io.to(`channel:${payload.channelId}`).emit("message:delivered", {
            channelId: payload.channelId,
            messageId: payload.messageId,
            userId: profile.id,
          });
        } catch {
          // Ignore unauthorized receipt attempts
        }
      }
    );

    // Collaborative Whiteboard: Binary Yjs CRDT delta sync + ephemeral RAM-only cursors & stroke previews
    socket.on(
      "whiteboard:join",
      async (
        payload: {
          workspaceId: string;
          whiteboardId: string;
          clientStateVector?: ArrayBuffer | Uint8Array;
        },
        ack?: (res: {
          ok: boolean;
          error?: string;
          stateUpdate?: Buffer;
          serverStateVector?: Buffer;
        }) => void
      ) => {
        try {
          await authorizeWorkspaceMember(
            profile.id,
            payload.workspaceId,
            "resource:read"
          );
          const ydoc = await getOrHydrateWhiteboardDoc(
            payload.workspaceId,
            payload.whiteboardId
          );
          if (!ydoc) {
            ack?.({ ok: false, error: "Whiteboard not found" });
            return;
          }

          const room = `whiteboard:${payload.whiteboardId}`;
          await socket.join(room);
          socket.data.whiteboards.add(payload.whiteboardId);

          const clientSv = payload.clientStateVector
            ? toUint8Array(payload.clientStateVector)
            : undefined;
          const diff =
            clientSv && clientSv.byteLength > 0
              ? Y.encodeStateAsUpdate(ydoc, clientSv)
              : Y.encodeStateAsUpdate(ydoc);
          const serverSv = Y.encodeStateVector(ydoc);

          ack?.({
            ok: true,
            stateUpdate: Buffer.from(diff),
            serverStateVector: Buffer.from(serverSv),
          });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on("whiteboard:leave", async (payload: { whiteboardId: string }) => {
      const room = `whiteboard:${payload.whiteboardId}`;
      await socket.leave(room);
      socket.data.whiteboards.delete(payload.whiteboardId);
      socket.to(room).emit("whiteboard:cursor-left", {
        whiteboardId: payload.whiteboardId,
        userId: profile.id,
      });
    });

    socket.on(
      "whiteboard:yjs-update",
      async (payload: {
        workspaceId: string;
        whiteboardId: string;
        update: ArrayBuffer | Uint8Array | Buffer;
      }) => {
        try {
          await authorizeWorkspaceMember(
            profile.id,
            payload.workspaceId,
            "resource:write"
          );
          const bytes = toUint8Array(payload.update);
          await applyBinaryUpdateToHub(
            payload.workspaceId,
            payload.whiteboardId,
            bytes
          );
          const room = `whiteboard:${payload.whiteboardId}`;
          socket.to(room).emit("whiteboard:yjs-update", {
            whiteboardId: payload.whiteboardId,
            update: Buffer.from(bytes),
          });
        } catch {
          // Ignore unauthorized or invalid binary CRDT updates
        }
      }
    );

    // Ephemeral cursor coordinates: volatile in-memory broadcast, never persisted to DB
    socket.on(
      "whiteboard:cursor",
      (payload: {
        whiteboardId: string;
        x: number;
        y: number;
        tool?: string;
        penColor?: string;
      }) => {
        const room = `whiteboard:${payload.whiteboardId}`;
        if (!socket.rooms.has(room)) return;
        socket.to(room).volatile.emit("whiteboard:cursor", {
          whiteboardId: payload.whiteboardId,
          userId: profile.id,
          name: profile.name,
          color: profile.color,
          x: payload.x,
          y: payload.y,
          tool: payload.tool,
          penColor: payload.penColor,
        });
      }
    );

    // Ephemeral live stroke/shape preview while dragging (never persisted to DB)
    socket.on(
      "whiteboard:preview",
      (payload: { whiteboardId: string; element: unknown | null }) => {
        const room = `whiteboard:${payload.whiteboardId}`;
        if (!socket.rooms.has(room)) return;
        socket.to(room).volatile.emit("whiteboard:preview", {
          whiteboardId: payload.whiteboardId,
          userId: profile.id,
          element: payload.element,
        });
      }
    );

    // Legacy fallback event for backward compatibility
    socket.on(
      "whiteboard:stroke",
      async (payload: {
        workspaceId: string;
        whiteboardId: string;
        elements: unknown[];
      }) => {
        try {
          await authorizeWorkspaceMember(
            profile.id,
            payload.workspaceId,
            "resource:write"
          );
          socket.to(`workspace:${payload.workspaceId}`).emit("whiteboard:synced", {
            workspaceId: payload.workspaceId,
            whiteboardId: payload.whiteboardId,
            elements: payload.elements,
          });
        } catch {
          // Ignore unauthorized strokes
        }
      }
    );

    // WebRTC Voice / Video / Screen-Share Signaling with backend permission enforcement
    socket.on(
      "call:join",
      async (
        payload: { workspaceId: string; channelId: string; hasVideo?: boolean },
        ack?: (res: {
          ok: boolean;
          error?: string;
          peers?: Array<{ userId: string; name: string; color: string }>;
        }) => void
      ) => {
        try {
          const auth = await authorizeChannelAccess(
            profile.id,
            payload.channelId,
            "call:join"
          );
          const room = `call:${payload.channelId}`;
          const existingSockets = await io.in(room).fetchSockets();
          const peers = existingSockets
            .filter((s) => (s.data as SocketData).profile.id !== profile.id)
            .map((s) => {
              const p = (s.data as SocketData).profile;
              return { userId: p.id, name: p.name, color: p.color };
            });

          await socket.join(room);
          socket.data.calls.add(payload.channelId);

          // Record active call session in PostgreSQL
          if (peers.length === 0) {
            await prisma.callSession.create({
              data: {
                workspaceId: auth.channel.workspaceId,
                channelId: payload.channelId,
                startedById: profile.id,
                provider: process.env.NEXT_PUBLIC_LIVEKIT_URL
                  ? "LIVEKIT_SFU"
                  : "WEBRTC_MESH",
                activeCount: 1,
              },
            });
          } else {
            await prisma.callSession.updateMany({
              where: { channelId: payload.channelId, endedAt: null },
              data: { activeCount: peers.length + 1 },
            });
          }

          socket.to(room).emit("call:user-joined", {
            channelId: payload.channelId,
            userId: profile.id,
            name: profile.name,
            color: profile.color,
            hasVideo: Boolean(payload.hasVideo),
          });

          ack?.({ ok: true, peers });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on(
      "call:screen-start",
      async (
        payload: { channelId: string },
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        try {
          await authorizeChannelAccess(
            profile.id,
            payload.channelId,
            "screen:share"
          );
          ack?.({ ok: true });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on("call:speaking", (payload: { channelId: string; isSpeaking: boolean }) => {
      if (!socket.rooms.has(`call:${payload.channelId}`)) return;
      socket.to(`call:${payload.channelId}`).emit("call:speaking", {
        channelId: payload.channelId,
        userId: profile.id,
        isSpeaking: payload.isSpeaking,
      });
    });

    socket.on("call:leave", async (payload: { channelId: string }) => {
      const room = `call:${payload.channelId}`;
      await socket.leave(room);
      socket.data.calls.delete(payload.channelId);
      const remaining = await io.in(room).fetchSockets();
      if (remaining.length === 0) {
        await prisma.callSession.updateMany({
          where: { channelId: payload.channelId, endedAt: null },
          data: { activeCount: 0, endedAt: new Date() },
        });
      } else {
        await prisma.callSession.updateMany({
          where: { channelId: payload.channelId, endedAt: null },
          data: { activeCount: remaining.length },
        });
      }
      socket.to(room).emit("call:user-left", {
        channelId: payload.channelId,
        userId: profile.id,
      });
    });

    socket.on(
      "call:signal",
      (payload: {
        channelId: string;
        targetUserId: string;
        signal: unknown;
      }) => {
        if (!socket.rooms.has(`call:${payload.channelId}`)) return;
        io.to(`user:${payload.targetUserId}`).emit("call:signal", {
          channelId: payload.channelId,
          fromUserId: profile.id,
          fromName: profile.name,
          fromColor: profile.color,
          signal: payload.signal,
        });
      }
    );

    socket.on("disconnecting", async () => {
      for (const workspaceId of socket.data.workspaces) {
        const presence = await removeSocketPresence(
          workspaceId,
          profile.id,
          socket.id
        );
        io.to(`workspace:${workspaceId}`).emit("presence:update", {
          workspaceId,
          presence,
        });
      }
      for (const channelId of socket.data.calls) {
        socket.to(`call:${channelId}`).emit("call:user-left", {
          channelId,
          userId: profile.id,
        });
      }
      for (const whiteboardId of socket.data.whiteboards) {
        socket.to(`whiteboard:${whiteboardId}`).emit("whiteboard:cursor-left", {
          whiteboardId,
          userId: profile.id,
        });
      }
    });
  });

  setSocketServer(io);
  return io;
}
