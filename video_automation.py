#!/usr/bin/env python3
"""Render an AutoTube payload into a finished YouTube video.

The script reads the JSON payload produced by the web app
(``title``, ``description``, ``tags``, ``script``, ``voiceId``, ``videoUrls``,
``thumbnailUrl``) and:

1. synthesises the narration with edge-tts and writes word-timed subtitles,
2. downloads the Pixabay stock clips (Islamic-themed footage) with requests,
3. stitches the clips with moviepy with a subtle Ken Burns zoom, looping /
   cutting them to the narration length,
4. muxes the narration over the stitched video (no background music — the
   Urdu voiceover is the only audio bed),
5. burns the Urdu subtitles into the video with ffmpeg,
6. downloads the thumbnail when one is provided,
7. uploads the result to YouTube with the supplied SEO metadata.

Usage:
    python video_automation.py --input input.json --output output/final_video.mp4

Uploads need ``client_secrets.json`` (OAuth client) and ``token.pickle``
(cached credentials). The first local run opens a browser to authorise the
account and writes ``token.pickle``; in CI, provide that pickle as a secret.
Use ``--skip-upload`` to only render the video.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import math
import os
import pickle
import re
import shutil
import subprocess
import sys
import time
from math import ceil
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlencode, urlparse

import numpy as np
import requests
from PIL import Image
from edge_tts import Communicate
from edge_tts.exceptions import NoAudioReceived
from moviepy import (
    AudioFileClip,
    CompositeAudioClip,
    CompositeVideoClip,
    ImageClip,
    VideoFileClip,
    concatenate_audioclips,
    concatenate_videoclips,
)
from moviepy.video.fx import CrossFadeIn

SCOPES = ["https://www.googleapis.com/auth/youtube.upload"]
DEFAULT_VOICE = "ur-PK-AsadNeural"
DEFAULT_INPUT = "input.json"
DEFAULT_OUTPUT = "output/final_video.mp4"
DEFAULT_BUILD_DIR = "build"
DEFAULT_CLIENT_SECRETS = "client_secrets.json"
DEFAULT_TOKEN_FILE = "token.pickle"
TARGET_SIZE = (1920, 1080)
TARGET_FPS = 30


def target_size_for(aspect_ratio: str) -> tuple[int, int]:
    """Return (width, height) for the requested aspect ratio."""
    if str(aspect_ratio or "").strip() == "9:16":
        return (1080, 1920)
    return (1920, 1080)
# Overlap between consecutive clips for a soft cinematic crossfade.
CROSSFADE_SECONDS = 1.0
# Slightly slower narration reads better for Urdu storytelling.
TTS_RATE = "-8%"
TTS_PITCH = "+0Hz"
# Encoder presets, chosen from the app's Render Quality setting.
RENDER_PRESETS = {
    "fast": ("veryfast", "23"),
    "balanced": ("medium", "20"),
    "high": ("slow", "18"),
}
# Colour grades applied per visual style, so the same stock footage reads as
# cinematic, animated, action, vintage and so on. Values are ffmpeg filters.
STYLE_GRADES = {
    "cinematic": "eq=contrast=1.06:saturation=1.08:gamma=0.98,unsharp=3:3:0.25,vignette=PI/6",
    "documentary": "eq=contrast=1.03:saturation=1.0:brightness=0.005",
    "cartoon3d": "eq=contrast=1.12:saturation=1.35:brightness=0.02,unsharp=5:5:0.8",
    "action": "eq=contrast=1.15:saturation=1.12,unsharp=5:5:0.5,vignette=PI/5",
    "anime": "eq=contrast=1.1:saturation=1.3:brightness=0.01,unsharp=5:5:0.6",
    "devotional": "eq=contrast=1.03:saturation=0.95:gamma=1.02",
    "vintage": "curves=vintage,noise=alls=10:allf=t+u,eq=contrast=1.05",
    "noir": "hue=s=0,eq=contrast=1.22:brightness=-0.02,vignette=PI/4",
    "tech": "colorbalance=bs=0.1:gm=0.03,eq=saturation=1.18:contrast=1.07",
    "nature": "eq=contrast=1.04:saturation=1.05:gamma=1.01",
    "horror": "eq=contrast=1.2:saturation=0.75:brightness=-0.04,colorbalance=bs=0.08:rs=-0.05,vignette=PI/4.5",
}
DEFAULT_VISUAL_STYLE = "cinematic"

# ---------------------------------------------------------------------------
# AI scene visuals: one generated still per script beat, turned into a moving
# shot by the Ken Burns pass. Images come from Gemini's free image model using
# the same free API key the app already uses (Actions secret GEMINI_API_KEY),
# so the whole pipeline still costs nothing. A free Pollinations token is
# accepted as a second, optional provider.
# ---------------------------------------------------------------------------
GEMINI_IMAGE_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# Current Nano Banana image models (2026). Older names such as
# gemini-2.0-flash-preview-image-generation were retired by Google, which made
# every scene fail with HTTP 404. The first model that works is reused for the
# rest of the run; dead names are remembered so they are not retried.
GEMINI_IMAGE_MODELS = (
    "gemini-nano-banana-2.1",
    "gemini-3.1-flash-lite-image",
    "gemini-3.1-flash-image",
    "gemini-3-pro-image",
    "gemini-2.5-flash-image",
)
_GEMINI_IMAGE_UNSUPPORTED: set[str] = set()
AI_IMAGE_ENDPOINT = "https://image.pollinations.ai/prompt/{prompt}"
AI_IMAGE_MODEL = "flux"
AI_SCENE_MAX = 48
AI_SCENE_WORDS = 20
AI_SCENE_ATTEMPTS = 3
AI_SCENE_RETRY_DELAY = 6
AI_SCENE_PAUSE = 1.0
# Look of the generated stills, per visual style chosen in the app.
SCENE_IMAGE_STYLES = {
    "cinematic": "cinematic film still, anamorphic lens, volumetric light, subtle film grain, 35mm, photorealistic, highly detailed",
    "documentary": "documentary photograph, natural light, real location, editorial detail, photorealistic",
    "cartoon3d": "3D animated movie still, Pixar style, soft global illumination, expressive characters, bright vibrant colours",
    "action": "epic action film still, dramatic rim light, dust in the air, wide heroic framing, non-graphic",
    "anime": "anime key visual, cel shaded, dramatic sky, detailed painted background, studio quality",
    "devotional": "serene devotional still, soft golden light, mist, calm spiritual atmosphere, respectful",
    "vintage": "vintage 35mm film still, faded warm tones, slight grain and halation, 1970s colour",
    "noir": "film noir still, high contrast black and white, hard shadows, rainy night",
    "tech": "futuristic technology still, neon rim light, clean sci-fi set, cinematic depth",
    "nature": "nature documentary still, golden hour, ultra detailed landscape, epic scale",
    "horror": "horror film still, moonlight, fog, unsettling long shadows, desaturated, cinematic",
}


def style_grade_for(visual_style: Any) -> str:
    """Return the ffmpeg colour grade for a visual style id (empty if none)."""
    key = str(visual_style or "").strip().lower()
    return STYLE_GRADES.get(key, STYLE_GRADES[DEFAULT_VISUAL_STYLE])
# YouTube plays back around -14 LUFS; normalise so videos sound consistent.
AUDIO_FILTERS = "highpass=f=80,loudnorm=I=-14:TP=-1.5:LRA=11"
# edge-tts occasionally returns no audio (rate limit / overloaded voice).
TTS_MAX_ATTEMPTS = 3
TTS_RETRY_DELAY_SECONDS = 5
# If the chosen voice cannot narrate (service hiccup, voice retired, key IP
# blocked), other Urdu voices are tried before giving up on the render.
TTS_FALLBACK_VOICES = (
    "ur-PK-AsadNeural",
    "ur-PK-UzmaNeural",
    "ur-IN-SalmanNeural",
    "ur-IN-GulNeural",
)
# A very long single TTS request occasionally comes back with no audio. The
# narration is then re-sent sentence by sentence in chunks of this size.
TTS_CHUNK_CHARS = 360
# Subtle cinematic push-in / pull-out (Ken Burns). Kept gentle on purpose.
KEN_BURNS_ZOOM = 0.08
REQUEST_TIMEOUT = 60
REQUEST_HEADERS = {"User-Agent": "AutoTube/1.0 (video automation)"}
REQUIRED_FIELDS = ("script", "title", "videoUrls")

# Subtitle styling: ~7 words per cue, and a cue break on a long pause.
SUBTITLE_MAX_WORDS = 7
SUBTITLE_MAX_GAP = 1.2
SUBTITLE_FONT_NAME = "Noto Nastaliq Urdu"
URDU_FONT_FILENAME = "NotoNastaliqUrdu.ttf"
URDU_FONT_URLS = (
    "https://github.com/google/fonts/raw/main/ofl/notonastaliqurdu/NotoNastaliqUrdu%5Bwght%5D.ttf",
    "https://raw.githubusercontent.com/google/fonts/main/ofl/notonastaliqurdu/NotoNastaliqUrdu%5Bwght%5D.ttf",
)
URDU_SYSTEM_FONTS = (
    "/usr/share/fonts/truetype/noto/NotoNastaliqUrdu-Regular.ttf",
    "/usr/share/fonts/opentype/noto/NotoNastaliqUrdu-Regular.ttf",
    "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
)


def log(message: str) -> None:
    print(f"[video_automation] {message}", flush=True)


def load_payload(path: Path) -> dict[str, Any]:
    """Read and minimally validate the JSON payload."""
    if not path.exists():
        raise SystemExit(f"Input file not found: {path}")

    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"{path} is not valid JSON: {exc}") from exc

    if not isinstance(payload, dict):
        raise SystemExit(f"{path} must contain a JSON object.")

    missing = [field for field in REQUIRED_FIELDS if not payload.get(field)]
    if missing:
        raise SystemExit(f"{path} is missing required field(s): {', '.join(missing)}")

    urls = payload.get("videoUrls")
    if payload.get("aiScenes"):
        # AI scene mode builds the film from generated stills, so stock clips
        # are optional and act as a fallback if image generation fails.
        payload["videoUrls"] = urls if isinstance(urls, list) else []
    elif not isinstance(urls, list) or not urls:
        raise SystemExit("videoUrls must be a non-empty list of video URLs (or set aiScenes for AI visuals).")

    payload.setdefault("description", "")
    payload.setdefault("tags", [])
    payload.setdefault("voiceId", DEFAULT_VOICE)
    payload.setdefault("thumbnailUrl", "")
    payload.setdefault("aspectRatio", "16:9")
    payload.setdefault("musicEnabled", False)
    payload.setdefault("musicUrl", "")
    payload.setdefault("musicVolume", 0.15)
    return payload


def _srt_timestamp(seconds: float) -> str:
    """Format seconds as an SRT timestamp (HH:MM:SS,mmm)."""
    total_ms = max(0, int(round(seconds * 1000)))
    hours, total_ms = divmod(total_ms, 3_600_000)
    minutes, total_ms = divmod(total_ms, 60_000)
    secs, millis = divmod(total_ms, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def _words_to_cues(words: list[tuple[str, float, float]]) -> list[tuple[float, float, str]]:
    """Group timed words into readable subtitle cues."""
    cues: list[tuple[float, float, str]] = []
    current: list[str] = []
    start = 0.0
    end = 0.0

    for text, word_start, word_end in words:
        if current and (len(current) >= SUBTITLE_MAX_WORDS or word_start - end > SUBTITLE_MAX_GAP):
            cues.append((start, end, " ".join(current)))
            current = []
        if not current:
            start = word_start
        current.append(text)
        end = max(end, word_end)

    if current:
        cues.append((start, end, " ".join(current)))
    # Keep each cue visible until the next one starts, but at least 0.6s.
    for index in range(len(cues)):
        cue_start, cue_end, text = cues[index]
        if index + 1 < len(cues):
            cue_end = max(cue_end, min(cues[index + 1][0], cue_start + 6.0))
        cues[index] = (cue_start, max(cue_end, cue_start + 0.6), text)
    return cues


def _write_srt(cues: list[tuple[float, float, str]], path: Path) -> Path:
    """Write cues to a UTF-8 SRT file."""
    lines: list[str] = []
    for index, (start, end, text) in enumerate(cues, start=1):
        lines.append(str(index))
        lines.append(f"{_srt_timestamp(start)} --> {_srt_timestamp(end)}")
        lines.append(text)
        lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def _rate_value(value: Any, default: str = TTS_RATE) -> str:
    """Normalise a payload speech-rate value into an edge-tts rate string."""
    if value is None or value == "":
        return default
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return default
        return text if text.endswith("%") else f"{text}%"
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return default
    return f"{number:+d}%"


def _pitch_value(value: Any, default: str = TTS_PITCH) -> str:
    """Normalise a payload pitch value into an edge-tts pitch string."""
    if isinstance(value, str) and value.strip():
        return value.strip()
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return default
    return f"{number:+d}Hz"


def render_preset_for(quality: Any) -> tuple[str, str]:
    """Return (x264 preset, crf) for the requested render quality."""
    return RENDER_PRESETS.get(str(quality or "").strip().lower(), RENDER_PRESETS["balanced"])


# ---------------------------------------------------------------------------
# Urdu narration text preparation.
#
# edge-tts reads raw digits, English words and markdown characters literally,
# which makes the Urdu narration sound broken. Expanding numbers into Urdu
# words and stripping formatting gives the clean, even delivery of a Pakistani
# news bulletin.
# ---------------------------------------------------------------------------
# Every number 0-99 in Urdu: the spoken forms are irregular, so a tens+ones
# rule would say "چالیس سات" instead of "سینتالیس".
_URDU_NUMBERS = (
    "صفر ایک دو تین چار پانچ چھ سات آٹھ نو دس گیارہ بارہ تیرہ چودہ پندرہ سولہ سترہ اٹھارہ انیس "
    "بیس اکیس بائیس تئیس چوبیس پچیس چھبیس ستائیس اٹھائیس انتیس "
    "تیس اکتیس بتیس تینتیس چونتیس پینتیس چھتیس سینتیس اڑتیس انتالیس "
    "چالیس اکتالیس بیالیس تینتالیس چوالیس پینتالیس چھیالیس سینتالیس اڑتالیس انچاس "
    "پچاس اکاون باون ترپن چون پچپن چھپن ستاون اٹھاون انسٹھ "
    "ساٹھ اکسٹھ باسٹھ ترسٹھ چونسٹھ پینسٹھ چھیاسٹھ سڑسٹھ اڑسٹھ انہتر "
    "ستر اکہتر بہتر تہتر چوہتر پچہتر چھہتر ستتر اٹھہتر اناسی "
    "اسی اکیاسی بیاسی تراسی چوراسی پچاسی چھیاسی ستاسی اٹھاسی نواسی "
    "نوے اکانوے بانوے ترانوے چورانوے پچانوے چھیانوے ستانوے اٹھانوے ننانوے".split()
)
_URDU_DIGIT_TABLE = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _urdu_under_100(number: int) -> str:
    return _URDU_NUMBERS[number]


def _urdu_under_1000(number: int) -> str:
    parts: list[str] = []
    hundreds, rest = divmod(number, 100)
    if hundreds:
        parts.append(("" if hundreds == 1 else _URDU_NUMBERS[hundreds] + " ") + "سو")
    if rest:
        parts.append(_urdu_under_100(rest))
    return " ".join(parts)


def _urdu_int_words(number: int) -> str:
    """Whole number as Urdu words, in the Pakistani reading style."""
    if number == 0:
        return _URDU_NUMBERS[0]
    # Years read as "انیس سو سینتالیس", not "ایک ہزار نو سو ...".
    if 1100 <= number <= 1999:
        return "انیس سو " + _urdu_under_100(number - 1900)
    parts: list[str] = []
    for scale, name in ((10_000_000, "کروڑ"), (100_000, "لاکھ"), (1_000, "ہزار")):
        count, number = divmod(number, scale)
        if count:
            parts.append(_urdu_under_1000(count) + " " + name)
    if number:
        parts.append(_urdu_under_1000(number))
    return " ".join(parts)


def _urdu_number_token(token: str) -> str:
    """Convert one numeric token (digits, commas, decimals) to Urdu words."""
    raw = token.replace(",", "")
    if "." in raw:
        whole, _, fraction = raw.partition(".")
        if whole.isdigit() and fraction.isdigit() and whole:
            decimals = " ".join(_URDU_NUMBERS[int(d)] for d in fraction[:4])
            return _urdu_int_words(int(whole)) + " اعشاریہ " + decimals
        return token
    if not raw.isdigit():
        return token
    value = int(raw)
    # Absurdly long numbers (ids, timestamps) are better left as they are.
    if value > 9_999_999_999:
        return token
    return _urdu_int_words(value)


def prepare_narration_text(text: str) -> str:
    """Clean narration text so the Urdu TTS voice sounds natural and clear."""
    cleaned = str(text or "").translate(_URDU_DIGIT_TABLE)
    cleaned = cleaned.replace("&", " اور ").replace("+", " اور ").replace("%", " فیصد ")
    # Markdown / brackets / control characters are not spoken content.
    cleaned = re.sub(r"[*_#`~\[\]{}<>|\\]", " ", cleaned)
    cleaned = re.sub(r"\d+(?:[.,]\d+)*", lambda m: _urdu_number_token(m.group(0)), cleaned)
    # Latin words in an Urdu script are read out letter by letter.
    if re.search(r"[A-Za-z]{2,}", cleaned):
        log("WARNING: narration contains Latin words; the Urdu voice may mispronounce them")
    cleaned = re.sub(r"[ \t\r\f\v]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def synthesize_audio(
    script: str,
    voice: str,
    out_path: Path,
    rate: str = TTS_RATE,
    pitch: str = TTS_PITCH,
) -> tuple[Path, Path]:
    """Generate the narration MP3 plus word-timed Urdu subtitles."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    script = prepare_narration_text(script)
    if not script:
        raise RuntimeError("The narration script is empty after cleaning.")
    log(f"Generating narration with voice {voice!r} (rate {rate}, pitch {pitch})")

    def _voice_order() -> list[str]:
        order = [voice]
        order += [name for name in TTS_FALLBACK_VOICES if name != voice]
        return order

    def _chunks() -> list[str]:
        sentences = [part.strip() for part in re.split(r"(?<=[۔!?؟])\s+", script) if part.strip()]
        if not sentences:
            sentences = [script]
        pieces: list[str] = []
        current = ""
        for sentence in sentences:
            if current and len(current) + len(sentence) + 1 > TTS_CHUNK_CHARS:
                pieces.append(current)
                current = sentence
            else:
                current = f"{current} {sentence}".strip()
        if current:
            pieces.append(current)
        return pieces

    async def _stream(text: str, path: Path, spoken_voice: str) -> list[tuple[str, float, float]]:
        """One TTS request: stream audio to disk and collect word timings."""
        collected: list[tuple[str, float, float]] = []
        communicate = Communicate(text, spoken_voice, rate=rate, pitch=pitch, boundary="WordBoundary")
        with path.open("wb") as handle:
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    handle.write(chunk["data"])
                elif chunk["type"] in ("WordBoundary", "SentenceBoundary"):
                    word = str(chunk.get("text") or "").strip()
                    if not word:
                        continue
                    # edge-tts reports timings in 100-nanosecond ticks.
                    offset = float(chunk.get("offset") or 0) / 1e7
                    duration = float(chunk.get("duration") or 0) / 1e7
                    collected.append((word, offset, offset + duration))
        return collected

    async def _speak(
        text: str, path: Path, spoken_voice: str, attempts: int
    ) -> list[tuple[str, float, float]]:
        """Narrate one piece, retrying through temporary service failures."""
        last_error: Exception | None = None
        for attempt in range(1, attempts + 1):
            # Never keep a partial file from a failed attempt.
            path.unlink(missing_ok=True)
            try:
                words = await _stream(text, path, spoken_voice)
            except Exception as exc:  # edge-tts raises several unrelated types
                last_error = exc
                # A bad voice name never starts working; move to the next voice.
                if attempt == attempts or isinstance(exc, ValueError):
                    break
                log(
                    f"WARNING: edge-tts attempt {attempt}/{attempts} with {spoken_voice} failed "
                    f"({type(exc).__name__}: {exc}); retrying in {TTS_RETRY_DELAY_SECONDS}s"
                )
                await asyncio.sleep(TTS_RETRY_DELAY_SECONDS)
                continue

            if path.exists() and path.stat().st_size > 0:
                if attempt > 1:
                    log(f"Narration succeeded on attempt {attempt} with {spoken_voice}")
                return words

            # The stream ended without any audio: same temporary failure.
            last_error = NoAudioReceived("the stream finished without audio")
            if attempt == attempts:
                break
            log(
                f"WARNING: edge-tts attempt {attempt}/{attempts} with {spoken_voice} produced no audio; "
                f"retrying in {TTS_RETRY_DELAY_SECONDS}s"
            )
            await asyncio.sleep(TTS_RETRY_DELAY_SECONDS)

        path.unlink(missing_ok=True)
        detail = f"{type(last_error).__name__}: {last_error}" if last_error else "unknown error"
        raise RuntimeError(f"edge-tts could not narrate with {spoken_voice} ({detail})")

    async def _run_chunked() -> list[tuple[str, float, float]]:
        """Re-send the narration in sentence chunks; only a bad chunk retries."""
        pieces = _chunks()
        parts_dir = out_path.parent / f"{out_path.stem}_parts"
        parts_dir.mkdir(parents=True, exist_ok=True)
        collected: list[tuple[str, float, float]] = []
        audio = bytearray()
        elapsed = 0.0
        try:
            for index, piece in enumerate(pieces):
                part_path = parts_dir / f"part_{index:03d}.mp3"
                words: list[tuple[str, float, float]] = []
                last_error: Exception | None = None
                for spoken_voice in _voice_order():
                    try:
                        words = await _speak(piece, part_path, spoken_voice, 2)
                        last_error = None
                        break
                    except RuntimeError as exc:
                        last_error = exc
                if last_error is not None:
                    raise RuntimeError(
                        f"narration failed on part {index + 1}/{len(pieces)}: {last_error}"
                    )
                clip = AudioFileClip(str(part_path))
                duration = float(clip.duration or 0)
                clip.close()
                audio += part_path.read_bytes()
                collected += [(word, start + elapsed, end + elapsed) for word, start, end in words]
                elapsed += duration
                part_path.unlink(missing_ok=True)
                if index < len(pieces) - 1:
                    log(f"Narrated part {index + 1}/{len(pieces)}")
        finally:
            try:
                parts_dir.rmdir()
            except OSError:
                pass
        out_path.write_bytes(bytes(audio))
        log(f"Narrated the whole script in {len(pieces)} part(s)")
        return collected

    async def _run() -> list[tuple[str, float, float]]:
        for index, spoken_voice in enumerate(_voice_order()):
            attempts = TTS_MAX_ATTEMPTS if index == 0 else 2
            try:
                return await _speak(script, out_path, spoken_voice, attempts)
            except RuntimeError as exc:
                log(f"WARNING: {exc}")
        # The service refused the long request for every voice: send it in pieces.
        log("WARNING: full narration failed; retrying in smaller pieces")
        return await _run_chunked()

    words = asyncio.run(_run())

    if not out_path.exists() or out_path.stat().st_size == 0:
        raise RuntimeError("edge-tts did not produce an audio file.")

    srt_path = out_path.with_suffix(".srt")
    if not words:
        # No boundary events: spread the script words over the audio duration.
        audio = AudioFileClip(str(out_path))
        total = float(audio.duration or 0)
        audio.close()
        tokens = script.split()
        if total > 0 and tokens:
            per_word = total / len(tokens)
            words = [(token, i * per_word, (i + 1) * per_word) for i, token in enumerate(tokens)]

    if words:
        _write_srt(_words_to_cues(words), srt_path)
        log(f"Wrote {len(words)} timed words to {srt_path}")
    else:
        log("WARNING: could not build subtitles for this narration")
    return out_path, srt_path


