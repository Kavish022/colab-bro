import { prisma } from "@/lib/prisma";
import { outboxService } from "@/server/services/outbox.service";

const messageInclude = {
  user: {
    select: { id: true, name: true, email: true, avatarUrl: true, color: true },
  },
  reactions: {
    include: {
      user: { select: { id: true, name: true } },
    },
  },
  receipts: {
    select: {
      userId: true,
      status: true,
      readAt: true,
    },
  },
  attachments: true,
  _count: {
    select: { replies: true },
  },
} as const;

export const channelRepository = {
  async listMessages(
    channelId: string,
    parentId?: string | null,
    afterSeq?: number,
    limit = 80
  ) {
    return prisma.message.findMany({
      where: {
        channelId,
        deletedAt: null,
        parentId: parentId === undefined ? null : parentId,
        ...(afterSeq !== undefined ? { sequence: { gt: afterSeq } } : {}),
      },
      include: messageInclude,
      orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
      take: limit,
    });
  },

  async findMessageById(messageId: string) {
    return prisma.message.findUnique({
      where: { id: messageId },
      include: messageInclude,
    });
  },

  async createMessage(params: {
    workspaceId: string;
    channelId: string;
    userId: string;
    text: string;
    parentId?: string | null;
    clientMessageId?: string | null;
    mentions?: string[];
    attachmentIds?: string[];
    dmPeerId?: string | null;
  }) {
    if (params.clientMessageId) {
      const duplicate = await prisma.message.findUnique({
        where: {
          channelId_clientMessageId: {
            channelId: params.channelId,
            clientMessageId: params.clientMessageId,
          },
        },
        include: messageInclude,
      });
      if (duplicate) return duplicate;
    }

    return prisma.$transaction(async (tx) => {
      const updatedChannel = await tx.channel.update({
        where: { id: params.channelId },
        data: { lastSequence: { increment: 1 } },
        select: { lastSequence: true },
      });

      const msg = await tx.message.create({
        data: {
          workspaceId: params.workspaceId,
          channelId: params.channelId,
          userId: params.userId,
          sequence: updatedChannel.lastSequence,
          clientMessageId: params.clientMessageId ?? null,
          text: params.text,
          parentId: params.parentId ?? null,
          mentions: params.mentions ?? [],
        },
        include: messageInclude,
      });

      if (params.attachmentIds?.length) {
        await tx.attachment.updateMany({
          where: {
            id: { in: params.attachmentIds },
            workspaceId: params.workspaceId,
          },
          data: { messageId: msg.id, channelId: params.channelId },
        });
      }

      // Enqueue transactional outbox events inside the same commit
      if (params.mentions?.length) {
        for (const mentionedId of params.mentions) {
          await outboxService.enqueue(tx, {
            eventType: "USER_MENTIONED",
            workspaceId: params.workspaceId,
            aggregateId: msg.id,
            payload: {
              recipientId: mentionedId,
              actorId: params.userId,
              type: "MENTION",
              title: `${msg.user.name} mentioned you`,
              body: params.text.slice(0, 140),
              link: `/workspaces/${params.workspaceId}?channel=${params.channelId}`,
              metadata: { channelId: params.channelId, messageId: msg.id },
            },
          });
        }
      }

      if (params.dmPeerId) {
        await outboxService.enqueue(tx, {
          eventType: "DIRECT_MESSAGE",
          workspaceId: params.workspaceId,
          aggregateId: msg.id,
          payload: {
            recipientId: params.dmPeerId,
            actorId: params.userId,
            type: "DIRECT_MESSAGE",
            title: `New direct message from ${msg.user.name}`,
            body: params.text.slice(0, 140),
            link: `/workspaces/${params.workspaceId}?channel=${params.channelId}`,
            metadata: { channelId: params.channelId, messageId: msg.id },
          },
        });
      }

      if (params.attachmentIds?.length) {
        return tx.message.findUniqueOrThrow({
          where: { id: msg.id },
          include: messageInclude,
        });
      }

      return msg;
    });
  },

  async editMessage(messageId: string, text: string) {
    return prisma.message.update({
      where: { id: messageId },
      data: { text, editedAt: new Date() },
      include: messageInclude,
    });
  },

  async softDeleteMessage(messageId: string) {
    return prisma.message.update({
      where: { id: messageId },
      data: { deletedAt: new Date() },
      select: { id: true, channelId: true, workspaceId: true },
    });
  },

  async toggleReaction(messageId: string, userId: string, emoji: string) {
    const existing = await prisma.messageReaction.findUnique({
      where: { messageId_userId_emoji: { messageId, userId, emoji } },
    });

    if (existing) {
      await prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      await prisma.messageReaction.create({
        data: { messageId, userId, emoji },
      });
    }

    return prisma.message.findUniqueOrThrow({
      where: { id: messageId },
      include: messageInclude,
    });
  },

  async setPinned(messageId: string, isPinned: boolean, userId: string) {
    return prisma.message.update({
      where: { id: messageId },
      data: {
        isPinned,
        pinnedById: isPinned ? userId : null,
        pinnedAt: isPinned ? new Date() : null,
      },
      include: messageInclude,
    });
  },

  async markReceiptsRead(messageIds: string[], userId: string) {
    const now = new Date();
    await Promise.all(
      messageIds.map((messageId) =>
        prisma.messageReceipt.upsert({
          where: { messageId_userId: { messageId, userId } },
          update: { status: "READ", readAt: now },
          create: {
            messageId,
            userId,
            status: "READ",
            deliveredAt: now,
            readAt: now,
          },
        })
      )
    );
  },
};
