import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  reviewWorkspaceJoinRequestSchema,
  workspaceJoinRequestSchema,
} from "@/server/schemas/network.schema";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const requests = await workspaceService.listWorkspaceJoinRequests(
      profile.id,
      id
    );
    return NextResponse.json({ requests });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = workspaceJoinRequestSchema.parse(raw);
    const result = await workspaceService.requestToJoinWorkspace(
      profile.id,
      id,
      parsed.message
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const { requestId, decision } = await parseBody(
      request,
      reviewWorkspaceJoinRequestSchema
    );
    const updated = await workspaceService.reviewWorkspaceJoinRequest(
      profile.id,
      id,
      requestId,
      decision
    );
    return NextResponse.json({ request: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
