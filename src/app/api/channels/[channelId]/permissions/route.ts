import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { updateChannelPermissionsSchema } from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ channelId: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const members = await channelService.listMemberPermissions(
      profile.id,
      channelId
    );
    return NextResponse.json({ members });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const { userId, overrides } = await parseBody(
      request,
      updateChannelPermissionsSchema
    );
    const member = await channelService.updateMemberPermissions(
      profile.id,
      channelId,
      userId,
      overrides
    );
    return NextResponse.json({ member });
  } catch (error) {
    return handleApiError(error);
  }
}
