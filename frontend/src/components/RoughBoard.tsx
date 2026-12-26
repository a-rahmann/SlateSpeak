"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import rough from "roughjs";
import {
  BarChart3,
  CircleDashed,
  GitBranch,
  MousePointer2,
  PenTool,
  Sigma,
  StickyNote,
  Table2,
} from "lucide-react";
import type { DrawEvent, MarkerColor } from "@/data/demoLesson";

const COLOR_MAP: Record<MarkerColor, { stroke: string; fill: string }> = {
  black: { stroke: "#18181b", fill: "#f4f4f5" },
  blue: { stroke: "#2563eb", fill: "#dbeafe" },
  green: { stroke: "#16a34a", fill: "#dcfce7" },
  red: { stroke: "#dc2626", fill: "#fee2e2" },
};

type BoardTool = "select" | "encircle" | "pen" | "sticky";

interface RoughBoardProps {
  events: DrawEvent[];
  currentTimeMs: number;
  title: string;
  subtitle?: string;
  isPlaying?: boolean;
  onSelectElement?: (label: string) => void;
  onEncircleAsk?: (encircledLabels: string[]) => void;
  onAddEvent?: (event: DrawEvent) => void;
  onAddStickyPrompt?: (x: number, y: number) => void;
}

function getEventBounds(ev: DrawEvent): { x: number; y: number; w: number; h: number; label: string } | null {
  if (ev.type === "box") return { x: ev.x, y: ev.y, w: ev.w, h: ev.h, label: ev.label };
  if (ev.type === "cloud")
    return { x: ev.cx - ev.rx, y: ev.cy - ev.ry, w: ev.rx * 2, h: ev.ry * 2, label: ev.label };
  if (ev.type === "note" || ev.type === "sticky")
    return { x: ev.x, y: ev.y, w: 160, h: 60, label: ev.text.split("\n")[0] };
  if (ev.type === "formula")
    return { x: ev.x, y: ev.y, w: 220, h: 64, label: ev.expression };
  if (ev.type === "chart")
    return { x: ev.x, y: ev.y, w: 220, h: 130, label: ev.title };
  if (ev.type === "table")
    return { x: ev.x, y: ev.y, w: 260, h: 110, label: ev.headers.join(" / ") };
  return null;
}

