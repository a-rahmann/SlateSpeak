# SlateSpeak — Product Roadmap

## Platform Strategy: Web-First + Installable PWA (Optional Native Wrapper)
- **Primary Delivery:** Next.js Web App + Installable PWA (works on Desktop, Android, and iOS from one codebase, supports camera uploads, mic interruption, and offline session caching).
- **Optional Native Packaging:** Wrap the exact same frontend with **Capacitor** (for `.apk` / iOS) or **Tauri** (for a lightweight Windows `.exe`) in Phase 4 without rewriting UI code.

---

## Phase 1: Core Dual-Board Player & PDF Ingestion (Current — PR #1)
- [x] FastAPI backend with PyMuPDF + OpenCV CLAHE lighting cleanup for handwritten/shaded PDFs.
- [x] Next.js + Rough.js hand-drawn whiteboard with purposeful color-coding (Black, Blue, Green, Red).
- [x] Smooth Framer Motion spring transition between **Main Lesson Board** and **Doubt Board**.
- [x] Full playback controls: Play/Pause, `-10s / +10s` skip, `0.75x–2x` speed, live captions, chapters, and Mode/Tutor selectors.

## Phase 2: Real-Time Vision LLM & Voice Engine (Completed)
- [x] **PR #2 — Progressive Vision Pipeline:** Stream pages 1–3 to Gemini Vision first (~5s startup) while indexing remaining pages in background; extract & crop textbook figures cleanly.
- [x] **PR #3 — Multi-Host TTS + Word-Level Sync:** Generate two-host audio (Cartesia / ElevenLabs / Web Speech fallback) with word-level timestamps driving `RoughBoard` animations.
- [x] **PR #4 — Live Mic Interruption (VAD + STT):** Integrate `@ricky0123/vad-web` + Groq Whisper so speaking into the mic pauses playback in <100ms, glides to the Doubt Board, answers, and resumes seamlessly.

## Phase 3: Full Study Suite, Interactive Canvas & Cloud Sync
- [x] **PR #5 — Auto Study Pack:** Generate structured Markdown/PDF notes (including Doubt-Board Q&A), comparison tables, flashcards, and viva quizzes.
- [x] **PR #5.5 — Interactive Canvas, Direct Topic Explainer & Multilingual Voice:**
  - Encircle-to-ask lasso on the board, user sticky notes (via click, text, or voice), freehand pen, tables, charts, formulas, mindmap nodes, and live animated diagram flows.
  - Direct **Explain Any Topic** prompt (no PDF required) + **Example** button for instant analogies.
  - **English Board + Hindi (Hinglish) / Telugu (Tenglish) Voice** mode keeping technical keywords in English.
  - **Side Reference Docs** panel for opening Excel, Word, PowerPoint, CSV, and PDF files alongside the whiteboard.
- [ ] **PR #6 — Supabase Cloud Sync + Offline Cache:** Save PDFs, audio, whiteboard timelines, and notes to Supabase + IndexedDB for cross-device continuity (laptop ↔ phone).

## Phase 4: Polish, PWA & Launch Showcase
- [ ] **PR #7 — Mobile PWA & Camera Scan:** Installable mobile mode with direct camera capture of notebook pages.
- [ ] **PR #8 — Scroll-Triggered Showcase Landing Page:** GSAP + Lenis interactive launch site demonstrating live Rough.js drawing on scroll.
