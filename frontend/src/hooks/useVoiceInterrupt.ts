"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceInterruptStatus =
  | "idle"
  | "listening"
  | "speaking"
  | "transcribing"
  | "error";

interface UseVoiceInterruptOptions {
  apiBase: string;
  language?: "en" | "hi" | "te";
  onInterruptStart: () => void;
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function useVoiceInterrupt({
  apiBase,
  language = "en",
  onInterruptStart,
  onTranscript,
  onError,
}: UseVoiceInterruptOptions) {
  const [status, setStatus] = useState<VoiceInterruptStatus>("idle");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeRef = useRef(false);
  const callbacksRef = useRef({ onInterruptStart, onTranscript, onError });

  useEffect(() => {
    callbacksRef.current = { onInterruptStart, onTranscript, onError };
  }, [onInterruptStart, onTranscript, onError]);

  const stopListening = useCallback(() => {
    activeRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  const startListening = useCallback(async () => {
    if (activeRef.current) return;
    if (typeof window === "undefined") return;

    // Request mic permission first so browser prompts cleanly
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
    } catch {
      setStatus("error");
      callbacksRef.current.onError?.(
        "Microphone access denied. Please allow mic permission in your browser."
      );
      return;
    }

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).webkitSpeechRecognition;

    if (SpeechRecCtor) {
      activeRef.current = true;
      setStatus("listening");
      const rec = new SpeechRecCtor();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang =
        language === "hi" ? "hi-IN" : language === "te" ? "te-IN" : "en-US";

      rec.onspeechstart = () => {
        setStatus("speaking");
        callbacksRef.current.onInterruptStart();
      };

      rec.onresult = (event) => {
        const lastIdx = event.results.length - 1;
        const transcript = event.results[lastIdx]?.[0]?.transcript?.trim();
        if (transcript) {
          setStatus("transcribing");
          callbacksRef.current.onTranscript(transcript);
          setStatus(activeRef.current ? "listening" : "idle");
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          stopListening();
          callbacksRef.current.onError?.("Microphone permission blocked by browser.");
        }
      };

      rec.onend = () => {
        if (activeRef.current) {
          try {
            rec.start();
          } catch {
            stopListening();
          }
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        stopListening();
      }
      return;
    }

    // Fallback for browsers without SpeechRecognition: try MediaRecorder -> /api/stt
    try {
      activeRef.current = true;
      setStatus("listening");
      const recorder = new MediaRecorder(streamRef.current!);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        if (chunks.length === 0) return;
        setStatus("transcribing");
        try {
          const blob = new Blob(chunks, { type: "audio/webm" });
          const formData = new FormData();
          formData.append("file", blob, "interrupt.webm");
          const res = await fetch(`${apiBase}/api/stt`, {
            method: "POST",
            body: formData,
          });
          if (res.ok) {
            const data = await res.json();
            if (data.text) callbacksRef.current.onTranscript(data.text);
          }
        } catch {
          callbacksRef.current.onError?.("Voice transcription unavailable.");
        } finally {
          setStatus("idle");
        }
      };
      callbacksRef.current.onInterruptStart();
      recorder.start();
      setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
        stopListening();
      }, 5000);
    } catch {
      stopListening();
      callbacksRef.current.onError?.("Speech recognition is not supported in this browser.");
    }
  }, [apiBase, language, stopListening]);

  const toggleListening = useCallback(() => {
    if (status === "idle" || status === "error") {
      void startListening();
    } else {
      stopListening();
    }
  }, [status, startListening, stopListening]);

  return {
    status,
    isListening: status !== "idle" && status !== "error",
    startListening,
    stopListening,
    toggleListening,
  };
}
