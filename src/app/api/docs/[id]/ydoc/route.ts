import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireDocRole } from "@/lib/auth/rbac";

const saveYdocSchema = z.object({
  stateBase64: z.string().min(1),
  contentHtml: z.string().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.VIEWER);

    const doc = await prisma.document.findUnique({
      where: { id },
      select: { ydocState: true },
    });

    const bytes = doc?.ydocState ? Buffer.from(doc.ydocState) : Buffer.alloc(0);

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.EDITOR);

    const body = await request.json();
    const parsed = saveYdocSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid Yjs payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const ydocBytes = Buffer.from(parsed.data.stateBase64, "base64");

    const updated = await prisma.document.update({
      where: { id },
      data: {
        ydocState: ydocBytes,
        ...(parsed.data.contentHtml !== undefined
          ? { contentHtml: parsed.data.contentHtml }
          : {}),
      },
      select: { updatedAt: true },
    });

    return NextResponse.json({ savedAt: updated.updatedAt.toISOString() });
  } catch (error) {
    return handleApiError(error);
  }
}
