import type { Prisma, TaskPriority, TaskStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const toolkitRepository = {
  async listWorkspaceResources(workspaceId: string) {
    const [documents, tasks, snippets, whiteboards, attachments, pinnedMessages] =
      await Promise.all([
        prisma.document.findMany({
          where: { workspaceId, isArchived: false },
          select: {
            id: true,
            title: true,
            clusterId: true,
            isPinned: true,
            updatedAt: true,
            owner: { select: { id: true, name: true, color: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.task.findMany({
          where: { workspaceId },
          include: {
            creator: { select: { id: true, name: true, color: true } },
            assignee: { select: { id: true, name: true, color: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.codeSnippet.findMany({
          where: { workspaceId },
          include: {
            author: { select: { id: true, name: true, color: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.whiteboard.findMany({
          where: { workspaceId },
          include: {
            createdBy: { select: { id: true, name: true, color: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.attachment.findMany({
          where: { workspaceId },
          include: {
            uploader: { select: { id: true, name: true, color: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.message.findMany({
          where: { workspaceId, isPinned: true, deletedAt: null },
          include: {
            user: { select: { id: true, name: true, color: true } },
            channel: { select: { id: true, name: true } },
          },
          orderBy: { pinnedAt: "desc" },
          take: 25,
        }),
      ]);

    return {
      documents,
      tasks,
      snippets,
      whiteboards,
      attachments,
      pinnedMessages,
    };
  },

  async createTask(data: {
    workspaceId: string;
    clusterId?: string | null;
    creatorId: string;
    assigneeId?: string | null;
    title: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: Date | null;
  }) {
    return prisma.task.create({
      data,
      include: {
        creator: { select: { id: true, name: true, color: true } },
        assignee: { select: { id: true, name: true, color: true } },
      },
    });
  },

  async updateTask(
    taskId: string,
    data: {
      title?: string;
      description?: string;
      assigneeId?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
      isPinned?: boolean;
      dueDate?: Date | null;
    }
  ) {
    return prisma.task.update({
      where: { id: taskId },
      data,
      include: {
        creator: { select: { id: true, name: true, color: true } },
        assignee: { select: { id: true, name: true, color: true } },
      },
    });
  },

  async createSnippet(data: {
    workspaceId: string;
    clusterId?: string | null;
    authorId: string;
    title: string;
    language: string;
    code: string;
  }) {
    return prisma.codeSnippet.create({
      data,
      include: {
        author: { select: { id: true, name: true, color: true } },
      },
    });
  },

  async updateSnippet(
    snippetId: string,
    data: { title?: string; language?: string; code?: string; isPinned?: boolean }
  ) {
    return prisma.codeSnippet.update({
      where: { id: snippetId },
      data,
      include: {
        author: { select: { id: true, name: true, color: true } },
      },
    });
  },

  async createWhiteboard(data: {
    workspaceId: string;
    clusterId?: string | null;
    createdById: string;
    title: string;
  }) {
    return prisma.whiteboard.create({
      data,
      include: {
        createdBy: { select: { id: true, name: true, color: true } },
      },
    });
  },

  async updateWhiteboard(
    whiteboardId: string,
    data: {
      title?: string;
      elements?: Prisma.InputJsonValue;
      isPinned?: boolean;
    }
  ) {
    return prisma.whiteboard.update({
      where: { id: whiteboardId },
      data,
      include: {
        createdBy: { select: { id: true, name: true, color: true } },
      },
    });
  },

  async searchWorkspace(workspaceId: string, query: string) {
    const [messages, documents, tasks, snippets, attachments] = await Promise.all([
      prisma.message.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          text: { contains: query, mode: "insensitive" },
        },
        include: {
          user: { select: { id: true, name: true, color: true } },
          channel: { select: { id: true, name: true } },
        },
        take: 15,
        orderBy: { createdAt: "desc" },
      }),
      prisma.document.findMany({
        where: {
          workspaceId,
          isArchived: false,
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { contentHtml: { contains: query, mode: "insensitive" } },
          ],
        },
        select: { id: true, title: true, updatedAt: true },
        take: 15,
      }),
      prisma.task.findMany({
        where: {
          workspaceId,
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { description: { contains: query, mode: "insensitive" } },
          ],
        },
        select: { id: true, title: true, status: true, priority: true },
        take: 15,
      }),
      prisma.codeSnippet.findMany({
        where: {
          workspaceId,
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { code: { contains: query, mode: "insensitive" } },
          ],
        },
        select: { id: true, title: true, language: true },
        take: 15,
      }),
      prisma.attachment.findMany({
        where: {
          workspaceId,
          fileName: { contains: query, mode: "insensitive" },
        },
        select: { id: true, fileName: true, url: true, mimeType: true },
        take: 15,
      }),
    ]);

    return { messages, documents, tasks, snippets, attachments };
  },
};
