"""SlateSpeak FastAPI backend for progressive PDF ingestion and Dual-Board lesson generation."""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from typing import Any, AsyncGenerator, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel

from gcp_client import has_gcp_project, is_ai_configured
from pdf_processor import get_pdf_page_count, render_and_clean_pdf
from stt_engine import transcribe_audio
from study_pack import export_study_pack_pdf, generate_study_pack
from tts_engine import synthesize_segment
from vision_pipeline import (
    answer_doubt_with_vision,
    explain_topic,
    process_page_chunk,
)

load_dotenv()

INITIAL_CHUNK_PAGES = 3
BACKGROUND_CHUNK_PAGES = 6

app = FastAPI(title="SlateSpeak API", version="0.2.0")

_cors_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
_extra_origin = os.getenv("FRONTEND_ORIGIN", "").strip()
if _extra_origin and _extra_origin not in _cors_origins:
    _cors_origins.append(_extra_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SESSIONS: dict[str, dict[str, Any]] = {}


class DoubtRequest(BaseModel):
    question: str
    current_topic: str
    context_summary: str = ""
    mode: Literal["quick", "detailed", "viva"] = "detailed"
    language: Literal["en", "hi", "te"] = "en"
    intent: Literal["doubt", "example"] = "doubt"
    encircled_context: str = ""


class ExplainTopicRequest(BaseModel):
    topic: str
    mode: Literal["quick", "detailed", "viva"] = "detailed"
    tutor: Literal["storyteller", "professor", "duo"] = "duo"
    language: Literal["en", "hi", "te"] = "en"


class TTSSegmentRequest(BaseModel):
    text: str
    speaker: Literal["Host A", "Host B"] = "Host A"
    start_ms: int = 0
    end_ms: int | None = None
    language: Literal["en", "hi", "te"] = "en"


class TTSLessonSegment(BaseModel):
    id: str
    text: str
    speaker: Literal["Host A", "Host B"] = "Host A"
    startMs: int
    endMs: int


class TTSLessonRequest(BaseModel):
    segments: list[TTSLessonSegment]
    language: Literal["en", "hi", "te"] = "en"


class StudyPackRequest(BaseModel):
    title: str
    notes_markdown: str = ""
    captions: list[dict[str, Any]] = []
    doubts: list[dict[str, Any]] = []
    mode: Literal["quick", "detailed", "viva"] = "detailed"


class StudyPackPdfRequest(BaseModel):
    title: str
    study_pack: dict[str, Any]


def _public_session_payload(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "session_id": session["session_id"],
        "filename": session["filename"],
        "status": session["status"],
        "page_count": session["page_count"],
        "pages_indexed": session["pages_indexed"],
        "mode": session["mode"],
        "tutor": session["tutor"],
        "source": session["source"],
        "has_gemini_key": is_ai_configured(),
        "gcp_project": has_gcp_project(),
        "lesson": session["lesson"],
        "error": session.get("error"),
    }


def _notify_subscribers(session: dict[str, Any], event_type: str) -> None:
    payload = _public_session_payload(session)
    for queue in list(session.get("subscribers", [])):
        queue.put_nowait({"event": event_type, "data": payload})


async def _index_remaining_pages(
    session_id: str,
    pdf_bytes: bytes,
    start_page: int,
    page_count: int,
    mode: str,
    tutor: str,
    language: str = "en",
) -> None:
    """Background task that renders and indexes pages 4+ in chunks."""
    session = SESSIONS.get(session_id)
    if not session:
        return

    chunk_index = 1
    try:
        for cursor in range(start_page, page_count, BACKGROUND_CHUNK_PAGES):
            end_page = min(cursor + BACKGROUND_CHUNK_PAGES, page_count)
            pages = await asyncio.to_thread(
                render_and_clean_pdf, pdf_bytes, cursor, end_page
            )
            if not pages:
                continue

            time_offset_ms = session["lesson"]["duration_ms"]
            chunk_result = await asyncio.to_thread(
                process_page_chunk,
                pages,
                mode,
                tutor,
                time_offset_ms,
                chunk_index,
                language,
            )

            lesson = session["lesson"]
            lesson["chapters"].extend(chunk_result["chapters"])
            lesson["captions"].extend(chunk_result["captions"])
            lesson["draw_events"].extend(chunk_result["draw_events"])
            lesson["figures"].extend(chunk_result["figures"])
            if chunk_result["notes_markdown"]:
                lesson["notes_markdown"] = (
                    f"{lesson['notes_markdown']}\n\n{chunk_result['notes_markdown']}".strip()
                )
            lesson["duration_ms"] = max(
                lesson["duration_ms"], chunk_result["duration_ms"]
            )

            session["pages_indexed"] = end_page
            chunk_index += 1

            is_done = end_page >= page_count
            if is_done:
                session["status"] = "ready"
            _notify_subscribers(session, "complete" if is_done else "chunk")

            if not is_done:
                await asyncio.sleep(1.5)

        if session["status"] != "ready":
            session["status"] = "ready"
            _notify_subscribers(session, "complete")
    except Exception as exc:
        session["status"] = "error"
        session["error"] = str(exc)
        _notify_subscribers(session, "error")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "slatespeak-backend"}


