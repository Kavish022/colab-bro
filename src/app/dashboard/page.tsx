import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { upsertProfileFromSupabaseUser } from "@/server/middleware/auth";
import { workspaceService } from "@/server/services/workspace.service";
import { networkService } from "@/server/services/network.service";
import { directMessageService } from "@/server/services/dm.service";
import DashboardHub from "@/components/workspace/DashboardHub";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/dashboard");
  }

  const profile = await upsertProfileFromSupabaseUser(user);

  const [{ workspaces, publicWorkspaces }, networkData, dmThreads, recentDocs] =
    await Promise.all([
      workspaceService.listMyWorkspaces(profile.id),
      networkService.listDirectory(profile.id),
      directMessageService.listThreads(profile.id),
      prisma.document.findMany({
        where: {
          isArchived: false,
          OR: [
            { ownerId: profile.id },
            { members: { some: { userId: profile.id } } },
            {
              workspace: {
                members: { some: { userId: profile.id } },
              },
            },
          ],
        },
        select: {
          id: true,
          title: true,
          workspaceId: true,
          updatedAt: true,
          workspace: { select: { name: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 6,
      }),
    ]);

  return (
    <DashboardHub
      currentUser={{
        id: profile.id,
        name: profile.name,
        email: profile.email,
        color: profile.color,
      }}
      workspaces={JSON.parse(JSON.stringify(workspaces))}
      publicWorkspaces={JSON.parse(JSON.stringify(publicWorkspaces))}
      recentDocs={JSON.parse(JSON.stringify(recentDocs))}
      initialDirectory={JSON.parse(JSON.stringify(networkData))}
      initialDmThreads={JSON.parse(JSON.stringify(dmThreads))}
    />
  );
}
