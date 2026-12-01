import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ channelId: string }> };

export async function POST(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const result = await channelService.joinOrRequestChannel(
      profile.id,
      channelId
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