def _looks_like_image(path: Path) -> bool:
    """Reject HTML/JSON error pages saved with an image name."""
    try:
        with path.open("rb") as handle:
            head = handle.read(12)
    except OSError:
        return False
    return head.startswith(b"\xff\xd8") or head.startswith(b"\x89PNG") or head[:4] == b"RIFF"


def scene_prompts_for(script: str, niche: str, visual_style: Any) -> list[str]:
    """Turn the narration into one image prompt per visual beat."""
    words = str(script or "").split()
    if not words:
        return []

    style_key = str(visual_style or "").strip().lower()
    style_hint = SCENE_IMAGE_STYLES.get(style_key, SCENE_IMAGE_STYLES[DEFAULT_VISUAL_STYLE])
    subject = " ".join(str(niche or "").split())[:90].strip() or "cinematic storytelling"

    chunks = [words[index : index + AI_SCENE_WORDS] for index in range(0, len(words), AI_SCENE_WORDS)]
    if len(chunks) > AI_SCENE_MAX:
        # Keep the whole narration covered instead of dropping the ending.
        step = ceil(len(chunks) / AI_SCENE_MAX)
        chunks = [sum(chunks[index : index + step], []) for index in range(0, len(chunks), step)][:AI_SCENE_MAX]

    prompts: list[str] = []
    for chunk in chunks:
        beat = " ".join(chunk).strip().strip("\u060c\u06d4\u061f.,;:!?\u2018\u2019\u201c\u201d\"'")
        if not beat:
            continue
        prompts.append(f"{subject}, {beat}, {style_hint}, vertical-friendly composition, no text, no watermark, no logo")
    return prompts


