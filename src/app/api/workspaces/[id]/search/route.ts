import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { toolkitService } from "@/server/services/toolkit.service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const q = new URL(request.url).searchParams.get("q") ?? "";
    const results = await toolkitService.search(profile.id, id, q);
    return NextResponse.json(results);
  } catch (error) {
    return handleApiError(error);
  }
}
