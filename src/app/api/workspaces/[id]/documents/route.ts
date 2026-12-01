import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { toolkitService } from "@/server/services/toolkit.service";

type Ctx = { params: Promise<{ id: string }> };

const createWorkspaceDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  clusterId: z.string().uuid().optional(),
});

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, createWorkspaceDocSchema);
    const document = await toolkitService.createWorkspaceDocument(
      profile.id,
      id,
      input
    );
    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
