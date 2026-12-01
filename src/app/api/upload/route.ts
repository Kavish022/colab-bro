import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSignedUploadSlot } from "@/lib/supabase/server";
import { handleApiError, requireDocRole } from "@/lib/auth/rbac";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const uploadRequestSchema = z.object({
  documentId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().refine((v) => ALLOWED_MIME_TYPES.has(v), {
    message: "Unsupported image type",
  }),
  sizeBytes: z.number().int().positive().max(MAX_SIZE_BYTES),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = uploadRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid upload metadata", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { documentId, fileName, mimeType, sizeBytes } = parsed.data;
    await requireDocRole(documentId, MemberRole.EDITOR);

    const ext = fileName.split(".").pop()?.toLowerCase() ?? "png";
    const storageKey = `docs/${documentId}/${crypto.randomUUID()}.${ext}`;

    const { signedUrl, token, publicUrl } =
      await createSignedUploadSlot(storageKey);

    await prisma.asset.create({
      data: {
        documentId,
        storageKey,
        mimeType,
        sizeBytes,
      },
    });

    return NextResponse.json({
      signedUrl,
      token,
      storageKey,
      publicUrl,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
