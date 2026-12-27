export type MarkerColor = "black" | "blue" | "green" | "red";

export type DrawEvent =
  | {
      id: string;
      timeMs: number;
      type: "box";
      x: number;
      y: number;
      w: number;
      h: number;
      label: string;
      color: MarkerColor;
      fill?: boolean;
      groupId?: string;
    }
  | {
      id: string;
      timeMs: number;
      type: "cloud";
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      label: string;
      color: MarkerColor;
    }
  | {
      id: string;
      timeMs: number;
      type: "arrow";
      from: [number, number];
      to: [number, number];
      label?: string;
      color: MarkerColor;
      groupId?: string;
    }
  | {
      id: string;
      timeMs: number;
      type: "note";
      x: number;
      y: number;
      text: string;
      color: MarkerColor;
    }
  | {
      id: string;
      timeMs: number;
      type: "sticky";
      x: number;
      y: number;
      text: string;
      color: MarkerColor;
    }
  | {
      id: string;
      timeMs: number;
      type: "path";
      points: [number, number][];
      color: MarkerColor;
    }
  | {
      id: string;
      timeMs: number;
      type: "table";
      x: number;
      y: number;
      title?: string;
      headers: string[];
      rows: string[][];
      color: MarkerColor;
    }
  | {
      id: string;
      timeMs: number;
      type: "eraser_stroke";
      points: [number, number][];
    }
  | {
      id: string;
      timeMs: number;
      type: "formula";
      x: number;
      y: number;
      expression: string;
      label?: string;
      color: MarkerColor;
      groupId?: string;
    }
  | {
      id: string;
      timeMs: number;
      type: "chart";
      x: number;
      y: number;
      title: string;
      chartType?: "bar" | "hbar" | "line" | "pie";
      bars: { label: string; value: number }[];
      color: MarkerColor;
    };

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface CaptionSegment {
  id: string;
  speaker: "Host A" | "Host B";
  startMs: number;
  endMs: number;
  text: string;
  word_timings?: WordTiming[];
  audio_base64?: string | null;
  mime_type?: string | null;
}

export function getWordTimings(caption: CaptionSegment): WordTiming[] {
  if (caption.word_timings && caption.word_timings.length > 0) {
    return caption.word_timings;
  }
  const words = caption.text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const totalMs = Math.max(400, caption.endMs - caption.startMs);
  const span = totalMs / words.length;
  return words.map((word, idx) => ({
    word,
    startMs: Math.round(caption.startMs + idx * span),
    endMs: Math.round(caption.startMs + (idx + 1) * span),
  }));
}

export interface ChapterItem {
  id: string;
  title: string;
  startMs: number;
}

export interface ExtractedFigure {
  id: string;
  page_number: number;
  label: string;
  bbox: number[];
  image_base64: string;
}

export interface LessonData {
  title: string;
  duration_ms: number;
  chapters: ChapterItem[];
  captions: CaptionSegment[];
  draw_events: DrawEvent[];
  notes_markdown: string;
  figures: ExtractedFigure[];
}

export const DEMO_DURATION_MS = 48000;

export const DEMO_CHAPTERS: ChapterItem[] = [
  { id: "ch-1", title: "1. Cloud Deployment Models", startMs: 0 },
  { id: "ch-2", title: "2. Private vs Public Cloud", startMs: 14000 },
  { id: "ch-3", title: "3. Community & Hybrid Analogy", startMs: 30000 },
];

export const DEMO_CAPTIONS: CaptionSegment[] = [
  {
    id: "c1",
    speaker: "Host A",
    startMs: 0,
    endMs: 6500,
    text: "Alright, looking at Unit 2 of your handwritten notes—what actually is a Cloud Deployment Model?",
  },
  {
    id: "c2",
    speaker: "Host B",
    startMs: 6500,
    endMs: 14000,
    text: "It defines how the cloud infrastructure is set up, who owns it, and who is allowed to access it—split into four types.",
  },
  {
    id: "c3",
    speaker: "Host B",
    startMs: 14000,
    endMs: 22500,
    text: "First is Private Cloud: dedicated to one organization—think of it like your own private house with full security and control.",
  },
  {
    id: "c4",
    speaker: "Host A",
    startMs: 22500,
    endMs: 30000,
    text: "And Public Cloud like AWS or Azure is like a public park—cheap and infinitely scalable, though shared resources mean lower security.",
  },
  {
    id: "c5",
    speaker: "Host B",
    startMs: 30000,
    endMs: 39000,
    text: "Community Cloud is like an apartment society shared by hospitals or universities with similar policies—only residents can enter.",
  },
  {
    id: "c6",
    speaker: "Host B",
    startMs: 39000,
    endMs: 48000,
    text: "Finally, Hybrid connects Private for sensitive data and Public for normal web apps—giving you the best security and cost balance.",
  },
];

