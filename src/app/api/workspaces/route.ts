import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { createWorkspaceSchema } from "@/server/schemas/workspace.schema";
import { workspaceService } from "@/server/services/workspace.service";

export async function GET(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { searchParams } = new URL(request.url);
    const includeArchived = searchParams.get("archived") === "true";
    const data = await workspaceService.listMyWorkspaces(
      profile.id,
      includeArchived
    );
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await requireUser();
    const input = await parseBody(request, createWorkspaceSchema);
    const workspace = await workspaceService.createWorkspace(profile.id, input);
    return NextResponse.json({ workspace }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
