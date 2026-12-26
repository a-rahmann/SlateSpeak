"""SlateSpeak FastAPI backend for handwritten PDF ingestion and Dual-Board lesson generation."""

from __future__ import annotations

import os
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from pdf_processor import render_and_clean_pdf

load_dotenv()

app = FastAPI(title="SlateSpeak API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DoubtRequest(BaseModel):
    question: str
    current_topic: str
    context_summary: str = ""
    mode: Literal["quick", "detailed", "viva"] = "detailed"


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "slatespeak-backend"}


@app.post("/api/ingest")
async def ingest_pdf(
    file: UploadFile = File(...),
    mode: Literal["quick", "detailed", "viva"] = Form("detailed"),
    tutor: Literal["storyteller", "professor", "duo"] = Form("duo"),
) -> dict:
    """Accept a PDF (typed or handwritten), clean pages, and return page metadata."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid PDF file.")

    pdf_bytes = await file.read()
    pages = render_and_clean_pdf(pdf_bytes)
    if not pages:
        raise HTTPException(status_code=422, detail="Could not render any pages from PDF.")

    return {
        "filename": file.filename,
        "page_count": len(pages),
        "mode": mode,
        "tutor": tutor,
        "pages_preview": [
            {"page_number": p["page_number"], "width": p["width"], "height": p["height"]}
            for p in pages
        ],
        "has_gemini_key": bool(os.getenv("GEMINI_API_KEY")),
    }


@app.post("/api/doubt")
def ask_doubt(payload: DoubtRequest) -> dict:
    """Generate a structured Doubt-Board explanation for a paused/interrupted question."""
    return {
        "question": payload.question,
        "board": "doubt",
        "answer_text": (
            f"Great question on {payload.current_topic}: {payload.question}. "
            "On the Doubt Board, we isolate just this concept so your main lesson stays clean."
        ),
        "draw_events": [
            {
                "id": "doubt-root",
                "type": "box",
                "label": payload.current_topic,
                "x": 180,
                "y": 90,
                "w": 220,
                "h": 64,
                "color": "black",
            },
            {
                "id": "doubt-clarify",
                "type": "box",
                "label": payload.question[:38],
                "x": 150,
                "y": 215,
                "w": 280,
                "h": 72,
                "color": "blue",
            },
            {
                "id": "doubt-arrow",
                "type": "arrow",
                "from": [290, 154],
                "to": [290, 215],
                "color": "green",
            },
        ],
    }
