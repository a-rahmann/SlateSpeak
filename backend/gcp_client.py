"""Unified Google GenAI client supporting both Vertex AI (GCP credits) and Gemini API keys."""

from __future__ import annotations

import os
from typing import Any

FLASH_MODEL = os.getenv("GEMINI_FLASH_MODEL", "gemini-3.5-flash")
PRO_MODEL = os.getenv("GEMINI_PRO_MODEL", "gemini-pro-latest")


def has_gcp_project() -> bool:
    """Return True if GOOGLE_CLOUD_PROJECT is configured for Vertex AI / Cloud TTS."""
    proj = os.getenv("GOOGLE_CLOUD_PROJECT", "").strip()
    return bool(proj and proj != "your-gcp-project-id")


def has_valid_gemini_key() -> bool:
    """Return True if a non-placeholder GEMINI_API_KEY is configured."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return bool(key and key != "your_gemini_api_key_here")


def is_ai_configured() -> bool:
    """Return True if either Vertex AI (GCP) or Gemini API key is configured."""
    return has_gcp_project() or has_valid_gemini_key()


def get_genai_client() -> Any | None:
    """Return a google.genai.Client using Vertex AI when GOOGLE_CLOUD_PROJECT is set, else API key."""
    if not is_ai_configured():
        return None

    from google import genai

    if has_gcp_project():
        project = os.getenv("GOOGLE_CLOUD_PROJECT", "").strip()
        location = os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1").strip() or "us-central1"
        return genai.Client(vertexai=True, project=project, location=location)

    return genai.Client(api_key=os.getenv("GEMINI_API_KEY", "").strip())
