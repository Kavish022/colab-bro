import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const channels = await channelService.discoverChannels(profile.id, id);
    return NextResponse.json({ channels });
  } catch (error) {
    return handleApiError(error);
  }
}
