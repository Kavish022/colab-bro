import type {
  Prisma,
  RoleKey,
  WorkspaceJoinPolicy,
  WorkspaceVisibility,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const workspaceRepository = {
  async getRoleByKey(key: RoleKey) {
    return prisma.role.findUnique({ where: { key } });
  },

  async findUserWorkspaces(userId: string, includeArchived = false) {
    return prisma.workspace.findMany({
      where: {
        ...(includeArchived ? {} : { isArchived: false }),
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        members: {
          where: { userId },
          include: { role: { select: { key: true, name: true } } },
        },
        _count: {
          select: { members: true, clusters: true, channels: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  },

  async findPublicWorkspaces(userId: string, query?: string) {
    const q = query?.trim();
    return prisma.workspace.findMany({
      where: {
        visibility: "PUBLIC",
        isArchived: false,
        NOT: {
          OR: [{ ownerId: userId }, { members: { some: { userId } } }],
        },
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
                { slug: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        joinPolicy: true,
        owner: { select: { id: true, name: true, color: true } },
        joinRequests: {
          where: { requesterId: userId },
          select: { id: true, status: true, message: true, createdAt: true },
        },
        _count: { select: { members: true, clusters: true, channels: true } },
      },
      take: 30,
      orderBy: { createdAt: "desc" },
    });
  },

  async findByIdWithContext(workspaceId: string) {
    return prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        owner: {
          select: { id: true, name: true, email: true, avatarUrl: true, color: true },
        },
        members: {
          include: {
            role: { select: { id: true, key: true, name: true, rank: true } },
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatarUrl: true,
                color: true,
                lastSeenAt: true,
              },
            },
          },
          orderBy: { joinedAt: "asc" },
        },
        clusters: {
          where: { isArchived: false },
          include: {
            members: {
              select: {
                userId: true,
                role: { select: { key: true } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        channels: {
          where: { isArchived: false },
          orderBy: { createdAt: "asc" },
        },
      },
    });
  },

  async createWithDefaults(params: {
    name: string;
    slug: string;
    description: string;
    visibility: WorkspaceVisibility;
    joinPolicy: WorkspaceJoinPolicy;
    ownerId: string;
    ownerRoleId: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: params.name,
          slug: params.slug,
          description: params.description,
          visibility: params.visibility,
          joinPolicy: params.joinPolicy,
          ownerId: params.ownerId,
          members: {
            create: {
              userId: params.ownerId,
              roleId: params.ownerRoleId,
            },
          },
          channels: {
            create: [
              {
                name: "general",
                topic: "Workspace-wide announcements and collaboration",
                type: "PUBLIC",
                createdById: params.ownerId,
              },
              {
                name: "random",
                topic: "Casual discussion and quick check-ins",
                type: "PUBLIC",
                createdById: params.ownerId,
              },
            ],
          },
        },
        include: {
          channels: true,
        },
      });

      return workspace;
    });
  },

  async update(
    workspaceId: string,
    data: {
      name?: string;
      description?: string;
      visibility?: WorkspaceVisibility;
      joinPolicy?: WorkspaceJoinPolicy;
      isArchived?: boolean;
      archivedAt?: Date | null;
      settings?: Prisma.InputJsonValue;
    }
  ) {
    return prisma.workspace.update({
      where: { id: workspaceId },
      data,
    });
  },
};