@app.post("/api/ingest")
async def ingest_pdf(
    file: UploadFile = File(...),
    mode: Literal["quick", "detailed", "viva"] = Form("detailed"),
    tutor: Literal["storyteller", "professor", "duo"] = Form("duo"),
    language: Literal["en", "hi", "te"] = Form("en"),
) -> dict[str, Any]:
    """Immediately process pages 1-3 for fast startup and index pages 4+ in background."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid PDF file.")

    pdf_bytes = await file.read()
    page_count = await asyncio.to_thread(get_pdf_page_count, pdf_bytes)
    if page_count == 0:
        raise HTTPException(status_code=422, detail="Could not render any pages from PDF.")

    initial_end = min(INITIAL_CHUNK_PAGES, page_count)
    initial_pages = await asyncio.to_thread(
        render_and_clean_pdf, pdf_bytes, 0, initial_end
    )
    if not initial_pages:
        raise HTTPException(status_code=422, detail="Could not render any pages from PDF.")

    initial_chunk = await asyncio.to_thread(
        process_page_chunk, initial_pages, mode, tutor, 0, 0, language
    )

    session_id = uuid.uuid4().hex[:12]
    is_complete = initial_end >= page_count
    session: dict[str, Any] = {
        "session_id": session_id,
        "filename": file.filename,
        "status": "ready" if is_complete else "indexing",
        "page_count": page_count,
        "pages_indexed": initial_end,
        "mode": mode,
        "tutor": tutor,
        "source": initial_chunk["source"],
        "lesson": {
            "title": initial_chunk["title"],
            "duration_ms": initial_chunk["duration_ms"],
            "chapters": initial_chunk["chapters"],
            "captions": initial_chunk["captions"],
            "draw_events": initial_chunk["draw_events"],
            "notes_markdown": initial_chunk["notes_markdown"],
            "figures": initial_chunk["figures"],
        },
        "subscribers": [],
        "error": None,
    }
    SESSIONS[session_id] = session

    if not is_complete:
        asyncio.create_task(
            _index_remaining_pages(
                session_id=session_id,
                pdf_bytes=pdf_bytes,
                start_page=initial_end,
                page_count=page_count,
                mode=mode,
                tutor=tutor,
                language=language,
            )
        )

    return _public_session_payload(session)


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str) -> dict[str, Any]:
    """Return current progressive indexing state and lesson payload."""
    session = SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    return _public_session_payload(session)


@app.get("/api/sessions/{session_id}/stream")
async def stream_session(session_id: str) -> StreamingResponse:
    """Server-Sent Events stream for background page indexing progress."""
    session = SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    queue: asyncio.Queue = asyncio.Queue()
    session["subscribers"].append(queue)

    async def event_generator() -> AsyncGenerator[str, None]:
        try:
            initial_event = (
                "complete" if session["status"] in {"ready", "error"} else "chunk"
            )
            yield f"event: {initial_event}\ndata: {json.dumps(_public_session_payload(session))}\n\n"
            if session["status"] in {"ready", "error"}:
                return

            while True:
                msg = await queue.get()
                yield f"event: {msg['event']}\ndata: {json.dumps(msg['data'])}\n\n"
                if msg["event"] in {"complete", "error"}:
                    break
        finally:
            if queue in session["subscribers"]:
                session["subscribers"].remove(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )


@app.post("/api/doubt")
def ask_doubt(payload: DoubtRequest) -> dict[str, Any]:
    """Generate a structured Doubt-Board explanation or example for a paused/encircled question."""
    return answer_doubt_with_vision(
        question=payload.question,
        current_topic=payload.current_topic,
        context_summary=payload.context_summary,
        mode=payload.mode,
        language=payload.language,
        intent=payload.intent,
        encircled_context=payload.encircled_context,
    )


@app.post("/api/explain")
async def explain_any_topic(payload: ExplainTopicRequest) -> dict[str, Any]:
    """Generate an interactive whiteboard lesson directly from any topic prompt (no PDF needed)."""
    return await asyncio.to_thread(
        explain_topic,
        payload.topic,
        payload.mode,
        payload.tutor,
        payload.language,
    )


@app.post("/api/tts/segment")
async def tts_segment(payload: TTSSegmentRequest) -> dict[str, Any]:
    """Synthesize a single dialogue segment with word-level timestamps."""
    return await asyncio.to_thread(
        synthesize_segment,
        payload.text,
        payload.speaker,
        payload.start_ms,
        payload.end_ms,
        payload.language,
    )


@app.post("/api/tts/lesson")
async def tts_lesson(payload: TTSLessonRequest) -> dict[str, Any]:
    """Synthesize all caption segments for a lesson with dual-host voices & word timings."""
    results = await asyncio.gather(
        *[
            asyncio.to_thread(
                synthesize_segment,
                seg.text,
                seg.speaker,
                seg.startMs,
                seg.endMs,
                payload.language,
            )
            for seg in payload.segments
        ]
    )
    enriched = []
    for seg, res in zip(payload.segments, results):
        enriched.append(
            {
                "id": seg.id,
                "provider": res["provider"],
                "audio_base64": res["audio_base64"],
                "mime_type": res["mime_type"],
                "duration_ms": res["duration_ms"],
                "word_timings": res["word_timings"],
            }
        )
    provider = enriched[0]["provider"] if enriched else "browser-speech"
    return {"provider": provider, "segments": enriched}


@app.post("/api/stt")
async def speech_to_text(file: UploadFile = File(...)) -> dict[str, Any]:
    """Transcribe a mic interruption audio clip via Groq Whisper."""
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio upload.")
    return await asyncio.to_thread(
        transcribe_audio,
        audio_bytes,
        file.filename or "interrupt.wav",
        file.content_type or "audio/wav",
    )


@app.post("/api/study-pack")
async def create_study_pack(payload: StudyPackRequest) -> dict[str, Any]:
    """Generate Markdown notes, comparison tables, flashcards, and viva quizzes."""
    return await asyncio.to_thread(
        generate_study_pack,
        payload.title,
        payload.notes_markdown,
        payload.captions,
        payload.doubts,
        payload.mode,
    )


@app.post("/api/study-pack/pdf")
async def download_study_pack_pdf(payload: StudyPackPdfRequest) -> Response:
    """Export a generated Study Pack to a downloadable PDF document."""
    pdf_bytes = await asyncio.to_thread(
        export_study_pack_pdf,
        payload.title,
        payload.study_pack,
    )
    safe_name = "".join(
        c if c.isalnum() or c in "-_ " else "_" for c in payload.title
    ).strip() or "slatespeak-study-pack"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.pdf"'
        },
    )
