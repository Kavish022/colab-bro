import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  createTaskSchema,
  updateTaskSchema,
} from "@/server/schemas/toolkit.schema";
import { toolkitService } from "@/server/services/toolkit.service";

type Ctx = { params: Promise<{ id: string }> };

const patchTaskSchema = updateTaskSchema.extend({
  taskId: z.string().uuid(),
});

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, createTaskSchema);
    const task = await toolkitService.createTask(profile.id, id, input);
    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const { taskId, ...updates } = await parseBody(request, patchTaskSchema);
    const task = await toolkitService.updateTask(
      profile.id,
      id,
      taskId,
      updates
    );
    return NextResponse.json({ task });
  } catch (error) {
    return handleApiError(error);
  }
}