class GeminiImageUnavailable(RuntimeError):
    """No configured Gemini image model works for this key (retired or denied)."""


def _gemini_scene_image(prompt: str, dest: Path, aspect_ratio: str, api_key: str) -> Path:
    """Render one still with Gemini's image model (free tier)."""
    ratio = "9:16" if str(aspect_ratio).strip() == "9:16" else "16:9"
    body: dict[str, Any] = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["TEXT", "IMAGE"],
            "imageConfig": {"aspectRatio": ratio},
        },
    }
    models = [os.getenv("GEMINI_IMAGE_MODEL", "").strip()]
    models += [model for model in GEMINI_IMAGE_MODELS if model != models[0]]
    models = [name for name in models if name and name not in _GEMINI_IMAGE_UNSUPPORTED]
    if not models:
        raise GeminiImageUnavailable(
            "none of the configured Gemini image models are supported by this API key"
        )

    last_error = "unknown error"
    for model in models:
        url = GEMINI_IMAGE_ENDPOINT.format(model=model)
        for attempt in (1, 2):
            response = requests.post(
                url,
                params={"key": api_key},
                json=body,
                timeout=REQUEST_TIMEOUT * 2,
                headers=REQUEST_HEADERS,
            )
            if response.status_code == 400 and attempt == 1 and "imageConfig" in body["generationConfig"]:
                # Older image models reject imageConfig; retry without it.
                body["generationConfig"].pop("imageConfig", None)
                continue
            if response.status_code >= 400:
                detail = (response.text or "")[:200]
                last_error = f"{model}: HTTP {response.status_code} {detail}"
                lowered = detail.lower()
                # A retired or unsupported model will never work; remember it so
                # the remaining scenes do not repeat the same 404 hundreds of
                # times (and waste the whole render's time).
                if (
                    response.status_code == 404
                    or "not found" in lowered
                    or "not supported" in lowered
                ):
                    _GEMINI_IMAGE_UNSUPPORTED.add(model)
                break

            for candidate in response.json().get("candidates", []):
                for part in (candidate.get("content") or {}).get("parts", []):
                    inline = part.get("inlineData") or part.get("inline_data") or {}
                    data = inline.get("data")
                    if data:
                        try:
                            dest.write_bytes(base64.b64decode(str(data), validate=True))
                        except (ValueError, TypeError) as exc:
                            last_error = f"{model}: invalid image data ({exc})"
                            break
                        return dest
            last_error = f"{model}: response had no image"
            break

    raise RuntimeError(last_error)


