import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  createChannelSchema,
  createDirectChannelSchema,
} from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const raw = await request.json();

    if (raw?.mode === "direct") {
      const parsed = createDirectChannelSchema.parse(raw);
      const channel = await channelService.getOrCreateDirectChannel(
        profile.id,
        id,
        parsed.targetUserId
      );
      return NextResponse.json({ channel }, { status: 201 });
    }

    const parsed = createChannelSchema.parse(raw);
    const channel = await channelService.createChannel(profile.id, id, parsed);
    return NextResponse.json({ channel }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
