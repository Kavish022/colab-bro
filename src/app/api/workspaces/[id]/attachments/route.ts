import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import {
  ApiError,
  authorizeWorkspaceMember,
  handleApiError,
  requireUser,
} from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import { realtimeEmitter } from "@/server/realtime/emitter";

type Ctx = { params: Promise<{ id: string }> };

const MAX_BYTES = 25 * 1024 * 1024;
const attachmentRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().positive().max(MAX_BYTES),
  channelId: z.string().uuid().optional(),
  documentId: z.string().uuid().optional(),
});

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const profile = await requireUser();
    const { id: workspaceId } = await context.params;
    await authorizeWorkspaceMember(profile.id, workspaceId, "resource:write");

    const input = await parseBody(request, attachmentRequestSchema);
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storageKey = `workspaces/${workspaceId}/${crypto.randomUUID()}-${safeName}`;

    const supabase = await createClient();
    const { data, error } = await supabase.storage
      .from("document-assets")
      .createSignedUploadUrl(storageKey);

    if (error || !data) {
      throw new ApiError(500, error?.message ?? "Failed to create upload URL");
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("document-assets").getPublicUrl(storageKey);

    const attachment = await prisma.attachment.create({
      data: {
        workspaceId,
        channelId: input.channelId ?? null,
        documentId: input.documentId ?? null,
        uploaderId: profile.id,
        fileName: input.fileName,
        storageKey,
        url: publicUrl,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
      },
      include: {
        uploader: { select: { id: true, name: true, color: true } },
      },
    });

    realtimeEmitter.toWorkspace(workspaceId, "toolkit:updated", {
      workspaceId,
      kind: "attachment",
      attachment,
    });

    return NextResponse.json(
      {
        attachment,
        signedUrl: data.signedUrl,
        token: data.token,
        publicUrl,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
