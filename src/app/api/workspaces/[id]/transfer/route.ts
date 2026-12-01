import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { transferOwnershipSchema } from "@/server/schemas/workspace.schema";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const { newOwnerId } = await parseBody(request, transferOwnershipSchema);
    await workspaceService.transferOwnership(profile.id, id, newOwnerId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
