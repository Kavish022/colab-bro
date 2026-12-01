"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import {
  ArrowUpRight,
  Circle,
  Eraser,
  Hand,
  LayoutGrid,
  Loader2,
  MousePointer2,
  PenTool,
  Plus,
  RotateCcw,
  Square,
  StickyNote,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Socket } from "socket.io-client";
import { Button, Input, Select, Textarea } from "@/components/ui";
import {
  renderWhiteboardScene,
  type RemoteCursor,
} from "@/lib/whiteboard/renderer";
import {
  screenToWorld,
  SpatialGrid,
  translateElement,
  type CameraState,
} from "@/lib/whiteboard/spatial-index";
import {
  clearYDoc,
  deleteElementFromYDoc,
  hydrateYDocFromElements,
  readElementsFromYDoc,
  upsertElementToYDoc,
  WB_LOCAL_ORIGIN,
  WB_ORDER_NAME,
  WB_REMOTE_ORIGIN,
} from "@/lib/whiteboard/yjs-sync";
import type { WhiteboardElement, WhiteboardItem } from "@/types/workspace";

interface WhiteboardPanelProps {
  workspaceId: string;
  whiteboards: WhiteboardItem[];
  canEdit: boolean;
  socket: Socket | null;
  onCreated: (board: WhiteboardItem) => void;
}

type ToolType =
  | "select"
  | "pan"
  | "stroke"
  | "rect"
  | "ellipse"
  | "arrow"
  | "note"
  | "eraser";

const COLORS = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#9333ea",
  "#ea580c",
  "#0f172a",
];

function toUint8(data: ArrayBuffer | Uint8Array | number[]): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (Array.isArray(data)) return new Uint8Array(data);
  return new Uint8Array(data);
}

