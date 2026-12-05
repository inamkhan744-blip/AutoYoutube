# AutoTube

Free AI video studio for faceless Urdu YouTube channels: generate a script and
metadata, pick stock footage and thumbnails, render the video on free GitHub
Actions runners, and optionally upload it to YouTube.

## What it does

- **Create Video** — Gemini writes an authentic Urdu script (Quran, Hadith,
  Anbiya, Sahaba) plus title, description, tags and a thumbnail hook. Footage
  comes from Pixabay and Pexels; a thumbnail is drawn in the browser (no cost).
- **My Videos** — library with search, filters, favorites, sorting, notes,
  script/clip editing, thumbnail studio, delete, and one-click
  **Render on GitHub**. Status follows the workflow run and turns **Uploaded**
  with a YouTube link once the renderer reports the upload.
- **Schedule** — content calendar with an `.ics` export.
- **Settings** — API keys, voice, subtitles, narration, music, watermark,
  render quality, upload privacy and the GitHub cloud render connection.

## Local development

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run lint
npm run build
```

The app is a static Vite + React + TypeScript site; all API calls happen in
your browser and keys stay in `localStorage`.

## API keys (free)

| Key | Where to get it | Used for |
| --- | --- | --- |
| Gemini | aistudio.google.com/apikey | script, metadata, AI scene images |
| Pixabay | pixabay.com/api/docs | stock footage |
| Pexels | pexels.com/api | extra HD b-roll (optional) |

## Cloud render (free GitHub Actions)

1. Point Settings → GitHub Cloud Render at this repository and a personal
   access token (classic, `workflow` scope).
2. Add these repository secrets (Settings → Secrets and variables → Actions):

   - `GEMINI_API_KEY` — enables AI scene images in the renderer.
   - `YOUTUBE_CLIENT_SECRETS` — contents of your OAuth `client_secrets.json`.
   - `YOUTUBE_TOKEN_PICKLE_B64` — base64 of `token.pickle`. Create it with one
     local run of `python video_automation.py`; refresh it when the token
     expires, otherwise the upload step fails with a clear message.

3. Press **Render on GitHub** in My Videos. The app commits
   `payloads/<video-id>.json`, dispatches `run_automation.yml`, then reads
   `upload_results/<video-id>.json` to mark the video Uploaded.

Without the YouTube secrets the run still renders the MP4 and uploads it as a
build artifact; the app then keeps the status at **Rendered**.

## Local rendering

```bash
pip install -r requirements.txt
python video_automation.py --input input.json --output output/final_video.mp4 --skip-upload
```

`input.json` in the repo root is an example payload. The renderer downloads
Pixabay/Pexels clips, synthesises Urdu narration with edge-tts, burns
word-timed subtitles, mixes optional music, grades the footage, and encodes
1080p (or 1080x1920) H.264.

## Notes

- Videos and thumbnails live in browser storage (~5 MB). Delete old videos
  from My Videos when storage fills up; thumbnails also download as JPG.
- Upload privacy is set in Settings (public, unlisted, private).
- The workflow no longer runs on a schedule: a render only starts when the app
  dispatches it, so an old payload can never be re-uploaded daily.