export function RoughBoard({
  events,
  currentTimeMs,
  title,
  subtitle,
  isPlaying = false,
  onSelectElement,
  onEncircleAsk,
  onAddEvent,
  onAddStickyPrompt,
}: RoughBoardProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tool, setTool] = useState<BoardTool>("select");
  const [activeColor, setActiveColor] = useState<MarkerColor>("blue");
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);
  const isDrawingRef = useRef(false);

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

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    const rc = rough.svg(svg);

    visibleEvents.forEach((ev, idx) => {
      const palette = COLOR_MAP[ev.color];
      const seed = idx + 11;
      const isActive = ev.id === activeEventId;
      const strokeWidth = isActive ? 3.2 : 2.2;

      if (ev.type === "box") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.style.cursor = onSelectElement && tool === "select" ? "pointer" : "inherit";
        if (onSelectElement && tool === "select") {
          g.addEventListener("click", () => onSelectElement(ev.label));
        }

        const rect = rc.rectangle(ev.x, ev.y, ev.w, ev.h, {
          stroke: palette.stroke,
          strokeWidth,
          roughness: 1.4,
          seed,
          fill: ev.fill ? palette.fill : undefined,
          fillStyle: ev.fill ? "hachure" : undefined,
          hachureAngle: -41,
          hachureGap: 6,
        });
        if (isActive) {
          g.style.filter = "drop-shadow(0 0 6px rgba(37, 99, 235, 0.35))";
        }
        g.appendChild(rect);

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(ev.x + ev.w / 2));
        text.setAttribute("y", String(ev.y + ev.h / 2 + 6));
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", palette.stroke);
        text.setAttribute("font-size", "19");
        text.setAttribute("font-weight", "700");
        text.style.fontFamily = '"Segoe Print", "Bradley Hand", cursive';
        text.textContent = ev.label;
        g.appendChild(text);

        svg.appendChild(g);
      } else if (ev.type === "cloud") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.style.cursor = onSelectElement && tool === "select" ? "pointer" : "inherit";
        if (onSelectElement && tool === "select") {
          g.addEventListener("click", () => onSelectElement(ev.label));
        }

        const ellipse = rc.ellipse(ev.cx, ev.cy, ev.rx * 2, ev.ry * 2, {
          stroke: palette.stroke,
          strokeWidth: isActive ? 3.2 : 2.4,
          roughness: 2.0,
          seed,
          fill: "#f8fafc",
          fillStyle: "solid",
        });
        if (isActive) {
          g.style.filter = "drop-shadow(0 0 6px rgba(37, 99, 235, 0.35))";
        }
        g.appendChild(ellipse);

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(ev.cx));
        text.setAttribute("y", String(ev.cy + 7));
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", palette.stroke);
        text.setAttribute("font-size", "22");
        text.setAttribute("font-weight", "700");
        text.style.fontFamily = '"Segoe Print", "Bradley Hand", cursive';
        text.textContent = ev.label;
        g.appendChild(text);

        svg.appendChild(g);
      } else if (ev.type === "arrow") {
        const [x1, y1] = ev.from;
        const [x2, y2] = ev.to;
        const line = rc.line(x1, y1, x2, y2, {
          stroke: palette.stroke,
          strokeWidth: isPlaying ? 2.5 : 2.1,
          roughness: 1.2,
          seed,
        });
        if (isPlaying) {
          line.style.strokeDasharray = "8 5";
          line.classList.add("animate-pulse");
        }
        svg.appendChild(line);

        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = 11;
        const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
        const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
        const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
        const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);

        const head = rc.linearPath(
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
        );
        svg.appendChild(head);
      } else if (ev.type === "note") {
        const lines = ev.text.split("\n");
        lines.forEach((lineStr, lineIdx) => {
          const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
          text.setAttribute("x", String(ev.x));
          text.setAttribute("y", String(ev.y + lineIdx * 22));
          text.setAttribute("fill", palette.stroke);
          text.setAttribute("font-size", "17");
          text.setAttribute("font-weight", "600");
          text.style.fontFamily = '"Segoe Print", "Bradley Hand", cursive';
          text.textContent = lineStr;
          svg.appendChild(text);
        });
      } else if (ev.type === "sticky") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        const box = rc.rectangle(ev.x, ev.y, 175, 68, {
          stroke: "#ca8a04",
          strokeWidth: 1.8,
          roughness: 1.1,
          seed,
          fill: "#fef08a",
          fillStyle: "solid",
        });
        g.appendChild(box);
        const lines = ev.text.split("\n").slice(0, 3);
        lines.forEach((ln, lIdx) => {
          const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
          t.setAttribute("x", String(ev.x + 10));
          t.setAttribute("y", String(ev.y + 22 + lIdx * 18));
          t.setAttribute("fill", "#713f12");
          t.setAttribute("font-size", "13");
          t.setAttribute("font-weight", "700");
          t.style.fontFamily = '"Segoe Print", "Bradley Hand", cursive';
          t.textContent = ln.slice(0, 24);
          g.appendChild(t);
        });
        svg.appendChild(g);
      } else if (ev.type === "path" && ev.points.length > 1) {
        const stroke = rc.linearPath(ev.points, {
          stroke: palette.stroke,
          strokeWidth: 2.4,
          roughness: 0.9,
          seed,
        });
        svg.appendChild(stroke);
      } else if (ev.type === "formula") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        const box = rc.rectangle(ev.x, ev.y, 230, 62, {
          stroke: "#7c3aed",
          strokeWidth: 2.0,
          roughness: 1.2,
          seed,
          fill: "#f3e8ff",
          fillStyle: "solid",
        });
        g.appendChild(box);
        const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
        t.setAttribute("x", String(ev.x + 115));
        t.setAttribute("y", String(ev.y + 36));
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("fill", "#4c1d95");
        t.setAttribute("font-size", "18");
        t.setAttribute("font-weight", "700");
        t.textContent = ev.expression;
        g.appendChild(t);
        svg.appendChild(g);
      } else if (ev.type === "table") {
        const colW = 90;
        const rowH = 28;
        const totalW = Math.max(1, ev.headers.length) * colW;
        const totalH = (ev.rows.length + 1) * rowH;
        const frame = rc.rectangle(ev.x, ev.y, totalW, totalH, {
          stroke: palette.stroke,
          strokeWidth: 1.8,
          roughness: 1.0,
          seed,
          fill: "#ffffff",
          fillStyle: "solid",
        });
        svg.appendChild(frame);
        ev.headers.forEach((h, cIdx) => {
          const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
          t.setAttribute("x", String(ev.x + cIdx * colW + 8));
          t.setAttribute("y", String(ev.y + 19));
          t.setAttribute("fill", palette.stroke);
          t.setAttribute("font-size", "12");
          t.setAttribute("font-weight", "700");
          t.textContent = h.slice(0, 12);
          svg.appendChild(t);
        });
        ev.rows.forEach((row, rIdx) => {
          const lineY = ev.y + (rIdx + 1) * rowH;
          svg.appendChild(
            rc.line(ev.x, lineY, ev.x + totalW, lineY, {
              stroke: "#a1a1aa",
              strokeWidth: 1.2,
              seed: seed + rIdx,
            })
          );
          row.forEach((cell, cIdx) => {
            const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
            t.setAttribute("x", String(ev.x + cIdx * colW + 8));
            t.setAttribute("y", String(lineY + 19));
            t.setAttribute("fill", "#27272a");
            t.setAttribute("font-size", "12");
            t.textContent = cell.slice(0, 12);
            svg.appendChild(t);
          });
        });
      } else if (ev.type === "chart") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        const maxVal = Math.max(1, ...ev.bars.map((b) => b.value));
        const baseY = ev.y + 105;
        g.appendChild(
          rc.line(ev.x + 15, ev.y + 20, ev.x + 15, baseY, {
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
          const lbl = document.createElementNS("http://www.w3.org/2000/svg", "text");
          lbl.setAttribute("x", String(bx + 15));
          lbl.setAttribute("y", String(baseY + 14));
          lbl.setAttribute("text-anchor", "middle");
          lbl.setAttribute("fill", "#27272a");
          lbl.setAttribute("font-size", "11");
          lbl.textContent = bar.label.slice(0, 6);
          g.appendChild(lbl);
        });
        svg.appendChild(g);
      }
    });

    // Render live lasso or pen stroke in progress
    if (draftPoints.length > 1) {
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
  }, [visibleEvents, activeEventId, onSelectElement, isPlaying, tool, draftPoints, activeColor]);

  const toSvgCoords = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 760);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 400);
    return [x, y];
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === "sticky" && onAddStickyPrompt) {
      const [x, y] = toSvgCoords(e);
      onAddStickyPrompt(Math.min(570, Math.max(15, x)), Math.min(320, Math.max(15, y)));
      setTool("select");
      return;
    }
    if (tool === "pen" || tool === "encircle") {
      isDrawingRef.current = true;
      setDraftPoints([toSvgCoords(e)]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawingRef.current) return;
    setDraftPoints((prev) => [...prev, toSvgCoords(e)]);
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (tool === "pen" && draftPoints.length > 1 && onAddEvent) {
      onAddEvent({
        id: `pen-${Date.now()}`,
        timeMs: currentTimeMs,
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
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) {
          hits.push(b.label);
        }
      }
      onEncircleAsk(hits);
      setTool("select");
    }

    setDraftPoints([]);
  };

  const insertQuickWidget = (kind: "table" | "chart" | "formula" | "mindmap") => {
    if (!onAddEvent) return;
    const now = Date.now();
    if (kind === "table") {
      onAddEvent({
        id: `tbl-${now}`,
        timeMs: currentTimeMs,
        type: "table",
        x: 40,
        y: 250,
        headers: ["Metric", "Value", "Note"],
        rows: [
          ["Latency", "<100ms", "Fast"],
          ["Cost", "Low", "Cached"],
        ],
        color: "black",
      });
    } else if (kind === "chart") {
      onAddEvent({
        id: `cht-${now}`,
        timeMs: currentTimeMs,
        type: "chart",
        x: 500,
        y: 240,
        title: "Comparison",
        bars: [
          { label: "A", value: 40 },
          { label: "B", value: 85 },
          { label: "C", value: 60 },
        ],
        color: "blue",
      });
    } else if (kind === "formula") {
      onAddEvent({
        id: `frm-${now}`,
        timeMs: currentTimeMs,
        type: "formula",
        x: 250,
        y: 295,
        expression: "E = mc²  |  O(n log n)",
        color: "blue",
      });
    } else {
      onAddEvent({
        id: `mm-${now}`,
        timeMs: currentTimeMs,
        type: "box",
        x: 280,
        y: 165,
        w: 185,
        h: 56,
        label: "Mindmap Node",
        color: "green",
        fill: true,
      });
    }
  };

  return (
    <div className="relative h-full w-full rounded-2xl border border-zinc-300 bg-[#fdfcf8] shadow-xl overflow-hidden flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white/90 px-4 py-2">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {title}
          </span>
          {subtitle && (
            <p className="text-xs text-zinc-500 mt-0.5 line-clamp-1">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {onAddEvent && (
            <>
              <button
                type="button"
                onClick={() => setTool("select")}
                className={`rounded-md p-1.5 text-xs ${
                  tool === "select" ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
                }`}
                title="Pointer (Click box to ask)"
              >
                <MousePointer2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTool("encircle")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                  tool === "encircle" ? "bg-red-600 text-white" : "text-zinc-700 hover:bg-zinc-100"
                }`}
                title="Circle any part of the board to ask a doubt"
              >
                <CircleDashed className="h-3.5 w-3.5" />
                Encircle
              </button>
              <button
                type="button"
                onClick={() => setTool("pen")}
                className={`rounded-md p-1.5 text-xs ${
                  tool === "pen" ? "bg-blue-600 text-white" : "text-zinc-600 hover:bg-zinc-100"
                }`}
                title="Freehand Pen"
              >
                <PenTool className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTool("sticky")}
                className={`rounded-md p-1.5 text-xs ${
                  tool === "sticky" ? "bg-amber-500 text-white" : "text-zinc-600 hover:bg-zinc-100"
                }`}
                title="Place Sticky Note"
              >
                <StickyNote className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertQuickWidget("table")}
                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100"
                title="Insert Table"
              >
                <Table2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertQuickWidget("chart")}
                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100"
                title="Insert Bar Chart"
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertQuickWidget("formula")}
                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100"
                title="Insert Formula"
              >
                <Sigma className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => insertQuickWidget("mindmap")}
                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100"
                title="Insert Mindmap Node"
              >
                <GitBranch className="h-3.5 w-3.5" />
              </button>
              <span className="mx-1 h-4 w-px bg-zinc-200" />
            </>
          )}

          {(["black", "blue", "green", "red"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setActiveColor(c)}
              className={`h-3 w-3 rounded-full border ${
                activeColor === c ? "ring-2 ring-offset-1 ring-zinc-500" : ""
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
        </div>
      </div>

      <div className="relative flex-1 bg-[radial-gradient(#e4e4e7_1px,transparent_1px)] [background-size:20px_20px]">
        <svg
          ref={svgRef}
          viewBox="0 0 760 400"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`h-full w-full select-none ${
            tool === "pen" || tool === "encircle" || tool === "sticky"
              ? "cursor-crosshair"
              : ""
          }`}
          preserveAspectRatio="xMidYMid meet"
        />
      </div>
    </div>
  );
}
