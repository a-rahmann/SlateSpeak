# SlateSpeak — Product Roadmap

## Platform Strategy: Web-First + Installable PWA (Optional Native Wrapper)
- **Primary Delivery:** Next.js Web App + Installable PWA (works on Desktop, Android, and iOS from one codebase, supports camera uploads, mic interruption, and offline IndexedDB caching).
- **Optional Native Packaging:** Wrap the exact same frontend with **Capacitor** (for `.apk` / iOS) or **Tauri** (for Windows `.exe`) in Phase 4 without rewriting UI code.

---

## Phase 1: Core Dual-Board Player & PDF Ingestion (Completed)
- [x] FastAPI backend with PyMuPDF + OpenCV CLAHE lighting cleanup for handwritten/shaded PDFs.
- [x] Next.js + Rough.js hand-drawn whiteboard with purposeful color-coding (Black, Blue, Green, Red).
- [x] Smooth Framer Motion spring transition between **Main Lesson Board** and **Doubt Board**.
- [x] Playback controls, chapters, Mode/Tutor selectors, and YouTube-style auto-hiding player with CC, Speed menu, and Fullscreen.

## Phase 2: Real-Time Vision LLM & Voice Engine (Completed)
- [x] **PR #2 — Progressive Vision Pipeline:** Stream pages 1–3 first while indexing remaining pages in background via SSE; extract & crop textbook figures cleanly; collision-free vertical grid + auto-scroll.
- [x] **PR #3 — Multi-Host TTS + Word-Level Sync:** Cartesia / ElevenLabs / Google Cloud TTS / Web Speech fallback with sentence-complete sync and clickable word-level captions.
- [x] **PR #4 — Live Mic Interruption (STT):** Browser `SpeechRecognition` + `MediaRecorder` → `/api/stt` (Groq Whisper / Vertex-Gemini Audio) for hands-free doubts and voice sticky notes.

## Phase 3: Full Study Suite, Interactive Canvas & Cloud/Offline Sync
- [x] **PR #5 — Auto Study Pack:** Structured Markdown/PDF notes (including Doubt-Board Q&A), comparison tables, interactive flashcards, and viva quizzes.
- [x] **PR #5.5 — Interactive Canvas, Direct Topic Explainer & Multilingual Voice:**
  - Encircle-to-ask lasso, movable/editable Sticky Notes, freehand Pen, tight-tip Eraser + `Ctrl+Z`/`Ctrl+Y`, dynamic Table Builder, Chart Builder (Column/H-Bar/Line/100% Pie), grouped Mindmap Builder, unlimited Pan & Touchpad Zoom, `.svg` export, and scribbling Duster animation.
  - Direct topic explanation (`/api/explain`) + automatic example detection + Google Search grounding.
  - **English Board + Hindi (Hinglish) / Telugu (Tenglish) Voice** mode keeping technical keywords in English.
  - Resizable **Notes** (left) and **Side Reference Docs** (right) panels for Excel/CSV/Word/PPT/PDF.
- [x] **PR #6A — IndexedDB Offline Cache & GCP Adapter:** Auto-save & restore active lessons across refreshes in IndexedDB (`slatespeak-db`), plus swappable Vertex AI / Cloud TTS / Cloud Run `Dockerfile`.
- [ ] **PR #6B — Cloud Sync & Auth:** Sync lessons, PDFs, and notes across devices (Firestore + GCS or Supabase).

## Phase 4: Clay Theme, PWA & Launch Showcase
- [ ] **PR #7 — Clay Main Theme + Mobile PWA & `.apk`:** "Matcha & Parchment" Clay main theme with Focused Mode toggle, `manifest.json` + service worker, and optional Capacitor `.apk`.
- [ ] **PR #8 — Public Launch Pages:** Scroll-triggered Showcase Landing Page (GSAP + Lenis), `/download` install guide page, and `/login` page.
