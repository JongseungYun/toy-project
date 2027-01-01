"use client";

import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import {
  canvasScale,
  canvasSize,
  STROKE_COLORS,
  parseCanvasElements,
  previewFromCanvas,
  resizeCanvasShape,
  shapeHandles,
  translateCanvasElement,
  type CanvasElement,
  type CanvasSize,
  type CanvasTool,
  type ShapeElement,
  type ShapeHandle,
  type ShapeKind,
  type TextElement,
} from "@/lib/notes/canvas";
import {
  createCanvasHistory,
  recordCanvasChange,
  redoCanvas,
  undoCanvas,
  type CanvasHistory,
} from "@/lib/notes/canvas-history";
import type { CanvasContent, Note, NoteContent } from "@/lib/notes/types";
import { CanvasShape } from "@/components/notes/canvas-figure";
import { DrawBar } from "@/components/notes/draw-bar";
import { NoteFrame } from "@/components/notes/note-frame";
import { NoteBacklinks } from "@/components/notes/note-backlinks";
import { ExportButton } from "@/components/notes/export-button";
import { PrintNoteButton } from "@/components/notes/print-note-button";
import { CopySketchButton } from "@/components/notes/copy-sketch-button";
import { useMessages } from "@/components/i18n-provider";
import { useNoteAutosave } from "@/components/notes/use-note-autosave";
import { Button } from "@/components/ui/button";

const SHAPE_TOOLS: ShapeKind[] = ["rect", "ellipse", "line", "arrow"];
const TEXT_SIZE = 17;
const PEN_CURSOR = "url('/cursors/pen.svg') 5 27, crosshair";
const ERASER_CURSOR = "url('/cursors/eraser.svg') 9 26, crosshair";

type Point = { x: number; y: number };
type Selection = Point & CanvasSize & { id: string };

function selectionOf(group: SVGGElement): Selection {
  const { x, y, width, height } = group.getBBox();
  return { id: group.dataset.elementId!, x, y, width, height };
}

function shapeBox(shape: ShapeElement): Selection {
  return {
    id: shape.id,
    x: Math.min(shape.x1, shape.x2),
    y: Math.min(shape.y1, shape.y2),
    width: Math.abs(shape.x2 - shape.x1),
    height: Math.abs(shape.y2 - shape.y1),
  };
}

function moveOffset(selection: Selection, dx: number, dy: number): Point {
  return {
    x: Math.max(Math.min(0, -Math.floor(selection.x)), Math.round(dx)),
    y: Math.max(Math.min(0, -Math.floor(selection.y)), Math.round(dy)),
  };
}

/** 이벤트 사이의 경로도 훑는다. 도형은 브라우저가 실제로 그린 획으로 판정한다. */
function erasedIdsBetween(svg: SVGSVGElement, from: Point, to: Point): Set<string> {
  const ids = new Set<string>();
  // 집기 위한 획은 최소 16 원본 단위다. 그보다 촘촘히 경로를 확인한다.
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4));
  for (const group of svg.querySelectorAll<SVGGElement>("[data-eraser-hit]")) {
    for (const part of Array.from(group.children) as SVGGraphicsElement[]) {
      const geometry = part instanceof SVGGeometryElement ? part : null;
      const box = geometry ? null : part.getBBox();
      for (let step = 0; step <= steps; step++) {
        const point = {
          x: from.x + (to.x - from.x) * step / steps,
          y: from.y + (to.y - from.y) * step / steps,
        };
        const hit = geometry
          ? geometry.isPointInStroke(point)
          : box && point.x >= box.x && point.x <= box.x + box.width
            && point.y >= box.y && point.y <= box.y + box.height;
        if (hit) {
          ids.add(group.dataset.eraserHit!);
          break;
        }
      }
      if (ids.has(group.dataset.eraserHit!)) break;
    }
  }
  return ids;
}

function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function elementsOf(content: NoteContent): CanvasElement[] {
  return parseCanvasElements((content as CanvasContent).elements);
}

