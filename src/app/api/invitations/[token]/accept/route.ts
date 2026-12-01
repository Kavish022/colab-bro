import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/server/middleware/auth";
import { workspaceService } from "@/server/services/workspace.service";

type Ctx = { params: Promise<{ token: string }> };

export async function POST(_request: NextRequest, context: Ctx) {
  try {
    const { token } = await context.params;
    const result = await workspaceService.acceptInvitation(token);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
