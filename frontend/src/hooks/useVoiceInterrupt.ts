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
  onInterruptStart: () => void;
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
}

interface MicVADInstance {
  start: () => void;
  pause: () => void;
  destroy: () => void;
}

function encodeWav16k(samples: Float32Array, sampleRate = 16000): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function useVoiceInterrupt({
  apiBase,
  onInterruptStart,
  onTranscript,
  onError,
}: UseVoiceInterruptOptions) {
  const [status, setStatus] = useState<VoiceInterruptStatus>("idle");
  const vadRef = useRef<MicVADInstance | null>(null);
  const callbacksRef = useRef({ onInterruptStart, onTranscript, onError });

  useEffect(() => {
    callbacksRef.current = { onInterruptStart, onTranscript, onError };
  }, [onInterruptStart, onTranscript, onError]);

  const stopListening = useCallback(() => {
    if (vadRef.current) {
      try {
        vadRef.current.pause();
        vadRef.current.destroy();
      } catch {
        // Ignore cleanup errors on already-closed AudioContext
      }
      vadRef.current = null;
    }
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  const startListening = useCallback(async () => {
    if (vadRef.current) return;
    try {
      setStatus("listening");
      const { MicVAD } = await import("@ricky0123/vad-web");
      const vad = await MicVAD.new({
        positiveSpeechThreshold: 0.75,
        negativeSpeechThreshold: 0.45,
        redemptionMs: 500,
        onSpeechStart: () => {
          setStatus("speaking");
          callbacksRef.current.onInterruptStart();
        },
        onSpeechEnd: async (audio: Float32Array) => {
          setStatus("transcribing");
          try {
            const wavBlob = encodeWav16k(audio, 16000);
            const formData = new FormData();
            formData.append("file", wavBlob, "interrupt.wav");

            const res = await fetch(`${apiBase}/api/stt`, {
              method: "POST",
              body: formData,
            });
            if (!res.ok) throw new Error("STT request failed");
            const data = await res.json();
            if (data.text) {
              callbacksRef.current.onTranscript(data.text);
            } else if (data.error) {
              callbacksRef.current.onError?.(data.error);
            }
          } catch {
            callbacksRef.current.onError?.(
              "Could not reach /api/stt (set GROQ_API_KEY in backend/.env for Whisper transcription)"
            );
          } finally {
            setStatus(vadRef.current ? "listening" : "idle");
          }
        },
      });
      vadRef.current = vad;
      vad.start();
    } catch {
      setStatus("error");
      callbacksRef.current.onError?.(
        "Microphone permission denied or VAD failed to initialize"
      );
    }
  }, [apiBase]);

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
