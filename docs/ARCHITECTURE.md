# SlateSpeak — System Architecture

## High-Level Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Frontend (Next.js + PWA + Rough.js)                  │
│  ┌──────────────────────┐  Spring Slide  ┌───────────────────────────┐  │
│  │  Main Lesson Board   │ ◄────────────► │  Doubt & Deep-Dive Board  │  │
│  │ (Timestamped Events) │                │  (Side-Quest Q&A + Crop)  │  │
│  └──────────▲───────────┘                └─────────────▲─────────────┘  │
│             │ Word-Synced Timeline + @ricky0123/vad-web│                │
└─────────────┼──────────────────────────────────────────┼────────────────┘
              │ REST / WebSocket                         │
┌─────────────▼──────────────────────────────────────────▼────────────────┐
│                      FastAPI Backend (Python 3.11)                      │
│  1. PDF Vision Pipeline: PyMuPDF -> OpenCV CLAHE -> Gemini Vision       │
│  2. Director Engine: Dialogue Script + Mode/Tutor + DrawEvent JSON      │
│  3. Voice Engine: Dual-Host TTS (Word Timestamps) + Groq Whisper STT    │
│  4. Study Pack: Notes, Flashcards, Comparison Tables, Viva Quizzes      │
└─────────────┬──────────────────────────────────────────┬────────────────┘
              │                                          │
              ▼                                          ▼
     ┌─────────────────┐                       ┌──────────────────┐
     │ Supabase Cloud  │                       │ Local IndexedDB  │
     │ (Auth, DB, S3)  │                       │ (Offline Cache)  │
     └─────────────────┘                       └──────────────────┘
```

## Key Architectural Decisions
1. **Deterministic Event-Driven Whiteboard:** The LLM never guesses raw pixel coordinates for complex flows. It emits semantic `DrawEvent` JSON (`timeMs`, `type`, `label`, `color`), and the frontend renders/rewinds deterministically in `<1ms`—making `-10s/+10s` skips and `0.75x–2x` speed instant.
2. **Progressive Page Streaming:** Large handwritten PDFs (e.g., 27+ pages) process pages 1–3 immediately so playback starts in seconds while pages 4+ index asynchronously.
3. **Dual-Board State Isolation:** Interruptions never pollute the Main Board. All pause/mic/click-to-ask explanations render on the right-hand Doubt Board and are appended to a dedicated "Doubts & Q&A" section in exported notes.
