import type { WhiteboardElement } from "@/types/workspace";

export interface WorldBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CameraState {
  x: number; // world X at top-left of viewport
  y: number; // world Y at top-left of viewport
  zoom: number;
}

export const NOTE_WIDTH = 176;
export const NOTE_HEIGHT = 96;

export function screenToWorld(
  sx: number,
  sy: number,
  camera: CameraState
): { x: number; y: number } {
  return {
    x: sx / camera.zoom + camera.x,
    y: sy / camera.zoom + camera.y,
  };
}

export function worldToScreen(
  wx: number,
  wy: number,
  camera: CameraState
): { x: number; y: number } {
  return {
    x: (wx - camera.x) * camera.zoom,
    y: (wy - camera.y) * camera.zoom,
  };
}

export function getElementBounds(el: WhiteboardElement): WorldBox {
  const pad = Math.max(4, (el.strokeWidth ?? 2.5) * 1.5);

  if (el.type === "stroke" && el.points && el.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of el.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
    };
  }

  if (el.type === "arrow") {
    const x1 = el.x ?? 0;
    const y1 = el.y ?? 0;
    const x2 = el.x2 ?? x1;
    const y2 = el.y2 ?? y1;
    return {
      minX: Math.min(x1, x2) - pad - 8,
      minY: Math.min(y1, y2) - pad - 8,
      maxX: Math.max(x1, x2) + pad + 8,
      maxY: Math.max(y1, y2) + pad + 8,
    };
  }

  if (el.type === "note") {
    const x = el.x ?? 0;
    const y = el.y ?? 0;
    const w = el.w ?? NOTE_WIDTH;
    const h = el.h ?? NOTE_HEIGHT;
    return { minX: x, minY: y, maxX: x + w, maxY: y + h };
  }

  // rect or ellipse
  const x = el.x ?? 0;
  const y = el.y ?? 0;
  const w = el.w ?? 0;
  const h = el.h ?? 0;
  return {
    minX: Math.min(x, x + w) - pad,
    minY: Math.min(y, y + h) - pad,
    maxX: Math.max(x, x + w) + pad,
    maxY: Math.max(y, y + h) + pad,
  };
}

export function boxesIntersect(a: WorldBox, b: WorldBox): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY
  );
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestElement(
  el: WhiteboardElement,
  wx: number,
  wy: number,
  tolerance = 8
): boolean {
  const box = getElementBounds(el);
  if (
    wx < box.minX - tolerance ||
    wx > box.maxX + tolerance ||
    wy < box.minY - tolerance ||
    wy > box.maxY + tolerance
  ) {
    return false;
  }

  if (el.type === "stroke" && el.points && el.points.length > 0) {
    if (el.points.length === 1) {
      return Math.hypot(wx - el.points[0].x, wy - el.points[0].y) <= tolerance;
    }
    for (let i = 1; i < el.points.length; i++) {
      const a = el.points[i - 1];
      const b = el.points[i];
      if (pointToSegmentDist(wx, wy, a.x, a.y, b.x, b.y) <= tolerance) {
        return true;
      }
    }
    return false;
  }

  if (el.type === "arrow") {
    const x1 = el.x ?? 0;
    const y1 = el.y ?? 0;
    const x2 = el.x2 ?? x1;
    const y2 = el.y2 ?? y1;
    return pointToSegmentDist(wx, wy, x1, y1, x2, y2) <= tolerance + 4;
  }

  return true;
}

/**
 * Uniform spatial hash grid so pan/zoom & hit testing only inspect shapes
 * inside the active viewport frustum instead of scanning all elements.
 */
export class SpatialGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<string, Set<string>>();
  private readonly itemBounds = new Map<string, WorldBox>();
  private readonly itemsById = new Map<string, WhiteboardElement>();

  constructor(cellSize = 256) {
    this.cellSize = cellSize;
  }

  private toCell(val: number): number {
    return Math.floor(val / this.cellSize);
  }

  rebuild(elements: WhiteboardElement[]): void {
    this.cells.clear();
    this.itemBounds.clear();
    this.itemsById.clear();

    for (const el of elements) {
      this.itemsById.set(el.id, el);
      const box = getElementBounds(el);
      this.itemBounds.set(el.id, box);

      const cx0 = this.toCell(box.minX);
      const cx1 = this.toCell(box.maxX);
      const cy0 = this.toCell(box.minY);
      const cy1 = this.toCell(box.maxY);

      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const key = `${cx}:${cy}`;
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = new Set<string>();
            this.cells.set(key, bucket);
          }
          bucket.add(el.id);
        }
      }
    }
  }

  queryBox(viewport: WorldBox): WhiteboardElement[] {
    const cx0 = this.toCell(viewport.minX);
    const cx1 = this.toCell(viewport.maxX);
    const cy0 = this.toCell(viewport.minY);
    const cy1 = this.toCell(viewport.maxY);

    const seen = new Set<string>();
    const hits: WhiteboardElement[] = [];

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const bucket = this.cells.get(`${cx}:${cy}`);
        if (!bucket) continue;
        for (const id of bucket) {
          if (seen.has(id)) continue;
          seen.add(id);
          const box = this.itemBounds.get(id);
          const item = this.itemsById.get(id);
          if (box && item && boxesIntersect(box, viewport)) {
            hits.push(item);
          }
        }
      }
    }

    return hits;
  }

  queryTopAtPoint(
    wx: number,
    wy: number,
    orderedIds: string[],
    tolerance = 8
  ): WhiteboardElement | null {
    const box: WorldBox = {
      minX: wx - tolerance,
      minY: wy - tolerance,
      maxX: wx + tolerance,
      maxY: wy + tolerance,
    };
    const candidates = new Set(this.queryBox(box).map((el) => el.id));
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      if (!candidates.has(id)) continue;
      const el = this.itemsById.get(id);
      if (el && hitTestElement(el, wx, wy, tolerance)) {
        return el;
      }
    }
    return null;
  }
}

export function translateElement(
  el: WhiteboardElement,
  dx: number,
  dy: number
): WhiteboardElement {
  if (el.type === "stroke" && el.points) {
    return {
      ...el,
      points: el.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })),
      updatedAt: Date.now(),
    };
  }
  if (el.type === "arrow") {
    return {
      ...el,
      x: (el.x ?? 0) + dx,
      y: (el.y ?? 0) + dy,
      x2: (el.x2 ?? el.x ?? 0) + dx,
      y2: (el.y2 ?? el.y ?? 0) + dy,
      updatedAt: Date.now(),
    };
  }
  return {
    ...el,
    x: (el.x ?? 0) + dx,
    y: (el.y ?? 0) + dy,
    updatedAt: Date.now(),
  };
}
