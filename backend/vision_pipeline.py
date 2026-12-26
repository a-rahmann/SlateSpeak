"""Gemini Vision pipeline for progressive PDF-to-whiteboard lesson generation."""

from __future__ import annotations

import base64
import json
import os
import re
from typing import Any

from gcp_client import get_genai_client, has_valid_gemini_key, is_ai_configured
from pdf_processor import crop_figure_from_base64
from tts_engine import estimate_word_timings

VALID_COLORS = {"black", "blue", "green", "red"}
VALID_EVENT_TYPES = {"box", "cloud", "arrow", "note"}


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    """Parse JSON from model output, stripping markdown fences if present."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return json.loads(cleaned)


def _normalize_color(value: Any, default: str = "black") -> str:
    color = str(value).lower().strip() if value else default
    return color if color in VALID_COLORS else default


def _clamp(val: Any, low: int, high: int, fallback: int) -> int:
    try:
        num = int(round(float(val)))
        return max(low, min(high, num))
    except (TypeError, ValueError):
        return fallback


def _sanitize_draw_event(
    ev: dict[str, Any], idx: int, time_offset_ms: int, chunk_index: int
) -> dict[str, Any] | None:
    ev_type = str(ev.get("type", "")).lower().strip()
    if ev_type not in VALID_EVENT_TYPES:
        return None

    ev_id = f"c{chunk_index}-{ev.get('id') or f'ev-{idx}'}"
    time_ms = time_offset_ms + max(0, _clamp(ev.get("timeMs"), 0, 600_000, idx * 2500))
    color = _normalize_color(ev.get("color"))

    if ev_type == "box":
        return {
            "id": ev_id,
            "timeMs": time_ms,
            "type": "box",
            "x": _clamp(ev.get("x"), 10, 620, 60),
            "y": _clamp(ev.get("y"), 10, 320, 140),
            "w": _clamp(ev.get("w"), 80, 420, 180),
            "h": _clamp(ev.get("h"), 40, 140, 62),
            "label": str(ev.get("label") or "Concept")[:42],
            "color": color,
            "fill": bool(ev.get("fill", True)),
        }
    if ev_type == "cloud":
        return {
            "id": ev_id,
            "timeMs": time_ms,
            "type": "cloud",
            "cx": _clamp(ev.get("cx"), 90, 670, 380),
            "cy": _clamp(ev.get("cy"), 40, 340, 74),
            "rx": _clamp(ev.get("rx"), 60, 260, 140),
            "ry": _clamp(ev.get("ry"), 28, 90, 42),
            "label": str(ev.get("label") or "Topic")[:40],
            "color": color,
        }
    if ev_type == "arrow":
        raw_from = ev.get("from") if isinstance(ev.get("from"), list) else [240, 120]
        raw_to = ev.get("to") if isinstance(ev.get("to"), list) else [240, 185]
        x1 = _clamp(raw_from[0] if len(raw_from) > 0 else 240, 10, 750, 240)
        y1 = _clamp(raw_from[1] if len(raw_from) > 1 else 120, 10, 390, 120)
        x2 = _clamp(raw_to[0] if len(raw_to) > 0 else 240, 10, 750, 240)
        y2 = _clamp(raw_to[1] if len(raw_to) > 1 else 185, 10, 390, 185)
        return {
            "id": ev_id,
            "timeMs": time_ms,
            "type": "arrow",
            "from": [x1, y1],
            "to": [x2, y2],
            "color": _normalize_color(ev.get("color"), "blue"),
        }
    return {
        "id": ev_id,
        "timeMs": time_ms,
        "type": "note",
        "x": _clamp(ev.get("x"), 15, 600, 48),
        "y": _clamp(ev.get("y"), 30, 360, 260),
        "text": str(ev.get("text") or "• Key takeaway")[:140],
        "color": _normalize_color(ev.get("color"), "green"),
    }


def _language_instruction(language: str) -> str:
    if language == "hi":
        return (
            "LANGUAGE RULE: Keep ALL whiteboard labels, draw_events, titles, and technical keywords in ENGLISH ONLY. "
            "Write the spoken 'captions' and 'answer_text' in conversational Hindi (Romanized Hinglish or Devanagari) "
            "while keeping all technical terms, keywords, and concepts in English."
        )
    if language == "te":
        return (
            "LANGUAGE RULE: Keep ALL whiteboard labels, draw_events, titles, and technical keywords in ENGLISH ONLY. "
            "Write the spoken 'captions' and 'answer_text' in conversational Telugu (Romanized Tenglish or Telugu script) "
            "while keeping all technical terms, keywords, and concepts in English."
        )
    return "LANGUAGE RULE: Write both the whiteboard labels and spoken captions in clear English."


def _build_vision_prompt(
    page_numbers: list[int], mode: str, tutor: str, language: str = "en"
) -> str:
    page_range = f"pages {page_numbers[0]}–{page_numbers[-1]}"
    return (
        f"You are SlateSpeak's Vision Director. Analyze these cleaned study pages ({page_range}) "
        f"with explanation mode='{mode}' and tutor='{tutor}'.\n"
        f"{_language_instruction(language)}\n"
        "Return a single valid JSON object (no markdown) with this exact schema:\n"
        "{\n"
        '  "title": "Short lesson title",\n'
        '  "chapters": [{"id": "ch-1", "title": "1. Section Title", "startMs": 0}],\n'
        '  "captions": [\n'
        '    {"id": "cap-1", "speaker": "Host A", "startMs": 0, "endMs": 6000, "text": "..."}\n'
        "  ],\n"
        '  "draw_events": [\n'
        '    {"id": "ev-1", "timeMs": 400, "type": "cloud", "cx": 380, "cy": 70, "rx": 150, "ry": 40, "label": "Main Topic", "color": "black"},\n'
        '    {"id": "ev-2", "timeMs": 2000, "type": "arrow", "from": [320, 110], "to": [180, 175], "color": "blue"},\n'
        '    {"id": "ev-3", "timeMs": 3000, "type": "box", "x": 70, "y": 180, "w": 210, "h": 62, "label": "Subtopic", "color": "black", "fill": true},\n'
        '    {"id": "ev-4", "timeMs": 4500, "type": "note", "x": 75, "y": 268, "text": "• Bullet 1\\n• Bullet 2", "color": "green"}\n'
        "  ],\n"
        '  "figures": [\n'
        '    {"page_number": 1, "label": "Figure caption or diagram name", "bbox": [ymin, xmin, ymax, xmax]}\n'
        "  ],\n"
        '  "notes_markdown": "## Summary\\n- Key point"\n'
        "}\n"
        "Rules:\n"
        "- Canvas size is 760x400. Keep all draw_events inside x:20..740, y:20..380.\n"
        "- Colors must be one of: black (core), blue (flow/arrows), green (examples/pros), red (warnings/cons).\n"
        "- Speaker must be 'Host A' or 'Host B'. Use 2-4 captions per page, ~6000ms each.\n"
        "- For figures, provide normalized [ymin, xmin, ymax, xmax] bounding boxes in 0..1000 for any diagrams, charts, or handwritten figures on the page."
    )


def _crop_detected_figures(
    raw_figures: list[dict[str, Any]],
    pages: list[dict[str, Any]],
    chunk_index: int,
) -> list[dict[str, Any]]:
    page_map = {p["page_number"]: p for p in pages}
    cropped_figures: list[dict[str, Any]] = []

    for idx, fig in enumerate(raw_figures):
        page_num = fig.get("page_number")
        bbox = fig.get("bbox")
        page_data = page_map.get(page_num)
        if not page_data or not isinstance(bbox, list) or len(bbox) != 4:
            continue

        b64 = crop_figure_from_base64(page_data["image_base64"], bbox)
        if not b64:
            continue

        cropped_figures.append(
            {
                "id": f"c{chunk_index}-fig-{page_num}-{idx + 1}",
                "page_number": page_num,
                "label": str(fig.get("label") or f"Page {page_num} Figure")[:60],
                "bbox": bbox,
                "image_base64": b64,
            }
        )

    # Also include embedded PyMuPDF figures for pages that had no Vision bbox matches
    vision_pages = {f["page_number"] for f in cropped_figures}
    for page in pages:
        if page["page_number"] not in vision_pages:
            for emb in page.get("embedded_figures", []):
                cropped_figures.append(emb)

    return cropped_figures


def _local_fallback_chunk(
    pages: list[dict[str, Any]],
    mode: str,
    tutor: str,
    time_offset_ms: int,
    chunk_index: int,
) -> dict[str, Any]:
    """Deterministic page-aware fallback when GEMINI_API_KEY is absent or offline."""
    chapters: list[dict[str, Any]] = []
    captions: list[dict[str, Any]] = []
    draw_events: list[dict[str, Any]] = []
    notes_lines: list[str] = []
    figures: list[dict[str, Any]] = []

    cursor_ms = time_offset_ms
    per_page_ms = 12000

    for idx, page in enumerate(pages):
        page_num = page["page_number"]
        raw_text = page.get("text", "").strip()
        lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
        heading = (lines[0][:34] if lines else f"Page {page_num} Overview")
        snippet = (
            " ".join(lines[:3])[:180]
            if lines
            else f"Handwritten or scanned content from page {page_num}."
        )

        chapters.append(
            {
                "id": f"c{chunk_index}-ch-p{page_num}",
                "title": f"{page_num}. {heading}",
                "startMs": cursor_ms,
            }
        )

        speaker_a = "Host A"
        speaker_b = "Host B" if tutor == "duo" else "Host A"

        cap_a_text = f"On page {page_num} ({mode} mode): {heading}. {snippet}"
        captions.append(
            {
                "id": f"c{chunk_index}-cap-p{page_num}-a",
                "speaker": speaker_a,
                "startMs": cursor_ms,
                "endMs": cursor_ms + 6000,
                "text": cap_a_text,
                "word_timings": estimate_word_timings(
                    cap_a_text, cursor_ms, cursor_ms + 6000
                ),
            }
        )
        cap_b_text = f"Notice how page {page_num} connects the core concepts and diagrams on the board."
        captions.append(
            {
                "id": f"c{chunk_index}-cap-p{page_num}-b",
                "speaker": speaker_b,
                "startMs": cursor_ms + 6000,
                "endMs": cursor_ms + per_page_ms,
                "text": cap_b_text,
                "word_timings": estimate_word_timings(
                    cap_b_text, cursor_ms + 6000, cursor_ms + per_page_ms
                ),
            }
        )

        col_x = 45 + (idx % 3) * 235
        if idx == 0:
            draw_events.append(
                {
                    "id": f"c{chunk_index}-cloud-p{page_num}",
                    "timeMs": cursor_ms + 400,
                    "type": "cloud",
                    "cx": 380,
                    "cy": 68,
                    "rx": 165,
                    "ry": 38,
                    "label": heading[:28],
                    "color": "black",
                }
            )

        draw_events.append(
            {
                "id": f"c{chunk_index}-arr-p{page_num}",
                "timeMs": cursor_ms + 1500,
                "type": "arrow",
                "from": [380, 108],
                "to": [col_x + 95, 172],
                "color": "blue",
            }
        )
        draw_events.append(
            {
                "id": f"c{chunk_index}-box-p{page_num}",
                "timeMs": cursor_ms + 2400,
                "type": "box",
                "x": col_x,
                "y": 176,
                "w": 195,
                "h": 60,
                "label": f"P{page_num}: {heading[:18]}",
                "color": "black",
                "fill": True,
            }
        )
        bullet_line = lines[1][:34] if len(lines) > 1 else "Key visual concept"
        draw_events.append(
            {
                "id": f"c{chunk_index}-note-p{page_num}",
                "timeMs": cursor_ms + 4200,
                "type": "note",
                "x": col_x + 4,
                "y": 262,
                "text": f"• {bullet_line}\n• Page {page_num} ({mode})",
                "color": "green",
            }
        )

        notes_lines.append(f"### Page {page_num}: {heading}\n- {snippet}")
        figures.extend(page.get("embedded_figures", []))
        cursor_ms += per_page_ms

    return {
        "title": chapters[0]["title"] if chapters else "Uploaded PDF Lesson",
        "chapters": chapters,
        "captions": captions,
        "draw_events": draw_events,
        "notes_markdown": "\n\n".join(notes_lines),
        "figures": figures,
        "duration_ms": cursor_ms,
        "source": "local-fallback",
    }


def process_page_chunk(
    pages: list[dict[str, Any]],
    mode: str,
    tutor: str,
    time_offset_ms: int = 0,
    chunk_index: int = 0,
    language: str = "en",
) -> dict[str, Any]:
    """Process a chunk of cleaned PDF pages via Gemini Vision, with local fallback."""
    if not pages:
        return {
            "title": "Empty Lesson",
            "chapters": [],
            "captions": [],
            "draw_events": [],
            "notes_markdown": "",
            "figures": [],
            "duration_ms": time_offset_ms,
            "source": "local-fallback",
        }

    client = get_genai_client()
    if not client:
        return _local_fallback_chunk(pages, mode, tutor, time_offset_ms, chunk_index)

    try:
        from google.genai import types

        contents: list[Any] = []
        for page in pages:
            img_bytes = base64.b64decode(page["image_base64"])
            contents.append(types.Part.from_bytes(data=img_bytes, mime_type="image/png"))

        page_numbers = [p["page_number"] for p in pages]
        contents.append(_build_vision_prompt(page_numbers, mode, tutor, language))

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.3,
            ),
        )

        parsed = _extract_json_object(response.text or "{}")

        chapters: list[dict[str, Any]] = []
        for idx, ch in enumerate(parsed.get("chapters", [])):
            chapters.append(
                {
                    "id": f"c{chunk_index}-{ch.get('id') or f'ch-{idx + 1}'}",
                    "title": str(ch.get("title") or f"Section {idx + 1}"),
                    "startMs": time_offset_ms
                    + max(0, _clamp(ch.get("startMs"), 0, 600_000, idx * 10000)),
                }
            )

        captions: list[dict[str, Any]] = []
        max_end_ms = time_offset_ms + len(pages) * 10000
        for idx, cap in enumerate(parsed.get("captions", [])):
            start_ms = time_offset_ms + max(
                0, _clamp(cap.get("startMs"), 0, 600_000, idx * 6000)
            )
            end_ms = time_offset_ms + max(
                start_ms - time_offset_ms + 2000,
                _clamp(cap.get("endMs"), 1000, 620_000, idx * 6000 + 6000),
            )
            max_end_ms = max(max_end_ms, end_ms)
            speaker = cap.get("speaker")
            cap_text = str(cap.get("text") or "")
            captions.append(
                {
                    "id": f"c{chunk_index}-{cap.get('id') or f'cap-{idx + 1}'}",
                    "speaker": "Host B" if speaker == "Host B" else "Host A",
                    "startMs": start_ms,
                    "endMs": end_ms,
                    "text": cap_text,
                    "word_timings": estimate_word_timings(cap_text, start_ms, end_ms),
                }
            )

        draw_events: list[dict[str, Any]] = []
        for idx, ev in enumerate(parsed.get("draw_events", [])):
            sanitized = _sanitize_draw_event(ev, idx, time_offset_ms, chunk_index)
            if sanitized:
                draw_events.append(sanitized)

        figures = _crop_detected_figures(
            parsed.get("figures", []), pages, chunk_index=chunk_index
        )

        return {
            "title": str(parsed.get("title") or f"Pages {page_numbers[0]}–{page_numbers[-1]}"),
            "chapters": chapters,
            "captions": captions,
            "draw_events": draw_events,
            "notes_markdown": str(parsed.get("notes_markdown") or ""),
            "figures": figures,
            "duration_ms": max_end_ms,
            "source": "gemini-vision",
        }
    except Exception:
        return _local_fallback_chunk(pages, mode, tutor, time_offset_ms, chunk_index)


def answer_doubt_with_vision(
    question: str,
    current_topic: str,
    context_summary: str,
    mode: str,
    language: str = "en",
    intent: str = "doubt",
    encircled_context: str = "",
) -> dict[str, Any]:
    """Generate a Doubt Board explanation or concrete example using Gemini if configured."""
    client = get_genai_client()
    if client:
        try:
            from google.genai import types

            intent_hint = (
                "Give a concrete, easy-to-remember real-world example or analogy."
                if intent == "example"
                else "Answer the student's specific doubt clearly in 2-3 sentences."
            )
            encircle_line = (
                f"Encircled board items: {encircled_context}\n"
                if encircled_context
                else ""
            )
            prompt = (
                f"You are SlateSpeak's Doubt Board tutor (mode={mode}).\n"
                f"{_language_instruction(language)}\n"
                f"Current topic: {current_topic}\n"
                f"{encircle_line}"
                f"Context: {context_summary}\n"
                f"Student request: {question}\n"
                f"{intent_hint}\n"
                'Return ONLY a valid JSON object: {"answer_text": "2-3 clear sentences", "key_point": "short <=34 char English label"}'
            )
            # Route deep viva/professor doubts to gemini-2.5-pro; quick doubts & search to gemini-2.5-flash
            model_name = "gemini-2.5-pro" if mode == "viva" else "gemini-2.5-flash"
            use_search = mode != "viva"
            config = types.GenerateContentConfig(
                temperature=0.3,
                tools=[types.Tool(google_search=types.GoogleSearch())] if use_search else None,
                response_mime_type=None if use_search else "application/json",
            )
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=config,
            )
            parsed = _extract_json_object(response.text or "{}")
            answer_text = str(parsed.get("answer_text") or "").strip()
            key_point = str(parsed.get("key_point") or current_topic)[:38]
            if answer_text:
                return _build_doubt_response(question, current_topic, answer_text, key_point)
        except Exception:
            pass

    if language == "hi":
        answer_text = (
            f"Dekho, {current_topic} mein '{question}' ka matlab simple hai: "
            "hum is concept ko ek real-world example ke saath isolate karke samajhte hain."
        )
    elif language == "te":
        answer_text = (
            f"Chudandi, {current_topic} lo '{question}' gurinchi simple ga cheppalante: "
            "ee concept ni oka real-world example tho separate ga ardam chesukundam."
        )
    elif intent == "example":
        answer_text = (
            f"Real-world example for {current_topic}: Think of '{question}' like a city traffic controller "
            "routing cars along dedicated lanes so nothing collides."
        )
    else:
        answer_text = (
            f"Great question on {current_topic}: {question}. "
            "On the Doubt Board, we isolate just this concept so your main lesson stays clean."
        )

    key_point = (
        "Real-World Example & Analogy"
        if intent == "example"
        else "Isolated Explanation & Example"
    )
    return _build_doubt_response(question, current_topic, answer_text, key_point)


def explain_topic(
    topic: str,
    mode: str = "detailed",
    tutor: str = "duo",
    language: str = "en",
) -> dict[str, Any]:
    """Generate a full interactive whiteboard lesson directly from a topic prompt (no PDF needed)."""
    client = get_genai_client()
    if client:
        try:
            from google.genai import types

            prompt = (
                f"You are SlateSpeak's Interactive Whiteboard Director.\n"
                f"Teach this topic from scratch: '{topic}' (mode={mode}, tutor={tutor}).\n"
                f"{_language_instruction(language)}\n"
                "Return ONLY a single valid JSON object (no markdown fences) with:\n"
                '{"title": "...", "chapters": [{"id": "ch-1", "title": "1. ...", "startMs": 0}], '
                '"captions": [{"id": "cap-1", "speaker": "Host A", "startMs": 0, "endMs": 6000, "text": "..."}], '
                '"draw_events": [{"id": "ev-1", "timeMs": 400, "type": "cloud|box|arrow|note", ...}], '
                '"notes_markdown": "## Summary\\n- ..."}\n'
                "Keep canvas inside 760x400, colors in black|blue|green|red, 3-4 captions (~6000ms each)."
            )
            response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.35,
                    tools=[types.Tool(google_search=types.GoogleSearch())],
                ),
            )
            parsed = _extract_json_object(response.text or "{}")
            captions = []
            max_end = 18000
            for idx, cap in enumerate(parsed.get("captions", [])):
                s_ms = _clamp(cap.get("startMs"), 0, 120_000, idx * 6000)
                e_ms = max(s_ms + 2000, _clamp(cap.get("endMs"), 2000, 130_000, idx * 6000 + 6000))
                max_end = max(max_end, e_ms)
                txt = str(cap.get("text") or "")
                captions.append(
                    {
                        "id": f"topic-cap-{idx + 1}",
                        "speaker": "Host B" if cap.get("speaker") == "Host B" else "Host A",
                        "startMs": s_ms,
                        "endMs": e_ms,
                        "text": txt,
                        "word_timings": estimate_word_timings(txt, s_ms, e_ms),
                    }
                )
            draw_events = []
            for idx, ev in enumerate(parsed.get("draw_events", [])):
                sanitized = _sanitize_draw_event(ev, idx, 0, 99)
                if sanitized:
                    draw_events.append(sanitized)
            if captions and draw_events:
                return {
                    "title": str(parsed.get("title") or topic),
                    "duration_ms": max_end,
                    "chapters": parsed.get("chapters")
                    or [{"id": "ch-1", "title": f"1. {topic}", "startMs": 0}],
                    "captions": captions,
                    "draw_events": draw_events,
                    "notes_markdown": str(parsed.get("notes_markdown") or f"# {topic}"),
                    "figures": [],
                    "source": "gemini-topic",
                }
        except Exception:
            pass

    # Deterministic interactive fallback (English board + EN/HI/TE voice captions)
    if language == "hi":
        c1 = f"Aaj hum {topic} ko interactive whiteboard par step-by-step samjhenge."
        c2 = f"{topic} ke teen main parts hote hain: Core Concept, Workflow, aur Real-World Example."
        c3 = f"Board par dekho—pehle Core Idea samajhte hain, phir uska practical use case dekhenge."
    elif language == "te":
        c1 = f"Eeroju manam {topic} ni interactive whiteboard meeda step-by-step nerchukundam."
        c2 = f"{topic} lo main ga three parts untayi: Core Concept, Workflow, mariyu Real-World Example."
        c3 = f"Board meeda chudandi—mundu Core Idea ardam chesukoni, tarvata real-world example chuddam."
    else:
        c1 = f"Let's break down {topic} from scratch right here on the interactive whiteboard."
        c2 = f"First, look at the Core Concept and how the components connect in the workflow."
        c3 = f"Finally, remember the real-world example and the key trade-off highlighted in red."

    captions = [
        {
            "id": "t-cap-1",
            "speaker": "Host A",
            "startMs": 0,
            "endMs": 6000,
            "text": c1,
            "word_timings": estimate_word_timings(c1, 0, 6000),
        },
        {
            "id": "t-cap-2",
            "speaker": "Host B" if tutor == "duo" else "Host A",
            "startMs": 6000,
            "endMs": 12000,
            "text": c2,
            "word_timings": estimate_word_timings(c2, 6000, 12000),
        },
        {
            "id": "t-cap-3",
            "speaker": "Host A",
            "startMs": 12000,
            "endMs": 18000,
            "text": c3,
            "word_timings": estimate_word_timings(c3, 12000, 18000),
        },
    ]

    return {
        "title": topic,
        "duration_ms": 18000,
        "chapters": [
            {"id": "t-ch-1", "title": f"1. Core Concept: {topic}", "startMs": 0},
            {"id": "t-ch-2", "title": "2. Workflow & Example", "startMs": 6000},
        ],
        "captions": captions,
        "draw_events": [
            {
                "id": "t-cloud",
                "timeMs": 400,
                "type": "cloud",
                "cx": 380,
                "cy": 68,
                "rx": 170,
                "ry": 38,
                "label": topic[:28],
                "color": "black",
            },
            {
                "id": "t-arr-1",
                "timeMs": 2200,
                "type": "arrow",
                "from": [320, 108],
                "to": [175, 172],
                "color": "blue",
            },
            {
                "id": "t-arr-2",
                "timeMs": 3200,
                "type": "arrow",
                "from": [440, 108],
                "to": [565, 172],
                "color": "blue",
            },
            {
                "id": "t-box-1",
                "timeMs": 6200,
                "type": "box",
                "x": 65,
                "y": 176,
                "w": 230,
                "h": 62,
                "label": "Core Mechanism",
                "color": "black",
                "fill": True,
            },
            {
                "id": "t-box-2",
                "timeMs": 8200,
                "type": "box",
                "x": 445,
                "y": 176,
                "w": 230,
                "h": 62,
                "label": "Real-World Example",
                "color": "green",
                "fill": True,
            },
            {
                "id": "t-note-1",
                "timeMs": 12200,
                "type": "note",
                "x": 68,
                "y": 270,
                "text": f"• Key principle of {topic[:24]}\n• Click or encircle to ask doubts",
                "color": "green",
            },
            {
                "id": "t-note-warn",
                "timeMs": 14500,
                "type": "note",
                "x": 448,
                "y": 270,
                "text": "! Watch out for edge cases",
                "color": "red",
            },
        ],
        "notes_markdown": f"# {topic}\n\n- {c1}\n- {c2}\n- {c3}",
        "figures": [],
        "source": "local-topic-fallback",
    }


def _build_doubt_response(
    question: str, current_topic: str, answer_text: str, key_point: str
) -> dict[str, Any]:
    return {
        "question": question,
        "board": "doubt",
        "answer_text": answer_text,
        "draw_events": [
            {
                "id": "doubt-root",
                "timeMs": 0,
                "type": "box",
                "label": current_topic[:32],
                "x": 205,
                "y": 54,
                "w": 350,
                "h": 62,
                "color": "black",
                "fill": True,
            },
            {
                "id": "doubt-arrow",
                "timeMs": 0,
                "type": "arrow",
                "from": [380, 116],
                "to": [380, 175],
                "color": "blue",
            },
            {
                "id": "doubt-clarify",
                "timeMs": 0,
                "type": "box",
                "label": key_point[:34],
                "x": 150,
                "y": 180,
                "w": 460,
                "h": 76,
                "color": "green",
                "fill": True,
            },
            {
                "id": "doubt-note",
                "timeMs": 0,
                "type": "note",
                "x": 165,
                "y": 295,
                "text": "Saved automatically to your exported Doubts & Q&A notes",
                "color": "red",
            },
        ],
    }
