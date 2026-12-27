# SlateSpeak — System Architecture

## High-Level Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Frontend (Next.js + Rough.js + Framer)               │
│  ┌──────────────────────┐  Spring Slide  ┌───────────────────────────┐  │
│  │  Main Lesson Board   │ ◄────────────► │  Doubt & Deep-Dive Board  │  │
│  │ (Auto-Scroll Canvas) │                │  (Side-Quest Q&A + Crop)  │  │
│  └──────────▲───────────┘                └─────────────▲─────────────┘  │
│             │ Word-Synced Timeline + SpeechRec / Mic   │                │
└─────────────┼──────────────────────────────────────────┼────────────────┘
              │ REST / SSE                               │
┌─────────────▼──────────────────────────────────────────▼────────────────┐
│                      FastAPI Backend (Python 3.11)                      │
│  1. PDF Pipeline (pdf_processor.py): PyMuPDF -> OpenCV CLAHE -> Crop    │
│  2. Vision Director (vision_pipeline.py): Multi-Model Gemini + Search   │
│  3. Voice Engines:                                                      │
│     • TTS (tts_engine.py): Cartesia / ElevenLabs / Cloud TTS / WebSpeech│
│     • STT (stt_engine.py): Groq Whisper / Vertex-Gemini Multimodal Audio│
│  4. Study Pack (study_pack.py): Notes, Tables, Flashcards, Viva, PDF    │
│  5. Swappable AI Client (gcp_client.py): Vertex AI (GCP) or API Key   │
└─────────────┬──────────────────────────────────────────┬────────────────┘
              │                                          │
              ▼                                          ▼
     ┌─────────────────┐                       ┌──────────────────┐
     │ GCP / Cloud Run │                       │ Local IndexedDB  │
     │ (Optional Sync) │                       │ (Offline Cache)  │
     └─────────────────┘                       └──────────────────┘
```

## Key Architectural Decisions
1. **Deterministic Event-Driven Whiteboard:** The LLM emits semantic `DrawEvent` JSON (`timeMs`, `type`, `label`, `color`, `table`, `chart`, `sticky`, `path`), and `vision_pipeline.py` enforces a collision-free 3-column vertical grid (`chunk_base_y = chunk_index * 2400`, `row_idx * 380`). The frontend renders and scrubs deterministically in `<1ms`, with automatic vertical scroll-down as new sections appear.
2. **Progressive Page Streaming:** Pages 1–3 process immediately for fast startup while remaining pages index in 6-page background chunks over Server-Sent Events (`/api/sessions/{id}/stream`).
3. **Swappable Cloud & Free-Tier AI (`gcp_client.py`):** Setting `GOOGLE_CLOUD_PROJECT` routes Vision, `gemini-pro-latest` viva doubts, Google Search grounding, Cloud TTS, and Gemini Audio STT through Vertex AI (GCP credits). Leaving it unset uses `GEMINI_API_KEY` with automatic quota fallback (`gemini-3.5-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-flash-latest` → `gemini-flash-lite-latest`).
4. **Dual-Board State Isolation:** Interruptions (via text, Mic, clicking a diagram, or Encircle lasso) never pollute the Main Board—they render on the Doubt Board and are appended to the Study Pack's `## Doubts & Q&A` section.
5. **Offline-First Persistence (`lessonStore.ts`):** Active lessons, user drawings/sticky notes, doubts, and playback timestamps persist automatically in browser **IndexedDB** (`slatespeak-db`) + `localStorage` across refreshes.
