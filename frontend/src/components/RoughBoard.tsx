"use client";

import React, { useEffect, useRef } from "react";
import rough from "roughjs";
import type { DrawEvent, MarkerColor } from "@/data/demoLesson";

const COLOR_MAP: Record<MarkerColor, { stroke: string; fill: string }> = {
  black: { stroke: "#18181b", fill: "#f4f4f5" },
  blue: { stroke: "#2563eb", fill: "#dbeafe" },
  green: { stroke: "#16a34a", fill: "#dcfce7" },
  red: { stroke: "#dc2626", fill: "#fee2e2" },
};

interface RoughBoardProps {
  events: DrawEvent[];
  currentTimeMs: number;
  title: string;
  subtitle?: string;
  onSelectElement?: (label: string) => void;
}

export function RoughBoard({
  events,
  currentTimeMs,
  title,
  subtitle,
  onSelectElement,
}: RoughBoardProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleEvents = events.filter((ev) => ev.timeMs <= currentTimeMs);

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

      if (ev.type === "box") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.style.cursor = onSelectElement ? "pointer" : "default";
        if (onSelectElement) {
          g.addEventListener("click", () => onSelectElement(ev.label));
        }

        const rect = rc.rectangle(ev.x, ev.y, ev.w, ev.h, {
          stroke: palette.stroke,
          strokeWidth: 2.2,
          roughness: 1.4,
          seed,
          fill: ev.fill ? palette.fill : undefined,
          fillStyle: ev.fill ? "hachure" : undefined,
          hachureAngle: -41,
          hachureGap: 6,
        });
        g.appendChild(rect);

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(ev.x + ev.w / 2));
        text.setAttribute("y", String(ev.y + ev.h / 2 + 6));
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", palette.stroke);
        text.setAttribute("font-size", "21");
        text.setAttribute("font-weight", "700");
        text.style.fontFamily = '"Segoe Print", "Bradley Hand", cursive';
        text.textContent = ev.label;
        g.appendChild(text);

        svg.appendChild(g);
      } else if (ev.type === "cloud") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.style.cursor = onSelectElement ? "pointer" : "default";
        if (onSelectElement) {
          g.addEventListener("click", () => onSelectElement(ev.label));
        }

        const ellipse = rc.ellipse(ev.cx, ev.cy, ev.rx * 2, ev.ry * 2, {
          stroke: palette.stroke,
          strokeWidth: 2.4,
          roughness: 2.0,
          seed,
          fill: "#f8fafc",
          fillStyle: "solid",
        });
        g.appendChild(ellipse);

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(ev.cx));
        text.setAttribute("y", String(ev.cy + 7));
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", palette.stroke);
        text.setAttribute("font-size", "23");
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
          strokeWidth: 2.1,
          roughness: 1.2,
          seed,
        });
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
          text.setAttribute("font-size", "18");
          text.setAttribute("font-weight", "600");
          text.style.fontFamily = '"Segoe Print", "Bradley Hand", cursive';
          text.textContent = lineStr;
          svg.appendChild(text);
        });
      }
    });
  }, [visibleEvents, onSelectElement]);

  return (
    <div className="relative h-full w-full rounded-2xl border border-zinc-300 bg-[#fdfcf8] shadow-xl overflow-hidden flex flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white/80 px-4 py-2.5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {title}
          </span>
          {subtitle && (
            <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-900" title="Core" />
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" title="Flow" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-600" title="Examples & Pros" />
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" title="Warnings & Cons" />
        </div>
      </div>

      <div className="relative flex-1 bg-[radial-gradient(#e4e4e7_1px,transparent_1px)] [background-size:20px_20px]">
        <svg
          ref={svgRef}
          viewBox="0 0 760 400"
          className="h-full w-full select-none"
          preserveAspectRatio="xMidYMid meet"
        />
      </div>
    </div>
  );
}
