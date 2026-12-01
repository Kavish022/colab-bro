import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { createSnippetSchema } from "@/server/schemas/toolkit.schema";
import { toolkitService } from "@/server/services/toolkit.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id } = await context.params;
    const input = await parseBody(request, createSnippetSchema);
    const snippet = await toolkitService.createSnippet(profile.id, id, input);
    return NextResponse.json({ snippet }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
