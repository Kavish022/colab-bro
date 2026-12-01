import type { NotificationType } from "@prisma/client";
import { notificationRepository } from "@/server/repositories/notification.repo";
import { realtimeEmitter } from "@/server/realtime/emitter";

export const notificationService = {
  async notify(params: {
    workspaceId?: string | null;
    recipientId: string;
    actorId?: string | null;
    type: NotificationType;
    title: string;
    body?: string;
    link?: string;
    metadata?: Record<string, unknown>;
  }) {
    if (params.actorId && params.actorId === params.recipientId) {
      return null;
    }

    if (params.workspaceId) {
      const pref = await notificationRepository.getPreference(
        params.workspaceId,
        params.recipientId
      );
      if (pref?.muted) return null;
      if (pref?.muteMentions && params.type === "MENTION") return null;
      if (pref?.muteTasks && params.type === "TASK_ASSIGNED") return null;
      if (pref?.muteDocs && params.type === "DOC_UPDATED") return null;
    }

    const notification = await notificationRepository.create(params);
    realtimeEmitter.toUser(params.recipientId, "notification:new", notification);
    return notification;
  },

  async list(userId: string, workspaceId?: string) {
    const items = await notificationRepository.listForUser(userId, workspaceId);
    const unreadCount = items.filter((n) => !n.readAt).length;
    return { notifications: items, unreadCount };
  },

  async markRead(userId: string, notificationIds?: string[]) {
    return notificationRepository.markRead(userId, notificationIds);
  },

  async updatePreferences(
    workspaceId: string,
    userId: string,
    prefs: {
      muted?: boolean;
      muteMentions?: boolean;
      muteTasks?: boolean;
      muteDocs?: boolean;
    }
  ) {
    return notificationRepository.upsertPreference(workspaceId, userId, prefs);
  },
};
