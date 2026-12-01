import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  authorizeWorkspaceMember,
  handleApiError,
  requireUser,
} from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { notificationPrefSchema } from "@/server/schemas/toolkit.schema";
import { notificationService } from "@/server/services/notification.service";

const markReadSchema = z.object({
  notificationIds: z.array(z.string().uuid()).optional(),
});

const putPrefSchema = notificationPrefSchema.extend({
  workspaceId: z.string().uuid(),
});

export async function GET(request: NextRequest) {
  try {
    const profile = await requireUser();
    const workspaceId =
      new URL(request.url).searchParams.get("workspaceId") ?? undefined;
    const data = await notificationService.list(profile.id, workspaceId);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { notificationIds } = await parseBody(request, markReadSchema);
    await notificationService.markRead(profile.id, notificationIds);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { workspaceId, ...prefs } = await parseBody(request, putPrefSchema);
    await authorizeWorkspaceMember(profile.id, workspaceId);
    const preference = await notificationService.updatePreferences(
      workspaceId,
      profile.id,
      prefs
    );
    return NextResponse.json({ preference });
  } catch (error) {
    return handleApiError(error);
  }
}
