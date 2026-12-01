import { notFound, redirect } from "next/navigation";
import { MemberRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, requireDocRole } from "@/lib/auth/rbac";
import WorkspaceShell from "@/components/WorkspaceShell";

export const dynamic = "force-dynamic";

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let access: { profile: { id: string; name: string; color: string }; role: MemberRole };
  try {
    access = await requireDocRole(id, MemberRole.VIEWER);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      redirect(`/login?redirect=/docs/${id}`);
    }
    notFound();
  }

  const [doc, allDocs, messages, versions] = await Promise.all([
    prisma.document.findUnique({
      where: { id },
      select: { id: true, title: true, workspaceId: true },
    }),
    prisma.document.findMany({
      where: {
        isArchived: false,
        OR: [
          { ownerId: access.profile.id },
          { members: { some: { userId: access.profile.id } } },
        ],
      },
      select: {
        id: true,
        title: true,
        ownerId: true,
        updatedAt: true,
        members: {
          where: { userId: access.profile.id },
          select: { role: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.message.findMany({
      where: { documentId: id },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: {
        id: true,
        text: true,
        createdAt: true,
        user: { select: { id: true, name: true, color: true } },
      },
    }),
    prisma.documentVersion.findMany({
      where: { documentId: id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        summary: true,
        createdAt: true,
        author: { select: { id: true, name: true } },
      },
    }),
  ]);

  if (!doc) {
    notFound();
  }

  return (
    <WorkspaceShell
      document={{
        id: doc.id,
        title: doc.title,
        workspaceId: doc.workspaceId,
        role: access.role,
      }}
      currentUser={{
        id: access.profile.id,
        name: access.profile.name,
        color: access.profile.color,
      }}
      documents={allDocs.map((d) => ({
        id: d.id,
        title: d.title,
        role:
          d.ownerId === access.profile.id
            ? "OWNER"
            : d.members[0]?.role ?? "VIEWER",
        updatedAt: d.updatedAt.toISOString(),
      }))}
      initialMessages={messages.map((m) => ({
        id: m.id,
        text: m.text,
        createdAt: m.createdAt.toISOString(),
        user: m.user,
      }))}
      initialVersions={versions.map((v) => ({
        id: v.id,
        summary: v.summary,
        createdAt: v.createdAt.toISOString(),
        author: v.author,
      }))}
    />
  );
}
