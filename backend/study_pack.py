"""Auto Study Pack generator: Markdown/PDF notes, comparison tables, flashcards, and viva quizzes."""

from __future__ import annotations

import html
import json
import re
from typing import Any

import fitz  # PyMuPDF

from gcp_client import FLASH_MODEL, get_genai_client


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return json.loads(cleaned)


def _format_doubts_markdown(doubts: list[dict[str, Any]]) -> str:
    if not doubts:
        return (
            "## Doubts & Q&A\n"
            "_No Doubt-Board interruptions recorded in this session yet._"
        )
    lines = ["## Doubts & Q&A"]
    for idx, d in enumerate(doubts, start=1):
        q = str(d.get("question") or "").strip()
        a = str(d.get("answer") or "").strip()
        lines.append(f"### Q{idx}. {q}\n{a}")
    return "\n\n".join(lines)


def _local_fallback_study_pack(
    title: str,
    notes_markdown: str,
    captions: list[dict[str, Any]],
    doubts: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build a structured Study Pack deterministically from lesson notes, captions, and doubts."""
    doubts_md = _format_doubts_markdown(doubts)
    full_md = f"# {title} — Study Pack\n\n{notes_markdown.strip()}\n\n{doubts_md}".strip()

    # Build comparison table from captions/concepts
    rows: list[list[str]] = []
    for idx, cap in enumerate(captions[:6], start=1):
        text = str(cap.get("text") or "").strip()
        speaker = str(cap.get("speaker") or "Host A")
        short_point = text[:95] + ("..." if len(text) > 95 else "")
        rows.append([f"Point {idx}", speaker, short_point])
    if not rows:
        rows.append(["Core Topic", "Tutor", f"Key concepts from {title}"])

    comparison_table = {
        "headers": ["Concept", "Speaker", "Key Takeaway"],
        "rows": rows,
    }

    # Build flashcards
    flashcards: list[dict[str, str]] = []
    for idx, cap in enumerate(captions[:5], start=1):
        text = str(cap.get("text") or "").strip()
        if not text:
            continue
        flashcards.append(
            {
                "id": f"fc-{idx}",
                "front": f"Key Concept {idx} ({title})",
                "back": text,
            }
        )
    for idx, d in enumerate(doubts[:4], start=1):
        flashcards.append(
            {
                "id": f"fc-doubt-{idx}",
                "front": str(d.get("question") or f"Doubt {idx}"),
                "back": str(d.get("answer") or ""),
            }
        )
    if not flashcards:
        flashcards.append(
            {
                "id": "fc-1",
                "front": f"What is {title}?",
                "back": notes_markdown[:220] or f"Core summary of {title}.",
            }
        )

    # Build viva quiz
    viva_quiz: list[dict[str, Any]] = []
    for idx, cap in enumerate(captions[:3], start=1):
        text = str(cap.get("text") or "").strip()
        if not text:
            continue
        snippet = text[:85] + ("..." if len(text) > 85 else "")
        viva_quiz.append(
            {
                "id": f"vq-{idx}",
                "question": f"Which statement best summarizes takeaway #{idx} from {title}?",
                "options": [
                    snippet,
                    "It is unrelated to the core architecture.",
                    "It only applies to offline static files.",
                    "None of the above.",
                ],
                "answer_index": 0,
                "explanation": text,
            }
        )
    if not viva_quiz:
        viva_quiz.append(
            {
                "id": "vq-1",
                "question": f"What is the primary focus of {title}?",
                "options": [
                    f"Understanding the core concepts of {title}",
                    "Skipping foundational diagrams",
                    "Avoiding structured comparisons",
                    "None of the above",
                ],
                "answer_index": 0,
                "explanation": f"{title} focuses on mastering its core concepts and trade-offs.",
            }
        )

    return {
        "title": title,
        "notes_markdown": full_md,
        "comparison_table": comparison_table,
        "flashcards": flashcards,
        "viva_quiz": viva_quiz,
        "source": "local-fallback",
    }


def generate_study_pack(
    title: str,
    notes_markdown: str,
    captions: list[dict[str, Any]],
    doubts: list[dict[str, Any]],
    mode: str = "detailed",
) -> dict[str, Any]:
    """Generate structured Study Pack using Gemini if configured, else deterministic fallback."""
    client = get_genai_client()
    if not client:
        return _local_fallback_study_pack(title, notes_markdown, captions, doubts)

    try:
        from google.genai import types

        transcript = "\n".join(
            f"- {c.get('speaker', 'Host')}: {c.get('text', '')}" for c in captions[:20]
        )
        doubts_block = "\n".join(
            f"- Q: {d.get('question', '')} | A: {d.get('answer', '')}"
            for d in doubts[:15]
        )

        prompt = (
            f"Create an Auto Study Pack for '{title}' (mode={mode}).\n"
            f"Existing Notes:\n{notes_markdown[:3000]}\n\n"
            f"Lesson Transcript:\n{transcript[:3000]}\n\n"
            f"Doubt-Board Q&A:\n{doubts_block or 'None'}\n\n"
            "Return a single valid JSON object with:\n"
            "{\n"
            '  "notes_markdown": "Complete Markdown notes including a ## Doubts & Q&A section",\n'
            '  "comparison_table": {"headers": ["Col1", "Col2", "Col3"], "rows": [["...", "...", "..."]]},\n'
            '  "flashcards": [{"id": "fc-1", "front": "Question", "back": "Concise answer"}],\n'
            '  "viva_quiz": [{"id": "vq-1", "question": "Viva question?", "options": ["A", "B", "C", "D"], "answer_index": 0, "explanation": "Why A is correct"}]\n'
            "}\n"
            "Include 4-6 flashcards and 3-5 viva_quiz questions."
        )

        response = client.models.generate_content(
            model=FLASH_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.3,
            ),
        )
        parsed = _extract_json_object(response.text or "{}")
        return {
            "title": title,
            "notes_markdown": str(parsed.get("notes_markdown") or notes_markdown),
            "comparison_table": parsed.get("comparison_table")
            or {"headers": ["Topic", "Summary"], "rows": [[title, "See notes"]]},
            "flashcards": parsed.get("flashcards") or [],
            "viva_quiz": parsed.get("viva_quiz") or [],
            "source": "gemini",
        }
    except Exception:
        return _local_fallback_study_pack(title, notes_markdown, captions, doubts)


def export_study_pack_pdf(title: str, study_pack: dict[str, Any]) -> bytes:
    """Render the Study Pack (notes, comparison table, flashcards, viva quiz) to a clean PDF."""
    esc = html.escape
    table = study_pack.get("comparison_table") or {}
    headers = table.get("headers") or []
    rows = table.get("rows") or []
    flashcards = study_pack.get("flashcards") or []
    viva_quiz = study_pack.get("viva_quiz") or []
    notes_md = str(study_pack.get("notes_markdown") or "")

    header_cells = "".join(f"<th>{esc(str(h))}</th>" for h in headers)
    body_rows = "".join(
        "<tr>" + "".join(f"<td>{esc(str(cell))}</td>" for cell in row) + "</tr>"
        for row in rows
    )

    fc_html = "".join(
        f"<li><strong>{esc(str(fc.get('front', '')))}</strong><br/>{esc(str(fc.get('back', '')))}</li>"
        for fc in flashcards
    )
    vq_html = "".join(
        f"<li><strong>{esc(str(q.get('question', '')))}</strong><br/>"
        f"<em>Answer:</em> {esc(str((q.get('options') or [''])[q.get('answer_index', 0)] if q.get('options') else ''))}<br/>"
        f"{esc(str(q.get('explanation', '')))}</li>"
        for q in viva_quiz
    )

    notes_paragraphs = "".join(
        f"<p>{esc(line)}</p>" if line.strip() else ""
        for line in notes_md.splitlines()
    )

    html_doc = f"""
    <html>
    <head>
      <style>
        body {{ font-family: Helvetica, Arial, sans-serif; font-size: 10.5pt; color: #18181b; line-height: 1.45; }}
        h1 {{ font-size: 18pt; color: #1d4ed8; border-bottom: 1.5px solid #e4e4e7; padding-bottom: 6px; }}
        h2 {{ font-size: 13pt; color: #0f172a; margin-top: 16px; }}
        table {{ width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 9.5pt; }}
        th, td {{ border: 1px solid #d4d4d8; padding: 6px; text-align: left; }}
        th {{ background-color: #f4f4f5; }}
        li {{ margin-bottom: 8px; }}
        p {{ margin: 4px 0; }}
      </style>
    </head>
    <body>
      <h1>SlateSpeak Study Pack — {esc(title)}</h1>
      <h2>Notes &amp; Doubt-Board Q&amp;A</h2>
      {notes_paragraphs}
      <h2>Comparison Table</h2>
      <table><thead><tr>{header_cells}</tr></thead><tbody>{body_rows}</tbody></table>
      <h2>Flashcards</h2>
      <ol>{fc_html}</ol>
      <h2>Viva &amp; Exam Quiz</h2>
      <ol>{vq_html}</ol>
    </body>
    </html>
    """

    story = fitz.Story(html=html_doc)
    mediabox = fitz.paper_rect("a4")
    where = mediabox + (36, 36, -36, -36)

    doc = fitz.open()
    more = True
    while more:
        page = doc.new_page(width=mediabox.width, height=mediabox.height)
        more, _ = story.place(where)
        story.draw(page)

    return doc.tobytes()
