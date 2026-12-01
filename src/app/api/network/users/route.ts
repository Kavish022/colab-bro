import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { networkService } from "@/server/services/network.service";

export async function GET(request: NextRequest) {
  try {
    const profile = await requireUser();
    const q = new URL(request.url).searchParams.get("q") ?? undefined;
    const data = await networkService.listDirectory(profile.id, q);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
