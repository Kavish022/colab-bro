import * as Y from "yjs";
import { prisma } from "@/lib/prisma";
import { hydrateYDocFromElements } from "@/lib/whiteboard/yjs-sync";
import type { WhiteboardElement } from "@/types/workspace";

interface CachedBoard {
  ydoc: Y.Doc;
  workspaceId: string;
}

const globalForWb = globalThis as unknown as {
  __colabWhiteboardDocs?: Map<string, CachedBoard>;
};

const whiteboardDocs =
  globalForWb.__colabWhiteboardDocs ?? new Map<string, CachedBoard>();
globalForWb.__colabWhiteboardDocs = whiteboardDocs;

export function toUint8Array(data: ArrayBuffer | Uint8Array | Buffer): Uint8Array {
  if (data instanceof Uint8Array) return data;
  return new Uint8Array(data);
}

export async function getOrHydrateWhiteboardDoc(
  workspaceId: string,
  whiteboardId: string
): Promise<Y.Doc | null> {
  const existing = whiteboardDocs.get(whiteboardId);
  if (existing && existing.workspaceId === workspaceId) {
    return existing.ydoc;
  }

  const record = await prisma.whiteboard.findFirst({
    where: { id: whiteboardId, workspaceId },
    select: { elements: true },
  });
  if (!record) return null;

  const ydoc = new Y.Doc();
  const initialElements = Array.isArray(record.elements)
    ? (record.elements as unknown as WhiteboardElement[])
    : [];
  hydrateYDocFromElements(ydoc, initialElements, "server-hydrate");
  whiteboardDocs.set(whiteboardId, { ydoc, workspaceId });
  return ydoc;
}

export async function applyBinaryUpdateToHub(
  workspaceId: string,
  whiteboardId: string,
  updateBytes: Uint8Array
): Promise<void> {
  const ydoc = await getOrHydrateWhiteboardDoc(workspaceId, whiteboardId);
  if (!ydoc) return;
  Y.applyUpdate(ydoc, updateBytes, "client-relay");
}
