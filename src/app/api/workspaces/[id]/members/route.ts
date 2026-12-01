import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  addMemberDirectSchema,
  updateMemberRoleSchema,
} from "@/server/schemas/workspace.schema";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ id: string }> };

const removeSchema = z.object({ userId: z.string().uuid() });

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, addMemberDirectSchema);
    const result = await workspaceService.addOrInviteMember(profile.id, id, {
      email: input.email,
      role: input.role,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, updateMemberRoleSchema);
    const member = await workspaceService.updateMemberRole(
      profile.id,
      id,
      input.userId,
      input.role
    );
    return NextResponse.json({ member });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const { userId } = await parseBody(request, removeSchema);
    await workspaceService.removeMember(profile.id, id, userId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
