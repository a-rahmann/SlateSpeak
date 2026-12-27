"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  Captions,
  FileText,
  FileUp,
  FolderOpen,
  Gauge,
  GraduationCap,
  HardDrive,
  HelpCircle,
  Image as ImageIcon,
  Languages,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PanelLeft,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  ChartBuilderModal,
  MindmapBuilderModal,
  TableBuilderModal,
} from "@/components/BoardBuilders";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { RoughBoard } from "@/components/RoughBoard";
import {
  StudyPackModal,
  type DoubtRecord,
  type StudyPackData,
} from "@/components/StudyPackModal";
import { useVoiceInterrupt } from "@/hooks/useVoiceInterrupt";
import {
  deleteLessonRecord,
  listLessonRecords,
  saveLessonRecord,
  type SavedLessonRecord,
} from "@/lib/lessonStore";
import {
  EMPTY_LESSON,
  getWordTimings,
  type DrawEvent,
  type ExtractedFigure,
  type LessonData,
} from "@/data/demoLesson";

type ExplainMode = "quick" | "detailed" | "viva";
type TutorStyle = "storyteller" | "professor" | "duo";
type VoiceLanguage = "en" | "hi" | "te";
type SidebarTab = "chapters" | "figures" | "library";

interface ReferenceDoc {
  id: string;
  name: string;
  sizeLabel: string;
  kind: "pdf" | "csv" | "text" | "office";
  url?: string;
  textContent?: string;
  csvRows?: string[][];
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

function parseCsvPreview(raw: string): string[][] {
  return raw
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(0, 60)
    .map((line) => line.split(",").map((cell) => cell.trim()));
}

export function SlateSpeakApp() {
  const [lesson, setLesson] = useState<LessonData>(EMPTY_LESSON);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [activeBoard, setActiveBoard] = useState<"main" | "doubt">("main");

  const [mode, setMode] = useState<ExplainMode>("detailed");
  const [tutor, setTutor] = useState<TutorStyle>("duo");
  const [language, setLanguage] = useState<VoiceLanguage>("en");

  const [showSidebar, setShowSidebar] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("chapters");
  const [showSettings, setShowSettings] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [notesWidth, setNotesWidth] = useState(280);
  const [isWiping, setIsWiping] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPlayerControls, setShowPlayerControls] = useState(true);
  const boardViewportRef = useRef<HTMLDivElement | null>(null);
  const controlsHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showRefDocs, setShowRefDocs] = useState(false);
  const [refDocsWidth, setRefDocsWidth] = useState(300);
  const [refDocs, setRefDocs] = useState<ReferenceDoc[]>([]);
  const [activeRefDocId, setActiveRefDocId] = useState<string | null>(null);

  const [savedLessons, setSavedLessons] = useState<SavedLessonRecord[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string>("new-session");

  // Undo / Redo history for draw_events
  const [undoStack, setUndoStack] = useState<DrawEvent[][]>([]);
  const [redoStack, setRedoStack] = useState<DrawEvent[][]>([]);

  // Board authoring modals
  const [stickyModal, setStickyModal] = useState<{
    x: number;
    y: number;
    editId?: string;
    initialText: string;
  } | null>(null);
  const [stickyInput, setStickyInput] = useState("");
  const [tableModal, setTableModal] = useState<{
    editId?: string;
    title?: string;
    headers?: string[];
    rows?: string[][];
  } | null>(null);
  const [chartModal, setChartModal] = useState<{
    editId?: string;
    title?: string;
    chartType?: "bar" | "hbar" | "line" | "pie";
    bars?: { label: string; value: number }[];
  } | null>(null);
  const [mindmapGroupId, setMindmapGroupId] = useState<string | null>(null);
  const [pdfZoom, setPdfZoom] = useState(1);
  const [editBoxModal, setEditBoxModal] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const [doubts, setDoubts] = useState<DoubtRecord[]>([]);
  const [showStudyPack, setShowStudyPack] = useState(false);
  const [studyPack, setStudyPack] = useState<StudyPackData | null>(null);
  const [isLoadingStudyPack, setIsLoadingStudyPack] = useState(false);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [ttsProvider, setTtsProvider] = useState<string>("browser-speech");
  const [isSynthesizingAudio, setIsSynthesizingAudio] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);
  const isSpeakingRef = useRef(false);
  const idCounterRef = useRef(0);
  const eventSourceRef = useRef<EventSource | null>(null);

  const [indexingState, setIndexingState] = useState<{
    status: "idle" | "indexing" | "ready" | "error";
    indexed: number;
    total: number;
    source?: string;
  }>({ status: "idle", indexed: 0, total: 0 });

  const [doubtInput, setDoubtInput] = useState("");
  const [doubtAnswer, setDoubtAnswer] = useState(
    "Encircle any diagram or ask a question below without cluttering your main lesson."
  );
  const [selectedFigure, setSelectedFigure] = useState<ExtractedFigure | null>(
    null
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
      x: 185,
      y: 205,
      text: "• Ask a question, click a box, or use Encircle\n• Main lesson stays clean on the left",
      color: "green",
    },
  ]);

  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const revealPlayerControls = () => {
    setShowPlayerControls(true);
    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
    }
    if (isPlaying) {
      controlsHideTimerRef.current = setTimeout(() => {
        setShowPlayerControls(false);
        setShowSpeedMenu(false);
      }, 2500);
    }
  };

  useEffect(() => {
    if (!isPlaying) {
      if (controlsHideTimerRef.current) clearTimeout(controlsHideTimerRef.current);
      return;
    }
    controlsHideTimerRef.current = setTimeout(() => {
      setShowPlayerControls(false);
      setShowSpeedMenu(false);
    }, 2500);
    return () => {
      if (controlsHideTimerRef.current) clearTimeout(controlsHideTimerRef.current);
    };
  }, [isPlaying]);

  const controlsVisible = !isPlaying || showPlayerControls;

  const toggleFullscreen = async () => {
    const el = boardViewportRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await el.requestFullscreen();
    }
  };

  useEffect(() => {
    if (!uploadStatus || indexingState.status === "indexing") return;
    const timer = setTimeout(() => setUploadStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [uploadStatus, indexingState.status]);

  const nextId = (prefix: string) => {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  };

  useEffect(() => {
    void listLessonRecords().then((records) => {
      setSavedLessons(records);
      const lastId = window.localStorage.getItem("slatespeak-active-lesson-id");
      if (lastId && lastId !== "new-session") {
        const found = records.find((r) => r.id === lastId);
        if (found) {
          setActiveLessonId(found.id);
          setLesson(found.lesson);
          setDoubts(found.doubts ?? []);
          setLanguage(found.language ?? "en");
          const savedTime = Number(
            window.localStorage.getItem(`slatespeak-time-${found.id}`) ?? "0"
          );
          if (!Number.isNaN(savedTime) && savedTime > 0) {
            setCurrentTimeMs(Math.min(savedTime, found.lesson.duration_ms));
          }
        }
      }
    });
    return () => {
      eventSourceRef.current?.close();
      audioRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Auto-save active lesson & timestamp to IndexedDB + localStorage so refresh restores everything
  useEffect(() => {
    if (activeLessonId === "new-session") return;
    window.localStorage.setItem("slatespeak-active-lesson-id", activeLessonId);
    window.localStorage.setItem(
      `slatespeak-time-${activeLessonId}`,
      String(Math.floor(currentTimeMs))
    );
    const timer = setTimeout(() => {
      void saveLessonRecord({
        id: activeLessonId,
        title: lesson.title,
        updatedAt: 0,
        language,
        lesson,
        doubts,
      }).then(() => {
        void listLessonRecords().then(setSavedLessons);
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [activeLessonId, lesson, doubts, language, currentTimeMs]);

  const persistCurrentLesson = async (notify = false) => {
    const record: SavedLessonRecord = {
      id: activeLessonId,
      title: lesson.title,
      updatedAt: 0,
      language,
      lesson,
      doubts,
    };
    await saveLessonRecord(record);
    const updated = await listLessonRecords();
    setSavedLessons(updated);
    if (notify) {
      setUploadStatus(`Saved "${lesson.title}" to offline library!`);
    }
  };

  const activeCaption = useMemo(() => {
    return (
      lesson.captions.find(
        (c) => currentTimeMs >= c.startMs && currentTimeMs < c.endMs
      ) ??
      lesson.captions[lesson.captions.length - 1] ?? {
        id: "empty",
        speaker: "Host A" as const,
        startMs: 0,
        endMs: 0,
        text: "Upload a PDF, ask any topic, or press Play to begin.",
      }
    );
  }, [currentTimeMs, lesson.captions]);

  const activeCaptionWords = useMemo(
    () => getWordTimings(activeCaption),
    [activeCaption]
  );

  // Sentence-complete playback timer: waits for spoken audio to finish before crossing caption boundary
  useEffect(() => {
    if (!isPlaying || activeBoard !== "main") return;
    const interval = setInterval(() => {
      setCurrentTimeMs((prev) => {
        const next = prev + 100 * speed;
        if (
          voiceEnabled &&
          isSpeakingRef.current &&
          activeCaption.endMs > 0 &&
          next >= activeCaption.endMs - 40
        ) {
          return Math.max(prev, activeCaption.endMs - 40);
        }
        if (next >= lesson.duration_ms) {
          setIsPlaying(false);
          return lesson.duration_ms;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, speed, activeBoard, lesson.duration_ms, voiceEnabled, activeCaption.endMs]);

  const handleUndoRef = useRef<() => void>(() => {});
  const handleRedoRef = useRef<() => void>(() => {});

  // Keyboard shortcuts: Space, Arrows, Ctrl+Z (Undo), Ctrl+Y (Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoRef.current();
        } else {
          handleUndoRef.current();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedoRef.current();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        setCurrentTimeMs((prev) => Math.max(0, prev - 10000));
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        setCurrentTimeMs((prev) => Math.min(lesson.duration_ms, prev + 10000));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lesson.duration_ms]);

  useEffect(() => {
    let cancelled = false;
    const stopAudio = () => {
      cancelled = true;
      isSpeakingRef.current = false;
      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      lastSpokenIdRef.current = null;
    };

    if (!isPlaying || activeBoard !== "main" || !voiceEnabled) {
      stopAudio();
      return;
    }

    if (lastSpokenIdRef.current === activeCaption.id) {
      if (audioRef.current) {
        audioRef.current.playbackRate = speed;
      }
      return;
    }

    stopAudio();
    cancelled = false;
    lastSpokenIdRef.current = activeCaption.id;
    isSpeakingRef.current = true;

    const finishCaption = () => {
      if (cancelled) return;
      isSpeakingRef.current = false;
      setCurrentTimeMs((prev) =>
        prev < activeCaption.endMs ? activeCaption.endMs + 20 : prev
      );
    };

    if (activeCaption.audio_base64 && activeCaption.mime_type) {
      const audio = new Audio(
        `data:${activeCaption.mime_type};base64,${activeCaption.audio_base64}`
      );
      audio.playbackRate = speed;
      audio.onended = finishCaption;
      audio.onerror = finishCaption;
      audioRef.current = audio;
      void audio.play().catch(finishCaption);
      return () => {
        stopAudio();
      };
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(activeCaption.text);
      utterance.rate = speed;
      utterance.pitch = activeCaption.speaker === "Host A" ? 1.08 : 0.92;
      utterance.lang =
        language === "hi" ? "hi-IN" : language === "te" ? "te-IN" : "en-US";
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 1) {
        const idx = activeCaption.speaker === "Host A" ? 0 : 1;
        utterance.voice = voices[idx];
      }
      utterance.onend = finishCaption;
      utterance.onerror = finishCaption;
      window.speechSynthesis.speak(utterance);
      return () => {
        utterance.onend = null;
        utterance.onerror = null;
        stopAudio();
      };
    } else {
      isSpeakingRef.current = false;
    }
  }, [
    isPlaying,
    activeBoard,
    voiceEnabled,
    activeCaption.id,
    activeCaption.text,
    activeCaption.speaker,
    activeCaption.endMs,
    activeCaption.audio_base64,
    activeCaption.mime_type,
    speed,
    language,
  ]);

  const mutateEvents = (
    updater: (prev: DrawEvent[]) => DrawEvent[],
    appendNote?: string
  ) => {
    setUndoStack((u) => [...u, lesson.draw_events]);
    setRedoStack([]);
    setLesson((prev) => ({
      ...prev,
      draw_events: updater(prev.draw_events),
      notes_markdown: appendNote
        ? `${prev.notes_markdown}\n\n${appendNote}`.trim()
        : prev.notes_markdown,
    }));
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, lesson.draw_events]);
    setLesson((prev) => ({ ...prev, draw_events: previous }));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, lesson.draw_events]);
    setLesson((prev) => ({ ...prev, draw_events: next }));
  };

  useEffect(() => {
    handleUndoRef.current = handleUndo;
    handleRedoRef.current = handleRedo;
  });

  const isUserEvent = (id: string) =>
    /^(pen|sticky|tbl|cht|mm)-/.test(id);

  const handleScrubEraseStart = () => {
    setUndoStack((u) => [...u, lesson.draw_events]);
    setRedoStack([]);
  };

  const handleScrubErase = (sx: number, sy: number) => {
    const radiusSq = 6 * 6;
    let changed = false;
    const updated: DrawEvent[] = [];

    for (const ev of lesson.draw_events) {
      if (!isUserEvent(ev.id) || ev.type !== "path") {
        updated.push(ev);
        continue;
      }
      // Split pen stroke around any points within eraser radius
      let segment: [number, number][] = [];
      let segIdx = 0;
      let hit = false;
      for (const pt of ev.points) {
        const dx = pt[0] - sx;
        const dy = pt[1] - sy;
        if (dx * dx + dy * dy <= radiusSq) {
          hit = true;
          if (segment.length > 1) {
            updated.push({
              ...ev,
              id: segIdx === 0 ? ev.id : nextId("pen"),
              points: segment,
            });
            segIdx += 1;
          }
          segment = [];
        } else {
          segment.push(pt);
        }
      }
      if (segment.length > 1) {
        updated.push({
          ...ev,
          id: segIdx === 0 ? ev.id : nextId("pen"),
          points: segment,
        });
      }
      if (hit) changed = true;
    }

    if (changed) {
      setLesson((prev) => ({ ...prev, draw_events: updated }));
    }
  };

  const triggerDusterWipe = async () => {
    setIsWiping(true);
    await new Promise((r) => setTimeout(r, 1450));
    setIsWiping(false);
  };

  const handleMoveEvent = (id: string, dx: number, dy: number) => {
    setLesson((prev) => {
      const target = prev.draw_events.find((e) => e.id === id);
      const groupId =
        target && "groupId" in target ? target.groupId : undefined;

      return {
        ...prev,
        draw_events: prev.draw_events.map((ev) => {
          const sameGroup =
            groupId && "groupId" in ev && ev.groupId === groupId;
          if (ev.id !== id && !sameGroup) return ev;

          if (ev.type === "cloud") {
            return { ...ev, cx: ev.cx + dx, cy: ev.cy + dy };
          }
          if (ev.type === "arrow") {
            return {
              ...ev,
              from: [ev.from[0] + dx, ev.from[1] + dy],
              to: [ev.to[0] + dx, ev.to[1] + dy],
            };
          }
          if (
            ev.type === "box" ||
            ev.type === "note" ||
            ev.type === "sticky" ||
            ev.type === "table" ||
            ev.type === "chart" ||
            ev.type === "formula"
          ) {
            return { ...ev, x: ev.x + dx, y: ev.y + dy };
          }
          return ev;
        }),
      };
    });
  };

  const handleEditEvent = (ev: DrawEvent) => {
    if (ev.type === "sticky") {
      setStickyInput(ev.text);
      setStickyModal({
        x: ev.x,
        y: ev.y,
        editId: ev.id,
        initialText: ev.text,
      });
    } else if (ev.type === "table") {
      setTableModal({
        editId: ev.id,
        title: ev.title,
        headers: ev.headers,
        rows: ev.rows,
      });
    } else if (ev.type === "chart") {
      setChartModal({
        editId: ev.id,
        title: ev.title,
        chartType: ev.chartType ?? "bar",
        bars: ev.bars,
      });
    } else if (ev.type === "box") {
      setEditBoxModal({ id: ev.id, label: ev.label });
    }
  };

  const handleDeleteEvent = (id: string) => {
    if (!isUserEvent(id)) return;
    mutateEvents((prev) => prev.filter((ev) => ev.id !== id));
  };

  const handleSynthesizeLessonAudio = async () => {
    if (lesson.captions.length === 0) return;
    setIsSynthesizingAudio(true);
    try {
      const res = await fetch(`${API_BASE}/api/tts/lesson`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          segments: lesson.captions.map((c) => ({
            id: c.id,
            text: c.text,
            speaker: c.speaker,
            startMs: c.startMs,
            endMs: c.endMs,
          })),
        }),
      });
      if (!res.ok) throw new Error("TTS request failed");
      const data = await res.json();
      setTtsProvider(data.provider ?? "browser-speech");

      const segMap = new Map<
        string,
        {
          audio_base64?: string | null;
          mime_type?: string | null;
          word_timings?: { word: string; startMs: number; endMs: number }[];
        }
      >();
      for (const s of data.segments ?? []) {
        segMap.set(s.id, s);
      }

      setLesson((prev) => ({
        ...prev,
        captions: prev.captions.map((c) => {
          const enriched = segMap.get(c.id);
          if (!enriched) return c;
          return {
            ...c,
            audio_base64: enriched.audio_base64,
            mime_type: enriched.mime_type,
            word_timings: enriched.word_timings ?? c.word_timings,
          };
        }),
      }));
      setUploadStatus(`Synced dual-host voice (${data.provider})`);
    } catch {
      setUploadStatus(
        "Using browser Web Speech duo fallback (start backend with Cloud TTS/Cartesia/ElevenLabs for studio voices)"
      );
    } finally {
      setIsSynthesizingAudio(false);
    }
  };

  const handleAskDoubt = async (
    questionText?: string,
    figure?: ExtractedFigure | null,
    encircledContext = ""
  ) => {
    const q = (questionText ?? doubtInput).trim();
    if (!q) return;

    // If no PDF/lesson is loaded yet, generate an interactive Main Board lesson directly from the question
    if (lesson.captions.length === 0 && !figure && !encircledContext) {
      if (!questionText) setDoubtInput("");
      setIsPlaying(false);
      setUploadStatus(`Generating interactive board for "${q}"...`);
      try {
        const res = await fetch(`${API_BASE}/api/explain`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: q, mode, tutor, language }),
        });
        if (!res.ok) throw new Error("Explain failed");
        const data: LessonData = await res.json();
        setActiveLessonId(nextId("topic"));
        setDoubts([]);
        setUndoStack([]);
        setRedoStack([]);
        setLesson(data);
        setCurrentTimeMs(0);
        setActiveBoard("main");
        setIsPlaying(true);
        setUploadStatus(`Interactive lesson ready: ${q}`);
        return;
      } catch {
        setUploadStatus(
          "Could not reach backend (:8000) — check that uvicorn is running."
        );
        return;
      }
    }

    const intent: "doubt" | "example" = /\bexample\b|\banalogy\b/i.test(q)
      ? "example"
      : "doubt";

    setIsPlaying(false);
    setActiveBoard("doubt");
    setSelectedFigure(figure ?? null);
    if (!questionText) setDoubtInput("");

    const currentTopic = lesson.title;
    setDoubtAnswer(
      intent === "example"
        ? `Finding a concrete example for "${q}"...`
        : `Thinking about "${q}"...`
    );

    try {
      const res = await fetch(`${API_BASE}/api/doubt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          current_topic: currentTopic,
          context_summary: activeCaption.text,
          mode,
          language,
          intent,
          encircled_context: encircledContext,
        }),
      });
      if (!res.ok) throw new Error("Doubt request failed");
      const data = await res.json();
      setDoubtAnswer(data.answer_text);
      setDoubts((prev) => [
        ...prev,
        {
          id: nextId("doubt"),
          question: q,
          answer: data.answer_text,
          timestampMs: currentTimeMs,
        },
      ]);
      if (Array.isArray(data.draw_events) && data.draw_events.length > 0) {
        setDoubtEvents(
          data.draw_events.map((ev: DrawEvent) => ({ ...ev, timeMs: 0 }))
        );
      }
      return;
    } catch {
      // Graceful local fallback
    }

    const fallbackAnswer =
      intent === "example"
        ? `Real-world example for ${currentTopic}: Think of "${q}" like a city traffic controller routing cars along dedicated lanes so nothing collides.`
        : `Quick clarification (${tutor} • ${mode}): "${q}" — Isolated here so your main lesson stays clean.`;
    setDoubtAnswer(fallbackAnswer);
    setDoubts((prev) => [
      ...prev,
      {
        id: nextId("doubt"),
        question: q,
        answer: fallbackAnswer,
        timestampMs: currentTimeMs,
      },
    ]);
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
        label:
          intent === "example"
            ? "Real-World Example & Analogy"
            : "Isolated Explanation & Example",
        color: "green",
        fill: true,
      },
      {
        id: "dq-note",
        timeMs: 0,
        type: "note",
        x: 165,
        y: 315,
        text: "Saved automatically to your Study Pack Doubts & Q&A",
        color: "red",
      },
    ]);
  };

  const {
    status: micStatus,
    isListening: isMicListening,
    toggleListening: toggleMicInterrupt,
  } = useVoiceInterrupt({
    apiBase: API_BASE,
    language,
    onInterruptStart: () => {
      setIsPlaying(false);
    },
    onTranscript: (text) => {
      const lower = text.toLowerCase();
      if (lower.startsWith("add note") || lower.startsWith("sticky note")) {
        const noteBody = text
          .replace(/^(add note|sticky note)[:\s]*/i, "")
          .trim();
        if (noteBody) {
          mutateEvents(
            (prev) => [
              ...prev,
              {
                id: nextId("sticky"),
                timeMs: currentTimeMs,
                type: "sticky",
                x: 45,
                y: 315,
                text: noteBody,
                color: "black",
              },
            ],
            `- **Sticky Note:** ${noteBody}`
          );
          setUploadStatus(`Added sticky note: "${noteBody}"`);
          return;
        }
      }
      void handleAskDoubt(text);
    },
    onError: (msg) => {
      setUploadStatus(msg);
    },
  });

  // Requirement #1: Pause stays on Main Board (never auto-switches to Doubt Board)
  const togglePlayPause = () => {
    setIsPlaying((p) => !p);
  };

  const skipBy = (deltaMs: number) => {
    setCurrentTimeMs((prev) =>
      Math.max(0, Math.min(lesson.duration_ms, prev + deltaMs))
    );
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    await persistCurrentLesson(false);
    await triggerDusterWipe();

    eventSourceRef.current?.close();
    setUploadStatus(`Streaming pages 1–3 of ${file.name}...`);
    setIndexingState({ status: "indexing", indexed: 0, total: 0 });

    const formData = new FormData();
    formData.append("file", file);
    formData.append("mode", mode);
    formData.append("tutor", tutor);
    formData.append("language", language);

    try {
      const res = await fetch(`${API_BASE}/api/ingest`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Backend not running");
      const data = await res.json();

      setActiveLessonId(data.session_id ?? nextId("pdf"));
      setDoubts([]);
      setUndoStack([]);
      setRedoStack([]);
      setLesson(data.lesson);
      setCurrentTimeMs(0);
      setActiveBoard("main");
      setIsPlaying(true);
      setSelectedFigure(null);
      setIndexingState({
        status: data.status,
        indexed: data.pages_indexed,
        total: data.page_count,
        source: data.source,
      });

      if (data.status === "ready") {
        setUploadStatus(
          `Ready: ${data.filename} (${data.page_count} page(s) via ${data.source})`
        );
      } else {
        setUploadStatus(
          `Playing pages 1–${data.pages_indexed} of ${data.page_count} (${data.filename}) — indexing remaining pages...`
        );
        const es = new EventSource(
          `${API_BASE}/api/sessions/${data.session_id}/stream`
        );
        eventSourceRef.current = es;

        const applyUpdate = (raw: string, final: boolean) => {
          const payload = JSON.parse(raw);
          setLesson(payload.lesson);
          setIndexingState({
            status: payload.status,
            indexed: payload.pages_indexed,
            total: payload.page_count,
            source: payload.source,
          });
          if (final) {
            setUploadStatus(
              `Ready: ${payload.filename} (${payload.page_count}/${payload.page_count} pages indexed)`
            );
            es.close();
          } else {
            setUploadStatus(
              `Indexed ${payload.pages_indexed}/${payload.page_count} pages of ${payload.filename}...`
            );
          }
        };

        es.addEventListener("chunk", (ev) =>
          applyUpdate((ev as MessageEvent).data, false)
        );
        es.addEventListener("complete", (ev) =>
          applyUpdate((ev as MessageEvent).data, true)
        );
        es.addEventListener("error", () => {
          es.close();
        });
      }
    } catch {
      setIndexingState({ status: "error", indexed: 0, total: 0 });
      setUploadStatus(
        `Selected ${file.name} (Start FastAPI backend on :8000 to run OpenCV + Vision ingestion)`
      );
    }
  };

  const startPanelResize = (
    panel: "notes" | "refDocs",
    startX: number,
    initialWidth: number
  ) => {
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      if (panel === "notes") {
        setNotesWidth(Math.max(200, Math.min(460, initialWidth + delta)));
      } else {
        setRefDocsWidth(Math.max(220, Math.min(520, initialWidth - delta)));
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleOpenReferenceDoc = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const added: ReferenceDoc[] = [];
    for (const file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const sizeLabel =
        file.size > 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(file.size / 1024))} KB`;

      if (ext === "pdf") {
        added.push({
          id: nextId("ref"),
          name: file.name,
          sizeLabel,
          kind: "pdf",
          url: URL.createObjectURL(file),
        });
      } else if (ext === "csv") {
        const textContent = await file.text();
        added.push({
          id: nextId("ref"),
          name: file.name,
          sizeLabel,
          kind: "csv",
          textContent: textContent.slice(0, 8000),
          csvRows: parseCsvPreview(textContent),
        });
      } else if (["txt", "md", "json"].includes(ext)) {
        const textContent = await file.text();
        added.push({
          id: nextId("ref"),
          name: file.name,
          sizeLabel,
          kind: "text",
          textContent: textContent.slice(0, 8000),
        });
      } else {
        added.push({
          id: nextId("ref"),
          name: file.name,
          sizeLabel,
          kind: "office",
          url: URL.createObjectURL(file),
        });
      }
    }

    setRefDocs((prev) => [...prev, ...added]);
    if (added[0]) setActiveRefDocId(added[0].id);
    setShowRefDocs(true);
  };

  const handleOpenStudyPack = async () => {
    setShowStudyPack(true);
    setIsLoadingStudyPack(true);
    try {
      const res = await fetch(`${API_BASE}/api/study-pack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: lesson.title,
          notes_markdown: lesson.notes_markdown,
          captions: lesson.captions.map((c) => ({
            speaker: c.speaker,
            text: c.text,
          })),
          doubts,
          mode,
        }),
      });
      if (!res.ok) throw new Error("Study pack request failed");
      const data: StudyPackData = await res.json();
      setStudyPack(data);
    } catch {
      const doubtsMd =
        doubts.length > 0
          ? `\n\n## Doubts & Q&A\n${doubts
              .map((d, i) => `### Q${i + 1}. ${d.question}\n${d.answer}`)
              .join("\n\n")}`
          : "\n\n## Doubts & Q&A\n_No Doubt-Board interruptions recorded yet._";

      setStudyPack({
        title: lesson.title,
        notes_markdown: `${lesson.notes_markdown}${doubtsMd}`,
        comparison_table: {
          headers: ["Concept", "Speaker", "Key Takeaway"],
          rows: lesson.captions.slice(0, 5).map((c, idx) => [
            `Point ${idx + 1}`,
            c.speaker,
            c.text.slice(0, 95),
          ]),
        },
        flashcards: [
          ...lesson.captions.slice(0, 4).map((c, idx) => ({
            id: `fc-${idx + 1}`,
            front: `Key Concept ${idx + 1} (${lesson.title})`,
            back: c.text,
          })),
          ...doubts.map((d, idx) => ({
            id: `fc-d-${idx + 1}`,
            front: d.question,
            back: d.answer,
          })),
        ],
        viva_quiz: lesson.captions.slice(0, 3).map((c, idx) => ({
          id: `vq-${idx + 1}`,
          question: `Which statement best summarizes takeaway #${idx + 1} from ${lesson.title}?`,
          options: [
            c.text.slice(0, 85),
            "It is unrelated to the core architecture.",
            "It only applies to offline static files.",
            "None of the above.",
          ],
          answer_index: 0,
          explanation: c.text,
        })),
      });
    } finally {
      setIsLoadingStudyPack(false);
    }
  };

  const handleDownloadStudyPackPdf = async () => {
    if (!studyPack) return;
    try {
      const res = await fetch(`${API_BASE}/api/study-pack/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: studyPack.title,
          study_pack: studyPack,
        }),
      });
      if (!res.ok) throw new Error("PDF export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${studyPack.title.replace(/[^a-z0-9-_]+/gi, "_")}_StudyPack.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      window.print();
    }
  };

  const formatTime = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#09090b] text-zinc-100 flex flex-col">
      {/* Studio Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090b]/90 backdrop-blur-md px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {/* Profile / Brand on far-left, Sidebar toggle right next to it */}
          <div
            className="h-8 w-8 rounded-full bg-gradient-to-br from-blue-500 to-emerald-400 flex items-center justify-center font-bold text-xs text-zinc-950 shadow-md shadow-blue-500/20 shrink-0"
            title="Profile & SlateSpeak Studio"
          >
            S
          </div>

          <button
            type="button"
            onClick={() => setShowSidebar((s) => !s)}
            className={`rounded-lg border p-2 transition ${
              showSidebar
                ? "border-blue-500/50 bg-blue-500/15 text-blue-200"
                : "border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300"
            }`}
            title="Toggle Chapters & Library Sidebar"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="hidden sm:block">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight">SlateSpeak</h1>
              <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-400 max-w-[180px] truncate">
                {lesson.title}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              Dual-Board AI Whiteboard Studio
            </p>
          </div>
        </div>

        {/* Right Primary Actions */}
        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setActiveLessonId("new-session");
              window.localStorage.removeItem("slatespeak-active-lesson-id");
              setLesson(EMPTY_LESSON);
              setDoubts([]);
              setUndoStack([]);
              setRedoStack([]);
              setCurrentTimeMs(0);
              setActiveBoard("main");
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition"
            title="Start a fresh blank session"
          >
            + New
          </button>

          <button
            type="button"
            onClick={() => void persistCurrentLesson(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition"
            title="Save current board & notes to offline library"
          >
            <Save className="h-3.5 w-3.5 text-blue-400" />
            <span className="hidden lg:inline">Save</span>
          </button>

          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium transition">
            <FileUp className="h-3.5 w-3.5 text-blue-400" />
            <span className="hidden md:inline">Upload PDF</span>
            <input
              type="file"
              accept="application/pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />
          </label>

          <label
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium transition sm:hidden"
            title="Scan notebook page with camera"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-400" />
            <input
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              onChange={handlePdfUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowRefDocs((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              showRefDocs
                ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                : "border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
            }`}
            title="Side Reference Docs (Excel, Word, PPT, PDF)"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden lg:inline">
              Ref Docs{refDocs.length > 0 ? ` (${refDocs.length})` : ""}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              showNotes
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                : "border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
            }`}
            title="Toggle Quick Notes"
          >
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden xl:inline">Notes</span>
          </button>

          <button
            type="button"
            onClick={handleOpenStudyPack}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition shadow-sm"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Study Pack</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className={`rounded-xl border p-1.5 transition ${
              showSettings
                ? "border-blue-500/50 bg-blue-500/15 text-blue-200"
                : "border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
            }`}
            title="Tutor, Mode & Language Settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          {/* Tutor / Mode / Language Popover */}
          <AnimatePresence>
            {showSettings && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-11 z-40 w-64 rounded-2xl border border-zinc-800 bg-zinc-950/95 backdrop-blur-xl p-3.5 shadow-2xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">
                    Tutor & Voice Settings
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="text-zinc-500 hover:text-zinc-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Explanation Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as ExplainMode)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="quick">Quick Revision</option>
                    <option value="detailed">Detailed Deep-Dive</option>
                    <option value="viva">Viva / Exam Prep</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Tutor Style</label>
                  <select
                    value={tutor}
                    onChange={(e) => setTutor(e.target.value as TutorStyle)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="duo">Two-Host Duo</option>
                    <option value="storyteller">Storyteller</option>
                    <option value="professor">Strict Professor</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Languages className="h-3 w-3 text-amber-400" />
                    Voice Language (Board stays English)
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as VoiceLanguage)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (Hinglish)</option>
                    <option value="te">Telugu (Tenglish)</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleSynthesizeLessonAudio}
                  disabled={isSynthesizingAudio}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 px-3 py-1.5 text-xs font-medium transition"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  {isSynthesizingAudio ? "Syncing Voice..." : `Sync Voice (${ttsProvider})`}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Progressive Status Toast Bar */}
      <AnimatePresence>
        {uploadStatus && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden bg-blue-950/40 border-b border-blue-900/40 px-4 py-1.5 text-xs text-blue-200 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2 truncate">
              {indexingState.status === "indexing" && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400 shrink-0" />
              )}
              {uploadStatus}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {indexingState.total > 0 && (
                <span className="font-mono text-[11px] text-blue-300">
                  {indexingState.indexed}/{indexingState.total} pages
                </span>
              )}
              <button
                type="button"
                onClick={() => setUploadStatus(null)}
                className="text-blue-300/70 hover:text-blue-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Studio Workspace (fits 100vh on desktop with no page scroll) */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 p-3 max-w-[1600px] w-full mx-auto overflow-hidden">
        {/* Left Resizable Structured Notes Side Panel */}
        <AnimatePresence initial={false}>
          {showNotes && (
            <motion.aside
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
              style={{ width: notesWidth }}
              className="relative w-full lg:w-auto shrink-0 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-4 flex flex-col gap-3 min-h-0"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" />
                  Structured Notes
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNotes(false)}
                  className="text-zinc-400 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                <MarkdownRenderer content={lesson.notes_markdown} />
              </div>
              {/* Drag Handle on Right Edge to Resize Notes & Board */}
              <div
                onMouseDown={(e) => startPanelResize("notes", e.clientX, notesWidth)}
                className="hidden lg:block absolute top-2 bottom-2 -right-1.5 w-2 cursor-col-resize rounded-full hover:bg-blue-500/50 transition"
                title="Drag to resize Notes & Board"
              />
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Left Collapsible Sources Sidebar */}
        <AnimatePresence initial={false}>
          {showSidebar && (
            <motion.aside
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
              className="w-full lg:w-[290px] shrink-0 flex flex-col gap-3"
            >
              {/* Tabbed Sources Panel */}
              <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-3 flex flex-col gap-2.5 flex-1">
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-950 p-1 border border-zinc-800/80 text-[11px] font-medium">
                  {(
                    [
                      { key: "chapters", label: "Chapters" },
                      { key: "figures", label: `Figures (${lesson.figures.length})` },
                      { key: "library", label: `Saved (${savedLessons.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setSidebarTab(t.key)}
                      className={`rounded-lg py-1.5 transition ${
                        sidebarTab === t.key
                          ? "bg-zinc-800 text-zinc-100 shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {sidebarTab === "chapters" && (
                  <div className="space-y-1.5 flex-1 overflow-y-auto pr-1">
                    {lesson.chapters.length === 0 ? (
                      <p className="py-6 text-center text-xs text-zinc-500">
                        Upload a PDF or ask a question below to generate chapters.
                      </p>
                    ) : (
                      lesson.chapters.map((ch) => {
                      const isActiveChapter =
                        currentTimeMs >= ch.startMs &&
                        !lesson.chapters.some(
                          (other) =>
                            other.startMs > ch.startMs &&
                            currentTimeMs >= other.startMs
                        );
                      return (
                        <button
                          key={ch.id}
                          onClick={() => {
                            setActiveBoard("main");
                            setCurrentTimeMs(ch.startMs);
                          }}
                          className={`w-full text-left rounded-xl px-3 py-2 text-xs font-medium border transition ${
                            isActiveChapter
                              ? "border-blue-500/50 bg-blue-500/10 text-blue-200"
                              : "border-zinc-800/80 bg-zinc-950/70 hover:bg-zinc-800/80 text-zinc-300"
                          }`}
                        >
                          {ch.title}
                        </button>
                      );
                    })
                    )}
                  </div>
                )}

                {sidebarTab === "figures" && (
                  <div className="flex-1 overflow-y-auto pr-1">
                    {lesson.figures.length === 0 ? (
                      <p className="py-6 text-center text-xs text-zinc-500">
                        Upload a PDF to auto-crop textbook diagrams here.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {lesson.figures.map((fig) => (
                          <button
                            key={fig.id}
                            type="button"
                            onClick={() =>
                              handleAskDoubt(`Explain figure: ${fig.label}`, fig)
                            }
                            className="group rounded-xl border border-zinc-800 bg-zinc-950 p-1.5 text-left hover:border-blue-500/60 transition"
                            title={`Inspect ${fig.label}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`data:image/png;base64,${fig.image_base64}`}
                              alt={fig.label}
                              className="h-14 w-full object-contain rounded bg-white"
                            />
                            <p className="mt-1 truncate text-[10px] text-zinc-400 group-hover:text-blue-300 flex items-center gap-1">
                              <ImageIcon className="h-2.5 w-2.5 shrink-0" />
                              P{fig.page_number}: {fig.label}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {sidebarTab === "library" && (
                  <div className="space-y-1.5 flex-1 overflow-y-auto pr-1">
                    {savedLessons.length === 0 ? (
                      <p className="py-6 text-center text-xs text-zinc-500">
                        Click Save or open a lesson to cache it offline.
                      </p>
                    ) : (
                      savedLessons.map((rec) => (
                        <div
                          key={rec.id}
                          className={`flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-xs transition ${
                            activeLessonId === rec.id
                              ? "border-blue-500/60 bg-blue-500/10 text-blue-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-300"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveLessonId(rec.id);
                              setLesson(rec.lesson);
                              setDoubts(rec.doubts ?? []);
                              setLanguage(rec.language ?? "en");
                              setCurrentTimeMs(0);
                              setActiveBoard("main");
                              setUploadStatus(`Loaded "${rec.title}" from offline cache`);
                            }}
                            className="flex-1 text-left truncate flex items-center gap-1.5"
                            title={rec.title}
                          >
                            <HardDrive className="h-3 w-3 shrink-0 text-blue-400" />
                            <span className="truncate">{rec.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void deleteLessonRecord(rec.id).then(() =>
                                listLessonRecords().then(setSavedLessons)
                              );
                            }}
                            className="text-zinc-500 hover:text-red-400 p-0.5"
                            title="Delete cached lesson"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Center Dual-Board Viewport */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-2.5">
          {/* Animated Board Switch Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative inline-flex rounded-xl border border-zinc-800 bg-zinc-900/90 p-1 text-xs">
              {(
                [
                  { id: "main", label: "Main Lesson Board" },
                  { id: "doubt", label: "Doubt & Deep-Dive Board →" },
                ] as const
              ).map((tab) => {
                const active = activeBoard === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (tab.id === "doubt") setIsPlaying(false);
                      setActiveBoard(tab.id);
                    }}
                    className={`relative z-10 px-3.5 py-1.5 rounded-lg font-medium transition-colors ${
                      active
                        ? tab.id === "main"
                          ? "text-zinc-950"
                          : "text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="board-pill"
                        transition={{ type: "spring", stiffness: 360, damping: 30 }}
                        className={`absolute inset-0 -z-10 rounded-lg ${
                          tab.id === "main" ? "bg-zinc-100" : "bg-blue-600"
                        }`}
                      />
                    )}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeBoard === "doubt" && (
              <button
                type="button"
                onClick={() => {
                  setActiveBoard("main");
                  setIsPlaying(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 text-xs font-medium hover:bg-emerald-500/25 transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Resume Main Lesson
              </button>
            )}
          </div>

          {/* Sliding Dual-Board Canvas with YouTube-style Auto-Hiding Player Controls */}
          <div
            ref={boardViewportRef}
            onMouseMove={revealPlayerControls}
            onMouseEnter={revealPlayerControls}
            onMouseLeave={() => {
              if (isPlaying) {
                setShowPlayerControls(false);
                setShowSpeedMenu(false);
              }
            }}
            className="relative flex-1 min-h-[260px] w-full overflow-hidden rounded-2xl bg-[#fdfcf8]"
          >
            <motion.div
              className="flex h-full w-[200%]"
              animate={{ x: activeBoard === "main" ? "0%" : "-50%" }}
              transition={{ type: "spring", stiffness: 240, damping: 28 }}
            >
              <div className="w-1/2 h-full pr-1.5 relative">
                <RoughBoard
                  events={lesson.draw_events}
                  currentTimeMs={currentTimeMs}
                  isPlaying={isPlaying && activeBoard === "main"}
                  isWiping={isWiping}
                  isFullscreen={isFullscreen}
                  title={`Main Board — ${lesson.title}`}
                  subtitle="Drag items to move • Double-click to edit • Touchpad to zoom"
                  onPausePlayback={() => setIsPlaying(false)}
                  onBoardClickWhilePlaying={() => setIsPlaying(false)}
                  onSelectElement={(label) =>
                    handleAskDoubt(`Explain ${label} in simple terms`)
                  }
                  onEncircleAsk={(labels) => {
                    const contextStr = labels.join(", ");
                    const prompt =
                      labels.length > 0
                        ? `Explain the encircled concepts: ${contextStr}`
                        : "Explain the encircled area on the board";
                    void handleAskDoubt(prompt, null, contextStr);
                  }}
                  onAddEvent={(ev) => mutateEvents((prev) => [...prev, ev])}
                  onMoveEvent={handleMoveEvent}
                  onEditEvent={handleEditEvent}
                  onDeleteEvent={handleDeleteEvent}
                  onScrubEraseStart={handleScrubEraseStart}
                  onScrubErase={handleScrubErase}
                  isUserEvent={isUserEvent}
                  onOpenStickyModal={(x, y) => {
                    setStickyInput("");
                    setStickyModal({ x, y, initialText: "" });
                  }}
                  onOpenTableModal={() => setTableModal({})}
                  onOpenChartModal={() => setChartModal({})}
                  onOpenMindmapModal={() => setMindmapGroupId(nextId("mmgrp"))}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  canUndo={undoStack.length > 0}
                  canRedo={redoStack.length > 0}
                  onClearBoard={() => {
                    void triggerDusterWipe().then(() => {
                      mutateEvents(() => []);
                    });
                  }}
                />
                {lesson.draw_events.length === 0 &&
                  lesson.captions.length === 0 &&
                  !isWiping && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                      <div className="pointer-events-auto max-w-sm rounded-2xl border border-zinc-300 bg-white/95 backdrop-blur-md p-6 text-center shadow-xl space-y-3">
                        <h3 className="text-sm font-bold text-zinc-900">
                          Upload a PDF or Ask Any Question
                        </h3>
                        <p className="text-xs text-zinc-600 leading-relaxed">
                          Import your handwritten notes or textbook PDF, or type any topic in the box below to generate a live whiteboard lesson.
                        </p>
                        <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition">
                          <FileUp className="h-4 w-4" />
                          Upload PDF
                          <input
                            type="file"
                            accept="application/pdf"
                            onChange={handlePdfUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  )}
              </div>
              <div className="w-1/2 h-full pl-1.5 relative">
                <RoughBoard
                  events={doubtEvents}
                  currentTimeMs={lesson.duration_ms}
                  isFullscreen={isFullscreen}
                  title="Doubt Board — Isolated Side-Quest"
                  subtitle={doubtAnswer}
                />
                {selectedFigure && (
                  <div className="absolute bottom-16 right-5 rounded-xl border border-zinc-300 bg-white/95 p-2 shadow-xl max-w-[180px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`data:image/png;base64,${selectedFigure.image_base64}`}
                      alt={selectedFigure.label}
                      className="max-h-24 w-full object-contain rounded"
                    />
                    <p className="mt-1 text-[10px] font-medium text-zinc-700 truncate">
                      {selectedFigure.label}
                    </p>
                  </div>
                )}
              </div>
            </motion.div>

            {/* Fullscreen Board Switcher (Main <-> Doubt) */}
            {isFullscreen && (
              <div className="absolute top-3 left-4 z-30 inline-flex rounded-xl border border-zinc-300 bg-white/95 backdrop-blur-md p-1 text-xs shadow-lg">
                <button
                  type="button"
                  onClick={() => setActiveBoard("main")}
                  className={`px-3 py-1 rounded-lg font-medium transition ${
                    activeBoard === "main"
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  Main Board
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setActiveBoard("doubt");
                  }}
                  className={`px-3 py-1 rounded-lg font-medium transition ${
                    activeBoard === "doubt"
                      ? "bg-blue-600 text-white"
                      : "text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  Doubt Board
                </button>
              </div>
            )}

            {/* YouTube-Style Auto-Hiding Bottom Overlay Controls */}
            <AnimatePresence>
              {controlsVisible && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.18 }}
                  className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-zinc-950/90 via-zinc-950/65 to-transparent px-4 pt-6 pb-2.5 flex flex-col gap-1.5"
                >
                  <input
                    type="range"
                    min={0}
                    max={lesson.duration_ms}
                    step={100}
                    value={currentTimeMs}
                    onChange={(e) => setCurrentTimeMs(Number(e.target.value))}
                    className="w-full h-1.5 accent-red-500 cursor-pointer"
                  />

                  <div className="flex items-center justify-between gap-2 text-white">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={togglePlayPause}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1 text-xs font-semibold transition"
                        title="Play / Pause (Space)"
                      >
                        {isPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => skipBy(-10000)}
                        className="inline-flex items-center gap-0.5 rounded-lg hover:bg-white/15 px-2 py-1 text-[11px] font-medium transition"
                        title="Back 10s"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        10s
                      </button>

                      <button
                        type="button"
                        onClick={() => skipBy(10000)}
                        className="inline-flex items-center gap-0.5 rounded-lg hover:bg-white/15 px-2 py-1 text-[11px] font-medium transition"
                        title="Forward 10s"
                      >
                        10s
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setVoiceEnabled((v) => !v)}
                        className="rounded-lg hover:bg-white/15 p-1.5 transition"
                        title={`Voice ${voiceEnabled ? "On" : "Muted"} (${ttsProvider})`}
                      >
                        {voiceEnabled ? (
                          <Volume2 className="h-3.5 w-3.5" />
                        ) : (
                          <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
                        )}
                      </button>

                      <span className="ml-1 text-[11px] font-mono text-zinc-200">
                        {formatTime(currentTimeMs)} / {formatTime(lesson.duration_ms)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 relative">
                      <button
                        type="button"
                        onClick={() => setShowCaptions((c) => !c)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                          showCaptions
                            ? "bg-white/25 text-white underline decoration-red-500 decoration-2 underline-offset-4"
                            : "text-zinc-300 hover:bg-white/15"
                        }`}
                        title="Toggle Captions (CC)"
                      >
                        <Captions className="h-3.5 w-3.5" />
                        CC
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowSpeedMenu((s) => !s)}
                          className="inline-flex items-center gap-1 rounded-lg hover:bg-white/15 px-2 py-1 text-[11px] font-mono font-semibold transition"
                          title="Playback Speed"
                        >
                          <Gauge className="h-3.5 w-3.5" />
                          {speed}x
                        </button>

                        {showSpeedMenu && (
                          <div className="absolute right-0 bottom-9 z-30 rounded-xl border border-zinc-700 bg-zinc-950/95 p-1 shadow-xl flex flex-col min-w-[72px]">
                            {SPEEDS.map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => {
                                  setSpeed(s);
                                  setShowSpeedMenu(false);
                                }}
                                className={`rounded-lg px-2.5 py-1 text-left text-xs font-mono transition ${
                                  speed === s
                                    ? "bg-blue-600 text-white font-semibold"
                                    : "text-zinc-300 hover:bg-zinc-800"
                                }`}
                              >
                                {s}x
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void toggleFullscreen()}
                        className="rounded-lg hover:bg-white/15 p-1.5 transition"
                        title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                      >
                        {isFullscreen ? (
                          <Minimize2 className="h-3.5 w-3.5" />
                        ) : (
                          <Maximize2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Ask / Mic Bar */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-2.5 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAskDoubt();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative flex-1 min-w-[200px]">
                <HelpCircle className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={doubtInput}
                  onChange={(e) => setDoubtInput(e.target.value)}
                  placeholder="Ask a doubt or say 'explain ... with an example'..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 transition"
                />
              </div>

              <button
                type="button"
                onClick={toggleMicInterrupt}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  micStatus === "speaking"
                    ? "border-red-500 bg-red-500/20 text-red-200 animate-pulse"
                    : micStatus === "transcribing"
                      ? "border-amber-500 bg-amber-500/20 text-amber-200"
                      : isMicListening
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                        : "border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                }`}
                title="Toggle live microphone speech recognition"
              >
                {isMicListening ? (
                  <Mic className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <MicOff className="h-3.5 w-3.5 text-zinc-400" />
                )}
                {micStatus === "speaking"
                  ? "Listening..."
                  : micStatus === "transcribing"
                    ? "Transcribing..."
                    : isMicListening
                      ? "Mic On"
                      : "Mic"}
              </button>

              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white transition"
              >
                <Send className="h-3.5 w-3.5" />
                Ask
              </button>
            </form>
          </div>

          {/* Fixed-Height Live Captions Bar (toggled via CC button) */}
          {showCaptions && (
            <div className="h-[68px] shrink-0 overflow-y-auto rounded-2xl border border-zinc-800/90 bg-zinc-900/50 px-4 py-2.5 flex items-start justify-between gap-3">
              <p className="text-sm leading-relaxed flex flex-wrap gap-x-1 flex-1">
                {activeCaptionWords.map((w, idx) => {
                  const isCurrentWord =
                    currentTimeMs >= w.startMs && currentTimeMs < w.endMs;
                  const isSpoken = currentTimeMs >= w.endMs;
                  return (
                    <button
                      key={`${activeCaption.id}-w-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveBoard("main");
                        setCurrentTimeMs(w.startMs);
                      }}
                      className={`rounded px-0.5 transition text-left ${
                        isCurrentWord
                          ? "bg-blue-500/35 text-white font-semibold"
                          : isSpoken
                            ? "text-zinc-100 hover:text-blue-300"
                            : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      title="Click word to jump here"
                    >
                      {w.word}
                    </button>
                  );
                })}
              </p>
              <span className="text-[11px] rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 px-2.5 py-0.5 font-medium shrink-0">
                {activeCaption.speaker}
              </span>
            </div>
          )}
        </section>

        {/* Smooth Slide-Over Resizable Side Reference Docs Panel */}
        <AnimatePresence initial={false}>
          {showRefDocs && (
            <motion.aside
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
              style={{ width: refDocsWidth }}
              className="relative w-full lg:w-auto shrink-0 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-4 flex flex-col gap-3 min-h-0"
            >
              {/* Drag Handle on Left Edge to Resize Ref Docs & Board */}
              <div
                onMouseDown={(e) => startPanelResize("refDocs", e.clientX, refDocsWidth)}
                className="hidden lg:block absolute top-2 bottom-2 -left-1.5 w-2 cursor-col-resize rounded-full hover:bg-amber-400/50 transition"
                title="Drag to resize Reference Docs & Board"
              />
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                  Side Reference Docs
                </h2>
                <button
                  type="button"
                  onClick={() => setShowRefDocs(false)}
                  className="text-zinc-400 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="cursor-pointer rounded-xl border border-dashed border-zinc-700 hover:border-amber-400/60 bg-zinc-950/60 px-3 py-2.5 text-center text-xs text-zinc-300 transition">
                + Open Excel, Word, PPT, CSV, or PDF
                <input
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv,.docx,.doc,.pptx,.ppt,.pdf,.txt,.md"
                  onChange={handleOpenReferenceDoc}
                  className="hidden"
                />
              </label>

              {refDocs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {refDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setActiveRefDocId(doc.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] truncate max-w-[140px] border transition ${
                        activeRefDocId === doc.id
                          ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                      title={doc.name}
                    >
                      {doc.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-300">
                {(() => {
                  const activeDoc = refDocs.find((d) => d.id === activeRefDocId);
                  if (!activeDoc) {
                    return (
                      <p className="text-zinc-500">
                        Open Microsoft Excel, Word, PowerPoint, CSV, or PDF files to view them alongside your whiteboard.
                      </p>
                    );
                  }
                  if (activeDoc.kind === "pdf" && activeDoc.url) {
                    return (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>Scroll or zoom PDF</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPdfZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                              className="rounded border border-zinc-700 px-1.5 py-0.5 hover:bg-zinc-800"
                            >
                              -
                            </button>
                            <span className="font-mono">{Math.round(pdfZoom * 100)}%</span>
                            <button
                              type="button"
                              onClick={() => setPdfZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                              className="rounded border border-zinc-700 px-1.5 py-0.5 hover:bg-zinc-800"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <div className="overflow-auto h-[390px] rounded border border-zinc-800 bg-zinc-900">
                          <iframe
                            src={`${activeDoc.url}#toolbar=1&navpanes=0`}
                            title={activeDoc.name}
                            style={{
                              width: `${Math.round(pdfZoom * 100)}%`,
                              height: `${Math.round(pdfZoom * 390)}px`,
                            }}
                            className="bg-white"
                          />
                        </div>
                      </div>
                    );
                  }
                  if (activeDoc.kind === "csv" && activeDoc.csvRows) {
                    const [header, ...rows] = activeDoc.csvRows;
                    return (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          {header && (
                            <thead>
                              <tr className="bg-zinc-900 text-zinc-200">
                                {header.map((h, i) => (
                                  <th key={i} className="border border-zinc-800 px-2 py-1 font-semibold">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                          )}
                          <tbody>
                            {rows.map((r, rIdx) => (
                              <tr key={rIdx} className="hover:bg-zinc-900/50">
                                {r.map((cell, cIdx) => (
                                  <td key={cIdx} className="border border-zinc-800/80 px-2 py-1 text-zinc-300">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  if (activeDoc.kind === "text") {
                    return (
                      <pre className="whitespace-pre-wrap font-mono text-[11px] text-zinc-200">
                        {activeDoc.textContent}
                      </pre>
                    );
                  }
                  return (
                    <div className="space-y-3 py-6 text-center">
                      <FileText className="h-8 w-8 mx-auto text-amber-400" />
                      <div>
                        <p className="font-semibold text-zinc-100">{activeDoc.name}</p>
                        <p className="text-[11px] text-zinc-400">{activeDoc.sizeLabel}</p>
                      </div>
                      {activeDoc.url && (
                        <a
                          href={activeDoc.url}
                          download={activeDoc.name}
                          className="inline-block rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs text-zinc-100 transition"
                        >
                          Open / Download File
                        </a>
                      )}
                    </div>
                  );
                })()}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </main>

      {/* Sticky Note Modal */}
      {stickyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = stickyInput.trim();
              if (!clean) return;
              if (stickyModal.editId) {
                mutateEvents(
                  (prev) =>
                    prev.map((ev) =>
                      ev.id === stickyModal.editId && ev.type === "sticky"
                        ? { ...ev, text: clean }
                        : ev
                    ),
                  `- **Edited Sticky Note:** ${clean}`
                );
              } else {
                mutateEvents(
                  (prev) => [
                    ...prev,
                    {
                      id: nextId("sticky"),
                      timeMs: 0,
                      type: "sticky",
                      x: stickyModal.x,
                      y: stickyModal.y,
                      text: clean,
                      color: "black",
                    },
                  ],
                  `- **Sticky Note:** ${clean}`
                );
              }
              setStickyModal(null);
            }}
            className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-zinc-950 p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <StickyNote className="h-3.5 w-3.5" />
                {stickyModal.editId ? "Edit Sticky Note" : "Add Sticky Note"}
              </h3>
              <button
                type="button"
                onClick={() => setStickyModal(null)}
                className="text-zinc-400 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              autoFocus
              rows={3}
              value={stickyInput}
              onChange={(e) => setStickyInput(e.target.value)}
              placeholder="Write your note (you can drag it anywhere on the board)..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 p-2.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStickyModal(null)}
                className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-1.5 text-xs font-semibold text-zinc-950"
              >
                Save Note
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Box Modal */}
      {editBoxModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutateEvents((prev) =>
                prev.map((ev) =>
                  ev.id === editBoxModal.id && ev.type === "box"
                    ? { ...ev, label: editBoxModal.label }
                    : ev
                )
              );
              setEditBoxModal(null);
            }}
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Edit Node Label
            </h3>
            <input
              autoFocus
              value={editBoxModal.label}
              onChange={(e) =>
                setEditBoxModal({ ...editBoxModal, label: e.target.value })
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditBoxModal(null)}
                className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Update
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Table Builder Modal */}
      {tableModal && (
        <TableBuilderModal
          initialTitle={tableModal.title}
          initialHeaders={tableModal.headers}
          initialRows={tableModal.rows}
          onClose={() => setTableModal(null)}
          onSave={(tableTitle, headers, rows) => {
            const mdTable = `| ${headers.join(" | ")} |\n| ${headers
              .map(() => "---")
              .join(" | ")} |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`;
            if (tableModal.editId) {
              mutateEvents((prev) =>
                prev.map((ev) =>
                  ev.id === tableModal.editId && ev.type === "table"
                    ? { ...ev, title: tableTitle, headers, rows }
                    : ev
                )
              );
            } else {
              mutateEvents(
                (prev) => [
                  ...prev,
                  {
                    id: nextId("tbl"),
                    timeMs: 0,
                    type: "table",
                    x: 45,
                    y: 250,
                    title: tableTitle,
                    headers,
                    rows,
                    color: "black",
                  },
                ],
                `### ${tableTitle}\n${mdTable}`
              );
            }
            setTableModal(null);
          }}
        />
      )}

      {/* Chart Builder Modal */}
      {chartModal && (
        <ChartBuilderModal
          initialTitle={chartModal.title}
          initialChartType={chartModal.chartType}
          initialBars={chartModal.bars}
          onClose={() => setChartModal(null)}
          onSave={(data) => {
            if (chartModal.editId) {
              mutateEvents((prev) =>
                prev.map((ev) =>
                  ev.id === chartModal.editId && ev.type === "chart"
                    ? { ...ev, ...data }
                    : ev
                )
              );
            } else {
              mutateEvents(
                (prev) => [
                  ...prev,
                  {
                    id: nextId("cht"),
                    timeMs: 0,
                    type: "chart",
                    x: 480,
                    y: 235,
                    ...data,
                  },
                ],
                `- **Chart (${data.chartType}):** ${data.title} (${data.bars
                  .map((b) => `${b.label}: ${b.value}`)
                  .join(", ")})`
              );
            }
            setChartModal(null);
          }}
        />
      )}

      {/* Interactive Mindmap Builder */}
      {mindmapGroupId && (
        <MindmapBuilderModal
          onClose={() => setMindmapGroupId(null)}
          onAddMainNode={(label) => {
            mutateEvents(
              (prev) => [
                ...prev,
                {
                  id: nextId("mm-root"),
                  timeMs: 0,
                  type: "box",
                  x: 270,
                  y: 120,
                  w: 220,
                  h: 56,
                  label,
                  color: "black",
                  fill: true,
                  groupId: mindmapGroupId,
                },
              ],
              `### Mindmap: ${label}`
            );
          }}
          onAddChildNode={(label, idx) => {
            const root = lesson.draw_events.find(
              (ev) =>
                ev.type === "box" && ev.groupId === mindmapGroupId
            );
            const rootCx = root && root.type === "box" ? root.x + root.w / 2 : 380;
            const rootBottom = root && root.type === "box" ? root.y + root.h : 176;
            const targetX = rootCx - 310 + (idx % 3) * 215;
            const targetY = rootBottom + 55 + Math.floor(idx / 3) * 90;
            mutateEvents(
              (prev) => [
                ...prev,
                {
                  id: nextId("mm-arr"),
                  timeMs: 0,
                  type: "arrow",
                  from: [rootCx, rootBottom],
                  to: [targetX + 95, targetY],
                  color: "blue",
                  groupId: mindmapGroupId,
                },
                {
                  id: nextId("mm-node"),
                  timeMs: 0,
                  type: "box",
                  x: targetX,
                  y: targetY,
                  w: 190,
                  h: 54,
                  label,
                  color: "green",
                  fill: true,
                  groupId: mindmapGroupId,
                },
              ],
              `- **Mindmap Branch:** ${label}`
            );
          }}
        />
      )}

      <StudyPackModal
        isOpen={showStudyPack}
        onClose={() => setShowStudyPack(false)}
        studyPack={studyPack}
        isLoading={isLoadingStudyPack}
        onDownloadPdf={handleDownloadStudyPackPdf}
      />
    </div>
  );
}
