import { prisma } from "@/lib/prisma";

export const networkRepository = {
  async listDirectory(currentUserId: string, query?: string) {
    const q = query?.trim();
    const [profiles, connections] = await Promise.all([
      prisma.profile.findMany({
        where: {
          id: { not: currentUserId },
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          color: true,
          lastSeenAt: true,
        },
        orderBy: { name: "asc" },
        take: 40,
      }),
      prisma.userConnection.findMany({
        where: {
          OR: [{ requesterId: currentUserId }, { addresseeId: currentUserId }],
        },
        include: {
          requester: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
              color: true,
            },
          },
          addressee: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
              color: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    return { profiles, connections };
  },

  // to cancel the network

  async cancelConnectionRequest(connectionId: string, requesterId: string) {
    return prisma.userConnection.deleteMany({
      where: {
        id: connectionId,
        requesterId,
        status: "PENDING",
      },
    });
  },
  async listConnections(userId: string) {
    return prisma.userConnection.findMany({
      where: {
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      include: {
        requester: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            color: true,
          },
        },
        addressee: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            color: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  },
};