interface Draft {
  element: CanvasElement;
}

/**
 * 그림판 편집기. 그린 것은 요소 하나하나로 남아서 되돌리기가 작업 단위로
 * 동작하고, 다시 열어 이어 그릴 수 있다.
 */
export function CanvasEditor({
  note,
  actions,
  surface,
}: {
  note: Note;
  actions?: ReactNode;
  surface?: CSSProperties;
}) {
  const [history, setHistory] = useState(() => createCanvasHistory(elementsOf(note.content)));
  const historyRef = useRef(history);
  const elements = history.present;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tool, setTool] = useState<CanvasTool>("pen");
  const [width, setWidth] = useState(2);
  const [color, setColor] = useState<string>(STROKE_COLORS[0].value);
  const [typing, setTyping] = useState<(Point & { existing?: TextElement }) | null>(null);
  const erasing = useRef<{ pointerId: number; last: Point; recorded: boolean } | null>(null);
  const [erasePaper, setErasePaper] = useState<CanvasSize | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  // 글자를 확정하면 SVG가 새 문구를 그린 뒤 선택 테두리를 다시 잰다.
  const measureText = useCallback((group: SVGGElement | null) => {
    if (group) setSelection(selectionOf(group));
  }, []);
  const moving = useRef<{
    pointerId: number;
    start: Point;
    selection: Selection;
    resize?: { shape: ShapeElement; handle: ShapeHandle };
  } | null>(null);
  const [offset, setOffset] = useState<Point | null>(null);
  const [resized, setResized] = useState<ShapeElement | null>(null);
  const selected = selection && elements.find(element => element.id === selection.id);
  const shape = resized ?? (selected && "x1" in selected ? selected : null);
  const box = shape ? shapeBox(shape) : selection;
  const translation = offset ? `translate(${offset.x} ${offset.y})` : undefined;

  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const scale = canvasScale(viewport);
  const bounds = canvasSize(elements);
  const paper = {
    width: Math.max(bounds.width, erasePaper?.width ?? 0, viewport.width / scale),
    height: Math.max(bounds.height, erasePaper?.height ?? 0, viewport.height / scale),
  };

  const applyHistory = useCallback((next: CanvasHistory) => {
    historyRef.current = next;
    setHistory(next);
  }, []);

  // 지우개 드래그의 후속 변경은 첫 삭제 직전의 스냅샷을 함께 사용한다.
  const commit = useCallback((next: CanvasElement[], continuing = false) => {
    const current = historyRef.current;
    applyHistory(continuing ? { ...current, present: next } : recordCanvasChange(current, next));
  }, [applyHistory]);

  const readDraft = useCallback(
    () => ({
      content: { elements: historyRef.current.present },
      preview: previewFromCanvas(historyRef.current.present),
    }),
    [],
  );

  const applyRemote = useCallback(
    (content: NoteContent) => {
      erasing.current = null;
      moving.current = null;
      setSelection(null);
      setOffset(null);
      setResized(null);
      setErasePaper(null);
      setDraft(null);
      setTyping(null);
      applyHistory(createCanvasHistory(elementsOf(content)));
    },
    [applyHistory],
  );

  const t = useMessages();
  const autosave = useNoteAutosave({ note, readDraft, applyRemote });

  /** 배율과 스크롤을 함께 반영해 포인터를 원본 좌표로 옮긴다. */
  function originalPoint(event: React.PointerEvent): DOMPoint {
    return new DOMPoint(event.clientX, event.clientY)
      .matrixTransform(svgRef.current!.getScreenCTM()!.inverse());
  }

  function pointOf(event: React.PointerEvent): Point {
    const point = originalPoint(event);
    return {
      x: Math.round(Math.max(0, Math.min(paper.width, point.x))),
      y: Math.round(Math.max(0, Math.min(paper.height, point.y))),
    };
  }

  function startDrawing(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    if (tool === "select") {
      if (moving.current) return;
      const handle = (event.target as Element).closest<SVGGElement>("[data-resize-handle]");
      if (handle && shape && selection) {
        moving.current = {
          pointerId: event.pointerId,
          start: originalPoint(event),
          selection,
          resize: { shape, handle: shapeHandles(shape)[Number(handle.dataset.resizeHandle)] },
        };
        setResized(shape);
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      const group = (event.target as Element).closest<SVGGElement>("[data-element-id]");
      const selected = group && selectionOf(group);
      setSelection(selected);
      if (selected) {
        moving.current = { pointerId: event.pointerId, start: originalPoint(event), selection: selected };
        setOffset({ x: 0, y: 0 });
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      return;
    }
    if (tool === "eraser") {
      if (erasing.current) return;
      const point = originalPoint(event);
      erasing.current = { pointerId: event.pointerId, last: point, recorded: false };
      // 지운 직후 그림면이 줄면서 스크롤과 포인터 위치가 튀지 않게 한다.
      setErasePaper(paper);
      event.currentTarget.setPointerCapture(event.pointerId);
      eraseBetween(point, point);
      return;
    }
    const { x, y } = pointOf(event);

    // 글상자는 누른 자리에 입력칸을 띄운다. 뗀 뒤에 띄워야 뒤따라오는 click이
    // 갓 열린 입력칸의 포커스를 도로 가져가지 않는다.
    if (tool === "text") return;

    event.currentTarget.setPointerCapture(event.pointerId);

    if (tool === "pen") {
      setDraft({
        element: { id: newId(), kind: "pen", points: [x, y], color, width },
      });
      return;
    }

    setDraft({
      element: {
        id: newId(),
        kind: tool as ShapeKind,
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        color,
        width,
      },
    });
  }

  function dragSelection(event: React.PointerEvent<SVGSVGElement>) {
    const gesture = moving.current;
    if (gesture?.pointerId !== event.pointerId) return;
    if (event.type === "pointercancel") {
      stopMoving();
      return;
    }
    const point = originalPoint(event);
    const dx = point.x - gesture.start.x;
    const dy = point.y - gesture.start.y;
    const finished = event.type === "pointerup";
    if (gesture.resize) {
      const next = resizeCanvasShape(gesture.resize.shape, gesture.resize.handle, dx, dy);
      if (finished) updateElement(next);
      else setResized(next);
    } else {
      const delta = moveOffset(gesture.selection, dx, dy);
      if (finished) moveSelection(gesture.selection, delta);
      else setOffset(delta);
    }
    if (finished) stopMoving();
  }

  function keepDrawing(event: React.PointerEvent<SVGSVGElement>) {
    if (tool === "select") {
      dragSelection(event);
      return;
    }
    if (tool === "eraser") {
      const gesture = erasing.current;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      if (!(event.buttons & 1)) {
        stopErasing();
        return;
      }
      const point = originalPoint(event);
      eraseBetween(gesture.last, point);
      gesture.last = point;
      return;
    }
    if (!draft) return;
    const { x, y } = pointOf(event);

    setDraft((current) => {
      if (!current) return current;
      const { element } = current;
      if (element.kind === "pen") {
        return { element: { ...element, points: [...element.points, x, y] } };
      }
      if (element.kind === "text") return current;
      return { element: { ...element, x2: x, y2: y } };
    });
  }

  function finishDrawing(event: React.PointerEvent<SVGSVGElement>) {
    if (tool === "select") {
      dragSelection(event);
      return;
    }
    if (tool === "eraser") {
      const gesture = erasing.current;
      if (gesture?.pointerId === event.pointerId) {
        if (event.type === "pointerup") eraseBetween(gesture.last, originalPoint(event));
        stopErasing();
      }
      return;
    }
    if (tool === "text") {
      if (event.type !== "pointerup") return;
      setTyping(pointOf(event));
      return;
    }

    if (!draft) return;
    const { element } = draft;
    setDraft(null);
    if (event.type !== "pointerup") return;

    // 누르기만 하고 끌지 않은 도형은 남기지 않는다.
    if (element.kind === "pen" && element.points.length < 4) return;
    if (
      SHAPE_TOOLS.includes(element.kind as ShapeKind) &&
      "x1" in element &&
      element.x1 === element.x2 &&
      element.y1 === element.y2
    ) {
      return;
    }

    commit([...historyRef.current.present, element]);
    autosave.scheduleSave();
  }

  function editText() {
    if (selected?.kind !== "text" || moving.current) return;
    setTyping({ x: selected.x, y: selected.y, existing: selected });
  }

  function finishText(value: string) {
    const place = typing;
    setTyping(null);
    const text = value.trim();
    if (!place || !text) return;
    if (place.existing) {
      if (text !== place.existing.text) {
        updateElement({ ...place.existing, text });
      }
      return;
    }

    commit([
      ...historyRef.current.present,
      {
        id: newId(),
        kind: "text",
        x: place.x,
        y: place.y,
        text,
        color,
        size: TEXT_SIZE,
      },
    ]);
    autosave.scheduleSave();
  }

  function eraseBetween(from: Point, to: Point) {
    const ids = erasedIdsBetween(svgRef.current!, from, to);
    const current = historyRef.current.present;
    const next = current.filter((element) => !ids.has(element.id));
    const gesture = erasing.current;
    if (!gesture || next.length === current.length) return;
    commit(next, gesture.recorded);
    gesture.recorded = true;
    autosave.scheduleSave();
  }

  function stopErasing() {
    erasing.current = null;
    setErasePaper(null);
  }

  function stopMoving() {
    moving.current = null;
    setOffset(null);
    setResized(null);
  }

  function updateElement(next: CanvasElement) {
    const current = historyRef.current.present;
    const index = current.findIndex(element => element.id === next.id);
    if (index < 0 || current[index] === next) return;
    const updated = current.slice();
    updated[index] = next;
    commit(updated);
    autosave.scheduleSave();
  }

  function changeColor(next: string) {
    if (!selected) setColor(next);
    else if (selected.color !== next && !moving.current) updateElement({ ...selected, color: next });
  }

  function changeWidth(next: number) {
    if (!selected) setWidth(next);
    else if (selected.kind !== "text" && selected.width !== next && !moving.current) {
      updateElement({ ...selected, width: next });
    }
  }

  function moveSelection(selected: Selection, delta: Point) {
    if (!delta.x && !delta.y) return;
    const element = historyRef.current.present.find(item => item.id === selected.id);
    if (!element) return;
    updateElement(translateCanvasElement(element, delta.x, delta.y));
    setSelection({ ...selected, x: selected.x + delta.x, y: selected.y + delta.y });
  }

  function selectionKey(event: React.KeyboardEvent<SVGSVGElement>) {
    if (tool !== "select" || !box) return;
    if (event.key === "Escape") {
      stopMoving();
      setSelection(null);
      event.currentTarget.focus();
      event.preventDefault();
      return;
    }
    if (moving.current || event.metaKey || event.ctrlKey || event.altKey) return;
    if (selected?.kind === "text" && (event.key === "Enter" || event.key === "F2")) {
      event.preventDefault();
      editText();
      return;
    }
    if (shape && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.querySelector<SVGGElement>("[data-resize-handle]")?.focus();
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
    };
    const delta = arrows[event.key];
    if (delta) {
      event.preventDefault();
      const handle = (event.target as SVGElement).dataset.resizeHandle;
      if (shape && handle !== undefined) {
        updateElement(resizeCanvasShape(shape, shapeHandles(shape)[Number(handle)], delta.x, delta.y));
      } else {
        moveSelection(box, moveOffset(box, delta.x, delta.y));
      }
    }
  }

  function stepHistory(redo: boolean) {
    if (draft || erasing.current || moving.current || typing) return;
    const current = historyRef.current;
    const next = redo ? redoCanvas(current) : undoCanvas(current);
    if (next === current) return;
    setSelection(null);
    applyHistory(next);
    autosave.scheduleSave();
  }

  function historyKey(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target as Element;
    // 제목·글상자의 글자 편집과 포털로 열린 대화상자는 브라우저에 맡긴다.
    if (!event.currentTarget.contains(target) || target.closest("input, textarea, [contenteditable='true']")) return;
    const key = event.key.toLowerCase();
    const redo = (key === "z" && event.shiftKey) || (key === "y" && event.ctrlKey);
    if (key !== "z" && !(key === "y" && event.ctrlKey)) return;
    if (draft || erasing.current || typing || (redo ? !historyRef.current.future.length : !historyRef.current.past.length)) return;
    event.preventDefault();
    stepHistory(redo);
  }

  const busy = draft !== null || erasePaper !== null || offset !== null || resized !== null || typing !== null;

  return (
    <div className="contents" onKeyDown={historyKey}>
      <NoteFrame
        noteId={note.id}
        onRestoreRevision={autosave.restoreFromHistory}
        format={note.format}
        title={autosave.title}
        onTitleChange={autosave.setTitle}
        status={autosave.status}
        draftProtected={autosave.draftProtected}
        savedAt={autosave.savedAt}
        savedCount={autosave.savedCount}
        onRetry={() => void autosave.saveNow()}
        remote={autosave.remote}
        onTakeRemote={autosave.takeRemote}
        onKeepMine={autosave.keepMine}
        actions={
          <>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => stepHistory(false)}
            aria-label={t.draw.undo}
            title={`${t.draw.undo} (Ctrl/⌘+Z)`}
            aria-keyshortcuts="Control+Z Meta+Z"
            disabled={busy || history.past.length === 0}
          >
            <ArrowCounterClockwiseIcon />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => stepHistory(true)}
            aria-label={t.draw.redo}
            title={`${t.draw.redo} (Ctrl/⌘+Shift+Z / Ctrl+Y)`}
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
            disabled={busy || history.future.length === 0}
          >
            <ArrowClockwiseIcon />
          </Button>
          <PrintNoteButton format={note.format} title={autosave.title} read={readDraft} />
          <ExportButton format={note.format} title={autosave.title} read={readDraft} />
          {actions}
          </>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col bg-muted p-3">
          <div ref={viewportRef} className="relative min-h-0 flex-1" data-testid="canvas-viewport">
            <div className="absolute inset-0 overflow-auto" data-testid="canvas-scroll">
              <div className="relative" style={{ width: paper.width * scale, height: paper.height * scale }}>
                <svg
                  ref={svgRef}
                  data-testid="note-body"
                  id="note-body"
                  role={tool === "select" ? "group" : "img"}
                  tabIndex={0}
                  aria-label={t.draw.surface}
                  width={paper.width * scale}
                  height={paper.height * scale}
                  viewBox={`0 0 ${paper.width} ${paper.height}`}
                  onPointerDown={startDrawing}
                  onPointerMove={keepDrawing}
                  onPointerUp={finishDrawing}
                  onPointerCancel={finishDrawing}
                  onDoubleClick={tool === "select" ? editText : undefined}
                  onKeyDown={selectionKey}
                  onLostPointerCapture={(event) => {
                    if (moving.current?.pointerId === event.pointerId) stopMoving();
                    stopErasing();
                    setDraft(null);
                  }}
                  className="block max-w-none touch-none select-none rounded-md bg-[#fffdf8] shadow-sm ring-1 ring-border"
                  style={{
                    ...surface,
                    cursor: tool === "select" ? (offset ? "grabbing" : "default") :
                      tool === "eraser" ? ERASER_CURSOR : tool === "pen" ? PEN_CURSOR : "crosshair",
                  }}
                >
                  {elements.map((element, index) => (
                    <g key={element.id} data-testid="canvas-element" data-kind={element.kind}
                      ref={selected === element && element.kind === "text" && !typing ? measureText : undefined}
                      data-element-id={element.id}
                      tabIndex={tool === "select" ? 0 : undefined}
                      aria-label={tool === "select" ? `${t.draw[element.kind]} ${index + 1}` : undefined}
                      onFocus={tool === "select" ? (event) => setSelection(selectionOf(event.currentTarget)) : undefined}
                      transform={selection?.id === element.id ? translation : undefined}
                      display={typing?.existing?.id === element.id ? "none" : undefined}
                      style={tool === "select" ? { cursor: offset ? "grabbing" : "grab" } : undefined}
                    >
                      <CanvasShape element={resized?.id === element.id ? resized : element} />
                      {tool === "select" && (
                        <g pointerEvents={element.kind === "rect" || element.kind === "ellipse" || element.kind === "text" ? "all" : "stroke"}>
                          <CanvasShape element={element} hitArea />
                        </g>
                      )}
                      {tool === "eraser" && (
                        // 눈에 보이지 않는 굵은 획으로 경로 접촉을 판정한다.
                        <g
                          data-eraser-hit={element.id}
                          style={{ pointerEvents: "none" }}
                        >
                          <CanvasShape element={element} hitArea />
                        </g>
                      )}
                    </g>
                  ))}
                  {box && !typing && (
                    <g transform={translation} stroke="#2563eb" fill="none">
                      <rect pointerEvents="none" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"
                        x={box.x - 4} y={box.y - 4} width={box.width + 8} height={box.height + 8}
                      />
                      {shape && shapeHandles(shape).map((handle, index) => {
                        const x = shape[handle.x];
                        const y = shape[handle.y];
                        const diagonal = (x === box.x) === (y === box.y);
                        return (
                          <g key={index} data-resize-handle={index} tabIndex={0}
                            aria-label={`${t.draw.resize} ${index + 1}`}
                            transform={`translate(${x} ${y}) scale(${1 / scale})`}
                            style={{ cursor: diagonal ? "nwse-resize" : "nesw-resize" }}
                          >
                            <circle r={12} fill="transparent" stroke="none" />
                            <circle r={4.5} fill="white" strokeWidth={1.5} />
                          </g>
                        );
                      })}
                    </g>
                  )}
                  {draft && <CanvasShape element={draft.element} />}
                </svg>

                {typing && (
                  <input
                    autoFocus
                    defaultValue={typing.existing?.text}
                    aria-label={t.draw.textBoxLabel}
                    placeholder={t.draw.textBoxPlaceholder}
                    style={{
                      left: typing.x * scale,
                      top: Math.max(0, typing.y - (typing.existing?.size ?? TEXT_SIZE)) * scale,
                      transform: `scale(${scale})`,
                      transformOrigin: "top left",
                      color: typing.existing?.color ?? color,
                      fontSize: typing.existing?.size ?? TEXT_SIZE,
                    }}
                    className="absolute min-w-40 rounded-sm border border-ring bg-card px-1 py-0.5 outline-none"
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                      if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                        svgRef.current?.focus({ preventScroll: true });
                      }
                      if (event.key === "Escape") {
                        event.preventDefault();
                        setTyping(null);
                        requestAnimationFrame(() => svgRef.current?.focus({ preventScroll: true }));
                      }
                    }}
                    onBlur={(event) => finishText(event.currentTarget.value)}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <NoteBacklinks note={note} />
        <DrawBar
          tool={tool}
          onToolChange={(next) => { stopMoving(); setSelection(null); setTool(next); }}
          width={selected && "width" in selected ? selected.width : width}
          onWidthChange={changeWidth}
          color={selected?.color ?? color}
          onColorChange={changeColor}
          onEditText={selected?.kind === "text" ? editText : undefined}
        >
          <CopySketchButton elements={elements} title={autosave.title} disabled={busy} />
        </DrawBar>
      </NoteFrame>
    </div>
  );
}
