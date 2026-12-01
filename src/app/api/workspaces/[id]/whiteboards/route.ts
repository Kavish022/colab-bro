import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  createWhiteboardSchema,
  updateWhiteboardSchema,
} from "@/server/schemas/toolkit.schema";
import { toolkitService } from "@/server/services/toolkit.service";

type Ctx = { params: Promise<{ id: string }> };

const patchBoardSchema = updateWhiteboardSchema.extend({
  whiteboardId: z.string().uuid(),
});

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, createWhiteboardSchema);
    const whiteboard = await toolkitService.createWhiteboard(
      profile.id,
      id,
      input
    );
    return NextResponse.json({ whiteboard }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const { whiteboardId, ...updates } = await parseBody(
      request,
      patchBoardSchema
    );
    const whiteboard = await toolkitService.updateWhiteboard(
      profile.id,
      id,
      whiteboardId,
      updates
    );
    return NextResponse.json({ whiteboard });
  } catch (error) {
    return handleApiError(error);
  }
}
