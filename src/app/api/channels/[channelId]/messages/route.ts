import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { sendMessageSchema } from "@/server/schemas/channel.schema";
import { channelService } from "@/server/services/channel.service";

type Ctx = { params: Promise<{ channelId: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const params = new URL(request.url).searchParams;
    const parentId = params.get("parentId");
    const afterSeqRaw = params.get("afterSeq");
    const afterSeq =
      afterSeqRaw !== null && !Number.isNaN(Number(afterSeqRaw))
        ? Number(afterSeqRaw)
        : undefined;

    const result = await channelService.listMessages(
      profile.id,
      channelId,
      parentId ?? null,
      afterSeq
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { channelId } = await context.params;
    const input = await parseBody(request, sendMessageSchema);
    const message = await channelService.sendMessage(
      profile.id,
      channelId,
      input
    );
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
