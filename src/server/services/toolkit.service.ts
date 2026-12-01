import type { Prisma, TaskPriority, TaskStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ApiError,
  authorizeClusterAccess,
  authorizeWorkspaceMember,
} from "@/server/middleware/auth";
import { toolkitRepository } from "@/server/repositories/toolkit.repo";
import { notificationService } from "@/server/services/notification.service";
import { realtimeEmitter } from "@/server/realtime/emitter";

export const toolkitService = {
  async getResources(userId: string, workspaceId: string) {
    const auth = await authorizeWorkspaceMember(userId, workspaceId);
    const data = await toolkitRepository.listWorkspaceResources(workspaceId);

    const isPrivileged = auth.role === "OWNER" || auth.role === "ADMIN";
    const allowedClusters = new Set(
      (
        await prisma.cluster.findMany({
          where: {
            workspaceId,
            OR: isPrivileged
              ? undefined
              : [
                  { isPrivate: false },
                  { members: { some: { userId } } },
                ],
          },
          select: { id: true },
        })
      ).map((c) => c.id)
    );

    const filterByCluster = <T extends { clusterId?: string | null }>(items: T[]) =>
      items.filter((item) => !item.clusterId || allowedClusters.has(item.clusterId));

    return {
      documents: filterByCluster(data.documents),
      tasks: filterByCluster(data.tasks),
      snippets: filterByCluster(data.snippets),
      whiteboards: filterByCluster(data.whiteboards),
      attachments: data.attachments,
      pinnedMessages: data.pinnedMessages,
    };
  },

  async createWorkspaceDocument(
    userId: string,
    workspaceId: string,
    input: { title?: string; clusterId?: string }
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:write");
    if (input.clusterId) {
      await authorizeClusterAccess(userId, input.clusterId);
    }

    const doc = await prisma.document.create({
      data: {
        workspaceId,
        clusterId: input.clusterId ?? null,
        title: input.title ?? "Untitled Workspace Doc",
        ownerId: userId,
        members: {
          create: { userId, role: "OWNER" },
        },
      },
      select: {
        id: true,
        title: true,
        clusterId: true,
        isPinned: true,
        updatedAt: true,
        owner: { select: { id: true, name: true, color: true } },
      },
    });

    realtimeEmitter.toWorkspace(workspaceId, "toolkit:updated", {
      workspaceId,
      kind: "document",
    });
    return doc;
  },

  async createTask(
    userId: string,
    workspaceId: string,
    input: {
      title: string;
      description?: string;
      clusterId?: string;
      assigneeId?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
      dueDate?: string | null;
    }
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:write");
    if (input.clusterId) {
      await authorizeClusterAccess(userId, input.clusterId);
    }
    if (input.assigneeId) {
      await authorizeWorkspaceMember(input.assigneeId, workspaceId);
    }

    const task = await toolkitRepository.createTask({
      workspaceId,
      clusterId: input.clusterId ?? null,
      creatorId: userId,
      assigneeId: input.assigneeId ?? null,
      title: input.title,
      description: input.description ?? "",
      status: input.status ?? "TODO",
      priority: input.priority ?? "MEDIUM",
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
    });

    if (task.assigneeId) {
      await notificationService.notify({
        workspaceId,
        recipientId: task.assigneeId,
        actorId: userId,
        type: "TASK_ASSIGNED",
        title: "New task assigned to you",
        body: task.title,
        link: `/workspaces/${workspaceId}?tab=tasks`,
      });
    }

    realtimeEmitter.toWorkspace(workspaceId, "toolkit:updated", {
      workspaceId,
      kind: "task",
      task,
    });
    return task;
  },

  async updateTask(
    userId: string,
    workspaceId: string,
    taskId: string,
    input: {
      title?: string;
      description?: string;
      assigneeId?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
      isPinned?: boolean;
      dueDate?: string | null;
    }
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:write");
    const existing = await prisma.task.findFirst({
      where: { id: taskId, workspaceId },
    });
    if (!existing) throw new ApiError(404, "Task not found");

    if (input.assigneeId) {
      await authorizeWorkspaceMember(input.assigneeId, workspaceId);
    }

    const updated = await toolkitRepository.updateTask(taskId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.assigneeId !== undefined
        ? { assigneeId: input.assigneeId }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
      ...(input.dueDate !== undefined
        ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
        : {}),
    });

    if (input.assigneeId && input.assigneeId !== existing.assigneeId) {
      await notificationService.notify({
        workspaceId,
        recipientId: input.assigneeId,
        actorId: userId,
        type: "TASK_ASSIGNED",
        title: "Task assigned to you",
        body: updated.title,
        link: `/workspaces/${workspaceId}?tab=tasks`,
      });
    }

    realtimeEmitter.toWorkspace(workspaceId, "toolkit:updated", {
      workspaceId,
      kind: "task",
      task: updated,
    });
    return updated;
  },

  async createSnippet(
    userId: string,
    workspaceId: string,
    input: {
      title: string;
      language?: string;
      code: string;
      clusterId?: string;
    }
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:write");
    if (input.clusterId) {
      await authorizeClusterAccess(userId, input.clusterId);
    }

    const snippet = await toolkitRepository.createSnippet({
      workspaceId,
      clusterId: input.clusterId ?? null,
      authorId: userId,
      title: input.title,
      language: input.language ?? "typescript",
      code: input.code,
    });

    realtimeEmitter.toWorkspace(workspaceId, "toolkit:updated", {
      workspaceId,
      kind: "snippet",
      snippet,
    });
    return snippet;
  },

  async createWhiteboard(
    userId: string,
    workspaceId: string,
    input: { title?: string; clusterId?: string }
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:write");
    if (input.clusterId) {
      await authorizeClusterAccess(userId, input.clusterId);
    }

    const board = await toolkitRepository.createWhiteboard({
      workspaceId,
      clusterId: input.clusterId ?? null,
      createdById: userId,
      title: input.title ?? "Shared Whiteboard",
    });

    realtimeEmitter.toWorkspace(workspaceId, "toolkit:updated", {
      workspaceId,
      kind: "whiteboard",
      whiteboard: board,
    });
    return board;
  },

  async updateWhiteboard(
    userId: string,
    workspaceId: string,
    whiteboardId: string,
    input: {
      title?: string;
      elements?: Record<string, unknown>[];
      isPinned?: boolean;
    }
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:write");
    const existing = await prisma.whiteboard.findFirst({
      where: { id: whiteboardId, workspaceId },
    });
    if (!existing) throw new ApiError(404, "Whiteboard not found");

    const updated = await toolkitRepository.updateWhiteboard(whiteboardId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.elements !== undefined
        ? { elements: input.elements as Prisma.InputJsonValue }
        : {}),
      ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
    });

    realtimeEmitter.toWorkspace(workspaceId, "whiteboard:saved", {
      workspaceId,
      whiteboardId,
      updatedAt: updated.updatedAt,
    });
    return updated;
  },

  async search(userId: string, workspaceId: string, query: string) {
    await authorizeWorkspaceMember(userId, workspaceId, "resource:read");
    if (!query.trim()) {
      return {
        messages: [],
        documents: [],
        tasks: [],
        snippets: [],
        attachments: [],
      };
    }
    return toolkitRepository.searchWorkspace(workspaceId, query.trim());
  },
};
