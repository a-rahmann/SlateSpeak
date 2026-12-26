"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  FileText,
  FileUp,
  FolderOpen,
  GraduationCap,
  HardDrive,
  HelpCircle,
  Image as ImageIcon,
  Languages,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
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
  DEMO_LESSON,
  getWordTimings,
  type DrawEvent,
  type ExtractedFigure,
  type LessonData,
} from "@/data/demoLesson";

type ExplainMode = "quick" | "detailed" | "viva";
type TutorStyle = "storyteller" | "professor" | "duo";
type VoiceLanguage = "en" | "hi" | "te";

interface ReferenceDoc {
  id: string;
  name: string;
  sizeLabel: string;
  kind: "pdf" | "text" | "office";
  url?: string;
  textContent?: string;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

export function SlateSpeakApp() {
  const [lesson, setLesson] = useState<LessonData>(DEMO_LESSON);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [activeBoard, setActiveBoard] = useState<"main" | "doubt">("main");
  const [mode, setMode] = useState<ExplainMode>("detailed");
  const [tutor, setTutor] = useState<TutorStyle>("duo");
  const [language, setLanguage] = useState<VoiceLanguage>("en");
  const [topicPrompt, setTopicPrompt] = useState("");
  const [isExplainingTopic, setIsExplainingTopic] = useState(false);
  const [showRefDocs, setShowRefDocs] = useState(false);
  const [refDocs, setRefDocs] = useState<ReferenceDoc[]>([]);
  const [activeRefDocId, setActiveRefDocId] = useState<string | null>(null);
  const [savedLessons, setSavedLessons] = useState<SavedLessonRecord[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string>("demo-unit-2");
  const [showNotes, setShowNotes] = useState(false);
  const [doubts, setDoubts] = useState<DoubtRecord[]>([]);
  const [showStudyPack, setShowStudyPack] = useState(false);
  const [studyPack, setStudyPack] = useState<StudyPackData | null>(null);
  const [isLoadingStudyPack, setIsLoadingStudyPack] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [ttsProvider, setTtsProvider] = useState<string>("browser-speech");
  const [isSynthesizingAudio, setIsSynthesizingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);
  const idCounterRef = useRef(0);
  const [indexingState, setIndexingState] = useState<{
    status: "idle" | "indexing" | "ready" | "error";
    indexed: number;
    total: number;
    source?: string;
  }>({ status: "idle", indexed: 0, total: 0 });
  const eventSourceRef = useRef<EventSource | null>(null);

  const [doubtInput, setDoubtInput] = useState("");
  const [doubtAnswer, setDoubtAnswer] = useState(
    "Pause or click any diagram on the Main Board to ask a quick question here without cluttering your lesson."
  );
  const [selectedFigure, setSelectedFigure] = useState<ExtractedFigure | null>(null);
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
    void listLessonRecords().then(setSavedLessons);
    return () => {
      eventSourceRef.current?.close();
      audioRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (activeLessonId === "demo-unit-2" && doubts.length === 0) return;
    const timer = setTimeout(() => {
      const record: SavedLessonRecord = {
        id: activeLessonId,
        title: lesson.title,
        updatedAt: Date.now(),
        language,
        lesson,
        doubts,
      };
      void saveLessonRecord(record).then(() => {
        void listLessonRecords().then(setSavedLessons);
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [activeLessonId, lesson, doubts, language]);

  useEffect(() => {
    if (!isPlaying || activeBoard !== "main") return;
    const interval = setInterval(() => {
      setCurrentTimeMs((prev) => {
        const next = prev + 100 * speed;
        if (next >= lesson.duration_ms) {
          setIsPlaying(false);
          return lesson.duration_ms;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, speed, activeBoard, lesson.duration_ms]);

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
        text: "Upload a PDF or press Play to start the lesson.",
      }
    );
  }, [currentTimeMs, lesson.captions]);

  const activeCaptionWords = useMemo(
    () => getWordTimings(activeCaption),
    [activeCaption]
  );

  useEffect(() => {
    const stopAudio = () => {
      if (audioRef.current) {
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
    lastSpokenIdRef.current = activeCaption.id;

    if (activeCaption.audio_base64 && activeCaption.mime_type) {
      const audio = new Audio(
        `data:${activeCaption.mime_type};base64,${activeCaption.audio_base64}`
      );
      audio.playbackRate = speed;
      audioRef.current = audio;
      void audio.play().catch(() => {});
      return;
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
      window.speechSynthesis.speak(utterance);
    }
  }, [
    isPlaying,
    activeBoard,
    voiceEnabled,
    activeCaption.id,
    activeCaption.text,
    activeCaption.speaker,
    activeCaption.audio_base64,
    activeCaption.mime_type,
    speed,
    language,
  ]);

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
      setUploadStatus(
        `Synced dual-host voice & word timestamps (${data.provider})`
      );
    } catch {
      setUploadStatus(
        "Using browser Web Speech duo fallback (start backend with CARTESIA_API_KEY or ELEVENLABS_API_KEY for cloud voices)"
      );
    } finally {
      setIsSynthesizingAudio(false);
    }
  };

  const {
    status: micStatus,
    isListening: isMicListening,
    toggleListening: toggleMicInterrupt,
  } = useVoiceInterrupt({
    apiBase: API_BASE,
    onInterruptStart: () => {
      setIsPlaying(false);
      setActiveBoard("doubt");
      setDoubtAnswer("Listening to your voice question...");
    },
    onTranscript: (text) => {
      const lower = text.toLowerCase();
      if (lower.startsWith("add note") || lower.startsWith("sticky note")) {
        const noteBody = text.replace(/^(add note|sticky note)[:\s]*/i, "").trim();
        if (noteBody) {
          handleAddStickyNote(noteBody, 45, 315);
          return;
        }
      }
      void handleAskDoubt(text);
    },
    onError: (msg) => {
      setUploadStatus(msg);
    },
  });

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
      Math.max(0, Math.min(lesson.duration_ms, prev + deltaMs))
    );
  };

  const handleAddStickyNote = (text: string, x = 45, y = 315) => {
    const clean = text.trim();
    if (!clean) return;
    idCounterRef.current += 1;
    const sticky: DrawEvent = {
      id: `sticky-${idCounterRef.current}`,
      timeMs: currentTimeMs,
      type: "sticky",
      x,
      y,
      text: clean,
      color: "black",
    };
    setLesson((prev) => ({
      ...prev,
      draw_events: [...prev.draw_events, sticky],
    }));
    setUploadStatus(`Added sticky note: "${clean}"`);
  };

  const handleAskDoubt = async (
    questionText?: string,
    figure?: ExtractedFigure | null,
    intent: "doubt" | "example" = "doubt",
    encircledContext = ""
  ) => {
    const q = (questionText ?? doubtInput).trim();
    if (!q) return;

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
          id: `doubt-${Date.now()}`,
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
      // Graceful local fallback when backend is not running
    }

    const fallbackAnswer =
      intent === "example"
        ? `Real-world example for ${currentTopic}: Think of "${q}" like a city traffic controller routing cars safely.`
        : `Quick clarification (${tutor} • ${mode}): "${q}" — Think of this in isolation before jumping back to the main flow.`;
    setDoubtAnswer(fallbackAnswer);
    setDoubts((prev) => [
      ...prev,
      {
        id: `doubt-${Date.now()}`,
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
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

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

      setActiveLessonId(data.session_id ?? `pdf-${Date.now()}`);
      setDoubts([]);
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
          `Playing pages 1–${data.pages_indexed} of ${data.page_count} (${data.filename}) — indexing remaining pages in background...`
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
              `Ready: ${payload.filename} (${payload.page_count}/${payload.page_count} pages indexed via ${payload.source})`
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

  const handleExplainTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const topic = topicPrompt.trim();
    if (!topic) return;
    setIsExplainingTopic(true);
    setUploadStatus(`Generating interactive board for "${topic}"...`);

    try {
      const res = await fetch(`${API_BASE}/api/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, mode, tutor, language }),
      });
      if (!res.ok) throw new Error("Topic explain failed");
      const data: LessonData = await res.json();
      setActiveLessonId(`topic-${Date.now()}`);
      setDoubts([]);
      setLesson(data);
      setCurrentTimeMs(0);
      setActiveBoard("main");
      setIsPlaying(true);
      setTopicPrompt("");
      setUploadStatus(`Interactive lesson ready: ${topic}`);
    } catch {
      const fallbackLesson: LessonData = {
        title: topic,
        duration_ms: 18000,
        chapters: [
          { id: "ft-1", title: `1. ${topic}`, startMs: 0 },
          { id: "ft-2", title: "2. Example & Trade-offs", startMs: 6000 },
        ],
        captions: [
          {
            id: "fc-1",
            speaker: "Host A",
            startMs: 0,
            endMs: 6000,
            text: `Let's explore ${topic} step by step on the interactive whiteboard.`,
          },
          {
            id: "fc-2",
            speaker: "Host B",
            startMs: 6000,
            endMs: 12000,
            text: `Here is how the core mechanism of ${topic} works with a practical example.`,
          },
          {
            id: "fc-3",
            speaker: "Host A",
            startMs: 12000,
            endMs: 18000,
            text: `You can encircle any box, add sticky notes, or ask for an example anytime.`,
          },
        ],
        draw_events: [
          {
            id: "fe-cloud",
            timeMs: 300,
            type: "cloud",
            cx: 380,
            cy: 68,
            rx: 165,
            ry: 38,
            label: topic.slice(0, 28),
            color: "black",
          },
          {
            id: "fe-arr",
            timeMs: 2200,
            type: "arrow",
            from: [380, 108],
            to: [380, 172],
            color: "blue",
          },
          {
            id: "fe-box",
            timeMs: 6200,
            type: "box",
            x: 230,
            y: 176,
            w: 300,
            h: 64,
            label: `Core: ${topic.slice(0, 22)}`,
            color: "green",
            fill: true,
          },
        ],
        notes_markdown: `# ${topic}\n- Interactive offline lesson preview`,
        figures: [],
      };
      setActiveLessonId(`topic-${Date.now()}`);
      setDoubts([]);
      setLesson(fallbackLesson);
      setCurrentTimeMs(0);
      setActiveBoard("main");
      setIsPlaying(true);
      setTopicPrompt("");
      setUploadStatus(`Playing interactive board for "${topic}"`);
    } finally {
      setIsExplainingTopic(false);
    }
  };

  const handleOpenReferenceDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
          id: `ref-${Date.now()}-${file.name}`,
          name: file.name,
          sizeLabel,
          kind: "pdf",
          url: URL.createObjectURL(file),
        });
      } else if (["txt", "md", "csv", "json"].includes(ext)) {
        const textContent = await file.text();
        added.push({
          id: `ref-${Date.now()}-${file.name}`,
          name: file.name,
          sizeLabel,
          kind: "text",
          textContent: textContent.slice(0, 8000),
        });
      } else {
        added.push({
          id: `ref-${Date.now()}-${file.name}`,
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

          <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200">
            <Languages className="h-3.5 w-3.5 text-amber-400" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as VoiceLanguage)}
              className="bg-transparent text-xs text-zinc-200 focus:outline-none"
              aria-label="Voice Language"
              title="Board stays in English; voice teaches in selected language"
            >
              <option value="en" className="bg-zinc-900">Voice: English</option>
              <option value="hi" className="bg-zinc-900">Voice: Hindi (Hinglish)</option>
              <option value="te" className="bg-zinc-900">Voice: Telugu (Tenglish)</option>
            </select>
          </div>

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
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              voiceEnabled
                ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
                : "border-zinc-700 bg-zinc-900 text-zinc-400"
            }`}
            title={`Voice provider: ${ttsProvider}`}
          >
            {voiceEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            {voiceEnabled ? "Voice On" : "Muted"}
          </button>

          <button
            onClick={handleSynthesizeLessonAudio}
            disabled={isSynthesizingAudio}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 px-3 py-1.5 text-xs font-medium transition"
            title="Generate dual-host TTS audio & word timestamps via backend"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            {isSynthesizingAudio ? "Syncing..." : "Sync Voice"}
          </button>

          <button
            onClick={() => setShowNotes((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium transition"
          >
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
            {showNotes ? "Hide Notes" : "Full Notes"}
          </button>

          <button
            onClick={() => setShowRefDocs((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showRefDocs
                ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                : "border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
            }`}
            title="Open Excel, Word, PowerPoint, or PDF reference files on the side"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
            Ref Docs{refDocs.length > 0 ? ` (${refDocs.length})` : ""}
          </button>

          <button
            onClick={handleOpenStudyPack}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            Study Pack
          </button>
        </div>
      </header>

      {uploadStatus && (
        <div className="bg-blue-950/50 border-b border-blue-900/50 px-5 py-1.5 text-xs text-blue-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            {indexingState.status === "indexing" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
            )}
            {uploadStatus}
          </span>
          {indexingState.total > 0 && (
            <span className="font-mono text-[11px] text-blue-300">
              {indexingState.indexed}/{indexingState.total} pages
            </span>
          )}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 max-w-[1440px] w-full mx-auto">
        {/* Left Chapter Sidebar */}
        <aside className="lg:col-span-3 flex flex-col gap-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-3">
              Chapters ({lesson.title})
            </h2>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {lesson.chapters.map((ch) => (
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

          {lesson.figures.length > 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-emerald-400" />
                  Extracted Figures
                </h2>
                <span className="text-[11px] text-zinc-500">
                  {lesson.figures.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                {lesson.figures.map((fig) => (
                  <button
                    key={fig.id}
                    type="button"
                    onClick={() =>
                      handleAskDoubt(`Explain figure: ${fig.label}`, fig)
                    }
                    className="group rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-left hover:border-blue-500/60 transition"
                    title={`Inspect ${fig.label} on Doubt Board`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`data:image/png;base64,${fig.image_base64}`}
                      alt={fig.label}
                      className="h-14 w-full object-contain rounded bg-white"
                    />
                    <p className="mt-1 truncate text-[10px] text-zinc-400 group-hover:text-blue-300">
                      P{fig.page_number}: {fig.label}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {savedLessons.length > 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2 flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5 text-blue-400" />
                Saved Offline ({savedLessons.length})
              </h2>
              <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {savedLessons.map((rec) => (
                  <div
                    key={rec.id}
                    className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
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
                      className="flex-1 text-left truncate"
                      title={rec.title}
                    >
                      {rec.title}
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
                ))}
              </div>
            </div>
          )}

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
              <p className="text-sm leading-relaxed text-zinc-300 flex flex-wrap gap-x-1">
                {activeCaptionWords.map((w, idx) => {
                  const isCurrentWord =
                    currentTimeMs >= w.startMs && currentTimeMs < w.endMs;
                  const isSpoken = currentTimeMs >= w.endMs;
                  return (
                    <span
                      key={`${activeCaption.id}-w-${idx}`}
                      className={
                        isCurrentWord
                          ? "rounded bg-blue-500/30 px-1 text-white font-semibold"
                          : isSpoken
                            ? "text-zinc-100"
                            : "text-zinc-400"
                      }
                    >
                      {w.word}
                    </span>
                  );
                })}
              </p>
            </div>

            {showNotes && (
              <div className="mt-4 pt-3 border-t border-zinc-800">
                <p className="text-xs font-semibold text-emerald-400 mb-1">
                  Auto-Generated Notes Preview
                </p>
                <pre className="text-[11px] text-zinc-300 whitespace-pre-wrap font-sans max-h-44 overflow-y-auto">
                  {lesson.notes_markdown}
                </pre>
              </div>
            )}
          </div>
        </aside>

        {/* Center Dual-Board Viewport */}
        <section
          className={`${
            showRefDocs ? "lg:col-span-6" : "lg:col-span-9"
          } flex flex-col gap-3`}
        >
          {/* Direct Topic Prompt + Board Switch Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2">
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

            <form
              onSubmit={handleExplainTopic}
              className="flex items-center gap-1.5 flex-1 max-w-md"
            >
              <input
                value={topicPrompt}
                onChange={(e) => setTopicPrompt(e.target.value)}
                placeholder="Ask any topic (no PDF needed, e.g. TCP Handshake)..."
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={isExplainingTopic}
                className="rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white"
              >
                {isExplainingTopic ? "Loading..." : "Teach Me"}
              </button>
            </form>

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
                  events={lesson.draw_events}
                  currentTimeMs={currentTimeMs}
                  isPlaying={isPlaying && activeBoard === "main"}
                  title={`Main Board — ${lesson.title}`}
                  subtitle="Click, encircle to ask, draw, or drop sticky notes & charts"
                  onSelectElement={(label) =>
                    handleAskDoubt(`Explain ${label} in simple terms`)
                  }
                  onEncircleAsk={(labels) => {
                    const contextStr = labels.join(", ");
                    const prompt =
                      labels.length > 0
                        ? `Explain the encircled concepts: ${contextStr}`
                        : "Explain the encircled area on the board";
                    void handleAskDoubt(prompt, null, "doubt", contextStr);
                  }}
                  onAddEvent={(ev) =>
                    setLesson((prev) => ({
                      ...prev,
                      draw_events: [...prev.draw_events, ev],
                    }))
                  }
                  onAddStickyPrompt={(x, y) => {
                    const text =
                      doubtInput.trim() || "My Key Point";
                    handleAddStickyNote(text, x, y);
                    if (doubtInput.trim()) setDoubtInput("");
                  }}
                />
              </div>
              <div className="w-1/2 h-full pl-2 relative">
                <RoughBoard
                  events={doubtEvents}
                  currentTimeMs={lesson.duration_ms}
                  title="Doubt Board — Side Explanation"
                  subtitle={doubtAnswer}
                />
                {selectedFigure && (
                  <div className="absolute bottom-3 right-5 rounded-xl border border-zinc-300 bg-white/95 p-2 shadow-lg max-w-[180px]">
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
                  max={lesson.duration_ms}
                  step={100}
                  value={currentTimeMs}
                  onChange={(e) => setCurrentTimeMs(Number(e.target.value))}
                  className="w-full accent-blue-500 cursor-pointer"
                />
                <span className="text-xs font-mono text-zinc-400">
                  {formatTime(lesson.duration_ms)}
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
                title="Toggle hands-free VAD + Groq Whisper mic interruption"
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
                      ? "Mic VAD On"
                      : "Mic VAD Off"}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleAskDoubt("Why is Hybrid Cloud complex to integrate?")
                }
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-2 text-xs text-zinc-300"
                title="Simulate voice interruption without a microphone"
              >
                Demo Ask
              </button>
              <button
                type="button"
                onClick={() => {
                  const q = doubtInput.trim() || activeCaption.text.slice(0, 50);
                  void handleAskDoubt(q, null, "example");
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-2 text-xs font-medium text-amber-200"
                title="Ask for a real-world example"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                Example
              </button>
              <button
                type="button"
                onClick={() => {
                  if (doubtInput.trim()) {
                    handleAddStickyNote(doubtInput);
                    setDoubtInput("");
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-2 text-xs text-yellow-300"
                title="Add typed text as a sticky note on the Main Board"
              >
                <StickyNote className="h-3.5 w-3.5" />
                + Sticky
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

        {/* Side Reference Docs Panel (Excel, Word, PowerPoint, PDF) */}
        {showRefDocs && (
          <aside className="lg:col-span-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 flex flex-col gap-3 max-h-[620px]">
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
                    className={`rounded-lg px-2.5 py-1 text-[11px] truncate max-w-[140px] border ${
                      activeRefDocId === doc.id
                        ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400"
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
                    <iframe
                      src={activeDoc.url}
                      title={activeDoc.name}
                      className="w-full h-[380px] rounded bg-white"
                    />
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
                  <div className="space-y-3 py-4 text-center">
                    <FileText className="h-8 w-8 mx-auto text-amber-400" />
                    <div>
                      <p className="font-semibold text-zinc-100">{activeDoc.name}</p>
                      <p className="text-[11px] text-zinc-400">{activeDoc.sizeLabel}</p>
                    </div>
                    {activeDoc.url && (
                      <a
                        href={activeDoc.url}
                        download={activeDoc.name}
                        className="inline-block rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs text-zinc-100"
                      >
                        Open / Download File
                      </a>
                    )}
                  </div>
                );
              })()}
            </div>
          </aside>
        )}
      </main>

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
