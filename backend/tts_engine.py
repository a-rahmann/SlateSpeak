"""Multi-host TTS engine (Cartesia / ElevenLabs / Browser-Speech fallback) with word-level timestamps."""

from __future__ import annotations

import base64
import os
import re
from typing import Any

import httpx

from gcp_client import has_gcp_project

# Default ElevenLabs & Cartesia voice IDs for Host A (curious) & Host B (explainer)
ELEVENLABS_VOICES = {
    "Host A": "21m00Tcm4TlvDq8ikWAM",  # Rachel
    "Host B": "pNInz6obpgDQGcFmaJgB",  # Adam
}

CARTESIA_VOICES = {
    "Host A": "a0e99841-438c-4a64-b679-ae501e7d6091",
    "Host B": "694f9389-aac1-45b6-b726-9d9369183238",
}

GOOGLE_TTS_VOICES = {
    "en": {
        "languageCode": "en-US",
        "Host A": "en-US-Neural2-F",
        "Host B": "en-US-Neural2-D",
    },
    "hi": {
        "languageCode": "hi-IN",
        "Host A": "hi-IN-Neural2-A",
        "Host B": "hi-IN-Neural2-B",
    },
    "te": {
        "languageCode": "te-IN",
        "Host A": "te-IN-Standard-A",
        "Host B": "te-IN-Standard-B",
    },
}


def estimate_word_timings(
    text: str, start_ms: int, end_ms: int
) -> list[dict[str, Any]]:
    """Compute proportional word-level timestamps across [start_ms, end_ms]."""
    words = [w for w in text.strip().split() if w]
    if not words:
        return []

    total_duration = max(400, end_ms - start_ms)
    # Weight slightly by word length so longer words get proportional time
    weights = [max(2, len(re.sub(r"[^a-zA-Z0-9]", "", w))) for w in words]
    total_weight = sum(weights)

    timings: list[dict[str, Any]] = []
    cursor = float(start_ms)
    for word, weight in zip(words, weights):
        span = (weight / total_weight) * total_duration
        w_start = int(round(cursor))
        w_end = int(round(cursor + span))
        timings.append({"word": word, "startMs": w_start, "endMs": w_end})
        cursor += span

    if timings:
        timings[-1]["endMs"] = max(timings[-1]["endMs"], end_ms)
    return timings


def _alignment_to_word_timings(
    text: str,
    characters: list[str],
    char_starts: list[float],
    char_ends: list[float],
    offset_ms: int,
) -> list[dict[str, Any]]:
    """Convert ElevenLabs character-level timestamps into word-level timestamps."""
    if not characters or len(characters) != len(char_starts):
        return []

    word_timings: list[dict[str, Any]] = []
    current_chars: list[str] = []
    word_start_s: float | None = None
    word_end_s: float = 0.0

    for ch, s_sec, e_sec in zip(characters, char_starts, char_ends):
        if ch.isspace():
            if current_chars and word_start_s is not None:
                word_timings.append(
                    {
                        "word": "".join(current_chars),
                        "startMs": offset_ms + int(round(word_start_s * 1000)),
                        "endMs": offset_ms + int(round(word_end_s * 1000)),
                    }
                )
                current_chars = []
                word_start_s = None
        else:
            if word_start_s is None:
                word_start_s = s_sec
            current_chars.append(ch)
            word_end_s = e_sec

    if current_chars and word_start_s is not None:
        word_timings.append(
            {
                "word": "".join(current_chars),
                "startMs": offset_ms + int(round(word_start_s * 1000)),
                "endMs": offset_ms + int(round(word_end_s * 1000)),
            }
        )

    return word_timings or estimate_word_timings(
        text, offset_ms, offset_ms + max(1500, len(text) * 55)
    )


def _active_tts_provider() -> str:
    cartesia_key = os.getenv("CARTESIA_API_KEY", "").strip()
    eleven_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    google_tts_key = os.getenv("GOOGLE_CLOUD_API_KEY", "").strip()
    if cartesia_key:
        return "cartesia"
    if eleven_key:
        return "elevenlabs"
    if google_tts_key or has_gcp_project():
        return "google-cloud-tts"
    return "browser-speech"


def _get_google_access_token() -> str | None:
    try:
        import google.auth
        import google.auth.transport.requests

        creds, _ = google.auth.default(
            scopes=["https://www.googleapis.com/auth/cloud-platform"]
        )
        creds.refresh(google.auth.transport.requests.Request())
        return creds.token
    except Exception:
        return None


