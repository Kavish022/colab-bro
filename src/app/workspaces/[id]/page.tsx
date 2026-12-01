import { notFound, redirect } from "next/navigation";
import { ApiError, requireUser } from "@/server/middleware/auth";
import { workspaceService } from "@/server/services/workspace.service";
import { toolkitService } from "@/server/services/toolkit.service";
import { notificationService } from "@/server/services/notification.service";
import WorkspaceDashboard from "@/components/workspace/WorkspaceDashboard";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let profile;
  try {
    profile = await requireUser();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      redirect(`/login?redirect=/workspaces/${id}`);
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

    return (
      <WorkspaceDashboard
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