def _pollinations_scene(url: str, dest: Path, session: requests.Session, token: str) -> Path:
    """Download one free Pollinations still (token optional)."""
    headers = {"Authorization": f"Bearer {token}"} if token else None
    return download_file(url, dest, session, headers)


def generate_scene_images(
    prompts: list[str],
    directory: Path,
    aspect_ratio: str = "16:9",
    seed_base: int = 7,
) -> list[Path]:
    """Generate one still per prompt with a free image provider."""
    directory.mkdir(parents=True, exist_ok=True)
    width, height = target_size_for(aspect_ratio)
    session = requests.Session()
    paths: list[Path] = []

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    pollinations_token = os.getenv("POLLINATIONS_TOKEN", "").strip()
    if not gemini_key and not pollinations_token:
        log(
            "WARNING: AI scenes need GEMINI_API_KEY (free) or POLLINATIONS_TOKEN."
            " Add the secret in the repository settings to enable them."
        )
        return []

    gemini_failures = 0
    for index, prompt in enumerate(prompts):
        dest = directory / f"scene_{index:02d}.jpg"
        params = urlencode(
            {
                "width": width,
                "height": height,
                "model": AI_IMAGE_MODEL,
                "nologo": "true",
                "seed": seed_base + index,
            }
        )
        url = f"{AI_IMAGE_ENDPOINT.format(prompt=quote(prompt, safe=''))}?{params}"

        for attempt in range(1, AI_SCENE_ATTEMPTS + 1):
            try:
                if gemini_key:
                    try:
                        _gemini_scene_image(prompt, dest, aspect_ratio, gemini_key)
                    except GeminiImageUnavailable as exc:
                        log(f"WARNING: {exc}. Using free Pollinations images instead.")
                        gemini_key = ""
                        _pollinations_scene(url, dest, session, pollinations_token)
                    except (requests.RequestException, RuntimeError) as exc:
                        # A key without image access fails the same way every
                        # time; stop wasting minutes on it after a few scenes.
                        gemini_failures += 1
                        if gemini_failures >= 3:
                            log(
                                "WARNING: Gemini image generation keeps failing; "
                                "switching to free Pollinations images."
                            )
                            gemini_key = ""
                        raise
                else:
                    _pollinations_scene(url, dest, session, pollinations_token)
                if not _looks_like_image(dest):
                    raise RuntimeError("endpoint returned something that is not an image")
            except (requests.RequestException, RuntimeError) as exc:
                log(f"WARNING: scene {index + 1}/{len(prompts)} failed (attempt {attempt}/{AI_SCENE_ATTEMPTS}): {exc}")
                dest.unlink(missing_ok=True)
                if attempt < AI_SCENE_ATTEMPTS:
                    time.sleep(AI_SCENE_RETRY_DELAY)
                continue
            log(f"Generated scene {len(paths) + 1}/{len(prompts)}")
            paths.append(dest)
            break
        time.sleep(AI_SCENE_PAUSE)

    return paths


