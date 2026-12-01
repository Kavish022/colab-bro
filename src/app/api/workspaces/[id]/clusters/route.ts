import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { createClusterSchema } from "@/server/schemas/workspace.schema";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, createClusterSchema);
    const cluster = await workspaceService.createCluster(profile.id, id, input);
    return NextResponse.json({ cluster }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
