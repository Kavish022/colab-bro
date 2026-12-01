import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { sendDirectMessageSchema } from "@/server/schemas/network.schema";
import { directMessageService } from "@/server/services/dm.service";

type Ctx = { params: Promise<{ peerId: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { peerId } = await context.params;
    const data = await directMessageService.getMessagesWithPeer(
      profile.id,
      peerId
    );
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { peerId } = await context.params;
    const { text } = await parseBody(request, sendDirectMessageSchema);
    const message = await directMessageService.sendMessage(
      profile.id,
      peerId,
      text
    );
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
