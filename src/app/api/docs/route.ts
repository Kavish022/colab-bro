import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireAuth } from "@/lib/auth/rbac";

const createDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const profile = await requireAuth();
    const { searchParams } = new URL(request.url);
    const archived = searchParams.get("archived") === "true";
    const q = searchParams.get("q")?.trim() ?? "";

    const documents = await prisma.document.findMany({
      where: {
        isArchived: archived,
        ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
        OR: [
          { ownerId: profile.id },
          { members: { some: { userId: profile.id } } },
        ],
      },
      select: {
        id: true,
        title: true,
        ownerId: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
        owner: {
          select: { id: true, name: true, avatarUrl: true, color: true },
        },
        members: {
          where: { userId: profile.id },
          select: { role: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    const formatted = documents.map((doc) => ({
      id: doc.id,
      title: doc.title,
      ownerId: doc.ownerId,
      isArchived: doc.isArchived,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      owner: doc.owner,
      role:
        doc.ownerId === profile.id
          ? MemberRole.OWNER
          : doc.members[0]?.role ?? MemberRole.VIEWER,
    }));

    return NextResponse.json({ documents: formatted });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await requireAuth();
    const body = await request.json().catch(() => ({}));
    const parsed = createDocSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const document = await prisma.document.create({
      data: {
        title: parsed.data.title ?? "Untitled Document",
        ownerId: profile.id,
        members: {
          create: {
            userId: profile.id,
            role: MemberRole.OWNER,
          },
        },
      },
      select: {
        id: true,
        title: true,
        ownerId: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
