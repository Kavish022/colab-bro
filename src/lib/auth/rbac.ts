import { NextResponse } from "next/server";
import { MemberRole, type Profile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

const ROLE_WEIGHT: Record<MemberRole, number> = {
  VIEWER: 1,
  COMMENTER: 2,
  EDITOR: 3,
  OWNER: 4,
};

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

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export async function requireAuth(): Promise<Profile> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new ApiError(401, "Unauthorized");
  }

  const email = user.email ?? `${user.id}@local.invalid`;
  const displayName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    email.split("@")[0];

  // Ensure a matching Profile row exists even if a Supabase DB trigger wasn't run.
  return prisma.profile.upsert({
    where: { id: user.id },
    update: {},
    create: {
      id: user.id,
      email,
      name: displayName,
      avatarUrl: (user.user_metadata?.avatar_url as string | undefined) ?? null,
      color: pickColor(user.id),
    },
  });
}

export async function requireDocRole(
  documentId: string,
  minRole: MemberRole
): Promise<{ profile: Profile; role: MemberRole }> {
  const profile = await requireAuth();

  const doc = await prisma.document.findUnique({
    where: { id: documentId },
    select: { ownerId: true, workspaceId: true, clusterId: true },
  });

  if (!doc) {
    throw new ApiError(404, "Document not found");
  }

  if (doc.ownerId === profile.id) {
    return { profile, role: MemberRole.OWNER };
  }

  const membership = await prisma.documentMember.findUnique({
    where: {
      documentId_userId: {
        documentId,
        userId: profile.id,
      },
    },
    select: { role: true },
  });

  if (membership && ROLE_WEIGHT[membership.role] >= ROLE_WEIGHT[minRole]) {
    return { profile, role: membership.role };
  }

  if (doc.workspaceId) {
    const wsMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: doc.workspaceId,
          userId: profile.id,
        },
      },
      include: { role: true },
    });

    if (wsMember) {
      let allowed = true;
      if (doc.clusterId && wsMember.role.key !== "OWNER" && wsMember.role.key !== "ADMIN") {
        const cluster = await prisma.cluster.findUnique({
          where: { id: doc.clusterId },
          select: { isPrivate: true },
        });
        if (cluster?.isPrivate) {
          const cm = await prisma.clusterMember.findUnique({
            where: {
              clusterId_userId: {
                clusterId: doc.clusterId,
                userId: profile.id,
              },
            },
          });
          allowed = Boolean(cm);
        }
      }

      if (allowed) {
        const mappedRole: MemberRole =
          wsMember.role.key === "OWNER"
            ? MemberRole.OWNER
            : wsMember.role.key === "GUEST"
              ? MemberRole.VIEWER
              : MemberRole.EDITOR;

        if (ROLE_WEIGHT[mappedRole] >= ROLE_WEIGHT[minRole]) {
          return { profile, role: mappedRole };
        }
      }
    }
  }

  throw new ApiError(403, "Insufficient permissions for this document");
}
