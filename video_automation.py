#!/usr/bin/env python3
"""Render an AutoTube payload into a finished YouTube video.

The script reads the JSON payload produced by the web app
(``title``, ``description``, ``tags``, ``script``, ``voiceId``, ``videoUrls``,
``thumbnailUrl``) and:

1. synthesises the narration with edge-tts,
2. downloads the Pixabay stock clips with requests,
3. stitches the clips with moviepy, looping / cutting them to the narration
   length,
4. muxes the narration over the stitched video,
5. downloads the thumbnail when one is provided,
6. uploads the result to YouTube with the supplied SEO metadata.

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
import json
import os
import pickle
import sys
from math import ceil
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import requests
from edge_tts import Communicate
from moviepy import AudioFileClip, VideoFileClip, concatenate_videoclips

SCOPES = ["https://www.googleapis.com/auth/youtube.upload"]
DEFAULT_VOICE = "en-US-ChristopherNeural"
DEFAULT_INPUT = "input.json"
DEFAULT_OUTPUT = "output/final_video.mp4"
DEFAULT_BUILD_DIR = "build"
DEFAULT_CLIENT_SECRETS = "client_secrets.json"
DEFAULT_TOKEN_FILE = "token.pickle"
TARGET_SIZE = (1280, 720)
TARGET_FPS = 30
REQUEST_TIMEOUT = 60
REQUEST_HEADERS = {"User-Agent": "AutoTube/1.0 (video automation)"}
REQUIRED_FIELDS = ("script", "title", "videoUrls")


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
    if not isinstance(urls, list) or not urls:
        raise SystemExit("videoUrls must be a non-empty list of video URLs.")

    payload.setdefault("description", "")
    payload.setdefault("tags", [])
    payload.setdefault("voiceId", DEFAULT_VOICE)
    payload.setdefault("thumbnailUrl", "")
    return payload


def synthesize_audio(script: str, voice: str, out_path: Path) -> Path:
    """Generate the narration MP3 with edge-tts."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    log(f"Generating narration with voice {voice!r}")

    async def _run() -> None:
        await Communicate(script, voice).save(str(out_path))

    asyncio.run(_run())

    if not out_path.exists() or out_path.stat().st_size == 0:
        raise RuntimeError("edge-tts did not produce an audio file.")
    return out_path


def download_file(url: str, dest: Path, session: requests.Session | None = None) -> Path:
    """Stream a URL to disk."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    client = session or requests
    with client.get(url, stream=True, timeout=REQUEST_TIMEOUT, headers=REQUEST_HEADERS) as response:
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
        try:
            download_file(str(url), dest, session)
        except (requests.RequestException, RuntimeError) as exc:
            log(f"WARNING: skipping {url} ({exc})")
            continue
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


def build_video(clip_paths: list[Path], audio_path: Path, out_path: Path) -> Path:
    """Stitch clips to the narration length and mux the narration on top."""
    audio = AudioFileClip(str(audio_path))
    narration_length = float(audio.duration or 0)
    if narration_length <= 0:
        audio.close()
        raise RuntimeError("The generated narration has no duration.")

    sources: list[VideoFileClip] = []
    final = None
    try:
        for path in clip_paths:
            clip = VideoFileClip(str(path))
            if clip.duration and clip.duration > 0:
                sources.append(_fit_to_frame(clip).without_audio())
            else:
                clip.close()
        if not sources:
            raise RuntimeError("None of the downloaded clips could be decoded.")

        sequence = concatenate_videoclips(sources, method="compose")
        if not sequence.duration or sequence.duration <= 0:
            raise RuntimeError("The stitched video has no duration.")

        # Loop the footage when it is shorter than the narration.
        repeats = max(1, ceil(narration_length / sequence.duration))
        looped = sequence if repeats == 1 else concatenate_videoclips([sequence] * repeats, method="compose")

        final = looped.subclipped(0, narration_length).with_audio(audio)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        log(f"Writing {out_path} ({narration_length:.1f}s)")
        final.write_videofile(
            str(out_path),
            fps=TARGET_FPS,
            codec="libx264",
            audio_codec="aac",
            preset="medium",
            threads=4,
            logger=None,
        )
    finally:
        for clip in sources:
            clip.close()
        audio.close()

    if not out_path.exists() or out_path.stat().st_size == 0:
        raise RuntimeError("Rendering finished without producing a video file.")
    return out_path


def download_thumbnail(url: str, directory: Path) -> Path | None:
    """Download the thumbnail image when one is supplied."""
    if not url:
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
    tags = [str(tag) for tag in payload.get("tags") or []][:500]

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
    response = None
    while response is None:
        progress, response = request.next_chunk()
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
    parser.add_argument("--privacy", default="private", choices=["public", "unlisted", "private"])
    parser.add_argument("--skip-upload", action="store_true", help="Only render the video")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    payload = load_payload(Path(args.input))
    build_dir = Path(args.build_dir)
    build_dir.mkdir(parents=True, exist_ok=True)

    script = str(payload["script"])
    voice = str(payload.get("voiceId") or DEFAULT_VOICE)

    audio_path = synthesize_audio(script, voice, build_dir / "narration.mp3")
    clip_paths = download_videos([str(url) for url in payload["videoUrls"]], build_dir / "clips")
    thumbnail_path = download_thumbnail(str(payload.get("thumbnailUrl") or ""), build_dir)
    video_path = build_video(clip_paths, audio_path, Path(args.output))
    log(f"Rendered video: {video_path}")

    if args.skip_upload:
        log("Skipping YouTube upload (--skip-upload)")
        return 0

    try:
        video_id = upload_to_youtube(
            video_path,
            payload,
            args.privacy,
            Path(args.client_secrets),
            Path(args.token),
            thumbnail_path,
        )
    except FileNotFoundError as exc:
        log(f"WARNING: {exc}")
        log("Video rendered but not uploaded.")
        return 1

    log(f"Uploaded: https://youtu.be/{video_id}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