def download_file(
    url: str,
    dest: Path,
    session: requests.Session | None = None,
    extra_headers: dict[str, str] | None = None,
) -> Path:
    """Stream a URL to disk."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    client = session or requests
    headers = {**REQUEST_HEADERS, **(extra_headers or {})}
    with client.get(url, stream=True, timeout=REQUEST_TIMEOUT, headers=headers) as response:
        response.raise_for_status()
        with dest.open("wb") as handle:
            for chunk in response.iter_content(chunk_size=1 << 15):
                if chunk:
                    handle.write(chunk)

    if not dest.exists() or dest.stat().st_size == 0:
        raise RuntimeError(f"Downloaded file is empty: {url}")
    return dest


def download_videos(urls: list[str], directory: Path) -> list[Path]:
    """Download every stock clip, skipping any that fail."""
    directory.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    paths: list[Path] = []

    for index, url in enumerate(urls):
        suffix = Path(urlparse(str(url)).path).suffix or ".mp4"
        if len(suffix) > 5:
            suffix = ".mp4"
        dest = directory / f"clip_{index:02d}{suffix}"
        for attempt in range(1, 4):
            try:
                download_file(str(url), dest, session)
                break
            except (requests.RequestException, RuntimeError) as exc:
                if attempt == 3:
                    log(f"WARNING: skipping {url} ({exc})")
                    dest.unlink(missing_ok=True)
                    break
                log(f"WARNING: clip download attempt {attempt}/3 failed ({exc}); retrying")
                time.sleep(2 * attempt)
                continue
        if dest.exists() and dest.stat().st_size > 0:
            paths.append(dest)

    if not paths:
        raise RuntimeError("Could not download any of the provided video URLs.")
    log(f"Downloaded {len(paths)} clip(s)")
    return paths


def _fit_to_frame(clip: VideoFileClip) -> VideoFileClip:
    """Scale a clip to cover the 1280x720 frame, then centre-crop it."""
    width, height = clip.w, clip.h
    scale = max(TARGET_SIZE[0] / width, TARGET_SIZE[1] / height)
    resized = clip.resized((int(round(width * scale)), int(round(height * scale))))
    return resized.cropped(
        x_center=resized.w / 2,
        y_center=resized.h / 2,
        width=TARGET_SIZE[0],
        height=TARGET_SIZE[1],
    )


def _crossfade(clips: list[VideoFileClip]) -> VideoFileClip:
    """Play the clips back to back with a soft crossfade at every cut."""
    if len(clips) == 1:
        return clips[0]

    # Very short shots (a 1s b-roll clip, say) would otherwise make the
    # timeline step backwards and collapse the sequence.
    min_length = CROSSFADE_SECONDS * 2
    clips = [
        clip if float(clip.duration or 0) >= min_length else clip.with_duration(min_length)
        for clip in clips
    ]

    total = sum(float(clip.duration or 0) for clip in clips) - CROSSFADE_SECONDS * (len(clips) - 1)
    timeline = 0.0
    placed = []
    for index, clip in enumerate(clips):
        if index > 0:
            clip = clip.with_effects([CrossFadeIn(CROSSFADE_SECONDS)])
        placed.append(clip.with_start(timeline).with_position("center"))
        timeline += float(clip.duration or 0) - CROSSFADE_SECONDS

    return CompositeVideoClip(placed, size=TARGET_SIZE).with_duration(total)


def _handheld(t: float, seed: float = 0.0) -> tuple[float, float]:
    """Tiny two-sine camera drift so shots never look locked to a tripod."""
    x = 2.2 * math.sin(t * 1.7 + seed) + 1.1 * math.sin(t * 3.3 + seed * 2.0)
    y = 1.7 * math.sin(t * 2.1 + seed * 3.0) + 0.9 * math.sin(t * 4.3)
    return (x, y)


def _depth_mask(size: tuple[int, int]):
    """Soft vertical gradient: sky stays far, the ground in front moves faster."""
    width, height = size
    ramp = np.linspace(0.0, 1.0, height)
    ramp = ramp * ramp * (3.0 - 2.0 * ramp)
    column = np.repeat(ramp[:, None], width, axis=1)
    return ImageClip(column, is_mask=True)


def _scene_clip(path: Path, duration: float, headroom: float = 1.18) -> ImageClip:
    """Load a still once at its final size (the parallax move needs headroom)."""
    with Image.open(path) as raw:
        image = raw.convert("RGB")

    target_w = int(round(TARGET_SIZE[0] * headroom))
    target_h = int(round(TARGET_SIZE[1] * headroom))
    scale = max(target_w / image.width, target_h / image.height)
    image = image.resize(
        (max(1, int(round(image.width * scale))), max(1, int(round(image.height * scale)))),
        Image.LANCZOS,
    )
    left = max(0, (image.width - target_w) // 2)
    top = max(0, (image.height - target_h) // 2)
    image = image.crop((left, top, left + target_w, top + target_h))
    return ImageClip(np.array(image)).with_duration(duration)


def _parallax(still: VideoFileClip, index: int, duration: float) -> VideoFileClip:
    """Fake 2.5D depth: two layers of the same still drift at different speeds."""
    base = still
    travel_x = max(1.0, (float(base.w) - TARGET_SIZE[0]) / 2.0)
    travel_y = max(1.0, (float(base.h) - TARGET_SIZE[1]) / 2.0)
    direction = 1.0 if index % 2 == 0 else -1.0
    seed = index * 0.7

    def far(t: float):
        progress = min(max(t / duration, 0.0), 1.0)
        shake_x, shake_y = _handheld(t, seed)
        return (
            -travel_x * progress * 0.15 * direction + shake_x,
            -travel_y * progress * 0.12 + shake_y,
        )

    def near(t: float):
        progress = min(max(t / duration, 0.0), 1.0)
        shake_x, shake_y = _handheld(t, seed)
        return (
            travel_x * progress * 0.45 * direction + shake_x,
            travel_y * progress * 0.35 + shake_y,
        )

    far_layer = CompositeVideoClip([base.with_position(far)], size=TARGET_SIZE)
    near_layer = CompositeVideoClip([base.with_position(near)], size=TARGET_SIZE).with_mask(
        _depth_mask(TARGET_SIZE).with_duration(duration)
    )
    composite = CompositeVideoClip([far_layer, near_layer], size=TARGET_SIZE).with_duration(duration)
    # The depth mask has done its job; a mask on the final clip would force an
    # alpha-channel encode for the whole film.
    return composite.without_mask()


def _ken_burns(clip: VideoFileClip, index: int) -> VideoFileClip:
    """Add a slow camera move (zoom or pan) inside a fixed target-size canvas."""
    duration = float(clip.duration or 0)
    if duration <= 0:
        return clip

    # Every third shot pans sideways so a run of stills never feels like a
    # slideshow; the others push in or pull out.
    if index % 3 == 2:
        pan_zoom = 1.0 + KEN_BURNS_ZOOM
        zoomed = clip.resized(pan_zoom)
        travel = max(0.0, float(zoomed.w) - float(TARGET_SIZE[0]))
        centre_y = -max(0.0, float(zoomed.h) - float(TARGET_SIZE[1])) / 2.0
        pan_left = index % 6 == 2

        def position(t: float):
            progress = min(max(t / duration, 0.0), 1.0)
            offset = travel * (progress if pan_left else 1.0 - progress)
            shake_x, shake_y = _handheld(t, index * 0.9)
            return (-offset + shake_x, centre_y + shake_y)

        return CompositeVideoClip([zoomed.with_position(position)], size=TARGET_SIZE).with_duration(duration)

    # Even clips zoom in, odd clips zoom out.
    if index % 2 == 0:
        start, end = 1.0, 1.0 + KEN_BURNS_ZOOM
    else:
        start, end = 1.0 + KEN_BURNS_ZOOM, 1.0

    def factor(t: float) -> float:
        progress = min(max(t / duration, 0.0), 1.0)
        return start + (end - start) * progress

    zoomed = clip.resized(factor)
    return CompositeVideoClip([zoomed.with_position("center")], size=TARGET_SIZE).with_duration(duration)


def build_video(
    clip_paths: list[Path],
    audio_path: Path,
    out_path: Path,
    aspect_ratio: str = "16:9",
    music_path: Path | None = None,
    music_volume: float = 0.15,
    quality: str = "balanced",
    image_paths: list[Path] | None = None,
) -> Path:
    """Stitch clips to the narration length and mux the narration on top."""
    global TARGET_SIZE
    TARGET_SIZE = target_size_for(aspect_ratio)

    audio = AudioFileClip(str(audio_path))
    narration_length = float(audio.duration or 0)
    if narration_length <= 0:
        audio.close()
        raise RuntimeError("The generated narration has no duration.")

    sources: list[VideoFileClip] = []
    final = None
    music_clip = None
    try:
        if image_paths:
            # Spread the stills across the narration so nothing has to repeat.
            per_shot = narration_length / max(1, len(image_paths))
            per_shot = min(max(per_shot + CROSSFADE_SECONDS * 0.8, 4.0), 12.0)
            log(f"Animating {len(image_paths)} AI scene(s) at ~{per_shot:.1f}s each")
            b_roll = list(clip_paths)
            if b_roll:
                log(f"Mixing {len(b_roll)} real b-roll clip(s) between the AI scenes")
            for index, path in enumerate(image_paths):
                # Every third shot is real footage (when available), so the
                # video keeps true motion in between the generated stills.
                if b_roll and index > 0 and index % 3 == 2:
                    clip_path = b_roll.pop(0)
                    try:
                        real = VideoFileClip(str(clip_path))
                        length = float(real.duration or 0)
                        if length > 0:
                            shot = real.without_audio().subclipped(0, min(per_shot, length))
                            sources.append(_ken_burns(_fit_to_frame(shot), len(sources)))
                            continue
                        real.close()
                    except Exception as exc:  # pragma: no cover - best effort
                        log(f"WARNING: b-roll {Path(clip_path).name} skipped ({exc})")
                try:
                    still = _scene_clip(path, per_shot)
                except Exception as exc:  # pragma: no cover - corrupt image
                    log(f"WARNING: skipping scene image {path.name} ({exc})")
                    continue
                sources.append(_parallax(still, len(sources), per_shot))
        else:
            for path in clip_paths:
                clip = VideoFileClip(str(path))
                if clip.duration and clip.duration > 0:
                    sources.append(_ken_burns(_fit_to_frame(clip).without_audio(), len(sources)))
                else:
                    clip.close()
        if not sources:
            raise RuntimeError("None of the downloaded clips or scene images could be decoded.")

        sequence = _crossfade(sources)
        if not sequence.duration or sequence.duration <= 0:
            raise RuntimeError("The stitched video has no duration.")

        # Loop the footage when it is shorter than the narration.
        repeats = max(1, ceil(narration_length / sequence.duration))
        looped = sequence if repeats == 1 else concatenate_videoclips([sequence] * repeats, method="compose")

        video = looped.subclipped(0, narration_length)

        # Mix the narration with an optional background music bed.
        audio_bed = audio
        if music_path is not None and music_path.exists():
            try:
                music_clip = AudioFileClip(str(music_path))
                # Loop the music to the narration length.
                if music_clip.duration and music_clip.duration > 0:
                    music_repeats = max(1, ceil(narration_length / float(music_clip.duration)))
                    music_looped = (
                        music_clip
                        if music_repeats == 1
                        else concatenate_audioclips([music_clip] * music_repeats)
                    )
                    music_looped = music_looped.subclipped(0, narration_length).with_volume_scaled(
                        max(0.0, min(1.0, float(music_volume)))
                    )
                    # Ease the bed in and out so it never starts or stops abruptly
                    # under the narration.
                    try:
                        from moviepy.audio.fx import AudioFadeIn, AudioFadeOut

                        music_looped = music_looped.with_effects(
                            [
                                AudioFadeIn(1.5),
                                AudioFadeOut(min(3.0, max(0.5, narration_length * 0.08))),
                            ]
                        )
                    except Exception as exc:  # pragma: no cover - best effort
                        log(f"WARNING: music fade could not be applied ({exc})")
                    audio_bed = CompositeAudioClip([audio, music_looped])
                    log("Mixed background music into the soundtrack")
            except Exception as exc:  # pragma: no cover - best effort
                log(f"WARNING: background music could not be mixed ({exc})")
                audio_bed = audio

        final = video.with_audio(audio_bed)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        encoder_preset, encoder_crf = render_preset_for(quality)
        log(
            f"Writing {out_path} ({narration_length:.1f}s, {TARGET_SIZE[0]}x{TARGET_SIZE[1]}, "
            f"preset {encoder_preset}, crf {encoder_crf})"
        )
        final.write_videofile(
            str(out_path),
            fps=TARGET_FPS,
            codec="libx264",
            audio_codec="aac",
            audio_bitrate="192k",
            audio_fps=48000,
            preset=encoder_preset,
            ffmpeg_params=["-crf", encoder_crf],
            threads=4,
            logger=None,
        )
    finally:
        for clip in sources:
            clip.close()
        audio.close()
        if music_clip is not None:
            music_clip.close()

    if not out_path.exists() or out_path.stat().st_size == 0:
        raise RuntimeError("Rendering finished without producing a video file.")
    return out_path


def ensure_urdu_font(font_dir: Path) -> Path | None:
    """Return a font that can render Urdu, downloading Noto Nastaliq if needed."""
    font_dir.mkdir(parents=True, exist_ok=True)
    dest = font_dir / URDU_FONT_FILENAME
    if dest.exists() and dest.stat().st_size > 0:
        return dest

    for url in URDU_FONT_URLS:
        try:
            download_file(url, dest)
            log(f"Downloaded Urdu font to {dest}")
            return dest
        except (requests.RequestException, RuntimeError) as exc:
            log(f"WARNING: font download failed ({exc})")

    for candidate in URDU_SYSTEM_FONTS:
        if Path(candidate).exists():
            log(f"Using system font {candidate}")
            return Path(candidate)

    return None


def _ffmpeg_binary() -> str:
    """Prefer the system ffmpeg, falling back to the one bundled with moviepy."""
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:  # pragma: no cover - optional fallback
        return "ffmpeg"


def _ass_colour(value: Any) -> str:
    """Convert a #RRGGBB colour into ASS &HAABBGGRR form."""
    text = str(value or "").strip().lstrip("#")
    if len(text) != 6:
        return "&H00FFFFFF"
    try:
        red, green, blue = (int(text[index : index + 2], 16) for index in (0, 2, 4))
    except ValueError:
        return "&H00FFFFFF"
    return f"&H00{blue:02X}{green:02X}{red:02X}"


