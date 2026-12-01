import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import type { Profile, RoleKey } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const ROLE_RANK: Record<RoleKey, number> = {
  GUEST: 10,
  MEMBER: 20,
  MODERATOR: 30,
  ADMIN: 40,
  OWNER: 50,
};

export const CHANNEL_PERMISSION_KEYS = [
  "message:send",
  "call:join",
  "screen:share",
  "member:invite",
  "channel:manage",
  "message:moderate",
] as const;

export type ChannelPermissionKey = (typeof CHANNEL_PERMISSION_KEYS)[number];
export type ChannelPermissionMap = Record<ChannelPermissionKey, boolean>;

const PALETTE = [
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#06b6d4",
];

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export async function upsertProfileFromSupabaseUser(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): Promise<Profile> {
  const email = user.email ?? `${user.id}@local.invalid`;
  const displayName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    email.split("@")[0];

  return prisma.profile.upsert({
    where: { id: user.id },
    update: { lastSeenAt: new Date() },
    create: {
      id: user.id,
      email,
      name: displayName,
      avatarUrl: (user.user_metadata?.avatar_url as string | undefined) ?? null,
      color: pickColor(user.id),
      lastSeenAt: new Date(),
    },
  });
}

export async function authenticateFromCookieHeader(
  cookieHeader: string | undefined
): Promise<Profile | null> {
  if (!cookieHeader) return null;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) return null;

  const parsedCookies = cookieHeader.split(";").map((part) => {
    const idx = part.indexOf("=");
    const name = idx >= 0 ? part.slice(0, idx).trim() : part.trim();
    const value = idx >= 0 ? decodeURIComponent(part.slice(idx + 1).trim()) : "";
    return { name, value };
  });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return parsedCookies;
      },
      setAll() {},
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;
  return upsertProfileFromSupabaseUser(user);
}

export async function authenticateFromAccessToken(
  token: string | undefined
): Promise<Profile | null> {
  const cleaned = token?.trim();
  if (!cleaned) return null;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) return null;

  const supabase = createSupabaseJsClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(cleaned);

  if (error || !user) return null;
  return upsertProfileFromSupabaseUser(user);
}

export async function authenticateSocketHandshake(params: {
  token?: unknown;
  cookieHeader?: string;
}): Promise<Profile | null> {
  if (typeof params.token === "string" && params.token.trim().length > 0) {
    const byToken = await authenticateFromAccessToken(params.token);
    if (byToken) return byToken;
  }
  return authenticateFromCookieHeader(params.cookieHeader);
}

export interface WorkspaceAuthContext {
  profile: Profile;
  workspaceId: string;
  role: RoleKey;
  permissions: Set<string>;
}

export async function authorizeWorkspaceMember(
  userId: string,
  workspaceId: string,
  requiredPermission?: string,
  minRole?: RoleKey
): Promise<Omit<WorkspaceAuthContext, "profile">> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, ownerId: true, isArchived: true, visibility: true },
  });

  if (!workspace) {
    throw new ApiError(404, "Workspace not found");
  }

  let roleKey: RoleKey | null = null;
  let permissions = new Set<string>();

  if (workspace.ownerId === userId) {
    roleKey = "OWNER";
    const ownerRole = await prisma.role.findUnique({
      where: { key: "OWNER" },
      include: { permissions: { include: { permission: true } } },
    });
    permissions = new Set(
      ownerRole?.permissions.map((rp) => rp.permission.key) ?? []
    );
  } else {
    const membership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      include: {
        role: {
          include: { permissions: { include: { permission: true } } },
        },
      },
    });
    if (membership) {
      roleKey = membership.role.key;
      permissions = new Set(
        membership.role.permissions.map((rp) => rp.permission.key)
      );
    }
  }

  if (!roleKey) {
    throw new ApiError(403, "You are not a member of this workspace");
  }

  if (minRole && ROLE_RANK[roleKey] < ROLE_RANK[minRole]) {
    throw new ApiError(403, `Requires ${minRole} role or higher`);
  }

  if (
    requiredPermission &&
    roleKey !== "OWNER" &&
    !permissions.has(requiredPermission)
  ) {
    throw new ApiError(403, `Missing permission: ${requiredPermission}`);
  }

  return { workspaceId, role: roleKey, permissions };
}

