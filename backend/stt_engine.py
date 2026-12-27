"""Speech-to-Text engine: Groq Whisper or Vertex AI / Gemini Multimodal Audio."""

from __future__ import annotations

import os
from typing import Any

import httpx

from gcp_client import FLASH_MODEL, get_genai_client


def has_valid_groq_key() -> bool:
    """Return True if a non-empty GROQ_API_KEY is configured."""
    return bool(os.getenv("GROQ_API_KEY", "").strip())


def _transcribe_with_gemini_audio(
    audio_bytes: bytes, content_type: str
) -> dict[str, Any] | None:
    client = get_genai_client()
    if not client:
        return None

    try:
        from google.genai import types

        mime = content_type if content_type.startswith("audio/") else "audio/wav"
        response = client.models.generate_content(
            model=FLASH_MODEL,
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=mime),
                (
                    "Transcribe this student voice question accurately. "
                    "The speaker may use English, Hindi, or Telugu mixed with English technical keywords. "
                    "Return ONLY the transcribed question text, nothing else."
                ),
            ],
            config=types.GenerateContentConfig(temperature=0.0),
        )
        text = (response.text or "").strip()
        if text:
            return {
                "text": text,
                "provider": "vertex-gemini-audio",
                "error": None,
            }
    except Exception:
        return None
    return None


def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "interrupt.wav",
    content_type: str = "audio/wav",
) -> dict[str, Any]:
    """Transcribe spoken interruption audio via Groq Whisper or Vertex AI / Gemini Audio."""
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if api_key:
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    data={
                        "model": "whisper-large-v3-turbo",
                        "response_format": "json",
                        "language": "en",
                    },
                    files={"file": (filename, audio_bytes, content_type)},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return {
                        "text": str(data.get("text") or "").strip(),
                        "provider": "groq-whisper",
                        "error": None,
                    }
        except Exception:
            pass

    gemini_res = _transcribe_with_gemini_audio(audio_bytes, content_type)
    if gemini_res:
        return gemini_res

    return {
        "text": "",
        "provider": "unavailable",
        "error": "Configure GOOGLE_CLOUD_PROJECT, GEMINI_API_KEY, or GROQ_API_KEY for voice transcription",
    }