def escape_drawtext_file(value: str) -> str:
    """Escape text written to a drawtext ``textfile`` (only % needs escaping)."""
    return str(value).replace("%", "\\%")


def burn_subtitles(
    video_path: Path,
    srt_path: Path,
    font_path: Path | None,
    out_path: Path,
    font_size: int = 24,
    colour: str = "#ffffff",
    position: str = "bottom",
    quality: str = "balanced",
    watermark_text: str = "",
    visual_style: str = DEFAULT_VISUAL_STYLE,
) -> Path:
    """Grade the footage, then burn the subtitles and watermark into the video."""
    has_subtitles = srt_path.exists()
    watermark_text = str(watermark_text or "").strip()
    grade = style_grade_for(visual_style)

    if not has_subtitles and not watermark_text and not grade:
        log("WARNING: no subtitle file, watermark or grade, skipping overlay pass")
        return video_path
    if not has_subtitles:
        log("WARNING: no subtitle file, only the watermark will be burned in")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    work_dir = srt_path.parent
    fonts_dir = font_path.parent if font_path else work_dir
    font_name = SUBTITLE_FONT_NAME if font_path else "Sans"

    filters: list[str] = []
    if grade:
        filters.append(grade)
        # A light moving grain reads as film rather than a clean digital still.
        if "noise=" not in grade:
            filters.append("noise=alls=4:allf=t")
    if has_subtitles:
        alignment = {"top": 8, "center": 5}.get(str(position or "bottom").strip().lower(), 2)
        margin_v = {"top": 60, "center": 0}.get(str(position or "bottom").strip().lower(), 48)
        ass_size = max(12, int(round(float(font_size or 24) * 1.5)))
        style = (
            f"FontName={font_name},FontSize={ass_size},PrimaryColour={_ass_colour(colour)},"
            "OutlineColour=&H00000000,BorderStyle=1,Outline=3,Shadow=0,"
            f"Alignment={alignment},MarginV={margin_v}"
        )
        filters.append(f"subtitles={srt_path.name}:fontsdir={fonts_dir.name}:force_style='{style}'")

    watermark_file = "watermark.txt"
    if watermark_text and font_path is None:
        log("WARNING: watermark requested but no font file is available, skipping it")
    if watermark_text and font_path is not None:
        # Text goes through a textfile so quotes, commas and percentages in a
        # channel name never break the filter graph.
        (work_dir / watermark_file).write_text(escape_drawtext_file(watermark_text), encoding="utf-8")
        filters.append(
            "drawtext="
            f"fontfile='{font_path.resolve()}':"
            f"textfile='{watermark_file}':"
            "fontcolor=white@0.65:fontsize=28:x=w-tw-40:y=40:"
            "shadowcolor=black@0.55:shadowx=2:shadowy=2"
        )

    filter_spec = ",".join(filters)
    encoder_preset, encoder_crf = render_preset_for(quality)
    command = [
        _ffmpeg_binary(),
        "-y",
        "-i",
        str(video_path.resolve()),
        "-vf",
        filter_spec,
        "-c:v",
        "libx264",
        "-preset",
        encoder_preset,
        "-crf",
        encoder_crf,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        str(out_path.resolve()),
    ]

    log(f"Burning subtitles / watermark into {out_path}")
    try:
        completed = subprocess.run(command, cwd=str(work_dir), capture_output=True, text=True)
    except OSError as exc:
        log(f"WARNING: ffmpeg not available ({exc}); keeping video without overlays")
        return video_path

    if completed.returncode != 0 or not out_path.exists() or out_path.stat().st_size == 0:
        detail = (completed.stderr or "").strip().splitlines()[-1:] or ["unknown ffmpeg error"]
        log(f"WARNING: overlay pass failed ({detail[0]}); keeping video without overlays")
        out_path.unlink(missing_ok=True)
        return video_path

    log("Burned subtitles / watermark")
    return out_path


