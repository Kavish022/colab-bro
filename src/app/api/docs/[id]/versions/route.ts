import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, handleApiError, requireDocRole } from "@/lib/auth/rbac";

const createVersionSchema = z.object({
  summary: z.string().trim().min(1).max(200).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.VIEWER);

    const versions = await prisma.documentVersion.findMany({
      where: { documentId: id },
      select: {
        id: true,
        summary: true,
        createdAt: true,
        author: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ versions });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { profile } = await requireDocRole(id, MemberRole.EDITOR);

    const body = await request.json().catch(() => ({}));
    const parsed = createVersionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid snapshot payload" },
        { status: 400 }
      );
    }

    const doc = await prisma.document.findUnique({
      where: { id },
      select: { ydocState: true, contentHtml: true },
    });

    if (!doc || !doc.ydocState) {
      throw new ApiError(400, "Document has no saved content to snapshot yet");
    }

    const version = await prisma.documentVersion.create({
      data: {
        documentId: id,
        authorId: profile.id,
        ydocState: doc.ydocState,
        contentHtml: doc.contentHtml,
        summary: parsed.data.summary ?? "Manual snapshot",
      },
      select: {
        id: true,
        summary: true,
        createdAt: true,
        author: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
    });

    return NextResponse.json({ version }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
