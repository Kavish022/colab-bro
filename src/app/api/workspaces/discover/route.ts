import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { workspaceService } from "@/server/services/workspace.service";

export async function GET(request: NextRequest) {
  try {
    const profile = await requireUser();
    const q = new URL(request.url).searchParams.get("q") ?? undefined;
    const workspaces = await workspaceService.browsePublicWorkspaces(
      profile.id,
      q
    );
    return NextResponse.json({ workspaces });
  } catch (error) {
    return handleApiError(error);
  }
}
