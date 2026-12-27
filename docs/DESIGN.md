# SlateSpeak — Visual & Interaction Design Spec

## Aesthetic Direction
- **Focused Mode (Current):** A sleek dark-zinc studio shell (`#09090b`) framing a warm off-white paper whiteboard (`#fdfcf8`) with subtle dot-grid texture—maximizing readability and marker contrast.
- **Planned Main Theme (Clay Atelier):** A tactile **"Matcha & Parchment"** claymorphic studio theme (`#dce5dc` sage backdrop, `#fbf9f4` 3D sculpted ivory clay cards, `#10211b` pine ink) with a 1-click toggle between **Clay** and **Focused**.
- **Typography:** Self-hosted `@fontsource/plus-jakarta-sans` (UI), `@fontsource/jetbrains-mono` (timers/code), and `@fontsource/caveat` (handwritten whiteboard strokes).
- **Purposeful 4-Color Marker System:**
  - **Black (`#18181b`):** Core concepts, primary nodes, structural hierarchy.
  - **Blue (`#2563eb`):** Data flows, connections, arrows, Doubt-Board highlights.
  - **Green (`#16a34a`):** Real-world analogies, advantages, positive examples.
  - **Red (`#dc2626`):** Disadvantages, bottlenecks, exam warnings, key caveats.

## Layout & Player Interactions
- **100vh Zero-Scroll Studio:** Fits cleanly inside the desktop viewport:
  - **Top Header:** Far-left Profile avatar + Sidebar toggle (`PanelLeft`), `+ New`, `Save`, `Upload PDF`, `Ref Docs`, `Notes`, `Study Pack`, and `Settings` popover (Mode, Tutor Style, Voice Language `EN/HI/TE`, Sync Voice).
  - **Collapsible Left Panels:** Tabbed **Chapters / Figures / Saved** sidebar and a resizable **Structured Notes** side panel (rendered via `MarkdownRenderer`).
  - **Center Dual-Board:** Smooth `framer-motion` spring slide (`stiffness: 240, damping: 28`) between Main Board and Doubt Board, collapsible top-center **Tools** dock (Pointer, Pan, Encircle, Pen, tight-tip Eraser, Sticky Note, dynamic Table Builder, Chart Builder with 100%-normalized Pie, grouped Mindmap Builder, Undo/Redo `Ctrl+Z`/`Ctrl+Y`, Duster Clear), touchpad zoom, and `.svg` export.
  - **YouTube-Style Auto-Hiding Controls:** Bottom overlay with Play/Pause, `-10s / +10s`, Volume, `CC` toggle, compact `1x` Speed menu, and Fullscreen (with Main/Doubt switcher and hidden paper header).
  - **Ask/Mic Bar & Captions:** Fixed-height clickable word-synced **Live Captions** directly below the Ask/Mic bar (sentence-complete TTS sync).
  - **Right Side Panel:** Resizable **Side Reference Docs** drawer supporting PDFs (with zoom/scroll), formatted CSV tables, text/Markdown, and Office file previews.
