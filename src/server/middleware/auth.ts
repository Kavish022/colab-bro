import { NextResponse } from "next/server";
import type { Profile, RoleKey } from "@prisma/client";
import { createClient } from "@/lib/supabase/server";
import {
  ApiError,
  authorizeWorkspaceMember,
  upsertProfileFromSupabaseUser,
  type WorkspaceAuthContext,
} from "./core-auth";

export {
  ApiError,
  CHANNEL_PERMISSION_KEYS,
  ROLE_RANK,
  authenticateFromCookieHeader,
  authorizeChannelAccess,
  authorizeClusterAccess,
  authorizeWorkspaceMember,
  upsertProfileFromSupabaseUser,
  type ChannelPermissionKey,
  type ChannelPermissionMap,
  type WorkspaceAuthContext,
} from "./core-auth";

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("[API Error]", error);
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}

export async function requireUser(): Promise<Profile> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new ApiError(401, "Unauthorized");
  }

  return upsertProfileFromSupabaseUser(user);
}

export async function requireWorkspaceAccess(
  workspaceId: string,
  options?: { permission?: string; minRole?: RoleKey }
): Promise<WorkspaceAuthContext> {
  const profile = await requireUser();
  const ctx = await authorizeWorkspaceMember(
    profile.id,
    workspaceId,
    options?.permission,
    options?.minRole
  );
  return { profile, ...ctx };
}
