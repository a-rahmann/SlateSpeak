"use client";

import React, { useState } from "react";
import {
  BarChart3,
  GitBranch,
  PieChart,
  Plus,
  Table2,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import type { MarkerColor } from "@/data/demoLesson";

interface ChartBuilderModalProps {
  initialTitle?: string;
  initialChartType?: "bar" | "hbar" | "line" | "pie";
  initialBars?: { label: string; value: number }[];
  onClose: () => void;
  onSave: (data: {
    title: string;
    chartType: "bar" | "hbar" | "line" | "pie";
    bars: { label: string; value: number }[];
    color: MarkerColor;
  }) => void;
}

export function ChartBuilderModal({
  initialTitle = "Metrics Chart",
  initialChartType = "bar",
  initialBars = [
    { label: "Q1", value: 45 },
    { label: "Q2", value: 80 },
    { label: "Q3", value: 65 },
  ],
  onClose,
  onSave,
}: ChartBuilderModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [chartType, setChartType] = useState<"bar" | "hbar" | "line" | "pie">(
    initialChartType
  );
  const [rows, setRows] = useState(initialBars);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-100 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-400" />
            Insert / Edit Chart
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Chart Title"
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
        />

        <div className="grid grid-cols-4 gap-1.5 text-[11px]">
          {(
            [
              { id: "bar", label: "Column", icon: BarChart3 },
              { id: "hbar", label: "H-Bar", icon: BarChart3 },
              { id: "line", label: "Line", icon: TrendingUp },
              { id: "pie", label: "Pie", icon: PieChart },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setChartType(id)}
              className={`flex flex-col items-center gap-1 rounded-xl border py-2 transition ${
                chartType === id
                  ? "border-blue-500 bg-blue-500/15 text-blue-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {rows.map((row, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                value={row.label}
                onChange={(e) => {
                  const next = [...rows];
                  next[idx] = { ...next[idx], label: e.target.value };
                  setRows(next);
                }}
                placeholder="Label"
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                value={row.value}
                onChange={(e) => {
                  const next = [...rows];
                  next[idx] = { ...next[idx], value: Number(e.target.value) || 0 };
                  setRows(next);
                }}
                placeholder="Value"
                className="w-24 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                disabled={rows.length <= 1}
                className="text-zinc-500 hover:text-red-400 disabled:opacity-30 p-1"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setRows([...rows, { label: `Item ${rows.length + 1}`, value: 25 }])
              }
              className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
            >
              <Plus className="h-3.5 w-3.5" /> Add Data Point
            </button>
            {chartType === "pie" && (
              <span className="text-[11px] font-mono text-amber-300">
                Sum: {rows.reduce((s, r) => s + Math.max(0, r.value), 0)} (auto-scales to 100%)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              let finalRows = rows;
              if (chartType === "pie") {
                const total = Math.max(
                  1,
                  rows.reduce((s, r) => s + Math.max(0, r.value), 0)
                );
                let running = 0;
                finalRows = rows.map((r, idx) => {
                  if (idx === rows.length - 1) {
                    return { ...r, value: Math.max(0, 100 - running) };
                  }
                  const pct = Math.round((Math.max(0, r.value) / total) * 100);
                  running += pct;
                  return { ...r, value: pct };
                });
              }
              onSave({ title, chartType, bars: finalRows, color: "blue" });
            }}
            className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-1.5 text-xs font-semibold text-white"
          >
            Save to Board
          </button>
        </div>
      </div>
    </div>
  );
}

interface TableBuilderModalProps {
  initialTitle?: string;
  initialHeaders?: string[];
  initialRows?: string[][];
  onClose: () => void;
  onSave: (title: string, headers: string[], rows: string[][]) => void;
}

export function TableBuilderModal({
  initialTitle = "Comparison Table",
  initialHeaders = ["Concept", "Pros", "Cons"],
  initialRows = [
    ["Option A", "Fast", "Costly"],
    ["Option B", "Free", "Limited"],
  ],
  onClose,
  onSave,
}: TableBuilderModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [headers, setHeaders] = useState(initialHeaders);
  const [rows, setRows] = useState(initialRows);

  const addCol = () => {
    setHeaders([...headers, `Col ${headers.length + 1}`]);
    setRows(rows.map((r) => [...r, "—"]));
  };

  const removeCol = () => {
    if (headers.length <= 1) return;
    setHeaders(headers.slice(0, -1));
    setRows(rows.map((r) => r.slice(0, -1)));
  };

  const addRow = () => {
    setRows([...rows, headers.map(() => "—")]);
  };

  const removeRow = () => {
    if (rows.length <= 1) return;
    setRows(rows.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-100 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Table2 className="h-4 w-4 text-emerald-400" />
            Insert / Edit Table ({rows.length} rows × {headers.length} cols)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Table Heading"
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-100 focus:outline-none focus:border-emerald-500"
        />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={addRow}
            className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1"
          >
            + Row
          </button>
          <button
            type="button"
            onClick={removeRow}
            className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1"
          >
            - Row
          </button>
          <button
            type="button"
            onClick={addCol}
            className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1"
          >
            + Column
          </button>
          <button
            type="button"
            onClick={removeCol}
            className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1"
          >
            - Column
          </button>
        </div>

        <div className="overflow-x-auto max-h-64 border border-zinc-800 rounded-xl p-2 bg-zinc-900/40 space-y-1.5">
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${headers.length}, minmax(95px, 1fr))` }}
          >
            {headers.map((h, cIdx) => (
              <input
                key={cIdx}
                value={h}
                onChange={(e) => {
                  const next = [...headers];
                  next[cIdx] = e.target.value;
                  setHeaders(next);
                }}
                className="rounded-lg border border-blue-500/40 bg-zinc-900 px-2 py-1.5 text-xs font-semibold text-blue-200"
              />
            ))}
          </div>
          {rows.map((row, rIdx) => (
            <div
              key={rIdx}
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${headers.length}, minmax(95px, 1fr))` }}
            >
              {row.map((cell, cIdx) => (
                <input
                  key={cIdx}
                  value={cell}
                  onChange={(e) => {
                    const next = rows.map((r) => [...r]);
                    next[rIdx][cIdx] = e.target.value;
                    setRows(next);
                  }}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200"
                />
              ))}
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(title.trim() || "Table", headers, rows)}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-white"
          >
            Save Table to Board
          </button>
        </div>
      </div>
    </div>
  );
}

interface MindmapBuilderModalProps {
  onClose: () => void;
  onAddMainNode: (label: string) => void;
  onAddChildNode: (label: string, index: number) => void;
}

export function MindmapBuilderModal({
  onClose,
  onAddMainNode,
  onAddChildNode,
}: MindmapBuilderModalProps) {
  const [mainLabel, setMainLabel] = useState("");
  const [mainCreated, setMainCreated] = useState(false);
  const [childInput, setChildInput] = useState("");
  const [children, setChildren] = useState<string[]>([]);

  const handleMainSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = mainLabel.trim();
    if (!clean) return;
    onAddMainNode(clean);
    setMainCreated(true);
  };

  const handleChildSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = childInput.trim();
    if (!clean) return;
    onAddChildNode(clean, children.length);
    setChildren([...children, clean]);
    setChildInput("");
  };

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-950/95 backdrop-blur-xl p-4 text-zinc-100 shadow-2xl space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5" />
          Interactive Mindmap Builder
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-2 py-1 text-[11px] text-zinc-200"
        >
          <X className="h-3 w-3" /> Close
        </button>
      </div>

      {!mainCreated ? (
        <form onSubmit={handleMainSubmit} className="flex items-center gap-2">
          <input
            autoFocus
            value={mainLabel}
            onChange={(e) => setMainLabel(e.target.value)}
            placeholder="Type Main Mindmap Topic & press Enter..."
            className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white"
          >
            Create Root
          </button>
        </form>
      ) : (
        <div className="space-y-2.5">
          <div className="text-xs text-zinc-400">
            Root: <strong className="text-zinc-100">{mainLabel}</strong>{" "}
            {children.length > 0 && `• ${children.length} branch(es) added`}
          </div>
          <form onSubmit={handleChildSubmit} className="flex items-center gap-2">
            <input
              autoFocus
              value={childInput}
              onChange={(e) => setChildInput(e.target.value)}
              placeholder={`Branch #${children.length + 1} — type & press Enter for next node...`}
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-blue-600 hover:bg-blue-500 px-3 py-2 text-xs font-semibold text-white"
            >
              Add Node
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
