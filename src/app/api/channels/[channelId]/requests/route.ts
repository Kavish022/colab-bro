import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { reviewJoinRequestSchema } from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ channelId: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const requests = await channelService.listJoinRequests(
      profile.id,
      channelId
    );
    return NextResponse.json({ requests });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const { requestId, decision } = await parseBody(
      request,
      reviewJoinRequestSchema
    );
    const updated = await channelService.reviewJoinRequest(
      profile.id,
      channelId,
      requestId,
      decision
    );
    return NextResponse.json({ request: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
