import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const auditRepository = {
  async record(params: {
    workspaceId: string;
    actorId: string;
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    return prisma.auditLog.create({
      data: {
        workspaceId: params.workspaceId,
        actorId: params.actorId,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId ?? null,
        metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  },

  async listByWorkspace(workspaceId: string, limit = 50) {
    return prisma.auditLog.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        actor: {
          select: { id: true, name: true, email: true, avatarUrl: true, color: true },
        },
      },
    });
  },
};
