import { NextResponse } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { directMessageService } from "@/server/services/dm.service";

export async function GET() {
  try {
    const profile = await requireUser();
    const threads = await directMessageService.listThreads(profile.id);
    return NextResponse.json({ threads });
  } catch (error) {
    return handleApiError(error);
  }
}
