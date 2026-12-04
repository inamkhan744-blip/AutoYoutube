# Project memory

## Product intent & audience

- "AutoTube" — a YouTube Automation SaaS: generate faceless videos (script → voiceover → render) and auto-upload to YouTube.
- Audience: solo creators/automation channels; mobile-first usage expected.
- Partially backend-powered: live Gemini script generation; final video rendering explicitly deferred (user decision — show script + clip previews only).

## Brand personality & voice

- Professional, polished SaaS product feel; sleek and modern, not cookie-cutter.
- Product named "AutoTube" (working name, unconfirmed).

## Visual design & UX direction

- Dark theme with emerald accent; hover effects and smooth transitions; lucide-react icons.
- Persistent sidebar; collapses to hamburger slide-out on mobile.
- Dashboard: stat cards + Recent Activity with color-coded status badges (Pending / Rendering / Uploaded).
- Create Video: form (topic, length, voice, niche) + "Generate Script & Video" CTA. Preview shows generated script (scrollable, word count + copy) and inline-playing stock clips rendered with HTML5 `<video>` tags (Pixabay medium quality, falling back to small) — replaced earlier mock progress animation, then Pexels thumbnails.
- My Videos: table on desktop, cards on mobile; contextual action ("Upload to YouTube" vs "View on YouTube"); live search + status filter chips.
- Settings: Gemini + Pixabay API key inputs, Gemini model dropdown, Auto-Upload toggle, Daily Schedule toggle with time picker.
- Statuses color-coded consistently across views.

## Decisions, constraints & rationale

- Vite + React + Tailwind + lucide-react only; `@/` path alias (per global instructions; not restated).
- Stock-footage provider switched from Pexels → **Pixabay video API** (user request: Pexels stopped issuing keys). Query uses script-derived keywords in `q`; clips parsed from `videos.medium.url` / `videos.small.url`.
- Gemini calls run server-side in a public Supabase Edge Function so API keys stay secret; keys stored in Supabase Edge Functions Secrets (`GEMINI_API_KEY`, `PIXABAY_API_KEY`), not `.env`. Edge function has no auth (no sign-in exists); input validation applied; flagged risk of exposed URL burning keys.
- **User-selectable Gemini model** added (Settings dropdown, persisted in localStorage alongside Pixabay key): gemini-1.5-flash (default), gemini-1.5-pro, gemini-1.0-pro. Assistant proactively added **gemini-2.0-flash** option since 1.0-pro is already retired by Google.
- Specific error alerts implemented: missing Gemini key, missing Pixabay key, invalid key, and 404 → "model not found / likely retired, pick another in Settings."
- Settings/Create Video save via localStorage on frontend (videos/settings don't persist server-side yet). Build passes cleanly.
- Responsive: tables → cards on small screens; sidebar → hamburger.

## Open questions & assumptions

- User still needs to provide a Pixabay key (free tier) and Gemini key; generation blocked until configured.
- Whether server-side code also needs updating to honor selected model / Pixabay (user described client-side URLs) — verify frontend/backend alignment.
- Auth/user accounts recommended to lock down public edge function; undecided.
- Final video rendering (stitching clips + voiceover) deferred; approach TBD.
- YouTube auto-upload OAuth handling and backend persistence undefined.
- Pricing/plans, multi-channel support undefined; "AutoTube" name unconfirmed.
- gemini-1.0-pro is retired — kept in dropdown per user request but expected to 404.