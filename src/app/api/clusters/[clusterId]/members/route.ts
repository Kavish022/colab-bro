import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { clusterMemberSchema } from "@/server/schemas/workspace.schema";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ clusterId: string }> };
const removeSchema = z.object({ userId: z.string().uuid() });

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { clusterId } = await context.params;
    const input = await parseBody(request, clusterMemberSchema);
    const membership = await workspaceService.manageClusterMember(
      profile.id,
      clusterId,
      input.userId,
      "add",
      input.role
    );
    return NextResponse.json({ membership }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { clusterId } = await context.params;
    const { userId } = await parseBody(request, removeSchema);
    await workspaceService.manageClusterMember(
      profile.id,
      clusterId,
      userId,
      "remove"
    );
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
