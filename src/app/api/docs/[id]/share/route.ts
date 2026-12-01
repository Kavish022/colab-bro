import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, handleApiError, requireDocRole } from "@/lib/auth/rbac";

const shareSchema = z.object({
  email: z.string().email(),
  role: z.enum(["EDITOR", "COMMENTER", "VIEWER"]),
});

const removeSchema = z.object({
  userId: z.string().uuid(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.OWNER);

    const body = await request.json();
    const parsed = shareSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid share payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const targetUser = await prisma.profile.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, name: true, email: true, avatarUrl: true, color: true },
    });

    if (!targetUser) {
      throw new ApiError(404, "User with that email was not found");
    }

    const membership = await prisma.documentMember.upsert({
      where: {
        documentId_userId: {
          documentId: id,
          userId: targetUser.id,
        },
      },
      update: { role: parsed.data.role as MemberRole },
      create: {
        documentId: id,
        userId: targetUser.id,
        role: parsed.data.role as MemberRole,
      },
    });

    return NextResponse.json({ membership, user: targetUser }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { profile } = await requireDocRole(id, MemberRole.OWNER);

    const body = await request.json();
    const parsed = removeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid userId" }, { status: 400 });
    }

    if (parsed.data.userId === profile.id) {
      throw new ApiError(400, "Owner cannot remove themselves");
    }

    await prisma.documentMember.deleteMany({
      where: {
        documentId: id,
        userId: parsed.data.userId,
      },
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleApiError(error);
  }
}
