import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, handleApiError, requireDocRole } from "@/lib/auth/rbac";

type RouteContext = { params: Promise<{ id: string; versionId: string }> };

export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const { id, versionId } = await context.params;
    const { profile } = await requireDocRole(id, MemberRole.EDITOR);

    const version = await prisma.documentVersion.findFirst({
      where: { id: versionId, documentId: id },
      select: { ydocState: true, contentHtml: true, summary: true },
    });

    if (!version) {
      throw new ApiError(404, "Version snapshot not found");
    }

    const [document] = await prisma.$transaction([
      prisma.document.update({
        where: { id },
        data: {
          ydocState: version.ydocState,
          contentHtml: version.contentHtml,
        },
        select: { id: true, title: true, contentHtml: true, updatedAt: true },
      }),
      prisma.documentVersion.create({
        data: {
          documentId: id,
          authorId: profile.id,
          ydocState: version.ydocState,
          contentHtml: version.contentHtml,
          summary: `Restored: ${version.summary}`,
        },
      }),
    ]);

    return NextResponse.json({
      document,
      restoredFromVersionId: versionId,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
