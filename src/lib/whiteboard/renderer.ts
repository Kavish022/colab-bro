import {
  getElementBounds,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  worldToScreen,
  type CameraState,
  type SpatialGrid,
  type WorldBox,
} from "@/lib/whiteboard/spatial-index";
import type { WhiteboardElement } from "@/types/workspace";

export interface RemoteCursor {
  userId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  tool?: string;
  penColor?: string;
  lastSeen: number;
}

export interface RenderWhiteboardOptions {
  canvas: HTMLCanvasElement;
  camera: CameraState;
  spatialGrid: SpatialGrid;
  orderedIds: string[];
  localPreview: WhiteboardElement | null;
  remotePreviews: Map<string, WhiteboardElement>;
  selectedId: string | null;
  cursors: Map<string, RemoteCursor>;
}

function drawInfiniteDotGrid(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  camera: CameraState
) {
  const baseStep = 28;
  const screenStep = baseStep * camera.zoom;
  if (screenStep < 10) return;

  const startWorldX = Math.floor(camera.x / baseStep) * baseStep;
  const startWorldY = Math.floor(camera.y / baseStep) * baseStep;
  const endWorldX = camera.x + cssWidth / camera.zoom;
  const endWorldY = camera.y + cssHeight / camera.zoom;

  ctx.save();
  ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
  const radius = Math.max(0.8, Math.min(1.8, 1.2 * camera.zoom));

  for (let wx = startWorldX; wx <= endWorldX; wx += baseStep) {
    const sx = (wx - camera.x) * camera.zoom;
    for (let wy = startWorldY; wy <= endWorldY; wy += baseStep) {
      const sy = (wy - camera.y) * camera.zoom;
      ctx.fillRect(sx - radius * 0.5, sy - radius * 0.5, radius, radius);
    }
  }
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawElement(
  ctx: CanvasRenderingContext2D,
  el: WhiteboardElement,
  isPreview = false
) {
  ctx.save();
  if (isPreview) {
    ctx.globalAlpha = 0.85;
  }
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.strokeWidth ?? 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (el.type === "stroke" && el.points && el.points.length > 0) {
    ctx.beginPath();
    ctx.moveTo(el.points[0].x, el.points[0].y);
    if (el.points.length === 1) {
      ctx.lineTo(el.points[0].x + 0.1, el.points[0].y + 0.1);
    } else {
      for (let i = 1; i < el.points.length - 1; i++) {
        const midX = (el.points[i].x + el.points[i + 1].x) / 2;
        const midY = (el.points[i].y + el.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(el.points[i].x, el.points[i].y, midX, midY);
      }
      const last = el.points[el.points.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
  } else if (el.type === "rect" && el.x !== undefined && el.y !== undefined) {
    const w = el.w ?? 0;
    const h = el.h ?? 0;
    const rx = Math.min(el.x, el.x + w);
    const ry = Math.min(el.y, el.y + h);
    const rw = Math.abs(w);
    const rh = Math.abs(h);
    ctx.fillStyle = `${el.color}14`;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 6);
    ctx.fill();
    ctx.stroke();
  } else if (el.type === "ellipse" && el.x !== undefined && el.y !== undefined) {
    const w = el.w ?? 0;
    const h = el.h ?? 0;
    const cx = el.x + w / 2;
    const cy = el.y + h / 2;
    const rx = Math.max(1, Math.abs(w) / 2);
    const ry = Math.max(1, Math.abs(h) / 2);
    ctx.fillStyle = `${el.color}14`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (
    el.type === "arrow" &&
    el.x !== undefined &&
    el.y !== undefined &&
    el.x2 !== undefined &&
    el.y2 !== undefined
  ) {
    const angle = Math.atan2(el.y2 - el.y, el.x2 - el.x);
    const headLen = 12;
    ctx.beginPath();
    ctx.moveTo(el.x, el.y);
    ctx.lineTo(el.x2, el.y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(el.x2, el.y2);
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle - Math.PI / 6),
      el.y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.moveTo(el.x2, el.y2);
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle + Math.PI / 6),
      el.y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.stroke();
  } else if (el.type === "note" && el.x !== undefined && el.y !== undefined) {
    const w = el.w ?? NOTE_WIDTH;
    const h = el.h ?? NOTE_HEIGHT;
    ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.roundRect(el.x, el.y, w, h, 8);
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#1e293b";
    ctx.font = "500 12px ui-sans-serif, system-ui, sans-serif";
    const lines = wrapTextLines(ctx, el.text ?? "Note", w - 20, 4);
    lines.forEach((line, idx) => {
      ctx.fillText(line, el.x! + 10, el.y! + 22 + idx * 17);
    });
  }

  ctx.restore();
}

function drawRemoteCursor(
  ctx: CanvasRenderingContext2D,
  cursor: RemoteCursor,
  camera: CameraState
) {
  const pt = worldToScreen(cursor.x, cursor.y, camera);
  const badgeColor = cursor.color || "#3b82f6";

  ctx.save();
  ctx.translate(pt.x, pt.y);

  // Pointer triangle
  ctx.fillStyle = badgeColor;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 15);
  ctx.lineTo(4.5, 11.5);
  ctx.lineTo(10, 11.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Name pill
  ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
  const label = cursor.name || "Collaborator";
  const textWidth = ctx.measureText(label).width;
  const pillW = textWidth + 14;
  const pillH = 20;

  ctx.fillStyle = badgeColor;
  ctx.beginPath();
  ctx.roundRect(10, 12, pillW, pillH, 999);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, 17, 25.5);
  ctx.restore();
}

export function renderWhiteboardScene({
  canvas,
  camera,
  spatialGrid,
  orderedIds,
  localPreview,
  remotePreviews,
  selectedId,
  cursors,
}: RenderWhiteboardOptions): { visibleCount: number } {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { visibleCount: 0 };

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssWidth = canvas.clientWidth;
  const cssHeight = canvas.clientHeight;
  if (cssWidth <= 0 || cssHeight <= 0) return { visibleCount: 0 };

  const targetW = Math.round(cssWidth * dpr);
  const targetH = Math.round(cssHeight * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  // 1. Background subtle dot grid in viewport space
  drawInfiniteDotGrid(ctx, cssWidth, cssHeight, camera);

  // 2. Spatial Index Viewport Frustum Culling
  const viewportBox: WorldBox = {
    minX: camera.x - 40 / camera.zoom,
    minY: camera.y - 40 / camera.zoom,
    maxX: camera.x + cssWidth / camera.zoom + 40 / camera.zoom,
    maxY: camera.y + cssHeight / camera.zoom + 40 / camera.zoom,
  };

  const visibleHits = spatialGrid.queryBox(viewportBox);
  const visibleMap = new Map(visibleHits.map((el) => [el.id, el]));

  // Preserve z-order while drawing ONLY spatially culled visible shapes
  ctx.save();
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  let renderedCount = 0;
  for (const id of orderedIds) {
    if (localPreview && localPreview.id === id) continue;
    const el = visibleMap.get(id);
    if (!el) continue;
    drawElement(ctx, el);
    renderedCount++;

    if (selectedId === el.id) {
      const box = getElementBounds(el);
      ctx.save();
      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = 1.5 / camera.zoom;
      ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
      ctx.strokeRect(
        box.minX,
        box.minY,
        box.maxX - box.minX,
        box.maxY - box.minY
      );
      ctx.restore();
    }
  }

  // 3. Optimistic local stroke + ephemeral remote stroke previews
  if (localPreview) {
    drawElement(ctx, localPreview, false);
  }
  remotePreviews.forEach((previewEl) => {
    drawElement(ctx, previewEl, true);
  });

  ctx.restore();

  // 4. Ephemeral peer cursors rendered crisp in screen space
  const now = Date.now();
  cursors.forEach((cursor) => {
    if (now - cursor.lastSeen < 15000) {
      drawRemoteCursor(ctx, cursor, camera);
    }
  });

  ctx.restore();
  return { visibleCount: renderedCount };
}
