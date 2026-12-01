import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { toolkitService } from "@/server/services/toolkit.service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const resources = await toolkitService.getResources(profile.id, id);
    return NextResponse.json(resources);
  } catch (error) {
    return handleApiError(error);
  }
}
