"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import rough from "roughjs";
import {
  BarChart3,
  CircleDashed,
  Download,
  Eraser,
  GitBranch,
  Hand,
  MousePointer2,
  PenTool,
  Redo2,
  RotateCcw,
  StickyNote,
  Table2,
  Trash2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { DrawEvent, MarkerColor } from "@/data/demoLesson";

const COLOR_MAP: Record<MarkerColor, { stroke: string; fill: string }> = {
  black: { stroke: "#18181b", fill: "#f4f4f5" },
  blue: { stroke: "#2563eb", fill: "#dbeafe" },
  green: { stroke: "#16a34a", fill: "#dcfce7" },
  red: { stroke: "#dc2626", fill: "#fee2e2" },
};

const HAND_FONT =
  'var(--font-handwritten), "Segoe Print", "Bradley Hand", cursive';

const ERASER_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='22' height='22' viewBox='0 0 24 24' fill='%23fda4af' stroke='%2318181b' stroke-width='2'%3E%3Cpath d='m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21'/%3E%3Cpath d='M22 21H7'/%3E%3Cpath d='m5 11 9 9'/%3E%3C/svg%3E\") 4 18, crosshair";

type BoardTool = "select" | "pan" | "encircle" | "pen" | "sticky" | "eraser";

interface RoughBoardProps {
  events: DrawEvent[];
  currentTimeMs: number;
  title: string;
  subtitle?: string;
  isPlaying?: boolean;
  isWiping?: boolean;
  isFullscreen?: boolean;
  onPausePlayback?: () => void;
  onBoardClickWhilePlaying?: () => void;
  onSelectElement?: (label: string) => void;
  onEncircleAsk?: (encircledLabels: string[]) => void;
  onAddEvent?: (event: DrawEvent) => void;
  onMoveEvent?: (id: string, dx: number, dy: number) => void;
  onEditEvent?: (event: DrawEvent) => void;
  onDeleteEvent?: (id: string) => void;
  onScrubEraseStart?: () => void;
  onScrubErase?: (x: number, y: number) => void;
  isUserEvent?: (id: string) => boolean;
  onOpenStickyModal?: (x: number, y: number) => void;
  onOpenTableModal?: () => void;
  onOpenChartModal?: () => void;
  onOpenMindmapModal?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onClearBoard?: () => void;
}

function getEventBounds(
  ev: DrawEvent
): { x: number; y: number; w: number; h: number; label: string } | null {
  if (ev.type === "box")
    return { x: ev.x, y: ev.y, w: ev.w, h: ev.h, label: ev.label };
  if (ev.type === "cloud")
    return {
      x: ev.cx - ev.rx,
      y: ev.cy - ev.ry,
      w: ev.rx * 2,
      h: ev.ry * 2,
      label: ev.label,
    };
  if (ev.type === "note" || ev.type === "sticky")
    return { x: ev.x, y: ev.y, w: 175, h: 68, label: ev.text.split("\n")[0] };
  if (ev.type === "chart")
    return { x: ev.x, y: ev.y, w: 230, h: 135, label: ev.title };
  if (ev.type === "table")
    return {
      x: ev.x,
      y: ev.y,
      w: Math.max(1, ev.headers.length) * 90,
      h: (ev.rows.length + 1) * 28,
      label: ev.headers.join(" / "),
    };
  return null;
}

export function RoughBoard({
  events,
  currentTimeMs,
  title,
  subtitle,
  isPlaying = false,
  isWiping = false,
  isFullscreen = false,
  onPausePlayback,
  onBoardClickWhilePlaying,
  onSelectElement,
  onEncircleAsk,
  onAddEvent,
  onMoveEvent,
  onEditEvent,
  onDeleteEvent,
  onScrubEraseStart,
  onScrubErase,
  isUserEvent,
  onOpenStickyModal,
  onOpenTableModal,
  onOpenChartModal,
  onOpenMindmapModal,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onClearBoard,
}: RoughBoardProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<BoardTool>("select");
  const [showTools, setShowTools] = useState(false);
  const [activeColor, setActiveColor] = useState<MarkerColor>("blue");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);

  const interactionRef = useRef<{
    mode: "none" | "draw" | "pan" | "drag";
    startClientX: number;
    startClientY: number;
    lastSvgX: number;
    lastSvgY: number;
    dragId?: string;
    moved: boolean;
  }>({
    mode: "none",
    startClientX: 0,
    startClientY: 0,
    lastSvgX: 0,
    lastSvgY: 0,
    moved: false,
  });

  const visibleEvents = useMemo(
    () => events.filter((ev) => ev.timeMs <= currentTimeMs),
    [events, currentTimeMs]
  );

  const activeEventId = useMemo(() => {
    const recent = visibleEvents.filter(
      (ev) => ev.timeMs > 0 && currentTimeMs - ev.timeMs <= 3500
    );
    return recent.length > 0 ? recent[recent.length - 1].id : null;
  }, [visibleEvents, currentTimeMs]);

  // Auto-scroll board vertically to follow the latest active timed event
  const latestTimedBottomY = useMemo(() => {
    const timed = visibleEvents.filter((ev) => ev.timeMs > 0);
    if (timed.length === 0) return 0;
    const latest = timed[timed.length - 1];
    if (latest.type === "box") return latest.y + latest.h;
    if (latest.type === "cloud") return latest.cy + latest.ry;
    if (latest.type === "note") return latest.y + 60;
    if (latest.type === "arrow") return latest.to[1];
    return 0;
  }, [visibleEvents]);

  const autoScrollY =
    latestTimedBottomY > 340 ? -(latestTimedBottomY - 300) : 0;

  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = e.ctrlKey ? -e.deltaY * 0.01 : -e.deltaY * 0.0018;
      setZoom((z) => Math.max(0.4, Math.min(2.5, +(z + step).toFixed(3))));
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, []);

  const toSvgCoords = (clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const transformed = pt.matrixTransform(ctm.inverse());
    return [Math.round(transformed.x), Math.round(transformed.y)];
  };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    const rc = rough.svg(svg);

    const attachElementHandlers = (
      el: SVGElement,
      ev: DrawEvent,
      clickLabel?: string
    ) => {
      el.style.cursor =
        tool === "eraser"
          ? "inherit"
          : tool === "select"
            ? onMoveEvent
              ? "grab"
              : "pointer"
            : "inherit";

      el.addEventListener("pointerdown", (e) => {
        if (tool === "select" && onMoveEvent && ev.type !== "arrow") {
          e.stopPropagation();
          e.preventDefault();
          const [sx, sy] = toSvgCoords(e.clientX, e.clientY);
          interactionRef.current = {
            mode: "drag",
            startClientX: e.clientX,
            startClientY: e.clientY,
            lastSvgX: sx,
            lastSvgY: sy,
            dragId: ev.id,
            moved: false,
          };
        }
      });

      el.addEventListener("click", (e) => {
        if (interactionRef.current.moved) return;
        if (isPlaying && onBoardClickWhilePlaying) {
          e.stopPropagation();
          onBoardClickWhilePlaying();
          return;
        }
        if (tool === "select" && onSelectElement && clickLabel) {
          e.stopPropagation();
          onSelectElement(clickLabel);
        }
      });

      el.addEventListener("dblclick", (e) => {
        if (tool === "eraser" && onDeleteEvent) {
          e.stopPropagation();
          if (!isUserEvent || isUserEvent(ev.id)) {
            onDeleteEvent(ev.id);
          }
          return;
        }
        if (tool === "select" && onEditEvent) {
          e.stopPropagation();
          onEditEvent(ev);
        }
      });
    };

    visibleEvents.forEach((ev, idx) => {
      const palette = "color" in ev ? COLOR_MAP[ev.color] : COLOR_MAP.black;
      const seed = idx + 11;
      const isActive = ev.id === activeEventId;
      const strokeWidth = isActive ? 3.2 : 2.2;

      if (ev.type === "box") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev, ev.label);

        const rect = rc.rectangle(ev.x, ev.y, ev.w, ev.h, {
          stroke: palette.stroke,
          strokeWidth,
          roughness: 1.35,
          seed,
          fill: ev.fill ? palette.fill : undefined,
          fillStyle: ev.fill ? "hachure" : undefined,
          hachureAngle: -41,
          hachureGap: 6,
        });
        if (isActive) {
          g.style.filter = "drop-shadow(0 0 8px rgba(37, 99, 235, 0.32))";
        }
        g.appendChild(rect);

        const text = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "text"
        );
        const boxFontSize = Math.max(
          13,
          Math.min(20, Math.floor((ev.w - 16) / Math.max(1, ev.label.length * 0.55)))
        );
        text.setAttribute("x", String(ev.x + ev.w / 2));
        text.setAttribute("y", String(ev.y + ev.h / 2 + boxFontSize * 0.32));
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", palette.stroke);
        text.setAttribute("font-size", String(boxFontSize));
        text.setAttribute("font-weight", "700");
        text.style.fontFamily = HAND_FONT;
        text.textContent = ev.label;
        g.appendChild(text);

        svg.appendChild(g);
      } else if (ev.type === "cloud") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev, ev.label);

        const ellipse = rc.ellipse(ev.cx, ev.cy, ev.rx * 2, ev.ry * 2, {
          stroke: palette.stroke,
          strokeWidth: isActive ? 3.2 : 2.4,
          roughness: 1.9,
          seed,
          fill: "#f8fafc",
          fillStyle: "solid",
        });
        if (isActive) {
          g.style.filter = "drop-shadow(0 0 8px rgba(37, 99, 235, 0.32))";
        }
        g.appendChild(ellipse);

        const text = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "text"
        );
        const cloudFontSize = Math.max(
          15,
          Math.min(23, Math.floor((ev.rx * 1.7) / Math.max(1, ev.label.length * 0.55)))
        );
        text.setAttribute("x", String(ev.cx));
        text.setAttribute("y", String(ev.cy + cloudFontSize * 0.32));
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", palette.stroke);
        text.setAttribute("font-size", String(cloudFontSize));
        text.setAttribute("font-weight", "700");
        text.style.fontFamily = HAND_FONT;
        text.textContent = ev.label;
        g.appendChild(text);

        svg.appendChild(g);
      } else if (ev.type === "arrow") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev);
        const [x1, y1] = ev.from;
        const [x2, y2] = ev.to;
        const line = rc.line(x1, y1, x2, y2, {
          stroke: palette.stroke,
          strokeWidth: 2.2,
          roughness: 1.15,
          seed,
        });
        g.appendChild(line);

        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = 11;
        const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
        const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
        const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
        const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);

        g.appendChild(
          rc.linearPath(
            [
              [ax1, ay1],
              [x2, y2],
              [ax2, ay2],
            ],
            {
              stroke: palette.stroke,
              strokeWidth: 2.1,
              roughness: 1.0,
              seed: seed + 1,
            }
          )
        );
        svg.appendChild(g);
      } else if (ev.type === "note") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev);
        const lines = ev.text.split("\n");
        lines.forEach((lineStr, lineIdx) => {
          const text = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
          );
          text.setAttribute("x", String(ev.x));
          text.setAttribute("y", String(ev.y + lineIdx * 22));
          text.setAttribute("fill", palette.stroke);
          text.setAttribute("font-size", "19");
          text.setAttribute("font-weight", "600");
          text.style.fontFamily = HAND_FONT;
          text.textContent = lineStr;
          g.appendChild(text);
        });
        svg.appendChild(g);
      } else if (ev.type === "sticky") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev);
        const box = rc.rectangle(ev.x, ev.y, 175, 68, {
          stroke: "#ca8a04",
          strokeWidth: 1.8,
          roughness: 1.1,
          seed,
          fill: "#fef08a",
          fillStyle: "solid",
        });
        g.style.filter = "drop-shadow(0 2px 4px rgba(0, 0, 0, 0.14))";
        g.appendChild(box);
        const lines = ev.text.split("\n").slice(0, 3);
        lines.forEach((ln, lIdx) => {
          const t = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
          );
          t.setAttribute("x", String(ev.x + 10));
          t.setAttribute("y", String(ev.y + 23 + lIdx * 18));
          t.setAttribute("fill", "#713f12");
          t.setAttribute("font-size", "16");
          t.setAttribute("font-weight", "700");
          t.style.fontFamily = HAND_FONT;
          t.textContent = ln.slice(0, 24);
          g.appendChild(t);
        });
        svg.appendChild(g);
      } else if (ev.type === "path" && ev.points.length > 1) {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev);
        g.appendChild(
          rc.linearPath(ev.points, {
            stroke: palette.stroke,
            strokeWidth: 2.4,
            roughness: 0.9,
            seed,
          })
        );
        svg.appendChild(g);
      } else if (ev.type === "table") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev);
        if (ev.title) {
          const heading = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
          );
          heading.setAttribute("x", String(ev.x));
          heading.setAttribute("y", String(ev.y - 7));
          heading.setAttribute("fill", "#18181b");
          heading.setAttribute("font-size", "13");
          heading.setAttribute("font-weight", "700");
          heading.textContent = ev.title;
          g.appendChild(heading);
        }
        const colW = 90;
        const rowH = 28;
        const totalW = Math.max(1, ev.headers.length) * colW;
        const totalH = (ev.rows.length + 1) * rowH;
        g.appendChild(
          rc.rectangle(ev.x, ev.y, totalW, totalH, {
            stroke: palette.stroke,
            strokeWidth: 1.8,
            roughness: 1.0,
            seed,
            fill: "#ffffff",
            fillStyle: "solid",
          })
        );
        ev.headers.forEach((h, cIdx) => {
          const t = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
          );
          t.setAttribute("x", String(ev.x + cIdx * colW + 8));
          t.setAttribute("y", String(ev.y + 19));
          t.setAttribute("fill", palette.stroke);
          t.setAttribute("font-size", "12");
          t.setAttribute("font-weight", "700");
          t.textContent = h.slice(0, 12);
          g.appendChild(t);
        });
        ev.rows.forEach((row, rIdx) => {
          const lineY = ev.y + (rIdx + 1) * rowH;
          g.appendChild(
            rc.line(ev.x, lineY, ev.x + totalW, lineY, {
              stroke: "#a1a1aa",
              strokeWidth: 1.2,
              seed: seed + rIdx,
            })
          );
          row.forEach((cell, cIdx) => {
            const t = document.createElementNS(
              "http://www.w3.org/2000/svg",
              "text"
            );
            t.setAttribute("x", String(ev.x + cIdx * colW + 8));
            t.setAttribute("y", String(lineY + 19));
            t.setAttribute("fill", "#27272a");
            t.setAttribute("font-size", "12");
            t.textContent = cell.slice(0, 12);
            g.appendChild(t);
          });
        });
        svg.appendChild(g);
      } else if (ev.type === "chart") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        attachElementHandlers(g, ev);
        const cType = ev.chartType ?? "bar";
        const maxVal = Math.max(1, ...ev.bars.map((b) => b.value));

        const titleTxt = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "text"
        );
        titleTxt.setAttribute("x", String(ev.x + 15));
        titleTxt.setAttribute("y", String(ev.y + 12));
        titleTxt.setAttribute("fill", "#18181b");
        titleTxt.setAttribute("font-size", "13");
        titleTxt.setAttribute("font-weight", "700");
        titleTxt.textContent = ev.title;
        g.appendChild(titleTxt);

        if (cType === "pie") {
          const total = Math.max(
            1,
            ev.bars.reduce((s, b) => s + Math.max(0, b.value), 0)
          );
          const cx = ev.x + 85;
          const cy = ev.y + 74;
          const r = 46;
          g.appendChild(
            rc.circle(cx, cy, r * 2, {
              stroke: palette.stroke,
              strokeWidth: 1.8,
              fill: "#f8fafc",
              fillStyle: "solid",
              seed,
            })
          );
          let angle = 0;
          const sliceColors = ["#2563eb", "#16a34a", "#eab308", "#dc2626"];
          ev.bars.slice(0, 4).forEach((bar, bIdx) => {
            const slice = (Math.max(0, bar.value) / total) * Math.PI * 2;
            const mid = angle + slice / 2;
            const ex = cx + r * Math.cos(angle);
            const ey = cy + r * Math.sin(angle);
            g.appendChild(
              rc.line(cx, cy, ex, ey, {
                stroke: sliceColors[bIdx % sliceColors.length],
                strokeWidth: 1.8,
                seed: seed + bIdx,
              })
            );
            const lbl = document.createElementNS(
              "http://www.w3.org/2000/svg",
              "text"
            );
            lbl.setAttribute("x", String(cx + (r + 18) * Math.cos(mid)));
            lbl.setAttribute("y", String(cy + (r + 18) * Math.sin(mid)));
            lbl.setAttribute("text-anchor", "middle");
            lbl.setAttribute("fill", sliceColors[bIdx % sliceColors.length]);
            lbl.setAttribute("font-size", "11");
            lbl.setAttribute("font-weight", "700");
            lbl.textContent = `${bar.label}: ${bar.value}%`;
            g.appendChild(lbl);
            angle += slice;
          });
        } else {
          const baseY = ev.y + 110;
          g.appendChild(
            rc.line(ev.x + 15, ev.y + 22, ev.x + 15, baseY, {
              stroke: "#3f3f46",
              strokeWidth: 1.8,
              seed,
            })
          );
          g.appendChild(
            rc.line(ev.x + 15, baseY, ev.x + 215, baseY, {
              stroke: "#3f3f46",
              strokeWidth: 1.8,
              seed: seed + 1,
            })
          );

          if (cType === "line") {
            const pts: [number, number][] = ev.bars
              .slice(0, 5)
              .map((bar, bIdx) => [
                ev.x + 32 + bIdx * 42,
                baseY - Math.round((bar.value / maxVal) * 76),
              ]);
            if (pts.length > 1) {
              g.appendChild(
                rc.linearPath(pts, {
                  stroke: palette.stroke,
                  strokeWidth: 2.2,
                  seed: seed + 3,
                })
              );
            }
            pts.forEach(([px, py], bIdx) => {
              g.appendChild(
                rc.circle(px, py, 8, {
                  stroke: palette.stroke,
                  fill: palette.fill,
                  fillStyle: "solid",
                  seed: seed + bIdx + 5,
                })
              );
            });
          } else if (cType === "hbar") {
            ev.bars.slice(0, 4).forEach((bar, bIdx) => {
              const barW = Math.max(14, Math.round((bar.value / maxVal) * 165));
              const by = ev.y + 28 + bIdx * 20;
              g.appendChild(
                rc.rectangle(ev.x + 20, by, barW, 14, {
                  stroke: palette.stroke,
                  strokeWidth: 1.5,
                  fill: palette.fill,
                  fillStyle: "hachure",
                  seed: seed + bIdx + 2,
                })
              );
              const lbl = document.createElementNS(
                "http://www.w3.org/2000/svg",
                "text"
              );
              lbl.setAttribute("x", String(ev.x + 24 + barW));
              lbl.setAttribute("y", String(by + 11));
              lbl.setAttribute("fill", "#27272a");
              lbl.setAttribute("font-size", "10");
              lbl.textContent = `${bar.label} (${bar.value})`;
              g.appendChild(lbl);
            });
          } else {
            ev.bars.slice(0, 4).forEach((bar, bIdx) => {
              const barH = Math.max(12, Math.round((bar.value / maxVal) * 75));
              const bx = ev.x + 28 + bIdx * 46;
              const by = baseY - barH;
              g.appendChild(
                rc.rectangle(bx, by, 30, barH, {
                  stroke: palette.stroke,
                  strokeWidth: 1.6,
                  fill: palette.fill,
                  fillStyle: "hachure",
                  seed: seed + bIdx + 2,
                })
              );
              const lbl = document.createElementNS(
                "http://www.w3.org/2000/svg",
                "text"
              );
              lbl.setAttribute("x", String(bx + 15));
              lbl.setAttribute("y", String(baseY + 14));
              lbl.setAttribute("text-anchor", "middle");
              lbl.setAttribute("fill", "#27272a");
              lbl.setAttribute("font-size", "11");
              lbl.textContent = bar.label.slice(0, 6);
              g.appendChild(lbl);
            });
          }
        }
        svg.appendChild(g);
      }
    });

    if (draftPoints.length > 1 && tool !== "eraser") {
      const preview = rc.linearPath(draftPoints, {
        stroke: tool === "encircle" ? "#ef4444" : COLOR_MAP[activeColor].stroke,
        strokeWidth: 2.2,
        roughness: 0.7,
        seed: 99,
      });
      if (tool === "encircle") {
        preview.style.strokeDasharray = "6 4";
      }
      svg.appendChild(preview);
    }

    // Prevent browser text selection / drag ghosting on SVG text nodes
    svg.querySelectorAll("text").forEach((t) => {
      t.style.userSelect = "none";
      t.style.pointerEvents = "none";
    });
  }, [
    visibleEvents,
    activeEventId,
    onSelectElement,
    onMoveEvent,
    onEditEvent,
    onDeleteEvent,
    isUserEvent,
    onBoardClickWhilePlaying,
    isPlaying,
    tool,
    draftPoints,
    activeColor,
  ]);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    const [sx, sy] = toSvgCoords(e.clientX, e.clientY);

    if (tool === "sticky" && onOpenStickyModal) {
      onPausePlayback?.();
      onOpenStickyModal(sx, sy);
      setTool("select");
      return;
    }

    if (tool === "eraser") {
      onPausePlayback?.();
      interactionRef.current = {
        mode: "draw",
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastSvgX: sx,
        lastSvgY: sy,
        moved: false,
      };
      onScrubEraseStart?.();
      onScrubErase?.(sx, sy);
      return;
    }

    if (tool === "pan" || tool === "select" || e.button === 1) {
      interactionRef.current = {
        mode: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastSvgX: sx,
        lastSvgY: sy,
        moved: false,
      };
      return;
    }

    if (tool === "pen" || tool === "encircle") {
      onPausePlayback?.();
      interactionRef.current = {
        mode: "draw",
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastSvgX: sx,
        lastSvgY: sy,
        moved: false,
      };
      setDraftPoints([[sx, sy]]);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const st = interactionRef.current;
    if (st.mode === "none") return;

    if (st.mode === "pan") {
      const dx = (e.clientX - st.startClientX) / zoom;
      const dy = (e.clientY - st.startClientY) / zoom;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        st.moved = true;
      }
      st.startClientX = e.clientX;
      st.startClientY = e.clientY;
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      return;
    }

    const [sx, sy] = toSvgCoords(e.clientX, e.clientY);
    if (st.mode === "drag" && st.dragId && onMoveEvent) {
      const dx = sx - st.lastSvgX;
      const dy = sy - st.lastSvgY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        st.moved = true;
        st.lastSvgX = sx;
        st.lastSvgY = sy;
        onMoveEvent(st.dragId, dx, dy);
      }
      return;
    }

    if (st.mode === "draw") {
      if (tool === "eraser") {
        onScrubErase?.(sx, sy);
      } else {
        setDraftPoints((prev) => [...prev, [sx, sy]]);
      }
    }
  };

  const handleSvgPointerUp = () => {
    const st = interactionRef.current;
    if (st.mode === "pan" && !st.moved && isPlaying && onBoardClickWhilePlaying) {
      onBoardClickWhilePlaying();
    }

    if (st.mode === "draw") {
      if (tool === "pen" && draftPoints.length > 1 && onAddEvent) {
        onAddEvent({
          id: `pen-${Date.now()}`,
          timeMs: 0,
          type: "path",
          points: draftPoints,
          color: activeColor,
        });
      } else if (tool === "encircle" && draftPoints.length > 3 && onEncircleAsk) {
        const xs = draftPoints.map((p) => p[0]);
        const ys = draftPoints.map((p) => p[1]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);

        const hits: string[] = [];
        for (const ev of visibleEvents) {
          const b = getEventBounds(ev);
          if (!b) continue;
          const overlaps = !(
            b.x + b.w < minX ||
            b.x > maxX ||
            b.y + b.h < minY ||
            b.y > maxY
          );
          if (overlaps) {
            hits.push(b.label);
          }
        }
        onEncircleAsk(hits);
        setTool("select");
      }
      setDraftPoints([]);
    }

    setTimeout(() => {
      interactionRef.current.mode = "none";
      interactionRef.current.moved = false;
    }, 0);
  };

  const handleDownloadBoard = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("x", String(-pan.x));
    bg.setAttribute("y", String(-pan.y));
    bg.setAttribute("width", String(760 / zoom));
    bg.setAttribute("height", String(400 / zoom));
    bg.setAttribute("fill", "#fdfcf8");
    clone.insertBefore(bg, clone.firstChild);

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(clone);
    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9-_]+/gi, "_")}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const vbW = 760 / zoom;
  const vbH = 400 / zoom;
  const vbX = -pan.x;
  const vbY = -(pan.y + autoScrollY);

  return (
    <div className="relative h-full w-full rounded-2xl border border-zinc-300/90 bg-[#fdfcf8] shadow-2xl overflow-hidden flex flex-col">
      {/* Paper Header (hidden in fullscreen mode) */}
      {!isFullscreen && (
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 bg-white/85 backdrop-blur-sm px-4 py-2">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              {title}
            </span>
            {subtitle && (
              <p className="text-xs text-zinc-600 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] text-zinc-600">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
                className="p-0.5 hover:text-zinc-900"
                title="Zoom out"
              >
                <ZoomOut className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-1 font-mono text-[10px] hover:text-zinc-900"
                title="Reset zoom & pan"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
                className="p-0.5 hover:text-zinc-900"
                title="Zoom in"
              >
                <ZoomIn className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadBoard}
              className="rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 p-1 text-zinc-700 transition"
              title="Download Whiteboard Image (.svg)"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Unlimited Pan/Zoom Dot-Grid Canvas */}
      <div
        ref={canvasContainerRef}
        className="relative flex-1 min-h-0 overflow-hidden bg-[radial-gradient(#e4e4e7_1px,transparent_1px)] [background-size:20px_20px]"
      >
        <svg
          ref={svgRef}
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerLeave={handleSvgPointerUp}
          style={{
            userSelect: "none",
            WebkitUserSelect: "none",
            cursor: tool === "eraser" ? ERASER_CURSOR : undefined,
          }}
          className={`h-full w-full select-none transition-opacity duration-1000 ${
            isWiping ? "opacity-0" : "opacity-100"
          } ${
            tool === "pan" || tool === "select"
              ? "cursor-grab active:cursor-grabbing"
              : tool === "pen" || tool === "encircle" || tool === "sticky"
                ? "cursor-crosshair"
                : ""
          }`}
          preserveAspectRatio="xMidYMid meet"
        />

        {/* Full-Board Scribbling Whiteboard Duster Animation Overlay */}
        <AnimatePresence>
          {isWiping && (
            <motion.div
              initial={{ left: "0%", top: "4%", rotate: -14 }}
              animate={{
                left: ["2%", "88%", "4%", "88%", "6%", "88%"],
                top: ["4%", "18%", "38%", "56%", "74%", "84%"],
                rotate: [-14, 12, -10, 14, -12, 10],
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.45, ease: "easeInOut" }}
              className="pointer-events-none absolute z-30"
            >
              <svg
                width="96"
                height="58"
                viewBox="0 0 96 58"
                className="drop-shadow-xl"
              >
                <rect
                  x="6"
                  y="4"
                  width="84"
                  height="26"
                  rx="6"
                  fill="#92400e"
                  stroke="#451a03"
                  strokeWidth="2.5"
                />
                <rect
                  x="4"
                  y="28"
                  width="88"
                  height="22"
                  rx="4"
                  fill="#3f3f46"
                  stroke="#18181b"
                  strokeWidth="2"
                />
                <line
                  x1="14"
                  y1="14"
                  x2="82"
                  y2="14"
                  stroke="#b45309"
                  strokeWidth="2"
                />
              </svg>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Collapsible Floating Top-Center Tool Dock (keeps bottom clear for YouTube timeline) */}
        {onAddEvent && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 max-w-[96%]">
            {!showTools ? (
              <button
                type="button"
                onClick={() => {
                  onPausePlayback?.();
                  setShowTools(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300/90 bg-white/95 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-zinc-800 shadow-lg hover:bg-zinc-50 transition"
                title="Open Whiteboard Tools"
              >
                <Wrench className="h-3.5 w-3.5 text-blue-600" />
                Tools
              </button>
            ) : (
              <div className="flex items-center gap-1 rounded-2xl border border-zinc-300/90 bg-white/95 backdrop-blur-md px-2.5 py-1.5 shadow-lg overflow-x-auto">
                <button
                  type="button"
                  onClick={() => {
                    setShowTools(false);
                    setTool("select");
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition"
                  title="Close Tools Panel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <span className="mx-0.5 h-4 w-px bg-zinc-200" />
            <button
              type="button"
              onClick={() => {
                onPausePlayback?.();
                setTool("select");
              }}
              className={`rounded-lg p-1.5 transition ${
                tool === "select"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
              title="Pointer (Click, Drag to Move, Double-Click to Edit)"
            >
              <MousePointer2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onPausePlayback?.();
                setTool("pan");
              }}
              className={`rounded-lg p-1.5 transition ${
                tool === "pan"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
              title="Pan Unlimited Canvas (Move Up/Down/Left/Right)"
            >
              <Hand className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onPausePlayback?.();
                setTool("encircle");
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                tool === "encircle"
                  ? "bg-red-600 text-white shadow-sm"
                  : "text-zinc-700 hover:bg-zinc-100"
              }`}
              title="Circle any part of the board to ask a doubt"
            >
              <CircleDashed className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Encircle</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onPausePlayback?.();
                setTool("pen");
              }}
              className={`rounded-lg p-1.5 transition ${
                tool === "pen"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
              title="Freehand Pen"
            >
              <PenTool className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onPausePlayback?.();
                setTool("eraser");
              }}
              className={`rounded-lg p-1.5 transition ${
                tool === "eraser"
                  ? "bg-rose-600 text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
              title="Eraser (Click any item to erase)"
            >
              <Eraser className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onPausePlayback?.();
                setTool("sticky");
              }}
              className={`rounded-lg p-1.5 transition ${
                tool === "sticky"
                  ? "bg-amber-500 text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
              title="Click board to place Sticky Note"
            >
              <StickyNote className="h-3.5 w-3.5" />
            </button>

            <span className="mx-1 h-4 w-px bg-zinc-200" />

            {onOpenTableModal && (
              <button
                type="button"
                onClick={() => {
                  onPausePlayback?.();
                  onOpenTableModal();
                }}
                className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 transition"
                title="Insert / Edit Table (Dynamic Rows & Columns)"
              >
                <Table2 className="h-3.5 w-3.5" />
              </button>
            )}
            {onOpenChartModal && (
              <button
                type="button"
                onClick={() => {
                  onPausePlayback?.();
                  onOpenChartModal();
                }}
                className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 transition"
                title="Insert / Edit Graph or Chart"
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
            )}
            {onOpenMindmapModal && (
              <button
                type="button"
                onClick={() => {
                  onPausePlayback?.();
                  onOpenMindmapModal();
                }}
                className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 transition"
                title="Interactive Mindmap Builder"
              >
                <GitBranch className="h-3.5 w-3.5" />
              </button>
            )}

            <span className="mx-1 h-4 w-px bg-zinc-200" />

            {(["black", "blue", "green", "red"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setActiveColor(c)}
                className={`h-3.5 w-3.5 rounded-full border transition shrink-0 ${
                  activeColor === c
                    ? "ring-2 ring-offset-1 ring-zinc-600 scale-110"
                    : "opacity-80 hover:opacity-100"
                } ${
                  c === "black"
                    ? "bg-zinc-900"
                    : c === "blue"
                      ? "bg-blue-600"
                      : c === "green"
                        ? "bg-green-600"
                        : "bg-red-600"
                }`}
                title={`Marker: ${c}`}
              />
            ))}

            <span className="mx-1 h-4 w-px bg-zinc-200" />

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 transition"
              title="Undo"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 transition"
              title="Redo"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            {onClearBoard && (
              <button
                type="button"
                onClick={onClearBoard}
                className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 transition"
                title="Clear Board with Duster"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
