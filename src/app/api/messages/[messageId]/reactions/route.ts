import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { toggleReactionSchema } from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ messageId: string }> };

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { messageId } = await context.params;
    const { emoji } = await parseBody(request, toggleReactionSchema);
    const message = await channelService.toggleReaction(
      profile.id,
      messageId,
      emoji
    );
    return NextResponse.json({ message });
  } catch (error) {
    return handleApiError(error);
  }
}
