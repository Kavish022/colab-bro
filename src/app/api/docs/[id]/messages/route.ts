import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireDocRole } from "@/lib/auth/rbac";

const createMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.VIEWER);

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Number(searchParams.get("limit") ?? 50), 100);
    const cursor = searchParams.get("cursor");

    const messages = await prisma.message.findMany({
      where: { documentId: id },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        text: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
    });

    const hasMore = messages.length > limit;
    const items = hasMore ? messages.slice(0, limit) : messages;
    const nextCursor = hasMore ? items[items.length - 1]?.id ?? null : null;

    return NextResponse.json({ messages: items, nextCursor });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { profile } = await requireDocRole(id, MemberRole.COMMENTER);

    const body = await request.json();
    const parsed = createMessageSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Message text is required" },
        { status: 400 }
      );
    }

    const message = await prisma.message.create({
      data: {
        documentId: id,
        userId: profile.id,
        text: parsed.data.text,
      },
      select: {
        id: true,
        text: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
    });

    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
