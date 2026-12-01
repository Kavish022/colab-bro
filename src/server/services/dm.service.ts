import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/middleware/core-auth";
import { outboxService } from "@/server/services/outbox.service";
import { realtimeEmitter } from "@/server/realtime/emitter";

export const directMessageService = {
  async listThreads(userId: string) {
    const threads = await prisma.directThread.findMany({
      where: {
        OR: [{ userAId: userId }, { userBId: userId }],
      },
      include: {
        userA: {
          select: { id: true, name: true, email: true, avatarUrl: true, color: true },
        },
        userB: {
          select: { id: true, name: true, email: true, avatarUrl: true, color: true },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            text: true,
            senderId: true,
            readAt: true,
            createdAt: true,
          },
        },
      },
      orderBy: { lastMessageAt: "desc" },
    });

    return threads.map((t) => {
      const peer = t.userAId === userId ? t.userB : t.userA;
      const lastMessage = t.messages[0] ?? null;
      return {
        id: t.id,
        peer,
        lastMessage,
        lastMessageAt: t.lastMessageAt,
      };
    });
  },

  async getMessagesWithPeer(userId: string, peerId: string) {
    if (userId === peerId) {
      throw new ApiError(400, "Cannot open direct chat with yourself");
    }

    const peer = await prisma.profile.findUnique({
      where: { id: peerId },
      select: { id: true, name: true, email: true, avatarUrl: true, color: true },
    });
    if (!peer) {
      throw new ApiError(404, "User not found");
    }

    const pairKey = [userId, peerId].sort().join(":");
    const thread = await prisma.directThread.findUnique({
      where: { pairKey },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
          take: 100,
          include: {
            sender: {
              select: { id: true, name: true, email: true, avatarUrl: true, color: true },
            },
          },
        },
      },
    });

    if (thread) {
      await prisma.directMessage.updateMany({
        where: {
          threadId: thread.id,
          senderId: peerId,
          readAt: null,
        },
        data: { readAt: new Date() },
      });
    }

    return {
      peer,
      threadId: thread?.id ?? null,
      messages: thread?.messages ?? [],
    };
  },

  // Ungated direct message: any authenticated user can message any other user directly
  // without requiring workspace membership or an accepted connection first.
  async sendMessage(senderId: string, recipientId: string, text: string) {
    if (senderId === recipientId) {
      throw new ApiError(400, "Cannot send a direct message to yourself");
    }

    const trimmed = text.trim();
    if (!trimmed) {
      throw new ApiError(400, "Message text cannot be empty");
    }

    const recipient = await prisma.profile.findUnique({
      where: { id: recipientId },
      select: { id: true },
    });
    if (!recipient) {
      throw new ApiError(404, "Recipient user not found");
    }

    const [userAId, userBId] = [senderId, recipientId].sort();
    const pairKey = `${userAId}:${userBId}`;

    const message = await prisma.$transaction(async (tx) => {
      const thread = await tx.directThread.upsert({
        where: { pairKey },
        update: { lastMessageAt: new Date() },
        create: {
          pairKey,
          userAId,
          userBId,
          lastMessageAt: new Date(),
        },
      });

      const created = await tx.directMessage.create({
        data: {
          threadId: thread.id,
          senderId,
          text: trimmed,
        },
        include: {
          sender: {
            select: { id: true, name: true, email: true, avatarUrl: true, color: true },
          },
        },
      });

      await outboxService.enqueue(tx, {
        eventType: "GLOBAL_DIRECT_MESSAGE",
        aggregateId: created.id,
        payload: {
          recipientId,
          actorId: senderId,
          type: "DIRECT_MESSAGE",
          title: `Direct message from ${created.sender.name}`,
          body: trimmed.slice(0, 140),
          link: `/dashboard?dm=${senderId}`,
          metadata: { threadId: thread.id, senderId },
        },
      });

      return created;
    });

    void outboxService.flushPending();
    realtimeEmitter.toUser(recipientId, "dm:new", {
      peerId: senderId,
      message,
    });
    realtimeEmitter.toUser(senderId, "dm:new", {
      peerId: recipientId,
      message,
    });

    return message;
  },
};
