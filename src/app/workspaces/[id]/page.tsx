import { notFound, redirect } from "next/navigation";
import { ApiError, requireUser } from "@/server/middleware/auth";
import { workspaceService } from "@/server/services/workspace.service";
import { toolkitService } from "@/server/services/toolkit.service";
import { notificationService } from "@/server/services/notification.service";
import WorkspaceDashboard from "@/components/workspace/WorkspaceDashboard";
import { loginPath, selectInitialChannel } from "@/lib/auth/navigation";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ channel?: string | string[] }>;
}) {
  const { id } = await params;
  const { channel } = await searchParams;

  let profile;
  try {
    profile = await requireUser();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const query = typeof channel === "string" ? `?${new URLSearchParams({ channel })}` : "";
      redirect(loginPath(`/workspaces/${id}${query}`));
    }
    throw error;
  }

  try {
    const [wsList, snapshot, resources, notifications] = await Promise.all([
      workspaceService.listMyWorkspaces(profile.id),
      workspaceService.getWorkspaceSnapshot(profile.id, id),
      toolkitService.getResources(profile.id, id),
      notificationService.list(profile.id, id),
    ]);

    if (snapshot.workspace.isArchived) notFound();

    return (
      <WorkspaceDashboard
        key={id}
        initialChannelId={selectInitialChannel(snapshot.channels, typeof channel === "string" ? channel : undefined)}
        currentUser={{
          id: profile.id,
          name: profile.name,
          email: profile.email,
          color: profile.color,
        }}
        myWorkspaces={JSON.parse(JSON.stringify(wsList.workspaces))}
        publicWorkspaces={JSON.parse(JSON.stringify(wsList.publicWorkspaces))}
        initialSnapshot={JSON.parse(JSON.stringify(snapshot))}
        initialResources={JSON.parse(JSON.stringify(resources))}
        initialNotifications={JSON.parse(JSON.stringify(notifications))}
      />
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
      notFound();
    }
    throw error;
  }
}
