import type { ChannelType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ApiError,
  authorizeChannelAccess,
  authorizeClusterAccess,
  authorizeWorkspaceMember,
  type ChannelPermissionKey,
} from "@/server/middleware/auth";
import { channelRepository } from "@/server/repositories/channel.repo";
import { auditRepository } from "@/server/repositories/audit.repo";
import { outboxService } from "@/server/services/outbox.service";
import { getSocketServer, realtimeEmitter } from "@/server/realtime/emitter";

export const channelService = {
  async createChannel(
    actorId: string,
    workspaceId: string,
    input: {
      name: string;
      topic?: string;
      type?: Exclude<ChannelType, "DIRECT">;
      isRestricted?: boolean;
      clusterId?: string;
    }
  ) {
    await authorizeWorkspaceMember(actorId, workspaceId, "channel:manage");
    if (input.clusterId) {
      const { cluster } = await authorizeClusterAccess(actorId, input.clusterId);
      if (cluster.workspaceId !== workspaceId) {
        throw new ApiError(403, "Cluster does not belong to this workspace");
      }
    }

    const memberRole = await prisma.role.findUnique({
      where: { key: "ADMIN" },
    });

    const channel = await prisma.channel.create({
      data: {
        workspaceId,
        clusterId: input.clusterId ?? null,
        name: input.name.toLowerCase().replace(/\s+/g, "-"),
        topic: input.topic ?? "",
        type: input.type ?? "PUBLIC",
        isRestricted: Boolean(input.isRestricted),
        createdById: actorId,
        ...(memberRole
          ? {
              members: {
                create: { userId: actorId, roleId: memberRole.id },
              },
            }
          : {}),
      },
    });

    realtimeEmitter.toWorkspace(workspaceId, "channel:updated", {
      workspaceId,
      channel,
    });
    return channel;
  },

  async getOrCreateDirectChannel(
    actorId: string,
    workspaceId: string,
    targetUserId: string
  ) {
    await authorizeWorkspaceMember(actorId, workspaceId);
    await authorizeWorkspaceMember(targetUserId, workspaceId);

    const [a, b] = [actorId, targetUserId].sort();
    const dmKey = `${a}:${b}`;

    const existing = await prisma.channel.findUnique({
      where: { workspaceId_dmKey: { workspaceId, dmKey } },
    });
    if (existing) return existing;

    const targetProfile = await prisma.profile.findUnique({
      where: { id: targetUserId },
      select: { name: true },
    });

    const channel = await prisma.channel.create({
      data: {
        workspaceId,
        name: targetProfile ? `DM: ${targetProfile.name}` : "Direct Message",
        type: "DIRECT",
        dmKey,
        createdById: actorId,
      },
    });

    realtimeEmitter.toUser(actorId, "channel:updated", { workspaceId, channel });
    realtimeEmitter.toUser(targetUserId, "channel:updated", {
      workspaceId,
      channel,
    });
    return channel;
  },

  async listMessages(
    userId: string,
    channelId: string,
    parentId?: string | null,
    afterSeq?: number
  ) {
    const auth = await authorizeChannelAccess(userId, channelId);
    const messages = await channelRepository.listMessages(
      channelId,
      parentId,
      afterSeq
    );
    return {
      messages,
      effectivePermissions: auth.effectivePermissions,
    };
  },

  async sendMessage(
    userId: string,
    channelId: string,
    input: {
      text: string;
      parentId?: string;
      clientMessageId?: string;
      mentions?: string[];
      attachmentIds?: string[];
    }
  ) {
    const { channel } = await authorizeChannelAccess(
      userId,
      channelId,
      "message:send"
    );

    const dmPeerId =
      channel.type === "DIRECT" && channel.dmKey
        ? channel.dmKey.split(":").find((id) => id !== userId) ?? null
        : null;

    const message = await channelRepository.createMessage({
      workspaceId: channel.workspaceId,
      channelId,
      userId,
      text: input.text,
      parentId: input.parentId ?? null,
      clientMessageId: input.clientMessageId ?? null,
      mentions: input.mentions ?? [],
      attachmentIds: input.attachmentIds ?? [],
      dmPeerId,
    });

    realtimeEmitter.toChannel(channelId, "message:new", {
      channelId,
      message,
    });

    void outboxService.flushPending();
    return message;
  },

  async editMessage(userId: string, messageId: string, text: string) {
    const existing = await channelRepository.findMessageById(messageId);
    if (!existing || !existing.channelId) {
      throw new ApiError(404, "Message not found");
    }

    await authorizeChannelAccess(userId, existing.channelId);
    if (existing.userId !== userId) {
      throw new ApiError(403, "Only the author can edit this message");
    }

    const updated = await channelRepository.editMessage(messageId, text);
    realtimeEmitter.toChannel(existing.channelId, "message:updated", {
      channelId: existing.channelId,
      message: updated,
    });
    return updated;
  },

  async deleteMessage(userId: string, messageId: string) {
    const existing = await channelRepository.findMessageById(messageId);
    if (!existing || !existing.channelId) {
      throw new ApiError(404, "Message not found");
    }

    const { effectivePermissions } = await authorizeChannelAccess(
      userId,
      existing.channelId
    );
    if (existing.userId !== userId && !effectivePermissions["message:moderate"]) {
      throw new ApiError(403, "Cannot delete another member's message");
    }

    await channelRepository.softDeleteMessage(messageId);
    realtimeEmitter.toChannel(existing.channelId, "message:deleted", {
      channelId: existing.channelId,
      messageId,
    });
  },

  async toggleReaction(userId: string, messageId: string, emoji: string) {
    const existing = await channelRepository.findMessageById(messageId);
    if (!existing || !existing.channelId) {
      throw new ApiError(404, "Message not found");
    }
    await authorizeChannelAccess(userId, existing.channelId);

    const updated = await channelRepository.toggleReaction(
      messageId,
      userId,
      emoji
    );
    realtimeEmitter.toChannel(existing.channelId, "message:updated", {
      channelId: existing.channelId,
      message: updated,
    });
    return updated;
  },

  async pinMessage(userId: string, messageId: string, isPinned: boolean) {
    const existing = await channelRepository.findMessageById(messageId);
    if (!existing || !existing.channelId || !existing.workspaceId) {
      throw new ApiError(404, "Message not found");
    }
    await authorizeChannelAccess(
      userId,
      existing.channelId,
      "message:moderate"
    );

    const updated = await channelRepository.setPinned(messageId, isPinned, userId);
    realtimeEmitter.toChannel(existing.channelId, "message:updated", {
      channelId: existing.channelId,
      message: updated,
    });
    realtimeEmitter.toWorkspace(existing.workspaceId, "toolkit:updated", {
      workspaceId: existing.workspaceId,
    });
    return updated;
  },

  async markRead(userId: string, channelId: string, messageIds: string[]) {
    await authorizeChannelAccess(userId, channelId);
    await channelRepository.markReceiptsRead(messageIds, userId);
    realtimeEmitter.toChannel(channelId, "message:read", {
      channelId,
      userId,
      messageIds,
      readAt: new Date().toISOString(),
    });
  },

  async discoverChannels(userId: string, workspaceId: string) {
    const wsAuth = await authorizeWorkspaceMember(userId, workspaceId);
    const isPrivileged = wsAuth.role === "OWNER" || wsAuth.role === "ADMIN";

    // Private channels are completely hidden from unauthorized non-members
    const channels = await prisma.channel.findMany({
      where: {
        workspaceId,
        isArchived: false,
        type: isPrivileged ? { in: ["PUBLIC", "PRIVATE"] } : "PUBLIC",
      },
      include: {
        members: { where: { userId }, select: { id: true } },
        joinRequests: {
          where: { requestedById: userId },
          select: { id: true, status: true },
        },
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return channels.map((ch) => ({
      id: ch.id,
      name: ch.name,
      topic: ch.topic,
      type: ch.type,
      isRestricted: ch.isRestricted,
      memberCount: ch._count.members,
      isJoined:
        isPrivileged || !ch.isRestricted || ch.members.length > 0,
      requestStatus: ch.joinRequests[0]?.status ?? null,
    }));
  },

  async joinOrRequestChannel(userId: string, channelId: string) {
    const channel = await prisma.channel.findUnique({
      where: { id: channelId },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        type: true,
        isRestricted: true,
        createdById: true,
      },
    });
    if (!channel) throw new ApiError(404, "Channel not found");
    const wsAuth = await authorizeWorkspaceMember(userId, channel.workspaceId);

    if (channel.type === "PRIVATE" && wsAuth.role === "GUEST") {
      throw new ApiError(403, "Private channel access denied");
    }

    const defaultRole = await prisma.role.findUnique({
      where: { key: wsAuth.role },
    });
    if (!defaultRole) throw new ApiError(500, "Role not seeded");

    if (!channel.isRestricted) {
      const member = await prisma.channelMember.upsert({
        where: { channelId_userId: { channelId, userId } },
        update: {},
        create: { channelId, userId, roleId: defaultRole.id },
      });
      realtimeEmitter.toWorkspace(channel.workspaceId, "channel:updated", {
        workspaceId: channel.workspaceId,
      });
      return { joined: true, status: "JOINED", member };
    }

    const request = await prisma.$transaction(async (tx) => {
      const req = await tx.channelJoinRequest.upsert({
        where: {
          channelId_requestedById: { channelId, requestedById: userId },
        },
        update: { status: "PENDING", reviewedAt: null, reviewedById: null },
        create: { channelId, requestedById: userId, status: "PENDING" },
        include: {
          requestedBy: { select: { id: true, name: true } },
        },
      });

      await outboxService.enqueue(tx, {
        eventType: "CHANNEL_JOIN_REQUESTED",
        workspaceId: channel.workspaceId,
        aggregateId: req.id,
        payload: {
          recipientId: channel.createdById,
          actorId: userId,
          type: "INVITATION",
          title: `${req.requestedBy.name} requested to join #${channel.name}`,
          body: "Review pending channel access requests.",
          link: `/workspaces/${channel.workspaceId}`,
        },
      });

      return req;
    });

    void outboxService.flushPending();
    return { joined: false, status: "PENDING", request };
  },

  async listJoinRequests(actorId: string, channelId: string) {
    await authorizeChannelAccess(actorId, channelId, "channel:manage");
    return prisma.channelJoinRequest.findMany({
      where: { channelId, status: "PENDING" },
      include: {
        requestedBy: {
          select: { id: true, name: true, email: true, color: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  },

  async reviewJoinRequest(
    reviewerId: string,
    channelId: string,
    requestId: string,
    decision: "APPROVED" | "REJECTED"
  ) {
    const { channel } = await authorizeChannelAccess(
      reviewerId,
      channelId,
      "channel:manage"
    );

    const joinRequest = await prisma.channelJoinRequest.findFirst({
      where: { id: requestId, channelId },
    });
    if (!joinRequest) throw new ApiError(404, "Join request not found");

    const wsMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: channel.workspaceId,
          userId: joinRequest.requestedById,
        },
      },
    });
    const fallbackRole = await prisma.role.findUnique({
      where: { key: "MEMBER" },
    });
    const roleId = wsMember?.roleId ?? fallbackRole?.id;
    if (!roleId) throw new ApiError(500, "Role not found");

    const updated = await prisma.$transaction(async (tx) => {
      const req = await tx.channelJoinRequest.update({
        where: { id: requestId },
        data: {
          status: decision,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
        },
      });

      if (decision === "APPROVED") {
        await tx.channelMember.upsert({
          where: {
            channelId_userId: {
              channelId,
              userId: joinRequest.requestedById,
            },
          },
          update: {},
          create: {
            channelId,
            userId: joinRequest.requestedById,
            roleId,
          },
        });
      }

      await outboxService.enqueue(tx, {
        eventType: "CHANNEL_JOIN_REVIEWED",
        workspaceId: channel.workspaceId,
        aggregateId: req.id,
        payload: {
          recipientId: joinRequest.requestedById,
          actorId: reviewerId,
          type: "PERMISSION_CHANGED",
          title:
            decision === "APPROVED"
              ? `Access approved for #${channel.name}`
              : `Access request declined for #${channel.name}`,
          body:
            decision === "APPROVED"
              ? "You can now collaborate in this channel."
              : "Contact a workspace admin for access.",
          link: `/workspaces/${channel.workspaceId}?channel=${channelId}`,
        },
      });

      return req;
    });

    void outboxService.flushPending();
    realtimeEmitter.toWorkspace(channel.workspaceId, "channel:updated", {
      workspaceId: channel.workspaceId,
    });
    return updated;
  },

  async listMemberPermissions(actorId: string, channelId: string) {
    const { channel } = await authorizeChannelAccess(
      actorId,
      channelId,
      "channel:manage"
    );

    const wsMembers = await prisma.workspaceMember.findMany({
      where: { workspaceId: channel.workspaceId },
      include: {
        role: true,
        user: { select: { id: true, name: true, email: true, color: true } },
      },
      orderBy: { joinedAt: "asc" },
    });

    const channelMembers = await prisma.channelMember.findMany({
      where: { channelId },
      select: { userId: true, permissionsOverride: true },
    });
    const overrideByUser = new Map(
      channelMembers.map((cm) => [
        cm.userId,
        (cm.permissionsOverride as Record<string, boolean>) ?? {},
      ])
    );

    return wsMembers.map((m) => ({
      userId: m.userId,
      user: m.user,
      workspaceRole: m.role.key,
      overrides: overrideByUser.get(m.userId) ?? {},
    }));
  },

  async updateMemberPermissions(
    actorId: string,
    channelId: string,
    targetUserId: string,
    overrides: Partial<Record<ChannelPermissionKey, boolean>>
  ) {
    const { channel } = await authorizeChannelAccess(
      actorId,
      channelId,
      "channel:manage"
    );
    const targetWsMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: channel.workspaceId,
          userId: targetUserId,
        },
      },
      include: { role: true },
    });
    if (!targetWsMember) {
      throw new ApiError(404, "Target user is not a workspace member");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const member = await tx.channelMember.upsert({
        where: { channelId_userId: { channelId, userId: targetUserId } },
        update: {
          permissionsOverride: overrides as Prisma.InputJsonValue,
        },
        create: {
          channelId,
          userId: targetUserId,
          roleId: targetWsMember.roleId,
          permissionsOverride: overrides as Prisma.InputJsonValue,
        },
      });

      await outboxService.enqueue(tx, {
        eventType: "PERMISSION_CHANGED",
        workspaceId: channel.workspaceId,
        aggregateId: channelId,
        payload: {
          recipientId: targetUserId,
          actorId,
          type: "PERMISSION_CHANGED",
          title: `Permissions updated in #${channel.name}`,
          body: "A workspace administrator updated your channel privileges.",
          link: `/workspaces/${channel.workspaceId}?channel=${channelId}`,
        },
      });

      return member;
    });

    await auditRepository.record({
      workspaceId: channel.workspaceId,
      actorId,
      action: "channel.permissions_updated",
      targetType: "ChannelMember",
      targetId: targetUserId,
      metadata: { channelId, overrides },
    });

    const latestAuth = await authorizeChannelAccess(targetUserId, channelId);
    realtimeEmitter.toUser(targetUserId, "channel:permissions-updated", {
      channelId,
      permissions: latestAuth.effectivePermissions,
    });

    // Enforce mid-call media revocation immediately if screen:share or call:join is denied
    const io = getSocketServer();
    if (io) {
      const targetSockets = await io.in(`user:${targetUserId}`).fetchSockets();
      for (const sock of targetSockets) {
        if (overrides["screen:share"] === false) {
          sock.emit("call:permission-revoked", {
            channelId,
            permission: "screen:share",
          });
        }
        if (overrides["call:join"] === false) {
          sock.leave(`call:${channelId}`);
          sock.emit("call:permission-revoked", {
            channelId,
            permission: "call:join",
          });
          io.to(`call:${channelId}`).emit("call:user-left", {
            channelId,
            userId: targetUserId,
          });
        }
      }
    }

    void outboxService.flushPending();
    return updated;
  },
};
