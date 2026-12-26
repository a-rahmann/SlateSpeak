"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Layers,
  RotateCw,
  Table2,
  Trophy,
  X,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

export interface DoubtRecord {
  id: string;
  question: string;
  answer: string;
  timestampMs: number;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
}

export interface VivaQuestion {
  id: string;
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface StudyPackData {
  title: string;
  notes_markdown: string;
  comparison_table: {
    headers: string[];
    rows: string[][];
  };
  flashcards: FlashcardItem[];
  viva_quiz: VivaQuestion[];
  source?: string;
}

interface StudyPackModalProps {
  isOpen: boolean;
  onClose: () => void;
  studyPack: StudyPackData | null;
  isLoading: boolean;
  onDownloadPdf: () => void;
}

type TabKey = "notes" | "table" | "flashcards" | "quiz";

export function StudyPackModal({
  isOpen,
  onClose,
  studyPack,
  isLoading,
  onDownloadPdf,
}: StudyPackModalProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("notes");
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(
    {}
  );

  const handleDownloadMarkdown = () => {
    if (!studyPack) return;
    const blob = new Blob([studyPack.notes_markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${studyPack.title.replace(/[^a-z0-9-_]+/gi, "_")}_StudyPack.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const flashcards = studyPack?.flashcards ?? [];
  const safeCardIdx =
    flashcards.length > 0 ? Math.min(cardIndex, flashcards.length - 1) : 0;
  const currentCard = flashcards[safeCardIdx];

  const quiz = studyPack?.viva_quiz ?? [];
  const answeredCount = Object.keys(selectedAnswers).length;
  const score = quiz.reduce(
    (acc, q) => (selectedAnswers[q.id] === q.answer_index ? acc + 1 : acc),
    0
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="w-full max-w-4xl max-h-[88vh] rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl flex flex-col overflow-hidden"
          >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-5 py-3.5 bg-zinc-900/70">
          <div>
            <h2 className="text-base font-bold">
              Auto Study Pack {studyPack ? `— ${studyPack.title}` : ""}
            </h2>
            <p className="text-xs text-zinc-400">
              Notes, Doubt-Board Q&amp;A, Comparison Table, Flashcards &amp; Viva Quiz
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              disabled={!studyPack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 px-3 py-1.5 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Export .md
            </button>
            <button
              type="button"
              onClick={onDownloadPdf}
              disabled={!studyPack}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Export .pdf
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              aria-label="Close Study Pack"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-zinc-800 px-5 py-2 bg-zinc-900/40">
          {(
            [
              { key: "notes", label: "Notes & Doubts", icon: FileText },
              { key: "table", label: "Comparison Table", icon: Table2 },
              { key: "flashcards", label: `Flashcards (${flashcards.length})`, icon: Layers },
              { key: "quiz", label: `Viva Quiz (${quiz.length})`, icon: Trophy },
            ] as const
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === key
                  ? "bg-zinc-100 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {isLoading || !studyPack ? (
            <div className="py-16 text-center text-sm text-zinc-400">
              Generating structured Study Pack...
            </div>
          ) : activeTab === "notes" ? (
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-4">
              <MarkdownRenderer content={studyPack.notes_markdown} />
            </div>
          ) : activeTab === "table" ? (
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-900 text-zinc-300 uppercase">
                  <tr>
                    {studyPack.comparison_table.headers.map((h, idx) => (
                      <th key={idx} className="px-4 py-3 border-b border-zinc-800">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80 bg-zinc-950">
                  {studyPack.comparison_table.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-zinc-900/40">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-4 py-3 text-zinc-200">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeTab === "flashcards" ? (
            currentCard ? (
              <div className="flex flex-col items-center gap-4 py-4">
                <button
                  type="button"
                  onClick={() => setIsFlipped((f) => !f)}
                  className="w-full max-w-xl min-h-[210px] rounded-2xl border border-zinc-700 bg-gradient-to-br from-zinc-900 to-zinc-950 p-6 text-center shadow-lg hover:border-blue-500/60 transition flex flex-col items-center justify-center gap-3"
                >
                  <span className="text-[11px] uppercase tracking-wider text-blue-400 font-semibold">
                    {isFlipped ? "Answer" : "Prompt"} • Card {safeCardIdx + 1} of{" "}
                    {flashcards.length}
                  </span>
                  <p className="text-base font-medium text-zinc-100 leading-relaxed">
                    {isFlipped ? currentCard.back : currentCard.front}
                  </p>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 mt-2">
                    <RotateCw className="h-3 w-3" /> Click card to flip
                  </span>
                </button>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsFlipped(false);
                      setCardIndex((i) => Math.max(0, i - 1));
                    }}
                    disabled={safeCardIdx === 0}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsFlipped(false);
                      setCardIndex((i) => Math.min(flashcards.length - 1, i + 1));
                    }}
                    disabled={safeCardIdx >= flashcards.length - 1}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-zinc-400">No flashcards available.</p>
            )
          ) : (
            <div className="space-y-4">
              {answeredCount > 0 && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center justify-between">
                  <span>
                    Score: <strong>{score}</strong> / {quiz.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedAnswers({})}
                    className="underline hover:text-emerald-200"
                  >
                    Reset Quiz
                  </button>
                </div>
              )}

              {quiz.map((q, qIdx) => {
                const chosen = selectedAnswers[q.id];
                const isAnswered = chosen !== undefined;
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2.5"
                  >
                    <p className="text-sm font-semibold text-zinc-100">
                      {qIdx + 1}. {q.question}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const isCorrect = optIdx === q.answer_index;
                        const isSelected = chosen === optIdx;
                        let style =
                          "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600";
                        if (isAnswered && isCorrect) {
                          style =
                            "border-emerald-500/70 bg-emerald-500/15 text-emerald-200";
                        } else if (isAnswered && isSelected && !isCorrect) {
                          style = "border-red-500/70 bg-red-500/15 text-red-200";
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setSelectedAnswers((prev) => ({
                                ...prev,
                                [q.id]: optIdx,
                              }))
                            }
                            className={`rounded-lg border px-3 py-2 text-left text-xs transition flex items-center justify-between gap-2 ${style}`}
                          >
                            <span>{opt}</span>
                            {isAnswered && isCorrect && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {isAnswered && (
                      <p className="text-xs text-zinc-400 pt-1">
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