export async function authorizeClusterAccess(
  userId: string,
  clusterId: string,
  minRole?: RoleKey
) {
  const cluster = await prisma.cluster.findUnique({
    where: { id: clusterId },
    select: { id: true, workspaceId: true, isPrivate: true, isArchived: true },
  });

  if (!cluster) {
    throw new ApiError(404, "Cluster not found");
  }

  const wsCtx = await authorizeWorkspaceMember(userId, cluster.workspaceId);

  if (wsCtx.role === "OWNER" || wsCtx.role === "ADMIN") {
    return { cluster, wsRole: wsCtx.role, effectiveRole: wsCtx.role };
  }

  const clusterMembership = await prisma.clusterMember.findUnique({
    where: { clusterId_userId: { clusterId, userId } },
    include: { role: true },
  });

  if (cluster.isPrivate && !clusterMembership) {
    throw new ApiError(403, "Private cluster access denied");
  }

  const effectiveRole = clusterMembership?.role.key ?? wsCtx.role;
  if (minRole && ROLE_RANK[effectiveRole] < ROLE_RANK[minRole]) {
    throw new ApiError(403, "Insufficient cluster permissions");
  }

  return { cluster, wsRole: wsCtx.role, effectiveRole };
}

export async function authorizeChannelAccess(
  userId: string,
  channelId: string,
  requiredPermission?: ChannelPermissionKey
) {
  const channel = await prisma.channel.findUnique({
    where: { id: channelId },
    select: {
      id: true,
      workspaceId: true,
      clusterId: true,
      name: true,
      type: true,
      isRestricted: true,
      dmKey: true,
      createdById: true,
    },
  });

  if (!channel) {
    throw new ApiError(404, "Channel not found");
  }

  const wsCtx = await authorizeWorkspaceMember(userId, channel.workspaceId);

  if (channel.type === "DIRECT" && channel.dmKey) {
    const participants = channel.dmKey.split(":");
    if (!participants.includes(userId)) {
      throw new ApiError(403, "Direct message access denied");
    }
  }

  if (channel.clusterId) {
    await authorizeClusterAccess(userId, channel.clusterId);
  } else if (channel.type === "PRIVATE" && wsCtx.role === "GUEST") {
    throw new ApiError(403, "Private channel access denied for guests");
  }

  const channelMember = await prisma.channelMember.findUnique({
    where: { channelId_userId: { channelId, userId } },
    include: {
      role: {
        include: { permissions: { include: { permission: true } } },
      },
    },
  });

  const isPrivileged = wsCtx.role === "OWNER" || wsCtx.role === "ADMIN";
  if (
    channel.isRestricted &&
    !isPrivileged &&
    channel.createdById !== userId &&
    !channelMember
  ) {
    throw new ApiError(403, "Restricted channel: request access to join");
  }

  const basePermSet = channelMember
    ? new Set(channelMember.role.permissions.map((rp) => rp.permission.key))
    : wsCtx.permissions;

  const overrides =
    (channelMember?.permissionsOverride as Record<string, boolean> | null) ?? {};

  const effectivePermissions: ChannelPermissionMap = {
    "message:send":
      wsCtx.role === "OWNER"
        ? true
        : (overrides["message:send"] ?? basePermSet.has("message:send")),
    "call:join":
      wsCtx.role === "OWNER"
        ? true
        : (overrides["call:join"] ??
          (basePermSet.has("call:join") || wsCtx.role !== "GUEST")),
    "screen:share":
      wsCtx.role === "OWNER"
        ? true
        : (overrides["screen:share"] ??
          (basePermSet.has("screen:share") || wsCtx.role !== "GUEST")),
    "member:invite":
      wsCtx.role === "OWNER"
        ? true
        : (overrides["member:invite"] ?? basePermSet.has("member:invite")),
    "channel:manage":
      wsCtx.role === "OWNER"
        ? true
        : (overrides["channel:manage"] ?? basePermSet.has("channel:manage")),
    "message:moderate":
      wsCtx.role === "OWNER"
        ? true
        : (overrides["message:moderate"] ?? basePermSet.has("message:moderate")),
  };

  if (requiredPermission && !effectivePermissions[requiredPermission]) {
    throw new ApiError(
      403,
      `Channel permission denied: ${requiredPermission}`
    );
  }

  return { channel, wsCtx, channelMember, effectivePermissions };
}
