import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const notificationRepository = {
  async create(params: {
    workspaceId?: string | null;
    recipientId: string;
    actorId?: string | null;
    type: NotificationType;
    title: string;
    body?: string;
    link?: string;
    metadata?: Record<string, unknown>;
  }) {
    return prisma.notification.create({
      data: {
        workspaceId: params.workspaceId ?? null,
        recipientId: params.recipientId,
        actorId: params.actorId ?? null,
        type: params.type,
        title: params.title,
        body: params.body ?? "",
        link: params.link ?? "/",
        metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
      },
      include: {
        actor: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
    });
  },

  async listForUser(userId: string, workspaceId?: string) {
    return prisma.notification.findMany({
      where: {
        recipientId: userId,
        ...(workspaceId ? { workspaceId } : {}),
      },
      include: {
        actor: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    });
  },

  async markRead(userId: string, notificationIds?: string[]) {
    return prisma.notification.updateMany({
      where: {
        recipientId: userId,
        readAt: null,
        ...(notificationIds?.length ? { id: { in: notificationIds } } : {}),
      },
      data: { readAt: new Date() },
    });
  },

  async getPreference(workspaceId: string, userId: string) {
    return prisma.notificationPreference.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
  },

  async upsertPreference(
    workspaceId: string,
    userId: string,
    data: {
      muted?: boolean;
      muteMentions?: boolean;
      muteTasks?: boolean;
      muteDocs?: boolean;
    }
  ) {
    return prisma.notificationPreference.upsert({
      where: { workspaceId_userId: { workspaceId, userId } },
      update: data,
      create: {
        workspaceId,
        userId,
        ...data,
      },
    });
  },
};
