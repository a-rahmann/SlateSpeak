# SlateSpeak — Visual & Interaction Design Spec

## Aesthetic Direction
- **Studio + Warm Paper Contrast:** A sleek dark-zinc studio shell (`#09090b`) framing a warm, tactile off-white paper whiteboard (`#fdfcf8`) with subtle dot-grid texture—maximizing readability and making marker strokes pop.
- **Purposeful 4-Color Marker System:**
  - **Black (`#18181b`):** Core concepts, primary nodes, structural hierarchy.
  - **Blue (`#2563eb`):** Data flows, connections, arrows, Doubt-Board highlights.
  - **Green (`#16a34a`):** Real-world analogies, advantages, positive examples.
  - **Red (`#dc2626`):** Disadvantages, bottlenecks, exam warnings, key caveats.

## Motion & Micro-Interactions
- **Dual-Board Spring Glide:** Pausing, interrupting by voice, or clicking any Main Board element triggers a `framer-motion` spring pan (`stiffness: 240, damping: 28`) smoothly sliding the viewport right to the Doubt Board.
- **Hand-Drawn Authenticity:** Rough.js `hachure` scribble fills + handwritten typography (`Segoe Print` / `Caveat`) so every diagram feels like a live human tutor sketching in real time.

## Accessibility & Responsiveness
- **Desktop:** 3-column studio layout (Chapter Index + Live Captions on left; Dual-Board + Playback Controls on right).
- **Mobile / PWA:** Single-column stacked layout with thumb-friendly `-10s / Play / +10s` controls and instant mic interrupt button.
