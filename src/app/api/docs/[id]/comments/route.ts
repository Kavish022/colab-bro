import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, handleApiError, requireDocRole } from "@/lib/auth/rbac";

const createCommentSchema = z.object({
  threadId: z.string().uuid().optional(),
  anchorFrom: z.number().int().nonnegative().optional(),
  anchorTo: z.number().int().nonnegative().optional(),
  body: z.string().trim().min(1).max(2000),
});

const resolveCommentSchema = z.object({
  commentId: z.string().uuid(),
  resolved: z.boolean(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.VIEWER);

    const comments = await prisma.comment.findMany({
      where: { documentId: id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        threadId: true,
        anchorFrom: true,
        anchorTo: true,
        body: true,
        resolvedAt: true,
        createdAt: true,
        author: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
    });

    return NextResponse.json({ comments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { profile } = await requireDocRole(id, MemberRole.COMMENTER);

    const body = await request.json();
    const parsed = createCommentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid comment payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const comment = await prisma.comment.create({
      data: {
        documentId: id,
        authorId: profile.id,
        threadId: parsed.data.threadId ?? crypto.randomUUID(),
        anchorFrom: parsed.data.anchorFrom ?? null,
        anchorTo: parsed.data.anchorTo ?? null,
        body: parsed.data.body,
      },
      select: {
        id: true,
        threadId: true,
        anchorFrom: true,
        anchorTo: true,
        body: true,
        resolvedAt: true,
        createdAt: true,
        author: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
      },
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireDocRole(id, MemberRole.COMMENTER);

    const body = await request.json();
    const parsed = resolveCommentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid resolve payload" },
        { status: 400 }
      );
    }

    const existing = await prisma.comment.findFirst({
      where: { id: parsed.data.commentId, documentId: id },
      select: { id: true },
    });

    if (!existing) {
      throw new ApiError(404, "Comment not found");
    }

    const comment = await prisma.comment.update({
      where: { id: parsed.data.commentId },
      data: { resolvedAt: parsed.data.resolved ? new Date() : null },
      select: { id: true, resolvedAt: true },
    });

    return NextResponse.json({ comment });
  } catch (error) {
    return handleApiError(error);
  }
}
