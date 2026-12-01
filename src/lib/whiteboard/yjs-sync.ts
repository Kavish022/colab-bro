import * as Y from "yjs";
import type { WhiteboardElement } from "@/types/workspace";

export const WB_LOCAL_ORIGIN = "whiteboard-local";
export const WB_REMOTE_ORIGIN = "whiteboard-remote";
export const WB_MAP_NAME = "elements";
export const WB_ORDER_NAME = "order";

function writeElementFields(
  yEl: Y.Map<unknown>,
  el: WhiteboardElement
): void {
  yEl.set("id", el.id);
  yEl.set("type", el.type);
  yEl.set("color", el.color);
  if (el.strokeWidth !== undefined) yEl.set("strokeWidth", el.strokeWidth);
  if (el.points !== undefined) yEl.set("points", el.points);
  if (el.x !== undefined) yEl.set("x", el.x);
  if (el.y !== undefined) yEl.set("y", el.y);
  if (el.w !== undefined) yEl.set("w", el.w);
  if (el.h !== undefined) yEl.set("h", el.h);
  if (el.x2 !== undefined) yEl.set("x2", el.x2);
  if (el.y2 !== undefined) yEl.set("y2", el.y2);
  if (el.text !== undefined) yEl.set("text", el.text);
  yEl.set("updatedAt", el.updatedAt ?? Date.now());
}

function readYMapElement(id: string, yEl: Y.Map<unknown>): WhiteboardElement {
  return {
    id,
    type: (yEl.get("type") as WhiteboardElement["type"]) ?? "stroke",
    color: (yEl.get("color") as string) ?? "#2563eb",
    strokeWidth: yEl.get("strokeWidth") as number | undefined,
    points: yEl.get("points") as WhiteboardElement["points"],
    x: yEl.get("x") as number | undefined,
    y: yEl.get("y") as number | undefined,
    w: yEl.get("w") as number | undefined,
    h: yEl.get("h") as number | undefined,
    x2: yEl.get("x2") as number | undefined,
    y2: yEl.get("y2") as number | undefined,
    text: yEl.get("text") as string | undefined,
    updatedAt: yEl.get("updatedAt") as number | undefined,
  };
}

export function hydrateYDocFromElements(
  ydoc: Y.Doc,
  elements: WhiteboardElement[],
  origin: unknown = WB_REMOTE_ORIGIN
): void {
  const yMap = ydoc.getMap<Y.Map<unknown>>(WB_MAP_NAME);
  const yOrder = ydoc.getArray<string>(WB_ORDER_NAME);

  ydoc.transact(() => {
    const existingSet = new Set(yOrder.toArray());
    for (const el of elements) {
      if (!el?.id) continue;
      let yEl = yMap.get(el.id);
      if (!yEl) {
        yEl = new Y.Map<unknown>();
        yMap.set(el.id, yEl);
      }
      writeElementFields(yEl, el);
      if (!existingSet.has(el.id)) {
        yOrder.push([el.id]);
        existingSet.add(el.id);
      }
    }
  }, origin);
}

export function readElementsFromYDoc(ydoc: Y.Doc): WhiteboardElement[] {
  const yMap = ydoc.getMap<Y.Map<unknown>>(WB_MAP_NAME);
  const yOrder = ydoc.getArray<string>(WB_ORDER_NAME);

  const seen = new Set<string>();
  const result: WhiteboardElement[] = [];

  for (const id of yOrder.toArray()) {
    if (seen.has(id)) continue;
    const yEl = yMap.get(id);
    if (!yEl) continue;
    seen.add(id);
    result.push(readYMapElement(id, yEl));
  }

  // Fallback for elements added concurrently before order settled
  yMap.forEach((yEl, id) => {
    if (seen.has(id)) return;
    seen.add(id);
    result.push(readYMapElement(id, yEl));
  });

  return result;
}

export function upsertElementToYDoc(
  ydoc: Y.Doc,
  el: WhiteboardElement,
  origin: unknown = WB_LOCAL_ORIGIN
): void {
  const yMap = ydoc.getMap<Y.Map<unknown>>(WB_MAP_NAME);
  const yOrder = ydoc.getArray<string>(WB_ORDER_NAME);

  ydoc.transact(() => {
    let yEl = yMap.get(el.id);
    const isNew = !yEl;
    if (!yEl) {
      yEl = new Y.Map<unknown>();
      yMap.set(el.id, yEl);
    }
    writeElementFields(yEl, el);
    if (isNew && !yOrder.toArray().includes(el.id)) {
      yOrder.push([el.id]);
    }
  }, origin);
}

export function deleteElementFromYDoc(
  ydoc: Y.Doc,
  elementId: string,
  origin: unknown = WB_LOCAL_ORIGIN
): void {
  const yMap = ydoc.getMap<Y.Map<unknown>>(WB_MAP_NAME);
  const yOrder = ydoc.getArray<string>(WB_ORDER_NAME);

  ydoc.transact(() => {
    yMap.delete(elementId);
    const arr = yOrder.toArray();
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i] === elementId) {
        yOrder.delete(i, 1);
      }
    }
  }, origin);
}

export function clearYDoc(
  ydoc: Y.Doc,
  origin: unknown = WB_LOCAL_ORIGIN
): void {
  const yMap = ydoc.getMap<Y.Map<unknown>>(WB_MAP_NAME);
  const yOrder = ydoc.getArray<string>(WB_ORDER_NAME);

  ydoc.transact(() => {
    for (const key of Array.from(yMap.keys())) {
      yMap.delete(key);
    }
    if (yOrder.length > 0) {
      yOrder.delete(0, yOrder.length);
    }
  }, origin);
}
