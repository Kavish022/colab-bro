import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/middleware/core-auth";
import { networkRepository } from "@/server/repositories/network.repo";
import { outboxService } from "@/server/services/outbox.service";
import { realtimeEmitter } from "@/server/realtime/emitter";

export const networkService = {
  async listDirectory(currentUserId: string, query?: string) {
    const { profiles, connections } = await networkRepository.listDirectory(
      currentUserId,
      query
    );

    const connByPeer = new Map<
      string,
      {
        connectionId: string;
        status: "PENDING" | "ACCEPTED" | "DECLINED";
        direction: "sent" | "received";
      }
    >();

    for (const conn of connections) {
      const peerId =
        conn.requesterId === currentUserId
          ? conn.addresseeId
          : conn.requesterId;
      connByPeer.set(peerId, {
        connectionId: conn.id,
        status: conn.status,
        direction: conn.requesterId === currentUserId ? "sent" : "received",
      });
    }

    return {
      users: profiles.map((p) => {
        const rel = connByPeer.get(p.id);
        return {
          ...p,
          connectionId: rel?.connectionId ?? null,
          connectionStatus: rel?.status ?? null,
          connectionDirection: rel?.direction ?? null,
        };
      }),
      connections,
    };
  },

  async sendConnectionRequest(
    requesterId: string,
    addresseeId: string,
    note?: string
  ) {
    if (requesterId === addresseeId) {
      throw new ApiError(400, "Cannot send a connection request to yourself");
    }

    const addressee = await prisma.profile.findUnique({
      where: { id: addresseeId },
      select: { id: true, name: true },
    });
    if (!addressee) {
      throw new ApiError(404, "Target user not found");
    }

    const pairKey = [requesterId, addresseeId].sort().join(":");

    const connection = await prisma.$transaction(async (tx) => {
      const existing = await tx.userConnection.findUnique({
        where: { pairKey },
      });

      if (existing?.status === "ACCEPTED") {
        return existing;
      }

      const conn = await tx.userConnection.upsert({
        where: { pairKey },
        update: {
          requesterId,
          addresseeId,
          note: note ?? "",
          status: "PENDING",
        },
        create: {
          requesterId,
          addresseeId,
          pairKey,
          note: note ?? "",
          status: "PENDING",
        },
        include: {
          requester: {
            select: { id: true, name: true, email: true, color: true },
          },
          addressee: {
            select: { id: true, name: true, email: true, color: true },
          },
        },
      });

      await outboxService.enqueue(tx, {
        eventType: "CONNECTION_REQUESTED",
        aggregateId: conn.id,
        payload: {
          recipientId: addresseeId,
          actorId: requesterId,
          type: "INVITATION",
          title: `${conn.requester.name} sent you a connection request`,
          body: note?.trim() || "Connect to collaborate across workspaces.",
          link: "/dashboard",
        },
      });

      return conn;
    });

    void outboxService.flushPending();
    realtimeEmitter.toUser(addresseeId, "network:updated", {
      connectionId: connection.id,
    });
    realtimeEmitter.toUser(requesterId, "network:updated", {
      connectionId: connection.id,
    });

    return connection;
  },

  async cancelConnectionRequest(requesterId: string, connectionId: string) {
    const existing = await prisma.userConnection.findUnique({ where: { id: connectionId } });
    if (!existing) throw new ApiError(404, "Connection request no longer exists");
    if (existing.requesterId !== requesterId) {
      throw new ApiError(403, "Only the sender can cancel this connection request");
    }
    if (existing.status !== "PENDING") throw new ApiError(409, "This request is no longer pending");

    const deleted = await networkRepository.cancelConnectionRequest(connectionId, requesterId);
    if (!deleted.count) throw new ApiError(409, "This request changed before it could be cancelled. Please refresh and try again.");

    realtimeEmitter.toUser(requesterId, "network:updated", { connectionId });
    realtimeEmitter.toUser(existing.addresseeId, "network:updated", { connectionId });
  },

  async respondConnectionRequest(
    userId: string,
    connectionId: string,
    decision: "ACCEPTED" | "DECLINED"
  ) {
    const existing = await prisma.userConnection.findUnique({
      where: { id: connectionId },
    });
    if (!existing) {
      throw new ApiError(404, "Connection request not found");
    }
    if (existing.addresseeId !== userId) {
      throw new ApiError(403, "Only the recipient can respond to this request");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const conn = await tx.userConnection.update({
        where: { id: connectionId },
        data: { status: decision },
        include: {
          requester: {
            select: { id: true, name: true, email: true, color: true },
          },
          addressee: {
            select: { id: true, name: true, email: true, color: true },
          },
        },
      });

      if (decision === "ACCEPTED") {
        await outboxService.enqueue(tx, {
          eventType: "CONNECTION_ACCEPTED",
          aggregateId: conn.id,
          payload: {
            recipientId: conn.requesterId,
            actorId: userId,
            type: "INVITATION",
            title: `${conn.addressee.name} accepted your connection request`,
            body: "You are now connected on Colab Bro.",
            link: "/dashboard",
          },
        });
      }

      return conn;
    });

    void outboxService.flushPending();
    realtimeEmitter.toUser(updated.requesterId, "network:updated", {
      connectionId: updated.id,
    });
    realtimeEmitter.toUser(updated.addresseeId, "network:updated", {
      connectionId: updated.id,
    });

    return updated;
  },
};
