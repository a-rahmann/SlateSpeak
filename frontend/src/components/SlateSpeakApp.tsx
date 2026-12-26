"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  FileUp,
  HelpCircle,
  Mic,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
} from "lucide-react";
import { RoughBoard } from "@/components/RoughBoard";
import {
  DEMO_CAPTIONS,
  DEMO_CHAPTERS,
  DEMO_DRAW_EVENTS,
  DEMO_DURATION_MS,
  DEMO_NOTES_MARKDOWN,
  type DrawEvent,
} from "@/data/demoLesson";

type ExplainMode = "quick" | "detailed" | "viva";
type TutorStyle = "storyteller" | "professor" | "duo";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export function SlateSpeakApp() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [activeBoard, setActiveBoard] = useState<"main" | "doubt">("main");
  const [mode, setMode] = useState<ExplainMode>("detailed");
  const [tutor, setTutor] = useState<TutorStyle>("duo");
  const [showNotes, setShowNotes] = useState(false);

  const [doubtInput, setDoubtInput] = useState("");
  const [doubtAnswer, setDoubtAnswer] = useState(
    "Pause or click any diagram on the Main Board to ask a quick question here without cluttering your lesson."
  );
  const [doubtEvents, setDoubtEvents] = useState<DrawEvent[]>([
    {
      id: "doubt-welcome",
      timeMs: 0,
      type: "cloud",
      cx: 380,
      cy: 110,
      rx: 155,
      ry: 48,
      label: "Doubt & Deep-Dive Board",
      color: "blue",
    },
    {
      id: "doubt-hint",
      timeMs: 0,
      type: "note",
      x: 195,
      y: 205,
      text: "• Ask a question below or click any Main Board box\n• Main lesson stays untouched on the left",
      color: "green",
    },
  ]);

  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isPlaying || activeBoard !== "main") return;
    const interval = setInterval(() => {
      setCurrentTimeMs((prev) => {
        const next = prev + 100 * speed;
        if (next >= DEMO_DURATION_MS) {
          setIsPlaying(false);
          return DEMO_DURATION_MS;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, speed, activeBoard]);

  const activeCaption = useMemo(() => {
    return (
      DEMO_CAPTIONS.find(
        (c) => currentTimeMs >= c.startMs && currentTimeMs < c.endMs
      ) ?? DEMO_CAPTIONS[DEMO_CAPTIONS.length - 1]
    );
  }, [currentTimeMs]);

  const togglePlayPause = () => {
    if (activeBoard === "doubt") {
      setActiveBoard("main");
      setIsPlaying(true);
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      setActiveBoard("doubt");
    } else {
      setIsPlaying(true);
    }
  };

  const skipBy = (deltaMs: number) => {
    setCurrentTimeMs((prev) =>
      Math.max(0, Math.min(DEMO_DURATION_MS, prev + deltaMs))
    );
  };

  const handleAskDoubt = (questionText?: string) => {
    const q = (questionText ?? doubtInput).trim();
    if (!q) return;

    setIsPlaying(false);
    setActiveBoard("doubt");
    setDoubtAnswer(
      `Quick clarification (${tutor} • ${mode}): "${q}" — Think of this in isolation before jumping back to the main flow.`
    );
    setDoubtEvents([
      {
        id: "dq-1",
        timeMs: 0,
        type: "box",
        x: 205,
        y: 64,
        w: 350,
        h: 64,
        label: q.length > 32 ? `${q.slice(0, 32)}...` : q,
        color: "blue",
        fill: true,
      },
      {
        id: "dq-arr",
        timeMs: 0,
        type: "arrow",
        from: [380, 128],
        to: [380, 185],
        color: "black",
      },
      {
        id: "dq-2",
        timeMs: 0,
        type: "box",
        x: 150,
        y: 190,
        w: 460,
        h: 84,
        label: "Isolated Explanation & Example",
        color: "green",
        fill: true,
      },
      {
        id: "dq-note",
        timeMs: 0,
        type: "note",
        x: 165,
        y: 315,
        text: "Saved automatically to your exported Doubts & Q&A notes",
        color: "red",
      },
    ]);
    if (!questionText) setDoubtInput("");
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadStatus(`Processing ${file.name}...`);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("mode", mode);
    formData.append("tutor", tutor);

    try {
      const res = await fetch("http://127.0.0.1:8000/api/ingest", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Backend not running");
      const data = await res.json();
      setUploadStatus(
        `Cleaned & rendered ${data.page_count} page(s) from ${data.filename}`
      );
    } catch {
      setUploadStatus(
        `Selected ${file.name} (Start FastAPI backend on :8000 to run OpenCV + Vision ingestion)`
      );
    }
  };

  const formatTime = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500 to-emerald-400 flex items-center justify-center font-bold text-zinc-950 shadow-lg shadow-blue-500/20">
            S
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">SlateSpeak</h1>
            <p className="text-xs text-zinc-400">
              Dual-Board Interruptible AI Whiteboard Tutor
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as ExplainMode)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
            aria-label="Explanation Mode"
          >
            <option value="quick">Mode: Quick Revision</option>
            <option value="detailed">Mode: Detailed Deep-Dive</option>
            <option value="viva">Mode: Viva / Exam Prep</option>
          </select>

          <select
            value={tutor}
            onChange={(e) => setTutor(e.target.value as TutorStyle)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
            aria-label="Tutor Style"
          >
            <option value="duo">Tutor: Two-Host Duo</option>
            <option value="storyteller">Tutor: Storyteller</option>
            <option value="professor">Tutor: Strict Professor</option>
          </select>

          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium transition">
            <FileUp className="h-3.5 w-3.5 text-blue-400" />
            Upload PDF
            <input
              type="file"
              accept="application/pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />
          </label>

          <button
            onClick={() => setShowNotes((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium transition"
          >
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
            {showNotes ? "Hide Notes" : "Full Notes"}
          </button>
        </div>
      </header>

      {uploadStatus && (
        <div className="bg-blue-950/50 border-b border-blue-900/50 px-5 py-1.5 text-xs text-blue-200">
          {uploadStatus}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 max-w-[1440px] w-full mx-auto">
        {/* Left Chapter Sidebar */}
        <aside className="lg:col-span-3 flex flex-col gap-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-3">
              Chapters (Unit II Demo)
            </h2>
            <div className="space-y-1.5">
              {DEMO_CHAPTERS.map((ch) => (
                <button
                  key={ch.id}
                  onClick={() => {
                    setActiveBoard("main");
                    setCurrentTimeMs(ch.startMs);
                  }}
                  className="w-full text-left rounded-lg px-3 py-2 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800/80 transition"
                >
                  {ch.title}
                </button>
              ))}
            </div>
          </div>

          {/* Live Captions */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Live Captions
                </span>
                <span className="text-[11px] rounded-full bg-blue-500/20 text-blue-300 px-2 py-0.5">
                  {activeCaption.speaker}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-zinc-100">
                {activeCaption.text}
              </p>
            </div>

            {showNotes && (
              <div className="mt-4 pt-3 border-t border-zinc-800">
                <p className="text-xs font-semibold text-emerald-400 mb-1">
                  Auto-Generated Notes Preview
                </p>
                <pre className="text-[11px] text-zinc-300 whitespace-pre-wrap font-sans max-h-44 overflow-y-auto">
                  {DEMO_NOTES_MARKDOWN}
                </pre>
              </div>
            )}
          </div>
        </aside>

        {/* Center Dual-Board Viewport */}
        <section className="lg:col-span-9 flex flex-col gap-3">
          {/* Board Switch Pill */}
          <div className="flex items-center justify-between">
            <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1 text-xs">
              <button
                onClick={() => setActiveBoard("main")}
                className={`px-3 py-1 rounded-lg font-medium transition ${
                  activeBoard === "main"
                    ? "bg-zinc-100 text-zinc-950"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Main Lesson Board
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setActiveBoard("doubt");
                }}
                className={`px-3 py-1 rounded-lg font-medium transition ${
                  activeBoard === "doubt"
                    ? "bg-blue-500 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Doubt & Deep-Dive Board →
              </button>
            </div>

            {activeBoard === "doubt" && (
              <button
                onClick={() => {
                  setActiveBoard("main");
                  setIsPlaying(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-3 py-1 text-xs font-medium hover:bg-emerald-500/25 transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Resume Main Lesson
              </button>
            )}
          </div>

          {/* Sliding Dual-Board Canvas */}
          <div className="relative h-[430px] w-full overflow-hidden rounded-2xl">
            <motion.div
              className="flex h-full w-[200%]"
              animate={{ x: activeBoard === "main" ? "0%" : "-50%" }}
              transition={{ type: "spring", stiffness: 240, damping: 28 }}
            >
              <div className="w-1/2 h-full pr-2">
                <RoughBoard
                  events={DEMO_DRAW_EVENTS}
                  currentTimeMs={currentTimeMs}
                  title="Main Board — Unit II: Cloud Deployment Models"
                  subtitle="Click any box to jump to the Doubt Board with that concept"
                  onSelectElement={(label) =>
                    handleAskDoubt(`Explain ${label} in simple terms`)
                  }
                />
              </div>
              <div className="w-1/2 h-full pl-2">
                <RoughBoard
                  events={doubtEvents}
                  currentTimeMs={DEMO_DURATION_MS}
                  title="Doubt Board — Side Explanation"
                  subtitle={doubtAnswer}
                />
              </div>
            </motion.div>
          </div>

          {/* Playback + Doubt Bar */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => skipBy(-10000)}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs font-medium"
                  title="Back 10 seconds"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  10s
                </button>

                <button
                  onClick={togglePlayPause}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  {isPlaying && activeBoard === "main" ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause & Ask
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" /> Play
                    </>
                  )}
                </button>

                <button
                  onClick={() => skipBy(10000)}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs font-medium"
                  title="Forward 10 seconds"
                >
                  10s
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                <span className="text-xs font-mono text-zinc-400">
                  {formatTime(currentTimeMs)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={DEMO_DURATION_MS}
                  step={100}
                  value={currentTimeMs}
                  onChange={(e) => setCurrentTimeMs(Number(e.target.value))}
                  className="w-full accent-blue-500 cursor-pointer"
                />
                <span className="text-xs font-mono text-zinc-400">
                  {formatTime(DEMO_DURATION_MS)}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSpeed(s)}
                    className={`rounded-md px-2 py-1 text-xs font-mono ${
                      speed === s
                        ? "bg-zinc-100 text-zinc-950 font-semibold"
                        : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            {/* Interrupt / Doubt Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskDoubt();
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <HelpCircle className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={doubtInput}
                  onChange={(e) => setDoubtInput(e.target.value)}
                  placeholder="Interrupt & ask a doubt (slides to Doubt Board)..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  handleAskDoubt("Why is Hybrid Cloud complex to integrate?")
                }
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-2 text-xs font-medium"
                title="Simulate voice interruption"
              >
                <Mic className="h-3.5 w-3.5 text-red-400" />
                Test Voice Interrupt
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Send className="h-3.5 w-3.5" />
                Ask
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