export const DEMO_DRAW_EVENTS: DrawEvent[] = [
  {
    id: "title-cloud",
    timeMs: 800,
    type: "cloud",
    cx: 380,
    cy: 74,
    rx: 120,
    ry: 42,
    label: "Cloud Deployment Models",
    color: "black",
  },
  {
    id: "arrow-priv",
    timeMs: 7000,
    type: "arrow",
    from: [310, 112],
    to: [110, 175],
    color: "blue",
  },
  {
    id: "arrow-pub",
    timeMs: 8500,
    type: "arrow",
    from: [355, 116],
    to: [290, 175],
    color: "blue",
  },
  {
    id: "arrow-comm",
    timeMs: 10000,
    type: "arrow",
    from: [405, 116],
    to: [470, 175],
    color: "blue",
  },
  {
    id: "arrow-hyb",
    timeMs: 11500,
    type: "arrow",
    from: [450, 112],
    to: [650, 175],
    color: "blue",
  },
  {
    id: "box-priv",
    timeMs: 14200,
    type: "box",
    x: 35,
    y: 180,
    w: 150,
    h: 62,
    label: "Private Cloud",
    color: "black",
    fill: true,
  },
  {
    id: "note-priv",
    timeMs: 17500,
    type: "note",
    x: 38,
    y: 266,
    text: "• Single Org\n• Like a Private House\n• High Security",
    color: "green",
  },
  {
    id: "box-pub",
    timeMs: 22700,
    type: "box",
    x: 215,
    y: 180,
    w: 150,
    h: 62,
    label: "Public Cloud",
    color: "black",
    fill: true,
  },
  {
    id: "note-pub-pro",
    timeMs: 25000,
    type: "note",
    x: 218,
    y: 266,
    text: "• AWS / Azure / GCP\n• Like a Public Park",
    color: "green",
  },
  {
    id: "note-pub-con",
    timeMs: 27400,
    type: "note",
    x: 218,
    y: 314,
    text: "! Shared = Lower Security",
    color: "red",
  },
  {
    id: "box-comm",
    timeMs: 30200,
    type: "box",
    x: 395,
    y: 180,
    w: 150,
    h: 62,
    label: "Community",
    color: "black",
    fill: true,
  },
  {
    id: "note-comm",
    timeMs: 33000,
    type: "note",
    x: 398,
    y: 266,
    text: "• Shared by Orgs\n• Apartment Society",
    color: "green",
  },
  {
    id: "box-hyb",
    timeMs: 39200,
    type: "box",
    x: 575,
    y: 180,
    w: 150,
    h: 62,
    label: "Hybrid Cloud",
    color: "blue",
    fill: true,
  },
  {
    id: "note-hyb",
    timeMs: 42000,
    type: "note",
    x: 578,
    y: 266,
    text: "• Private (Sensitive)\n+ Public (Web App)",
    color: "green",
  },
  {
    id: "note-hyb-warn",
    timeMs: 45000,
    type: "note",
    x: 578,
    y: 314,
    text: "! Complex Integration",
    color: "red",
  },
];

export const DEMO_NOTES_MARKDOWN = `# Unit II: Cloud Deployment Models

## Core Definition
A **Cloud Deployment Model** defines how cloud infrastructure is set up, owned, and who can access it.

| Model | Analogy | Best For | Key Trade-off |
| :--- | :--- | :--- | :--- |
| **Private** | Private House | Banks, Hospitals, Govt | High security, high cost |
| **Public** | Public Park | Startups, Students, Web Apps | Cheap & scalable, shared resources |
| **Community** | Apartment Society | Universities, Research Orgs | Shared cost, less flexible |
| **Hybrid** | House + Park | Enterprises, E-Commerce | Best balance, complex integration |
`;

export const EMPTY_LESSON: LessonData = {
  title: "New Session",
  duration_ms: 0,
  chapters: [],
  captions: [],
  draw_events: [],
  notes_markdown:
    "# Welcome to SlateSpeak\n\n- Click **Upload PDF** to turn handwritten notes or textbooks into an interactive whiteboard lesson.\n- Or type any question or topic in the **Ask** box below to start right away.",
  figures: [],
};

export const DEMO_LESSON: LessonData = {
  title: "Unit II: Cloud Deployment Models",
  duration_ms: DEMO_DURATION_MS,
  chapters: DEMO_CHAPTERS,
  captions: DEMO_CAPTIONS,
  draw_events: DEMO_DRAW_EVENTS,
  notes_markdown: DEMO_NOTES_MARKDOWN,
  figures: [],
};