def normalize_loudness(audio_path: Path, out_path: Path) -> Path:
    """Bring the narration to a consistent, YouTube-friendly loudness."""
    command = [
        _ffmpeg_binary(),
        "-y",
        "-i",
        str(audio_path),
        "-af",
        AUDIO_FILTERS,
        "-ar",
        "48000",
        "-b:a",
        "192k",
        str(out_path),
    ]
    try:
        completed = subprocess.run(command, capture_output=True, text=True)
    except OSError as exc:
        log(f"WARNING: ffmpeg not available for audio normalisation ({exc}); using raw narration")
        return audio_path

    if completed.returncode != 0 or not out_path.exists() or out_path.stat().st_size == 0:
        detail = (completed.stderr or "").strip().splitlines()[-1:] or ["unknown ffmpeg error"]
        log(f"WARNING: audio normalisation failed ({detail[0]}); using raw narration")
        return audio_path

    log("Normalised narration loudness (-14 LUFS, 48 kHz, 192 kbps)")
    return out_path


def download_thumbnail(url: str, directory: Path) -> Path | None:
    """Download the thumbnail image when one is supplied."""
    if not url:
        return None

    # Thumbnails generated in the browser arrive as a base64 data URL.
    if url.startswith("data:"):
        try:
            header, _, payload = url.partition(",")
            suffix = ".png" if "png" in header.lower() else ".jpg"
            dest = directory / f"thumbnail{suffix}"
            directory.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(base64.b64decode(payload))
            log(f"Saved generated thumbnail to {dest}")
            return dest
        except (ValueError, OSError) as exc:
            log(f"WARNING: thumbnail data URL could not be decoded ({exc})")
            return None

    suffix = Path(urlparse(url).path).suffix
    if suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
        suffix = ".jpg"
    dest = directory / f"thumbnail{suffix}"
    try:
        download_file(url, dest)
    except (requests.RequestException, RuntimeError) as exc:
        log(f"WARNING: thumbnail download failed ({exc})")
        return None
    log(f"Downloaded thumbnail to {dest}")
    return dest


def get_authenticated_service(client_secrets: Path, token_file: Path):
    """Build a YouTube client, reusing token.pickle when available."""
    from google.auth.transport.requests import Request
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build

    credentials = None
    if token_file.exists():
        with token_file.open("rb") as handle:
            credentials = pickle.load(handle)

    if credentials and credentials.expired and credentials.refresh_token:
        credentials.refresh(Request())
    elif not credentials or not credentials.valid:
        if not client_secrets.exists():
            raise FileNotFoundError(
                f"OAuth client file not found: {client_secrets}. "
                "Download it from Google Cloud Console (YouTube Data API v3)."
            )
        # In CI there is no browser: run_local_server would block until the job
        # times out. Fail fast with an actionable message instead.
        if os.environ.get("GITHUB_ACTIONS") or os.environ.get("CI") or not sys.stdin.isatty():
            raise RuntimeError(
                "The cached YouTube token is missing or expired and cannot be renewed "
                "without a browser. Run the script once locally to create token.pickle, "
                "then update the YOUTUBE_TOKEN_PICKLE_B64 secret."
            )
        flow = InstalledAppFlow.from_client_secrets_file(str(client_secrets), SCOPES)
        credentials = flow.run_local_server(port=0, open_browser=False)
        with token_file.open("wb") as handle:
            pickle.dump(credentials, handle)
        log(f"Saved YouTube credentials to {token_file}")

    return build("youtube", "v3", credentials=credentials)


