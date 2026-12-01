import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  editMessageSchema,
  pinMessageSchema,
} from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ messageId: string }> };

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { messageId } = await context.params;
    const raw = await request.json();

    if (typeof raw?.isPinned === "boolean") {
      const parsed = pinMessageSchema.parse(raw);
      const message = await channelService.pinMessage(
        profile.id,
        messageId,
        parsed.isPinned
      );
      return NextResponse.json({ message });
    }

    const input = await parseBody(
      new Request(request.url, {
        method: "PATCH",
        body: JSON.stringify(raw),
      }) as NextRequest,
      editMessageSchema
    );
    const message = await channelService.editMessage(
      profile.id,
      messageId,
      input.text
    );
    return NextResponse.json({ message });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { messageId } = await context.params;
    await channelService.deleteMessage(profile.id, messageId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
