import crypto from "node:crypto";
import type {
  Prisma,
  RoleKey,
  WorkspaceJoinPolicy,
  WorkspaceVisibility,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ApiError,
  authorizeClusterAccess,
  authorizeWorkspaceMember,
  requireUser,
} from "@/server/middleware/auth";
import { workspaceRepository } from "@/server/repositories/workspace.repo";
import { auditRepository } from "@/server/repositories/audit.repo";
import { notificationService } from "@/server/services/notification.service";
import { outboxService } from "@/server/services/outbox.service";
import { realtimeEmitter } from "@/server/realtime/emitter";
import { getWorkspacePresence } from "@/server/realtime/presence";

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(2).toString("hex");
  return `${base || "workspace"}-${suffix}`;
}

export const workspaceService = {
  async listMyWorkspaces(userId: string, includeArchived = false) {
    const [workspaces, publicWorkspaces] = await Promise.all([
      workspaceRepository.findUserWorkspaces(userId, includeArchived),
      workspaceRepository.findPublicWorkspaces(userId),
    ]);

    return {
      workspaces: workspaces.map((ws) => ({
        id: ws.id,
        slug: ws.slug,
        name: ws.name,
        description: ws.description,
        visibility: ws.visibility,
        isArchived: ws.isArchived,
        ownerId: ws.ownerId,
        role:
          ws.ownerId === userId
            ? ("OWNER" as RoleKey)
            : ws.members[0]?.role.key ?? ("GUEST" as RoleKey),
        counts: ws._count,
        updatedAt: ws.updatedAt,
      })),
      publicWorkspaces: publicWorkspaces.map((pw) => ({
        id: pw.id,
        slug: pw.slug,
        name: pw.name,
        description: pw.description,
        joinPolicy: pw.joinPolicy,
        owner: pw.owner,
        counts: pw._count,
        requestStatus: pw.joinRequests[0]?.status ?? null,
      })),
    };
  },

  async browsePublicWorkspaces(userId: string, query?: string) {
    const list = await workspaceRepository.findPublicWorkspaces(userId, query);
    return list.map((pw) => ({
      id: pw.id,
      slug: pw.slug,
      name: pw.name,
      description: pw.description,
      joinPolicy: pw.joinPolicy,
      owner: pw.owner,
      counts: pw._count,
      requestStatus: pw.joinRequests[0]?.status ?? null,
    }));
  },

  async createWorkspace(
    userId: string,
    input: {
      name: string;
      description?: string;
      visibility?: WorkspaceVisibility;
      joinPolicy?: WorkspaceJoinPolicy;
      slug?: string;
    }
  ) {
    const ownerRole = await workspaceRepository.getRoleByKey("OWNER");
    if (!ownerRole) {
      throw new ApiError(500, "System roles not seeded");
    }

    const slug = input.slug || toSlug(input.name);
    const existingSlug = await prisma.workspace.findUnique({ where: { slug } });
    const finalSlug = existingSlug ? toSlug(input.name) : slug;

    const workspace = await workspaceRepository.createWithDefaults({
      name: input.name,
      slug: finalSlug,
      description: input.description ?? "",
      visibility: input.visibility ?? "PRIVATE",
      joinPolicy: input.joinPolicy ?? "APPROVAL_REQUIRED",
      ownerId: userId,
      ownerRoleId: ownerRole.id,
    });

    await auditRepository.record({
      workspaceId: workspace.id,
      actorId: userId,
      action: "workspace.created",
      targetType: "Workspace",
      targetId: workspace.id,
      metadata: { name: workspace.name, visibility: workspace.visibility },
    });

    return workspace;
  },

  async requestToJoinWorkspace(
    userId: string,
    workspaceId: string,
    message?: string
  ) {
    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        visibility: true,
        joinPolicy: true,
        isArchived: true,
        ownerId: true,
      },
    });
    if (!ws || ws.isArchived) throw new ApiError(404, "Workspace not found");
    if (ws.visibility !== "PUBLIC") {
      throw new ApiError(
        403,
        "Private workspaces can only be joined via an invitation from a member"
      );
    }

    const existingMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (existingMember) {
      return { joined: true, status: "JOINED", workspace: ws };
    }

    const memberRole = await workspaceRepository.getRoleByKey("MEMBER");
    if (!memberRole) throw new ApiError(500, "Member role missing");

    if (ws.joinPolicy === "OPEN") {
      await prisma.workspaceMember.create({
        data: { workspaceId, userId, roleId: memberRole.id },
      });
      await auditRepository.record({
        workspaceId,
        actorId: userId,
        action: "member.joined_public",
        targetType: "WorkspaceMember",
        targetId: userId,
      });
      realtimeEmitter.toWorkspace(workspaceId, "workspace:updated", {
        workspaceId,
      });
      return { joined: true, status: "JOINED", workspace: ws };
    }

    const req = await prisma.$transaction(async (tx) => {
      const created = await tx.workspaceJoinRequest.upsert({
        where: { workspaceId_requesterId: { workspaceId, requesterId: userId } },
        update: {
          message: message?.trim() ?? "",
          status: "PENDING",
          reviewedById: null,
          reviewedAt: null,
        },
        create: {
          workspaceId,
          requesterId: userId,
          message: message?.trim() ?? "",
          status: "PENDING",
        },
        include: {
          requester: { select: { id: true, name: true, email: true } },
        },
      });

      await outboxService.enqueue(tx, {
        eventType: "WORKSPACE_JOIN_REQUESTED",
        workspaceId,
        aggregateId: created.id,
        payload: {
          recipientId: ws.ownerId,
          actorId: userId,
          type: "INVITATION",
          title: `${created.requester.name} requested to join ${ws.name}`,
          body: message?.trim() || "Review incoming workspace join request.",
          link: `/workspaces/${workspaceId}`,
        },
      });

      return created;
    });

    void outboxService.flushPending();
    realtimeEmitter.toWorkspace(workspaceId, "workspace:updated", {
      workspaceId,
    });
    return { joined: false, status: "PENDING", request: req };
  },

  async listWorkspaceJoinRequests(actorId: string, workspaceId: string) {
    await authorizeWorkspaceMember(actorId, workspaceId, "member:invite");
    return prisma.workspaceJoinRequest.findMany({
      where: { workspaceId, status: "PENDING" },
      include: {
        requester: {
          select: { id: true, name: true, email: true, avatarUrl: true, color: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  },

  async reviewWorkspaceJoinRequest(
    reviewerId: string,
    workspaceId: string,
    requestId: string,
    decision: "APPROVED" | "REJECTED"
  ) {
    await authorizeWorkspaceMember(reviewerId, workspaceId, "member:invite");

    const joinReq = await prisma.workspaceJoinRequest.findFirst({
      where: { id: requestId, workspaceId },
      include: { workspace: { select: { name: true } } },
    });
    if (!joinReq) throw new ApiError(404, "Join request not found");

    const memberRole = await workspaceRepository.getRoleByKey("MEMBER");
    if (!memberRole) throw new ApiError(500, "Member role missing");

    const updated = await prisma.$transaction(async (tx) => {
      const req = await tx.workspaceJoinRequest.update({
        where: { id: requestId },
        data: {
          status: decision,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
        },
      });

      if (decision === "APPROVED") {
        await tx.workspaceMember.upsert({
          where: {
            workspaceId_userId: { workspaceId, userId: joinReq.requesterId },
          },
          update: {},
          create: {
            workspaceId,
            userId: joinReq.requesterId,
            roleId: memberRole.id,
          },
        });
      }

      await outboxService.enqueue(tx, {
        eventType: "WORKSPACE_JOIN_REVIEWED",
        workspaceId,
        aggregateId: req.id,
        payload: {
          recipientId: joinReq.requesterId,
          actorId: reviewerId,
          type: "INVITATION",
          title:
            decision === "APPROVED"
              ? `Approved to join ${joinReq.workspace.name}`
              : `Request declined for ${joinReq.workspace.name}`,
          body:
            decision === "APPROVED"
              ? "You can now enter and collaborate in this workspace."
              : "Your join request was not approved.",
          link: decision === "APPROVED" ? `/workspaces/${workspaceId}` : "/dashboard",
        },
      });

      return req;
    });

    await auditRepository.record({
      workspaceId,
      actorId: reviewerId,
      action:
        decision === "APPROVED"
          ? "workspace.join_approved"
          : "workspace.join_rejected",
      targetType: "WorkspaceJoinRequest",
      targetId: joinReq.requesterId,
    });

    void outboxService.flushPending();
    realtimeEmitter.toWorkspace(workspaceId, "member:updated", { workspaceId });
    realtimeEmitter.toUser(joinReq.requesterId, "network:updated", {
      workspaceId,
    });
    return updated;
  },

  async joinPublicWorkspace(userId: string, workspaceId: string) {
    return this.requestToJoinWorkspace(userId, workspaceId);
  },

  async getWorkspaceSnapshot(userId: string, workspaceId: string) {
    const auth = await authorizeWorkspaceMember(userId, workspaceId);
    const ws = await workspaceRepository.findByIdWithContext(workspaceId);
    if (!ws) throw new ApiError(404, "Workspace not found");

    const isPrivileged = auth.role === "OWNER" || auth.role === "ADMIN";
    const visibleClusters = ws.clusters.filter((cluster) => {
      if (!cluster.isPrivate || isPrivileged) return true;
      return cluster.members.some((m) => m.userId === userId);
    });

    const myChannelMemberships = new Set(
      (
        await prisma.channelMember.findMany({
          where: { userId, channel: { workspaceId } },
          select: { channelId: true },
        })
      ).map((cm) => cm.channelId)
    );

    const visibleClusterIds = new Set(visibleClusters.map((c) => c.id));
    const visibleChannels = ws.channels.filter((channel) => {
      if (channel.type === "DIRECT") {
        return channel.dmKey?.split(":").includes(userId) ?? false;
      }
      if (channel.clusterId && !visibleClusterIds.has(channel.clusterId)) {
        return false;
      }
      if (channel.type === "PRIVATE" && auth.role === "GUEST") {
        return false;
      }
      if (
        channel.isRestricted &&
        !isPrivileged &&
        channel.createdById !== userId &&
        !myChannelMemberships.has(channel.id)
      ) {
        return false;
      }
      return true;
    });

    const [presence, auditLogs] = await Promise.all([
      getWorkspacePresence(workspaceId),
      auth.permissions.has("audit:read") || auth.role === "OWNER"
        ? auditRepository.listByWorkspace(workspaceId, 40)
        : Promise.resolve([]),
    ]);

    return {
      workspace: {
        id: ws.id,
        slug: ws.slug,
        name: ws.name,
        description: ws.description,
        visibility: ws.visibility,
        joinPolicy: ws.joinPolicy,
        settings: ws.settings,
        ownerId: ws.ownerId,
        isArchived: ws.isArchived,
        createdAt: ws.createdAt,
        updatedAt: ws.updatedAt,
      },
      myRole: auth.role,
      myPermissions: Array.from(auth.permissions),
      members: ws.members,
      clusters: visibleClusters,
      channels: visibleChannels,
      presence,
      auditLogs,
    };
  },

  async updateWorkspace(
    userId: string,
    workspaceId: string,
    data: {
      name?: string;
      description?: string;
      visibility?: WorkspaceVisibility;
      joinPolicy?: WorkspaceJoinPolicy;
      isArchived?: boolean;
      settings?: Record<string, unknown>;
    }
  ) {
    if (data.isArchived !== undefined) {
      await authorizeWorkspaceMember(userId, workspaceId, "workspace:delete");
    } else {
      await authorizeWorkspaceMember(userId, workspaceId, "workspace:manage");
    }

    const updated = await workspaceRepository.update(workspaceId, {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.visibility !== undefined ? { visibility: data.visibility } : {}),
      ...(data.joinPolicy !== undefined ? { joinPolicy: data.joinPolicy } : {}),
      ...(data.isArchived !== undefined
        ? {
            isArchived: data.isArchived,
            archivedAt: data.isArchived ? new Date() : null,
          }
        : {}),
      ...(data.settings !== undefined
        ? { settings: data.settings as Prisma.InputJsonValue }
        : {}),
    });

    await auditRepository.record({
      workspaceId,
      actorId: userId,
      action: "workspace.updated",
      targetType: "Workspace",
      targetId: workspaceId,
      metadata: data,
    });

    realtimeEmitter.toWorkspace(workspaceId, "workspace:updated", {
      workspaceId,
      workspace: updated,
    });

    return updated;
  },

  async deleteWorkspace(userId: string, workspaceId: string) {
    await authorizeWorkspaceMember(userId, workspaceId, "workspace:delete", "OWNER");
    await prisma.workspace.delete({ where: { id: workspaceId } });
    realtimeEmitter.toWorkspace(workspaceId, "access:revoked", { workspaceId });
  },

  async transferOwnership(
    userId: string,
    workspaceId: string,
    newOwnerId: string
  ) {
    await authorizeWorkspaceMember(userId, workspaceId, "workspace:transfer", "OWNER");
    if (newOwnerId === userId) {
      throw new ApiError(400, "You are already the workspace owner");
    }

    const [ownerRole, adminRole, targetMember] = await Promise.all([
      workspaceRepository.getRoleByKey("OWNER"),
      workspaceRepository.getRoleByKey("ADMIN"),
      prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: newOwnerId } },
      }),
    ]);

    if (!ownerRole || !adminRole) throw new ApiError(500, "Roles not seeded");
    if (!targetMember) {
      throw new ApiError(404, "Target user must already be a workspace member");
    }

    await prisma.$transaction([
      prisma.workspace.update({
        where: { id: workspaceId },
        data: { ownerId: newOwnerId },
      }),
      prisma.workspaceMember.update({
        where: { workspaceId_userId: { workspaceId, userId: newOwnerId } },
        data: { roleId: ownerRole.id },
      }),
      prisma.workspaceMember.update({
        where: { workspaceId_userId: { workspaceId, userId } },
        data: { roleId: adminRole.id },
      }),
    ]);

    await auditRepository.record({
      workspaceId,
      actorId: userId,
      action: "workspace.ownership_transferred",
      targetType: "Workspace",
      targetId: workspaceId,
      metadata: { previousOwnerId: userId, newOwnerId },
    });

    await notificationService.notify({
      workspaceId,
      recipientId: newOwnerId,
      actorId: userId,
      type: "PERMISSION_CHANGED",
      title: "Workspace ownership transferred",
      body: "You are now the owner of this workspace.",
      link: `/workspaces/${workspaceId}`,
    });

    realtimeEmitter.toWorkspace(workspaceId, "workspace:updated", { workspaceId });
  },

  async addOrInviteMember(
    actorId: string,
    workspaceId: string,
    input: {
      email?: string;
      role: Exclude<RoleKey, "OWNER">;
      clusterId?: string;
      maxUses?: number;
      expiresInHours?: number;
    }
  ) {
    await authorizeWorkspaceMember(actorId, workspaceId, "member:invite");

    const role = await workspaceRepository.getRoleByKey(input.role);
    if (!role) throw new ApiError(400, "Invalid role");

    if (input.email) {
      const existingProfile = await prisma.profile.findUnique({
        where: { email: input.email },
      });
      if (existingProfile) {
        const membership = await prisma.workspaceMember.upsert({
          where: {
            workspaceId_userId: { workspaceId, userId: existingProfile.id },
          },
          update: { roleId: role.id },
          create: {
            workspaceId,
            userId: existingProfile.id,
            roleId: role.id,
          },
          include: {
            user: {
              select: { id: true, name: true, email: true, avatarUrl: true, color: true },
            },
            role: { select: { key: true, name: true } },
          },
        });

        if (input.clusterId) {
          await prisma.clusterMember.upsert({
            where: {
              clusterId_userId: {
                clusterId: input.clusterId,
                userId: existingProfile.id,
              },
            },
            update: { roleId: role.id },
            create: {
              clusterId: input.clusterId,
              userId: existingProfile.id,
              roleId: role.id,
            },
          });
        }

        await auditRepository.record({
          workspaceId,
          actorId,
          action: "member.added",
          targetType: "WorkspaceMember",
          targetId: existingProfile.id,
          metadata: { role: input.role, email: input.email },
        });

        await notificationService.notify({
          workspaceId,
          recipientId: existingProfile.id,
          actorId,
          type: "INVITATION",
          title: "Added to workspace",
          body: `You were added with role ${input.role}.`,
          link: `/workspaces/${workspaceId}`,
        });

        realtimeEmitter.toWorkspace(workspaceId, "member:updated", { workspaceId });
        return { mode: "direct", membership };
      }
    }

    const token = crypto.randomBytes(20).toString("hex");
    const expiresAt = new Date(
      Date.now() + (input.expiresInHours ?? 168) * 60 * 60 * 1000
    );

    const invitation = await prisma.workspaceInvitation.create({
      data: {
        workspaceId,
        clusterId: input.clusterId ?? null,
        roleId: role.id,
        invitedById: actorId,
        email: input.email ?? null,
        token,
        maxUses: input.maxUses ?? 1,
        expiresAt,
      },
      include: {
        role: { select: { key: true, name: true } },
      },
    });

    await auditRepository.record({
      workspaceId,
      actorId,
      action: "invitation.created",
      targetType: "WorkspaceInvitation",
      targetId: invitation.id,
      metadata: { email: input.email ?? null, role: input.role },
    });

    return { mode: "invitation", invitation };
  },

  async listInvitations(actorId: string, workspaceId: string) {
    await authorizeWorkspaceMember(actorId, workspaceId, "member:invite");
    return prisma.workspaceInvitation.findMany({
      where: { workspaceId, revokedAt: null },
      include: {
        role: { select: { key: true, name: true } },
        invitedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async acceptInvitation(token: string) {
    const profile = await requireUser();
    const invitation = await prisma.workspaceInvitation.findUnique({
      where: { token },
      include: { role: true, workspace: true },
    });

    if (!invitation || invitation.revokedAt) {
      throw new ApiError(404, "Invitation not found or revoked");
    }
    if (invitation.workspace.isArchived) throw new ApiError(410, "This workspace has been archived");
    if (
      invitation.email &&
      invitation.email.toLowerCase() !== profile.email.toLowerCase()
    ) {
      throw new ApiError(403, "This invitation was issued for a different email");
    }

    const joined = await prisma.$transaction(async (tx) => {
      const membership = await tx.workspaceMember.createMany({
        skipDuplicates: true,
        data: {
          workspaceId: invitation.workspaceId,
          userId: profile.id,
          roleId: invitation.roleId,
        },
      });

      let clusterJoined = false;
      if (invitation.clusterId) {
        const clusterMembership = await tx.clusterMember.createMany({
          skipDuplicates: true,
          data: {
            clusterId: invitation.clusterId,
            userId: profile.id,
            roleId: invitation.roleId,
          },
        });
        clusterJoined = clusterMembership.count > 0;
      }

      if (!membership.count && !clusterJoined) return false;

      // Capacity and expiry are checked atomically; failure rolls back new access.
      const consumed = await tx.workspaceInvitation.updateMany({
        where: {
          id: invitation.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          usesCount: { lt: invitation.maxUses },
          workspace: { isArchived: false },
        },
        data: {
          usesCount: { increment: 1 },
          acceptedAt: new Date(),
        },
      });
      if (!consumed.count) throw new ApiError(410, "Invitation has expired, was revoked, or reached its usage limit");
      return true;
    });

    if (joined) {
      await auditRepository.record({
        workspaceId: invitation.workspaceId,
        actorId: profile.id,
        action: "invitation.accepted",
        targetType: "WorkspaceInvitation",
        targetId: invitation.id,
      });

      realtimeEmitter.toWorkspace(invitation.workspaceId, "member:updated", {
        workspaceId: invitation.workspaceId,
      });
    }

    return { workspace: invitation.workspace };
  },

  async updateMemberRole(
    actorId: string,
    workspaceId: string,
    targetUserId: string,
    roleKey: Exclude<RoleKey, "OWNER">
  ) {
    await authorizeWorkspaceMember(actorId, workspaceId, "member:manage");

    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    });
    if (ws?.ownerId === targetUserId) {
      throw new ApiError(400, "Cannot change the workspace owner's role");
    }

    const role = await workspaceRepository.getRoleByKey(roleKey);
    if (!role) throw new ApiError(400, "Role not found");

    const updated = await prisma.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
      data: { roleId: role.id },
      include: {
        role: { select: { key: true, name: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await auditRepository.record({
      workspaceId,
      actorId,
      action: "member.role_updated",
      targetType: "WorkspaceMember",
      targetId: targetUserId,
      metadata: { role: roleKey },
    });

    await notificationService.notify({
      workspaceId,
      recipientId: targetUserId,
      actorId,
      type: "PERMISSION_CHANGED",
      title: "Workspace role updated",
      body: `Your role was changed to ${roleKey}.`,
      link: `/workspaces/${workspaceId}`,
    });

    realtimeEmitter.toWorkspace(workspaceId, "member:updated", { workspaceId });
    return updated;
  },

  async removeMember(
    actorId: string,
    workspaceId: string,
    targetUserId: string
  ) {
    await authorizeWorkspaceMember(actorId, workspaceId, "member:manage");

    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    });
    if (ws?.ownerId === targetUserId) {
      throw new ApiError(400, "Workspace owner cannot be removed");
    }

    await prisma.$transaction([
      prisma.clusterMember.deleteMany({
        where: { userId: targetUserId, cluster: { workspaceId } },
      }),
      prisma.workspaceMember.deleteMany({
        where: { workspaceId, userId: targetUserId },
      }),
    ]);

    await auditRepository.record({
      workspaceId,
      actorId,
      action: "member.removed",
      targetType: "WorkspaceMember",
      targetId: targetUserId,
    });

    // Immediately terminate active WebSocket subscriptions for removed member
    await realtimeEmitter.revokeUserWorkspaceAccess(targetUserId, workspaceId);
    realtimeEmitter.toWorkspace(workspaceId, "member:updated", { workspaceId });
  },

  async createCluster(
    actorId: string,
    workspaceId: string,
    input: { name: string; description?: string; isPrivate?: boolean }
  ) {
    await authorizeWorkspaceMember(actorId, workspaceId, "cluster:manage");
    const ownerRole = await workspaceRepository.getRoleByKey("ADMIN");
    if (!ownerRole) throw new ApiError(500, "Admin role missing");

    const slug = toSlug(input.name);
    const cluster = await prisma.$transaction(async (tx) => {
      const created = await tx.cluster.create({
        data: {
          workspaceId,
          name: input.name,
          slug,
          description: input.description ?? "",
          isPrivate: input.isPrivate ?? false,
          createdById: actorId,
          members: {
            create: { userId: actorId, roleId: ownerRole.id },
          },
        },
      });

      await tx.channel.create({
        data: {
          workspaceId,
          clusterId: created.id,
          name: `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20) || "cluster"}-chat`,
          topic: `${input.name} cluster channel`,
          type: input.isPrivate ? "PRIVATE" : "PUBLIC",
          createdById: actorId,
        },
      });

      return created;
    });

    await auditRepository.record({
      workspaceId,
      actorId,
      action: "cluster.created",
      targetType: "Cluster",
      targetId: cluster.id,
      metadata: { name: cluster.name, isPrivate: cluster.isPrivate },
    });

    realtimeEmitter.toWorkspace(workspaceId, "cluster:updated", { workspaceId });
    return cluster;
  },

  async manageClusterMember(
    actorId: string,
    clusterId: string,
    targetUserId: string,
    action: "add" | "remove",
    roleKey: Exclude<RoleKey, "OWNER"> = "MEMBER"
  ) {
    const { cluster } = await authorizeClusterAccess(actorId, clusterId, "ADMIN");
    await authorizeWorkspaceMember(targetUserId, cluster.workspaceId);

    if (action === "add") {
      const role = await workspaceRepository.getRoleByKey(roleKey);
      if (!role) throw new ApiError(400, "Invalid role");

      const membership = await prisma.clusterMember.upsert({
        where: { clusterId_userId: { clusterId, userId: targetUserId } },
        update: { roleId: role.id },
        create: { clusterId, userId: targetUserId, roleId: role.id },
      });

      await auditRepository.record({
        workspaceId: cluster.workspaceId,
        actorId,
        action: "cluster.member_added",
        targetType: "ClusterMember",
        targetId: targetUserId,
        metadata: { clusterId, role: roleKey },
      });

      await notificationService.notify({
        workspaceId: cluster.workspaceId,
        recipientId: targetUserId,
        actorId,
        type: "INVITATION",
        title: "Added to cluster",
        body: "You were granted access to a workspace cluster.",
        link: `/workspaces/${cluster.workspaceId}`,
      });

      realtimeEmitter.toWorkspace(cluster.workspaceId, "cluster:updated", {
        workspaceId: cluster.workspaceId,
      });
      return membership;
    }

    await prisma.clusterMember.deleteMany({
      where: { clusterId, userId: targetUserId },
    });

    await auditRepository.record({
      workspaceId: cluster.workspaceId,
      actorId,
      action: "cluster.member_removed",
      targetType: "ClusterMember",
      targetId: targetUserId,
      metadata: { clusterId },
    });

    await realtimeEmitter.revokeUserClusterAccess(targetUserId, clusterId);
    realtimeEmitter.toWorkspace(cluster.workspaceId, "cluster:updated", {
      workspaceId: cluster.workspaceId,
    });
    return null;
  },
};