def upload_to_youtube(
    video_path: Path,
    payload: dict[str, Any],
    privacy: str,
    client_secrets: Path,
    token_file: Path,
    thumbnail_path: Path | None = None,
) -> str:
    """Upload the rendered video and set its thumbnail."""
    from googleapiclient.http import MediaFileUpload

    youtube = get_authenticated_service(client_secrets, token_file)

    title = str(payload.get("title") or "Untitled video")[:100]
    description = str(payload.get("description") or "")[:5000]
    # YouTube rejects tag lists over 500 characters in total, not just per tag.
    tags: list[str] = []
    tag_chars = 0
    for raw in payload.get("tags") or []:
        tag = str(raw).strip()
        if not tag:
            continue
        if tag_chars + len(tag) + 1 > 500:
            break
        tags.append(tag)
        tag_chars += len(tag) + 1

    body = {
        "snippet": {
            "title": title,
            "description": description,
            "tags": tags,
            "categoryId": "22",
        },
        "status": {
            "privacyStatus": privacy,
            "selfDeclaredMadeForKids": False,
        },
    }

    media = MediaFileUpload(str(video_path), chunksize=-1, resumable=True, mimetype="video/mp4")
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)

    log(f"Uploading {video_path.name} to YouTube as {privacy!r}")
    from googleapiclient.errors import HttpError

    response = None
    failures = 0
    while response is None:
        try:
            progress, response = request.next_chunk()
        except HttpError as exc:
            status = int(getattr(exc.resp, "status", 0) or 0)
            # Retry only transient problems: a long render must not be lost to
            # one flaky upload chunk.
            if status in (429, 500, 502, 503, 504) and failures < 5:
                failures += 1
                wait = min(60, 2 ** failures)
                log(f"WARNING: upload chunk failed ({status}); retrying in {wait}s")
                time.sleep(wait)
                continue
            raise
        if progress:
            log(f"Upload progress: {int(progress.progress() * 100)}%")

    video_id = response.get("id")
    if not video_id:
        raise RuntimeError("YouTube did not return a video id.")

    if thumbnail_path and thumbnail_path.exists():
        try:
            youtube.thumbnails().set(
                videoId=video_id,
                media_body=MediaFileUpload(str(thumbnail_path)),
            ).execute()
            log("Thumbnail uploaded")
        except Exception as exc:  # thumbnail rights depend on channel verification
            log(f"WARNING: could not set thumbnail ({exc})")

    return video_id


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Render and upload an AutoTube video.")
    parser.add_argument("--input", default=os.getenv("INPUT_FILE", DEFAULT_INPUT), help="JSON payload to render")
    parser.add_argument("--output", default=os.getenv("OUTPUT_FILE", DEFAULT_OUTPUT), help="Where to write the MP4")
    parser.add_argument("--build-dir", default=os.getenv("BUILD_DIR", DEFAULT_BUILD_DIR), help="Scratch directory")
    parser.add_argument(
        "--client-secrets",
        default=os.getenv("CLIENT_SECRETS_FILE", DEFAULT_CLIENT_SECRETS),
        help="OAuth client secrets JSON",
    )
    parser.add_argument("--token", default=os.getenv("TOKEN_FILE", DEFAULT_TOKEN_FILE), help="Cached OAuth token")
    parser.add_argument(
        "--privacy",
        default=None,
        choices=["public", "unlisted", "private"],
        help="Upload privacy; the payload's privacy field wins, then this flag, then private.",
    )
    parser.add_argument("--skip-upload", action="store_true", help="Only render the video")
    parser.add_argument(
        "--result",
        default=os.getenv("UPLOAD_RESULT_FILE", "upload_result.json"),
        help="Where to write the upload result JSON",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    payload = load_payload(Path(args.input))
    build_dir = Path(args.build_dir)
    build_dir.mkdir(parents=True, exist_ok=True)

    script = str(payload["script"])
    voice = str(payload.get("voiceId") or DEFAULT_VOICE)
    aspect_ratio = str(payload.get("aspectRatio") or "16:9")
    quality = str(payload.get("renderQuality") or "balanced")

    audio_path, srt_path = synthesize_audio(
        script,
        voice,
        build_dir / "narration.mp3",
        rate=_rate_value(payload.get("speechRate")),
        pitch=_pitch_value(payload.get("speechPitch")),
    )
    audio_path = normalize_loudness(audio_path, build_dir / "narration_norm.mp3")
    image_paths: list[Path] = []
    if payload.get("aiScenes"):
        prompts = [str(item).strip() for item in (payload.get("scenePrompts") or []) if str(item).strip()]
        if not prompts:
            prompts = scene_prompts_for(script, str(payload.get("niche") or ""), payload.get("visualStyle"))
        if prompts:
            log(f"Generating {len(prompts)} AI scene image(s) with the free Gemini image model")
            image_paths = generate_scene_images(prompts, build_dir / "scenes", aspect_ratio)
        if not image_paths:
            log("WARNING: AI scene images unavailable, falling back to stock clips")

    video_urls = [str(url) for url in (payload.get("videoUrls") or [])]
    clip_paths: list[Path] = []
    if image_paths:
        log(f"Rendering from {len(image_paths)} AI scene image(s)")
        if video_urls:
            try:
                clip_paths = download_videos(video_urls[:6], build_dir / "clips")
            except RuntimeError as exc:
                log(f"WARNING: no stock b-roll available ({exc})")
                clip_paths = []
    else:
        clip_paths = download_videos(video_urls, build_dir / "clips")
    thumbnail_path = download_thumbnail(str(payload.get("thumbnailUrl") or ""), build_dir)

    music_path = None
    if payload.get("musicEnabled") and payload.get("musicUrl"):
        try:
            music_path = build_dir / "music.mp3"
            download_file(str(payload["musicUrl"]), music_path)
            log("Downloaded background music")
        except (requests.RequestException, RuntimeError) as exc:
            log(f"WARNING: background music download failed ({exc})")
            music_path = None

    output_path = Path(args.output)
    rendered_path = build_video(
        clip_paths,
        audio_path,
        build_dir / "render.mp4",
        aspect_ratio=aspect_ratio,
        music_path=music_path,
        # 0 is a valid volume (music muted) and must not fall back to 0.15.
        music_volume=float(payload.get("musicVolume") if payload.get("musicVolume") is not None else 0.15),
        quality=quality,
        image_paths=image_paths,
    )
    font_path = ensure_urdu_font(build_dir / "fonts")
    try:
        subtitle_font_size = int(float(payload.get("subtitleFontSize")))
    except (TypeError, ValueError):
        subtitle_font_size = 24
    if subtitle_font_size <= 0:
        subtitle_font_size = 24
    watermark_text = str(payload.get("watermarkText") or "") if payload.get("watermarkEnabled") else ""
    video_path = burn_subtitles(
        rendered_path,
        srt_path,
        font_path,
        output_path,
        font_size=subtitle_font_size,
        colour=str(payload.get("subtitleColor") or "#ffffff"),
        position=str(payload.get("subtitlePosition") or "bottom"),
        quality=quality,
        watermark_text=watermark_text,
        visual_style=str(payload.get("visualStyle") or DEFAULT_VISUAL_STYLE),
    )

    if video_path != output_path:
        log("Copying the rendered video without burned subtitles")
        output_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(video_path, output_path)
        video_path = output_path
    log(f"Rendered video: {video_path}")

    if args.skip_upload:
        log("Skipping YouTube upload (--skip-upload)")
        return 0

    privacy = str(payload.get("privacy") or args.privacy or "private")
    if privacy not in ("public", "unlisted", "private"):
        privacy = "private"

    try:
        video_id = upload_to_youtube(
            video_path,
            payload,
            privacy,
            Path(args.client_secrets),
            Path(args.token),
            thumbnail_path,
        )
    except (FileNotFoundError, RuntimeError) as exc:
        log(f"WARNING: {exc}")
        log("Video rendered but not uploaded.")
        return 1

    # Record the upload so the app can see it: the workflow commits this file.
    try:
        result_path = Path(args.result)
        result_path.parent.mkdir(parents=True, exist_ok=True)
        result_path.write_text(
            json.dumps(
                {
                    "videoId": video_id,
                    "url": f"https://youtu.be/{video_id}",
                    "privacy": privacy,
                    "title": str(payload.get("title") or ""),
                    "uploadedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        log(f"Wrote upload result to {result_path}")
    except OSError as exc:
        log(f"WARNING: could not write the upload result ({exc})")

    log(f"Uploaded: https://youtu.be/{video_id}")
    # Return an exit code, never the video id: sys.exit() treats a string as an
    # error message and would mark a successful upload as a failed run.
    return 0


if __name__ == "__main__":
    sys.exit(main())
