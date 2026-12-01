import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const result = await workspaceService.joinPublicWorkspace(profile.id, id);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
