# Project memory

## Product intent & audience

- "AutoTube" — a YouTube Automation SaaS: generate faceless videos (script → voiceover → render) and auto-upload to YouTube.
- Audience: solo creators/automation channels; mobile-first usage expected.
- Now partially backend-powered: real Gemini script generation and Pexels stock-clip fetching are live; final video rendering explicitly deferred (user decision — show script + clip URLs only for now).

## Brand personality & voice

- Professional, polished SaaS product feel; sleek and modern, not cookie-cutter.
- Product named "AutoTube" (working name, unconfirmed).

## Visual design & UX direction

- Dark theme with emerald accent; hover effects and smooth transitions; lucide-react icons.
- Persistent sidebar; collapses to hamburger slide-out on mobile.
- Dashboard: stat cards (Total Videos, Uploaded, Subscribers, Est. Revenue) + Recent Activity with color-coded status badges (Pending / Rendering / Uploaded).
- Create Video: form (topic, length 5/10 mins, voice, niche) + "Generate Script & Video" CTA. Preview area now shows real results: full generated script in a scrollable box with word count + copy button, and a grid of up to 9 Pexels landscape clip thumbnails (click to open video file) with duration/resolution. This replaced the earlier mock multi-step progress animation.
- My Videos: table on desktop, cards on mobile; title/date/duration/status, contextual action ("Upload to YouTube" vs "View on YouTube"); live search + status filter chips.
- Settings: Gemini + YouTube API key inputs, Auto-Upload toggle, Daily Schedule toggle with time picker.
- Statuses color-coded consistently across views.

## Decisions, constraints & rationale

- Vite + React + Tailwind + lucide-react only; `@/` path alias (per global instructions; not restated).
- Gemini + Pexels calls run server-side in a deployed Supabase Edge Function so API keys stay secret (user originally asked for `.env` keys; edge-function secret store used instead). Gemini also derives 3 stock-footage search phrases from the script's story beats for Pexels queries.
- Edge function is public (no auth) because the app has no sign-in — input validation applied; flagged to user that exposed URL could burn API keys.
- Users must supply `GEMINI_API_KEY` and `PEXELS_API_KEY` via Supabase Edge Functions Secrets (or paste in chat); generation fails until configured.
- Earlier frontend work was mock data; forms/tables don't persist yet. Build passes cleanly.
- Responsive: tables → cards on small screens; sidebar → hamburger.

## Open questions & assumptions

- API keys not yet provided by user — generation is blocked until added.
- Auth/user accounts recommended next to lock down the public edge function; undecided.
- Final video rendering (stitching clips + voiceover) intentionally deferred; approach TBD.
- YouTube auto-upload via Data API needs OAuth handling decisions; backend persistence for videos/settings still undefined.
- Pricing/plans and multi-channel support undefined; "AutoTube" name unconfirmed.