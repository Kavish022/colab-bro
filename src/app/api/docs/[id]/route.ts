import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireDocRole } from "@/lib/auth/rbac";

const updateDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  isArchived: z.boolean().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { role } = await requireDocRole(id, MemberRole.VIEWER);

    const document = await prisma.document.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        ownerId: true,
        contentHtml: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
        members: {
          select: {
            role: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatarUrl: true,
                color: true,
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ document, role });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.EDITOR);

    const body = await request.json();
    const parsed = updateDocSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const document = await prisma.document.update({
      where: { id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.isArchived !== undefined
          ? { isArchived: parsed.data.isArchived }
          : {}),
      },
      select: {
        id: true,
        title: true,
        isArchived: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ document });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.OWNER);

    await prisma.document.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