export default function WhiteboardPanel({
  workspaceId,
  whiteboards,
  canEdit,
  socket,
  onCreated,
}: WhiteboardPanelProps) {
  const [selectedBoardId, setSelectedBoardId] = useState<string>(
    whiteboards[0]?.id ?? ""
  );
  const [tool, setTool] = useState<ToolType>("stroke");
  const [color, setColor] = useState("#2563eb");
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    null
  );
  const [zoomPercent, setZoomPercent] = useState(100);
  const [spatialStats, setSpatialStats] = useState({ visible: 0, total: 0 });
  const [activeCursorCount, setActiveCursorCount] = useState(0);
  const [spacePressed, setSpacePressed] = useState(false);
  const [noteDraft, setNoteDraft] = useState<{
    screenX: number;
    screenY: number;
    worldX: number;
    worldY: number;
    text: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Hot CRDT, Spatial Grid & Ephemeral Refs (zero React re-renders during 60fps pointer drags)
  const ydocRef = useRef<Y.Doc>(new Y.Doc());
  const undoManagerRef = useRef<Y.UndoManager | null>(null);
  const spatialGridRef = useRef<SpatialGrid>(new SpatialGrid(256));
  const elementsRef = useRef<WhiteboardElement[]>([]);
  const orderedIdsRef = useRef<string[]>([]);

  const cameraRef = useRef<CameraState>({ x: 0, y: 0, zoom: 1 });
  const cursorsRef = useRef<Map<string, RemoteCursor>>(new Map());
  const remotePreviewsRef = useRef<Map<string, WhiteboardElement>>(new Map());
  const localPreviewRef = useRef<WhiteboardElement | null>(null);
  const draggingElementRef = useRef<{
    base: WhiteboardElement;
    startWorldX: number;
    startWorldY: number;
    current: WhiteboardElement;
  } | null>(null);
  const panDragRef = useRef<{
    startScreenX: number;
    startScreenY: number;
    originCamX: number;
    originCamY: number;
  } | null>(null);

  const needsRenderRef = useRef(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCursorSentRef = useRef(0);
  const lastPreviewSentRef = useRef(0);

  const activeBoard =
    whiteboards.find((b) => b.id === selectedBoardId) ?? whiteboards[0];
  const boardId = activeBoard?.id ?? "";

  const requestRender = useCallback(() => {
    needsRenderRef.current = true;
  }, []);

  const rebuildSpatialIndex = useCallback(() => {
    const nextElements = readElementsFromYDoc(ydocRef.current);
    elementsRef.current = nextElements;
    orderedIdsRef.current = nextElements.map((el) => el.id);
    spatialGridRef.current.rebuild(nextElements);
    requestRender();
  }, [requestRender]);

  const scheduleCheckpointSave = useCallback(
    (targetBoardId: string) => {
      if (!targetBoardId || !canEdit) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      setSaving(true);
      saveTimerRef.current = setTimeout(async () => {
        try {
          const snapshot = readElementsFromYDoc(ydocRef.current);
          await fetch(`/api/workspaces/${workspaceId}/whiteboards`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              whiteboardId: targetBoardId,
              elements: snapshot,
            }),
          });
        } finally {
          setSaving(false);
        }
      }, 750);
    },
    [workspaceId, canEdit]
  );

  // Sync selectedBoardId when boards list changes
  useEffect(() => {
    if (activeBoard && activeBoard.id !== selectedBoardId) {
      setSelectedBoardId(activeBoard.id);
    }
  }, [activeBoard, selectedBoardId]);

  // Spacebar temporary Hand/Pan shortcut + Ctrl+Z CRDT Undo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoManagerRef.current?.undo();
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedElementId &&
        canEdit
      ) {
        deleteElementFromYDoc(ydocRef.current, selectedElementId, WB_LOCAL_ORIGIN);
        setSelectedElementId(null);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
        panDragRef.current = null;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [selectedElementId, canEdit]);

  // 1. Initialize Yjs CRDT doc & bind binary Socket.IO sync + ephemeral streams
  useEffect(() => {
    if (!boardId) return;

    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;
    const yMap = ydoc.getMap("elements");
    const yOrder = ydoc.getArray<string>(WB_ORDER_NAME);
    undoManagerRef.current = new Y.UndoManager([yMap, yOrder], {
      trackedOrigins: new Set([WB_LOCAL_ORIGIN]),
    });

    const initialElements = Array.isArray(activeBoard?.elements)
      ? activeBoard.elements
      : [];
    let syncedFromServer = false;

    // Only hydrate directly from SSR props when no socket exists;
    // when online, whiteboard:join fetches the live authoritative CRDT state
    // so deleted/moved elements are never resurrected by stale SSR props.
    if (!socket) {
      hydrateYDocFromElements(ydoc, initialElements, WB_REMOTE_ORIGIN);
    }

    cursorsRef.current.clear();
    remotePreviewsRef.current.clear();
    localPreviewRef.current = null;
    draggingElementRef.current = null;
    panDragRef.current = null;
    setNoteDraft(null);
    setSelectedElementId(null);
    setActiveCursorCount(0);
    rebuildSpatialIndex();

    const handleYUpdate = (update: Uint8Array, origin: unknown) => {
      rebuildSpatialIndex();
      if (origin === WB_LOCAL_ORIGIN) {
        socket?.emit("whiteboard:yjs-update", {
          workspaceId,
          whiteboardId: boardId,
          update,
        });
        scheduleCheckpointSave(boardId);
      }
    };

    ydoc.on("update", handleYUpdate);

    const joinBoardRoom = () => {
      if (!socket) return;
      // On initial online join, pass empty state vector so server sends full live CRDT state.
      // On subsequent reconnects, pass our local state vector so server merges offline edits cleanly.
      const clientSv = syncedFromServer
        ? Y.encodeStateVector(ydoc)
        : new Uint8Array(0);
      socket.emit(
        "whiteboard:join",
        {
          workspaceId,
          whiteboardId: boardId,
          clientStateVector: clientSv,
        },
        (res?: {
          ok: boolean;
          stateUpdate?: ArrayBuffer | Uint8Array | number[];
          serverStateVector?: ArrayBuffer | Uint8Array | number[];
        }) => {
          if (!res?.ok) return;
          if (res.stateUpdate) {
            const incoming = toUint8(res.stateUpdate);
            if (incoming.byteLength > 0) {
              Y.applyUpdate(ydoc, incoming, WB_REMOTE_ORIGIN);
            }
          }
          syncedFromServer = true;
          // Flush any local offline mutations the server did not have yet
          if (res.serverStateVector) {
            const diffForServer = Y.encodeStateAsUpdate(
              ydoc,
              toUint8(res.serverStateVector)
            );
            if (diffForServer.byteLength > 2) {
              socket.emit("whiteboard:yjs-update", {
                workspaceId,
                whiteboardId: boardId,
                update: diffForServer,
              });
            }
          }
        }
      );
    };

    const onRemoteYjsUpdate = (payload: {
      whiteboardId: string;
      update: ArrayBuffer | Uint8Array | number[];
    }) => {
      if (payload.whiteboardId !== boardId) return;
      Y.applyUpdate(ydoc, toUint8(payload.update), WB_REMOTE_ORIGIN);
    };

    const onCursor = (payload: {
      whiteboardId: string;
      userId: string;
      name: string;
      color: string;
      x: number;
      y: number;
      tool?: string;
      penColor?: string;
    }) => {
      if (payload.whiteboardId !== boardId) return;
      cursorsRef.current.set(payload.userId, {
        userId: payload.userId,
        name: payload.name,
        color: payload.color,
        x: payload.x,
        y: payload.y,
        tool: payload.tool,
        penColor: payload.penColor,
        lastSeen: Date.now(),
      });
      setActiveCursorCount(cursorsRef.current.size);
      requestRender();
    };

    const onCursorLeft = (payload: { whiteboardId: string; userId: string }) => {
      if (payload.whiteboardId !== boardId) return;
      cursorsRef.current.delete(payload.userId);
      remotePreviewsRef.current.delete(payload.userId);
      setActiveCursorCount(cursorsRef.current.size);
      requestRender();
    };

    const onRemotePreview = (payload: {
      whiteboardId: string;
      userId: string;
      element: WhiteboardElement | null;
    }) => {
      if (payload.whiteboardId !== boardId) return;
      if (payload.element) {
        remotePreviewsRef.current.set(payload.userId, payload.element);
      } else {
        remotePreviewsRef.current.delete(payload.userId);
      }
      requestRender();
    };

    if (socket) {
      if (socket.connected) joinBoardRoom();
      socket.on("connect", joinBoardRoom);
      socket.on("whiteboard:yjs-update", onRemoteYjsUpdate);
      socket.on("whiteboard:cursor", onCursor);
      socket.on("whiteboard:cursor-left", onCursorLeft);
      socket.on("whiteboard:preview", onRemotePreview);
    }

    return () => {
      ydoc.off("update", handleYUpdate);
      undoManagerRef.current?.destroy();
      if (socket) {
        socket.emit("whiteboard:leave", { whiteboardId: boardId });
        socket.off("connect", joinBoardRoom);
        socket.off("whiteboard:yjs-update", onRemoteYjsUpdate);
        socket.off("whiteboard:cursor", onCursor);
        socket.off("whiteboard:cursor-left", onCursorLeft);
        socket.off("whiteboard:preview", onRemotePreview);
      }
      ydoc.destroy();
    };
  }, [
    boardId,
    workspaceId,
    socket,
    rebuildSpatialIndex,
    requestRender,
    scheduleCheckpointSave,
  ]);

  // 2. ResizeObserver + 60fps requestAnimationFrame Canvas Loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => requestRender());
    observer.observe(container);

    let rafId = 0;
    const tick = () => {
      if (needsRenderRef.current && canvasRef.current) {
        needsRenderRef.current = false;
        const { visibleCount } = renderWhiteboardScene({
          canvas: canvasRef.current,
          camera: cameraRef.current,
          spatialGrid: spatialGridRef.current,
          orderedIds: orderedIdsRef.current,
          localPreview: localPreviewRef.current,
          remotePreviews: remotePreviewsRef.current,
          selectedId: selectedElementId,
          cursors: cursorsRef.current,
        });
        setSpatialStats((prev) =>
          prev.visible === visibleCount &&
          prev.total === orderedIdsRef.current.length
            ? prev
            : { visible: visibleCount, total: orderedIdsRef.current.length }
        );
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [requestRender, selectedElementId]);

  const emitCursor = (wx: number, wy: number) => {
    if (!socket || !boardId) return;
    const now = performance.now();
    if (now - lastCursorSentRef.current < 38) return;
    lastCursorSentRef.current = now;
    socket.volatile.emit("whiteboard:cursor", {
      whiteboardId: boardId,
      x: Math.round(wx),
      y: Math.round(wy),
      tool,
      penColor: color,
    });
  };

  const emitPreview = (el: WhiteboardElement | null, force = false) => {
    if (!socket || !boardId) return;
    const now = performance.now();
    if (!force && now - lastPreviewSentRef.current < 35) return;
    lastPreviewSentRef.current = now;
    socket.volatile.emit("whiteboard:preview", {
      whiteboardId: boardId,
      element: el,
    });
  };

  const getLocalScreenPos = (
    e: React.PointerEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement>
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      sx: e.clientX - rect.left,
      sy: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoard) return;
    const { sx, sy } = getLocalScreenPos(e);
    const worldPos = screenToWorld(sx, sy, cameraRef.current);

    if (tool === "pan" || spacePressed || e.button === 1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = {
        startScreenX: sx,
        startScreenY: sy,
        originCamX: cameraRef.current.x,
        originCamY: cameraRef.current.y,
      };
      return;
    }

    if (!canEdit) return;

    if (tool === "eraser") {
      const hit = spatialGridRef.current.queryTopAtPoint(
        worldPos.x,
        worldPos.y,
        orderedIdsRef.current,
        10 / cameraRef.current.zoom
      );
      if (hit) {
        deleteElementFromYDoc(ydocRef.current, hit.id, WB_LOCAL_ORIGIN);
        if (selectedElementId === hit.id) setSelectedElementId(null);
      }
      return;
    }

    if (tool === "select") {
      const hit = spatialGridRef.current.queryTopAtPoint(
        worldPos.x,
        worldPos.y,
        orderedIdsRef.current,
        10 / cameraRef.current.zoom
      );
      if (!hit) {
        setSelectedElementId(null);
        requestRender();
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedElementId(hit.id);
      draggingElementRef.current = {
        base: hit,
        startWorldX: worldPos.x,
        startWorldY: worldPos.y,
        current: hit,
      };
      localPreviewRef.current = hit;
      requestRender();
      return;
    }

    if (tool === "note") {
      setNoteDraft({
        screenX: sx,
        screenY: sy,
        worldX: Math.round(worldPos.x),
        worldY: Math.round(worldPos.y),
        text: "",
      });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const id = crypto.randomUUID();
    if (tool === "stroke") {
      localPreviewRef.current = {
        id,
        type: "stroke",
        color,
        points: [{ x: Math.round(worldPos.x), y: Math.round(worldPos.y) }],
      };
    } else if (tool === "arrow") {
      localPreviewRef.current = {
        id,
        type: "arrow",
        color,
        x: Math.round(worldPos.x),
        y: Math.round(worldPos.y),
        x2: Math.round(worldPos.x),
        y2: Math.round(worldPos.y),
      };
    } else {
      localPreviewRef.current = {
        id,
        type: tool === "ellipse" ? "ellipse" : "rect",
        color,
        x: Math.round(worldPos.x),
        y: Math.round(worldPos.y),
        w: 0,
        h: 0,
      };
    }
    requestRender();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { sx, sy } = getLocalScreenPos(e);

    if (panDragRef.current) {
      const dx = (sx - panDragRef.current.startScreenX) / cameraRef.current.zoom;
      const dy = (sy - panDragRef.current.startScreenY) / cameraRef.current.zoom;
      cameraRef.current = {
        ...cameraRef.current,
        x: panDragRef.current.originCamX - dx,
        y: panDragRef.current.originCamY - dy,
      };
      requestRender();
      return;
    }

    const worldPos = screenToWorld(sx, sy, cameraRef.current);
    emitCursor(worldPos.x, worldPos.y);

    if (draggingElementRef.current) {
      const drag = draggingElementRef.current;
      const dx = Math.round(worldPos.x - drag.startWorldX);
      const dy = Math.round(worldPos.y - drag.startWorldY);
      const moved = translateElement(drag.base, dx, dy);
      drag.current = moved;
      localPreviewRef.current = moved;
      emitPreview(moved);
      requestRender();
      return;
    }

    const active = localPreviewRef.current;
    if (!active) return;

    if (active.type === "stroke" && active.points) {
      const last = active.points[active.points.length - 1];
      const nx = Math.round(worldPos.x);
      const ny = Math.round(worldPos.y);
      if (!last || Math.hypot(nx - last.x, ny - last.y) >= 2) {
        active.points.push({ x: nx, y: ny });
      }
    } else if (active.type === "arrow") {
      active.x2 = Math.round(worldPos.x);
      active.y2 = Math.round(worldPos.y);
    } else if (active.x !== undefined && active.y !== undefined) {
      active.w = Math.round(worldPos.x - active.x);
      active.h = Math.round(worldPos.y - active.y);
    }

    emitPreview(active);
    requestRender();
  };

  const handlePointerUp = () => {
    if (panDragRef.current) {
      panDragRef.current = null;
      return;
    }

    if (draggingElementRef.current) {
      const moved = draggingElementRef.current.current;
      draggingElementRef.current = null;
      localPreviewRef.current = null;
      emitPreview(null, true);
      upsertElementToYDoc(ydocRef.current, moved, WB_LOCAL_ORIGIN);
      requestRender();
      return;
    }

    const active = localPreviewRef.current;
    if (!active) return;
    localPreviewRef.current = null;
    emitPreview(null, true);
    upsertElementToYDoc(ydocRef.current, { ...active, updatedAt: Date.now() }, WB_LOCAL_ORIGIN);
    requestRender();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { sx, sy } = getLocalScreenPos(e);

    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
      const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
      const oldZoom = cameraRef.current.zoom;
      const nextZoom = Math.min(3.5, Math.max(0.2, oldZoom * zoomFactor));
      const worldBefore = screenToWorld(sx, sy, cameraRef.current);

      cameraRef.current = {
        x: worldBefore.x - sx / nextZoom,
        y: worldBefore.y - sy / nextZoom,
        zoom: nextZoom,
      };
      setZoomPercent(Math.round(nextZoom * 100));
    } else {
      cameraRef.current = {
        ...cameraRef.current,
        x: cameraRef.current.x + e.deltaX / cameraRef.current.zoom,
        y: cameraRef.current.y + e.deltaY / cameraRef.current.zoom,
      };
    }
    requestRender();
  };

  const adjustZoom = (factor: number) => {
    const canvas = canvasRef.current;
    const cx = (canvas?.clientWidth ?? 800) / 2;
    const cy = (canvas?.clientHeight ?? 500) / 2;
    const worldCenter = screenToWorld(cx, cy, cameraRef.current);
    const nextZoom =
      factor === 1
        ? 1
        : Math.min(3.5, Math.max(0.2, cameraRef.current.zoom * factor));

    cameraRef.current =
      factor === 1
        ? { x: 0, y: 0, zoom: 1 }
        : {
            x: worldCenter.x - cx / nextZoom,
            y: worldCenter.y - cy / nextZoom,
            zoom: nextZoom,
          };
    setZoomPercent(Math.round(nextZoom * 100));
    requestRender();
  };

  const handleSaveNote = () => {
    if (!noteDraft) return;
    const text = noteDraft.text.trim();
    if (text) {
      upsertElementToYDoc(
        ydocRef.current,
        {
          id: crypto.randomUUID(),
          type: "note",
          color,
          x: noteDraft.worldX,
          y: noteDraft.worldY,
          text,
          updatedAt: Date.now(),
        },
        WB_LOCAL_ORIGIN
      );
    }
    setNoteDraft(null);
  };

  const handleCreateBoard = async () => {
    setCreating(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/whiteboards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim() || `Whiteboard ${whiteboards.length + 1}`,
        }),
      });
      if (res.ok) {
        const { whiteboard } = await res.json();
        setNewTitle("");
        onCreated(whiteboard);
        setSelectedBoardId(whiteboard.id);
      }
    } finally {
      setCreating(false);
    }
  };

  const tools: Array<{ key: ToolType; label: string; icon: React.ReactNode }> = [
    { key: "select", label: "Move", icon: <MousePointer2 size={14} /> },
    { key: "pan", label: "Pan", icon: <Hand size={14} /> },
    { key: "stroke", label: "Draw", icon: <PenTool size={14} /> },
    { key: "rect", label: "Box", icon: <Square size={14} /> },
    { key: "ellipse", label: "Circle", icon: <Circle size={14} /> },
    { key: "arrow", label: "Arrow", icon: <ArrowUpRight size={14} /> },
    { key: "note", label: "Note", icon: <StickyNote size={14} /> },
    { key: "eraser", label: "Erase", icon: <Eraser size={14} /> },
  ];

  const cursorStyle =
    spacePressed || tool === "pan"
      ? "cursor-grab active:cursor-grabbing"
      : tool === "select"
      ? "cursor-default"
      : "cursor-crosshair";

  return (
    <div className="flex flex-col h-full p-4 gap-3 overflow-hidden animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="min-w-[180px]">
            <Select
              size="sm"
              minMenuWidth={220}
              value={selectedBoardId}
              onChange={setSelectedBoardId}
              placeholder="Select board..."
              options={whiteboards.map((b) => ({
                value: b.id,
                label: b.title,
                icon: <LayoutGrid size={13} />,
              }))}
            />
          </div>

          {canEdit && (
            <div className="flex items-center gap-1.5">
              <div className="w-40">
                <Input
                  inputSize="xs"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="New board title..."
                />
              </div>
              <Button
                type="button"
                size="xs"
                loading={creating}
                onClick={() => void handleCreateBoard()}
                title="Create whiteboard"
              >
                {!creating && <Plus size={14} />}
              </Button>
            </div>
          )}

          {saving ? (
            <span className="inline-flex items-center gap-1 text-xs text-amber-500">
              <Loader2 size={12} className="animate-spin" /> Checkpoint saving...
            </span>
          ) : (
            activeBoard && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                CRDT Synced
              </span>
            )
          )}
        </div>

        {canEdit && activeBoard && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {tools.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTool(t.key)}
                className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition-colors cursor-pointer ${
                  tool === t.key
                    ? "bg-blue-50 dark:bg-blue-950/50 border-blue-400 text-blue-700 dark:text-blue-300 font-semibold"
                    : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
                }`}
              >
                {t.icon}
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}

            <div className="flex items-center gap-1 px-1.5">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-4.5 h-4.5 rounded-full border-2 cursor-pointer transition-transform ${
                    color === c
                      ? "border-gray-900 dark:border-white scale-115"
                      : "border-white dark:border-gray-700"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => undoManagerRef.current?.undo()}
              title="Undo my change (Ctrl+Z)"
              className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              onClick={() => clearYDoc(ydocRef.current, WB_LOCAL_ORIGIN)}
              title="Clear board"
              className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {!activeBoard ? (
        <div className="flex-1 flex items-center justify-center rounded-2xl border border-dashed border-gray-300 dark:border-gray-700 text-sm text-gray-400">
          Create a whiteboard above to start sketching together in real time.
        </div>
      ) : (
        <div
          ref={containerRef}
          className="relative flex-1 bg-white dark:bg-slate-950 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-xs"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className={`w-full h-full block touch-none ${cursorStyle}`}
          />

          {/* Inline non-blocking Sticky Note Composer */}
          {noteDraft && (
            <div
              style={{
                left: Math.max(12, Math.min(noteDraft.screenX, (containerRef.current?.clientWidth ?? 400) - 240)),
                top: Math.max(12, Math.min(noteDraft.screenY, (containerRef.current?.clientHeight ?? 300) - 160)),
              }}
              className="absolute z-20 w-56 p-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/90 border border-amber-300 dark:border-amber-700 shadow-xl space-y-2 animate-scale-in"
            >
              <Textarea
                autoFocus
                inputSize="xs"
                rows={3}
                value={noteDraft.text}
                onChange={(e) =>
                  setNoteDraft({ ...noteDraft, text: e.target.value })
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSaveNote();
                  } else if (e.key === "Escape") {
                    setNoteDraft(null);
                  }
                }}
                placeholder="Write sticky note..."
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => setNoteDraft(null)}
                >
                  Cancel
                </Button>
                <Button type="button" size="xs" onClick={handleSaveNote}>
                  Post Note
                </Button>
              </div>
            </div>
          )}

          {/* Spatial Index, Live Cursors & Infinite Camera Controls HUD */}
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px]">
            <div className="pointer-events-auto inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-sm border border-gray-200 dark:border-gray-700 shadow-sm text-gray-600 dark:text-gray-300">
              <span>
                Viewport: <strong>{spatialStats.visible}</strong> / {spatialStats.total} shapes
              </span>
              {activeCursorCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold">
                  {activeCursorCount} live cursor{activeCursorCount > 1 ? "s" : ""}
                </span>
              )}
            </div>

            <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-sm border border-gray-200 dark:border-gray-700 shadow-sm text-gray-700 dark:text-gray-200">
              <button
                type="button"
                onClick={() => adjustZoom(0.85)}
                title="Zoom out"
                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <ZoomOut size={13} />
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(1)}
                title="Reset camera to 100%"
                className="px-2 py-0.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 font-mono text-[11px] cursor-pointer"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(1.18)}
                title="Zoom in"
                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <ZoomIn size={13} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