def _synthesize_google_tts(
    text: str, speaker: str, start_ms: int, language: str = "en"
) -> dict[str, Any] | None:
    api_key = os.getenv("GOOGLE_CLOUD_API_KEY", "").strip()
    token = None if api_key else _get_google_access_token()
    if not api_key and not token:
        return None

    lang_cfg = GOOGLE_TTS_VOICES.get(language, GOOGLE_TTS_VOICES["en"])
    voice_name = lang_cfg.get(speaker, lang_cfg["Host A"])

    url = "https://texttospeech.googleapis.com/v1/text:synthesize"
    headers = {"Content-Type": "application/json"}
    params = {}
    if api_key:
        params["key"] = api_key
    elif token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                url,
                params=params,
                headers=headers,
                json={
                    "input": {"text": text},
                    "voice": {
                        "languageCode": lang_cfg["languageCode"],
                        "name": voice_name,
                    },
                    "audioConfig": {"audioEncoding": "MP3"},
                },
            )
            if resp.status_code != 200:
                return None
            audio_b64 = resp.json().get("audioContent")
            if not audio_b64:
                return None
            est_duration = max(1800, len(text.split()) * 360)
            return {
                "provider": "google-cloud-tts",
                "audio_base64": audio_b64,
                "mime_type": "audio/mpeg",
                "duration_ms": est_duration,
                "word_timings": estimate_word_timings(
                    text, start_ms, start_ms + est_duration
                ),
            }
    except Exception:
        return None


def _synthesize_elevenlabs(
    text: str, speaker: str, start_ms: int
) -> dict[str, Any] | None:
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not api_key:
        return None

    voice_id = ELEVENLABS_VOICES.get(speaker, ELEVENLABS_VOICES["Host A"])
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps"

    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                url,
                headers={
                    "xi-api-key": api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "text": text,
                    "model_id": "eleven_flash_v2_5",
                },
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            audio_b64 = data.get("audio_base64")
            alignment = data.get("alignment") or {}
            word_timings = _alignment_to_word_timings(
                text=text,
                characters=alignment.get("characters", []),
                char_starts=alignment.get("character_start_times_seconds", []),
                char_ends=alignment.get("character_end_times_seconds", []),
                offset_ms=start_ms,
            )
            duration_ms = (
                (word_timings[-1]["endMs"] - start_ms)
                if word_timings
                else max(2000, len(text) * 55)
            )
            return {
                "provider": "elevenlabs",
                "audio_base64": audio_b64,
                "mime_type": "audio/mpeg",
                "duration_ms": duration_ms,
                "word_timings": word_timings,
            }
    except Exception:
        return None


def _synthesize_cartesia(
    text: str, speaker: str, start_ms: int
) -> dict[str, Any] | None:
    api_key = os.getenv("CARTESIA_API_KEY", "").strip()
    if not api_key:
        return None

    voice_id = CARTESIA_VOICES.get(speaker, CARTESIA_VOICES["Host A"])
    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                "https://api.cartesia.ai/tts/bytes",
                headers={
                    "X-API-Key": api_key,
                    "Cartesia-Version": "2024-06-10",
                    "Content-Type": "application/json",
                },
                json={
                    "model_id": "sonic-english",
                    "transcript": text,
                    "voice": {"mode": "id", "id": voice_id},
                    "output_format": {
                        "container": "wav",
                        "encoding": "pcm_s16le",
                        "sample_rate": 24000,
                    },
                },
            )
            if resp.status_code != 200:
                return None

            audio_bytes = resp.content
            # PCM s16le 24kHz mono -> 48000 bytes/sec (minus 44-byte WAV header)
            pcm_len = max(0, len(audio_bytes) - 44)
            duration_ms = max(1000, int(round((pcm_len / 48000.0) * 1000)))
            word_timings = estimate_word_timings(
                text, start_ms, start_ms + duration_ms
            )
            return {
                "provider": "cartesia",
                "audio_base64": base64.b64encode(audio_bytes).decode("ascii"),
                "mime_type": "audio/wav",
                "duration_ms": duration_ms,
                "word_timings": word_timings,
            }
    except Exception:
        return None


def synthesize_segment(
    text: str,
    speaker: str = "Host A",
    start_ms: int = 0,
    end_ms: int | None = None,
    language: str = "en",
) -> dict[str, Any]:
    """Synthesize a single dialogue segment with Cartesia -> ElevenLabs -> Google Cloud TTS -> Browser fallback."""
    provider = _active_tts_provider()
    if provider == "cartesia":
        res = _synthesize_cartesia(text, speaker, start_ms)
        if res:
            return res
    elif provider == "elevenlabs":
        res = _synthesize_elevenlabs(text, speaker, start_ms)
        if res:
            return res
    elif provider == "google-cloud-tts":
        res = _synthesize_google_tts(text, speaker, start_ms, language)
        if res:
            return res

    est_duration = (
        max(1200, end_ms - start_ms)
        if end_ms is not None
        else max(1800, len(text.split()) * 360)
    )
    return {
        "provider": "browser-speech",
        "audio_base64": None,
        "mime_type": None,
        "duration_ms": est_duration,
        "word_timings": estimate_word_timings(text, start_ms, start_ms + est_duration),
    }
