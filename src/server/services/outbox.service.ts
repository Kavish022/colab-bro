import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notificationService } from "@/server/services/notification.service";

export interface OutboxNotificationPayload {
  recipientId: string;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  metadata?: Record<string, unknown>;
}

export const outboxService = {
  async enqueue(
    tx: Prisma.TransactionClient,
    params: {
      eventType: string;
      workspaceId?: string | null;
      aggregateId?: string | null;
      payload: OutboxNotificationPayload;
    }
  ) {
    return tx.outboxEvent.create({
      data: {
        eventType: params.eventType,
        workspaceId: params.workspaceId ?? null,
        aggregateId: params.aggregateId ?? null,
        payload: params.payload as unknown as Prisma.InputJsonValue,
        status: "PENDING",
      },
    });
  },

  async flushPending(batchSize = 25) {
    const events = await prisma.outboxEvent.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: batchSize,
    });

    for (const evt of events) {
      try {
        const payload = evt.payload as unknown as OutboxNotificationPayload;
        if (payload?.recipientId && payload?.type && payload?.title) {
          await notificationService.notify({
            workspaceId: evt.workspaceId,
            recipientId: payload.recipientId,
            actorId: payload.actorId ?? null,
            type: payload.type,
            title: payload.title,
            body: payload.body ?? "",
            link: payload.link ?? "/",
            metadata: payload.metadata ?? {},
          });
        }

        await prisma.outboxEvent.update({
          where: { id: evt.id },
          data: {
            status: "PROCESSED",
            processedAt: new Date(),
            attempts: { increment: 1 },
          },
        });
      } catch (err) {
        console.error("[Outbox Relay Error]", evt.id, err);
        await prisma.outboxEvent.update({
          where: { id: evt.id },
          data: {
            attempts: { increment: 1 },
            status: evt.attempts + 1 >= 5 ? "FAILED" : "PENDING",
          },
        });
      }
    }
  },
};
