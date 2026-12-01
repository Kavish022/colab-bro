import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { readReceiptSchema } from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ channelId: string }> };

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const { messageIds } = await parseBody(request, readReceiptSchema);
    await channelService.markRead(profile.id, channelId, messageIds);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
