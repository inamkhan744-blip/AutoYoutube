export interface Clip {
  id: number;
  duration: number;
  image: string;
  url: string;
  quality: string;
  width: number;
  height: number;
}

export interface AppSettings {
  geminiKey: string;
  pixabayKey: string;
  pexelsKey: string;
  geminiModel: string;
  voice: string;
  // Privacy of the YouTube upload (read by the cloud renderer).
  privacy: 'public' | 'unlisted' | 'private';
  // GitHub Actions cloud render (free runners)
  githubRepo: string;
  githubToken: string;
  githubBranch: string;
  githubWorkflow: string;
  language: 'en' | 'ur';
  musicEnabled: boolean;
  musicUrl: string;
  musicVolume: number;
  // Subtitle styling for rendered video
  subtitleFontSize: number;
  subtitleColor: string;
  subtitlePosition: 'bottom' | 'top' | 'center';
  // Narration delivery
  narrationStyle: 'calm' | 'dramatic' | 'energetic';
  speechRate: number; // percent, e.g. -8
  speechPitch: number; // Hz offset, e.g. 0
  // Render speed / quality tradeoff
  renderQuality: 'fast' | 'balanced' | 'high';
  // Build the film from free AI-generated stills (one per script beat)
  // instead of stock footage. No API key needed.
  aiScenesEnabled: boolean;
  // Channel branding burned into the video
  watermarkEnabled: boolean;
  watermarkText: string;
}

// Visual styles shape the script direction, the stock footage that is searched
// and the cinematic colour grade applied by the renderer.
export type VisualStyle =
  | 'cinematic'
  | 'documentary'
  | 'cartoon3d'
  | 'action'
  | 'anime'
  | 'devotional'
  | 'vintage'
  | 'noir'
  | 'tech'
  | 'nature'
  | 'horror';

export interface VisualStyleOption {
  id: VisualStyle;
  label: string;
  blurb: string;
  keywords: string[];
  promptHint: string;
}

export const VISUAL_STYLES: VisualStyleOption[] = [
  {
    id: 'cinematic',
    label: 'Cinematic Realistic',
    blurb: 'Film-like colour, contrast and depth. Default look.',
    keywords: ['cinematic', 'dramatic sky', 'slow motion', 'landscape'],
    promptHint:
      'Write it like a cinematic documentary short: vivid scene-setting, sensory detail, natural pacing. Scenes should feel like real filmed footage.',
  },
  {
    id: 'documentary',
    label: 'Documentary',
    blurb: 'Clean, neutral, factual tone.',
    keywords: ['documentary', 'archive', 'history', 'landscape'],
    promptHint:
      'Write it like a serious documentary narration: factual, measured, clear structure with dates and names where known.',
  },
  {
    id: 'cartoon3d',
    label: 'Islamic 3D Cartoon',
    blurb: 'Family-friendly animated 3D look with bright colours.',
    keywords: ['3d animation', 'cartoon', 'animated character', 'colorful animation'],
    promptHint:
      'Write it for a family-friendly 3D animated Islamic cartoon: simple warm language children and parents can follow, visual scene beats, gentle moral lessons. Describe scenes as if they were animated (e.g. soft-lit desert, stylised camel caravan, glowing lanterns) rather than graphic or realistic violence.',
  },
  {
    id: 'action',
    label: 'Epic Action / Fighting',
    blurb: 'Fast cinematic action grade for battle and hero stories.',
    keywords: ['action', 'battle', 'warrior', 'sword', 'horses', 'desert'],
    promptHint:
      'Write a tense, fast-paced action narrative with clear hero and stakes. Keep it non-graphic: implied combat, courage and consequences, no gore or glorified violence.',
  },
  {
    id: 'anime',
    label: 'Anime',
    blurb: 'Vivid, stylised animation look.',
    keywords: ['anime', 'animation', 'illustration', 'colorful animation'],
    promptHint:
      'Write it like an anime episode: dramatic inner monologue, strong emotional beats, vivid imagery and clear scene transitions.',
  },
  {
    id: 'devotional',
    label: 'Islamic Devotional',
    blurb: 'Calm, respectful tone with mosques and nature.',
    keywords: ['mosque', 'arabic calligraphy', 'praying hands', 'night sky', 'clouds'],
    promptHint:
      'Write a calm, respectful devotional narration: reflection, gratitude and moral lessons, soft pacing, no dramatic hype.',
  },
  {
    id: 'vintage',
    label: 'Vintage Film',
    blurb: 'Old-film grain and faded warm tones.',
    keywords: ['vintage', 'old film', 'black and white', 'archive'],
    promptHint: 'Write it like a classic narrated history reel from the mid twentieth century.',
  },
  {
    id: 'noir',
    label: 'Dark Noir',
    blurb: 'Moody black-and-white mystery grade.',
    keywords: ['night', 'rain', 'city night', 'fog', 'silhouette'],
    promptHint:
      'Write a moody mystery narration with atmosphere and suspense. Keep it tasteful, no horror or graphic content.',
  },
  {
    id: 'tech',
    label: 'Neon Tech',
    blurb: 'Cool futuristic colour grade.',
    keywords: ['technology', 'circuit', 'abstract', 'city lights', 'neon'],
    promptHint: 'Write an energetic future-focused narration about technology, progress and its impact.',
  },
  {
    id: 'nature',
    label: 'Nature Calm',
    blurb: 'Soft natural tones for calm storytelling.',
    keywords: ['nature', 'mountains', 'forest', 'river', 'sunrise'],
    promptHint: 'Write a calm, reflective nature-led narration with rich visual description.',
  },
];

VISUAL_STYLES.push({
  id: 'horror',
  label: 'Horror / Mystery',
  blurb: 'Cold, foggy suspense grade for spooky stories.',
  keywords: ['fog', 'dark forest', 'night', 'abandoned house', 'moonlight'],
  promptHint:
    'Write a suspenseful, spooky mystery narration with atmosphere, unanswered questions and a twist. Keep it non-graphic and tasteful: no gore, no blasphemy, no horror that could frighten young children, and no occult practices presented positively.',
});

export const DEFAULT_VISUAL_STYLE: VisualStyle = 'cinematic';

export function visualStyleOption(id?: string): VisualStyleOption {
  return VISUAL_STYLES.find((s) => s.id === id) ?? VISUAL_STYLES[0];
}

export type VideoStatus = 'Queued' | 'Pending' | 'Rendering' | 'Rendered' | 'Uploaded' | 'Failed';

export type RenderStatus = 'idle' | 'queued' | 'in_progress' | 'completed' | 'failed';

export interface StoredVideo {
  id: string;
  title: string;
  youtubeTitle: string;
  description: string;
  tags: string[];
  createdAt: string;
  duration: string;
  status: VideoStatus;
  niche: string;
  voice: string;
  thumbnailUrl: string;
  aspectRatio: '16:9' | '9:16';
  visualStyle: VisualStyle;
  // Short punchy hook written on the thumbnail (Urdu or English).
  thumbText?: string;
  // Optional series grouping (episode numbers keep a channel's seasons tidy).
  series?: string;
  episode?: number;
  script: string;
  favorite?: boolean;
  notes?: string;
  clips: Clip[];
  // GitHub Actions render tracking
  renderRunId?: number;
  renderRunUrl?: string;
  renderStatus?: RenderStatus;
  renderConclusion?: string;
  renderStartedAt?: string;
  renderUpdatedAt?: string;
  renderProgress?: number; // 0-100
  // Set when the cloud renderer reports a successful YouTube upload.
  youtubeUrl?: string;
}

const VIDEO_STATUSES: VideoStatus[] = ['Queued', 'Pending', 'Rendering', 'Rendered', 'Uploaded', 'Failed'];

const SETTINGS_KEY = 'autotube:settings';
const VIDEOS_KEY = 'autotube:videos';

// Fallback list, used until the live model list is fetched from the Gemini API.
// Google retires models often; these are the stable text models as of the end
// of 2026, cheapest/free-tier friendly first.
export const GEMINI_MODELS = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (free tier)' },
];

// Retired models answer with 404, leaving the user with a broken Generate
// button. They are migrated to the current default on load.
const RETIRED_MODELS = [
  'gemini-1.0-pro',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-001',
  'gemini-2.0-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
];

// Edge-TTS voices used by the Python renderer.
export const EDGE_TTS_VOICES = [
  { id: 'ur-PK-AsadNeural', label: 'Urdu Pakistan - Male, news anchor (Asad)' },
  { id: 'ur-PK-UzmaNeural', label: 'Urdu Pakistan - Female, news anchor (Uzma)' },
  { id: 'ur-IN-GulNeural', label: 'Urdu India - Female (Gul)' },
  { id: 'ur-IN-SalmanNeural', label: 'Urdu India - Male (Salman)' },
  { id: 'en-US-ChristopherNeural', label: 'English US - Male (Christopher)' },
  { id: 'en-GB-SoniaNeural', label: 'English UK - Female (Sonia)' },
];

export const DEFAULT_VOICE = 'ur-PK-AsadNeural';

const defaultSettings: AppSettings = {
  geminiKey: '',
  pixabayKey: '',
  pexelsKey: '',
  geminiModel: 'gemini-3.1-flash-lite',
  voice: DEFAULT_VOICE,
  privacy: 'public',
  githubRepo: '',
  githubToken: '',
  githubBranch: 'main',
  githubWorkflow: 'run_automation.yml',
  language: 'en',
  musicEnabled: false,
  musicUrl: '',
  musicVolume: 0.15,
  subtitleFontSize: 24,
  subtitleColor: '#ffffff',
  subtitlePosition: 'bottom',
  narrationStyle: 'calm',
  speechRate: -8,
  speechPitch: 0,
  renderQuality: 'balanced',
  aiScenesEnabled: false,
  watermarkEnabled: false,
  watermarkText: '',
};

// Gemini sometimes returns the script as a JSON string that wraps the real
// script in another object, e.g. "{\"script\": \"Have you ever...\"}".
// Unwrap it so we always store and export plain script text.
export function cleanScript(value: unknown): string {
  if (typeof value !== 'string') return '';
  let text = value.trim();
  for (let i = 0; i < 3 && text.startsWith('{'); i++) {
    try {
      const parsed = JSON.parse(text) as { script?: unknown; text?: unknown; content?: unknown };
      const inner = parsed?.script ?? parsed?.text ?? parsed?.content;
      if (typeof inner !== 'string' || !inner.trim()) break;
      text = inner.trim();
    } catch {
      break;
    }
  }
  return text;
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaultSettings };
    const parsed = JSON.parse(raw);
    const merged: AppSettings = { ...defaultSettings, ...parsed };
    // Swap out models Google has retired so generation does not 404.
    if (
      !merged.geminiModel ||
      RETIRED_MODELS.some((retired) => merged.geminiModel === retired || merged.geminiModel.startsWith(retired + '-'))
    ) {
      merged.geminiModel = defaultSettings.geminiModel;
    }
    // Videos are narrated in Urdu now; move the old English default over.
    if (!merged.voice || merged.voice === 'en-US-ChristopherNeural') {
      merged.voice = DEFAULT_VOICE;
    }
    if (merged.privacy !== 'public' && merged.privacy !== 'unlisted' && merged.privacy !== 'private') {
      merged.privacy = defaultSettings.privacy;
    }
    return merged;
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(settings: AppSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadVideos(): StoredVideo[] {
  try {
    const raw = localStorage.getItem(VIDEOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Older saved videos predate the SEO metadata / voice fields.
    return normalizeVideos(parsed);
  } catch {
    return [];
  }
}

/** Fill in fields that older, imported or hand-edited records may be missing. */
export function normalizeVideos(list: Partial<StoredVideo>[]): StoredVideo[] {
  return list.map((v: Partial<StoredVideo>) => ({
      ...v,
      // Older or hand-edited records may miss required fields; the UI slices
      // ids, dates and statuses, so fill them in instead of crashing.
      id: typeof v.id === 'string' && v.id ? v.id : `v_${Math.random().toString(36).slice(2, 10)}`,
      title: typeof v.title === 'string' && v.title ? v.title : 'Untitled video',
      createdAt: typeof v.createdAt === 'string' && v.createdAt ? v.createdAt : new Date().toISOString(),
      duration: typeof v.duration === 'string' ? v.duration : '',
      niche: typeof v.niche === 'string' ? v.niche : '',
      status: VIDEO_STATUSES.includes(v.status as VideoStatus) ? (v.status as VideoStatus) : 'Pending',
      youtubeTitle: v.youtubeTitle ?? '',
      description: v.description ?? '',
      tags: Array.isArray(v.tags) ? v.tags : [],
      voice: v.voice ?? DEFAULT_VOICE,
      thumbnailUrl: v.thumbnailUrl ?? '',
      aspectRatio: (v.aspectRatio === '9:16' ? '9:16' : '16:9'),
      visualStyle: visualStyleOption(v.visualStyle).id,
      thumbText: typeof v.thumbText === 'string' ? v.thumbText : '',
      series: typeof v.series === 'string' && v.series.trim() ? v.series.trim() : undefined,
      episode: typeof v.episode === 'number' && Number.isFinite(v.episode) ? v.episode : undefined,
      script: cleanScript(v.script),
      favorite: v.favorite === true,
      notes: typeof v.notes === 'string' ? v.notes : '',
      clips: Array.isArray(v.clips) ? v.clips : [],
      renderRunId: typeof v.renderRunId === 'number' ? v.renderRunId : undefined,
      renderRunUrl: typeof v.renderRunUrl === 'string' ? v.renderRunUrl : undefined,
      renderStatus: typeof v.renderStatus === 'string' ? (v.renderStatus as RenderStatus) : undefined,
      renderConclusion: typeof v.renderConclusion === 'string' ? v.renderConclusion : undefined,
      renderStartedAt: typeof v.renderStartedAt === 'string' ? v.renderStartedAt : undefined,
      renderUpdatedAt: typeof v.renderUpdatedAt === 'string' ? v.renderUpdatedAt : undefined,
      renderProgress: typeof v.renderProgress === 'number' ? v.renderProgress : undefined,
      youtubeUrl: typeof v.youtubeUrl === 'string' ? v.youtubeUrl : undefined,
    })) as StoredVideo[];
}

// Browser storage has a hard quota (usually ~5 MB). Saving can fail once
// thumbnails pile up, so callers get a boolean instead of an exception.
export function saveVideos(videos: StoredVideo[]): boolean {
  try {
    localStorage.setItem(VIDEOS_KEY, JSON.stringify(videos));
    return true;
  } catch {
    return false;
  }
}

export function addVideo(video: StoredVideo): boolean {
  const videos = loadVideos();
  videos.unshift(video);
  return saveVideos(videos);
}

/** Replace a stored video in place (used when regenerating one). */
export function replaceVideo(video: StoredVideo): boolean {
  return saveVideos(loadVideos().map((v) => (v.id === video.id ? video : v)));
}

export function updateVideoStatus(id: string, status: VideoStatus): boolean {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, status } : v));
  return saveVideos(videos);
}

export function updateVideoClips(id: string, clips: Clip[]): boolean {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, clips } : v));
  return saveVideos(videos);
}

export function updateVideoThumbnail(id: string, thumbnailUrl: string): boolean {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, thumbnailUrl } : v));
  return saveVideos(videos);
}

export function updateVideoScript(
  id: string,
  patch: Partial<Pick<StoredVideo, 'script' | 'youtubeTitle' | 'description' | 'tags' | 'thumbText'>>,
): boolean {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, ...patch } : v));
  return saveVideos(videos);
}

export function toggleVideoFavorite(id: string): boolean {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, favorite: !v.favorite } : v));
  return saveVideos(videos);
}

export function updateVideoNotes(id: string, notes: string): boolean {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, notes } : v));
  return saveVideos(videos);
}

export function updateVideoVoice(id: string, voice: string): boolean {
  return saveVideos(loadVideos().map((v) => (v.id === id ? { ...v, voice } : v)));
}

export function updateVideoVisualStyle(id: string, visualStyle: VisualStyle): boolean {
  return saveVideos(loadVideos().map((v) => (v.id === id ? { ...v, visualStyle } : v)));
}

export function updateVideoSeries(id: string, series: string, episode?: number): boolean {
  return saveVideos(
    loadVideos().map((v) =>
      v.id === id ? { ...v, series: series.trim() || undefined, episode: episode && episode > 0 ? episode : undefined } : v,
    ),
  );
}

/** Cut a narration down to roughly a minute, ending on a whole sentence. */
export function shortenScript(script: string, maxWords = 140): string {
  const normalized = script.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const sentences = normalized.match(/[^۔؟!.]+[۔؟!.]+|[^۔؟!.]+$/g) ?? [normalized];
  const picked: string[] = [];
  let words = 0;
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    const count = sentence.split(' ').filter(Boolean).length;
    if (words > 0 && words + count > maxWords) break;
    picked.push(sentence);
    words += count;
    if (words >= maxWords) break;
  }
  return picked.join(' ').trim() || normalized;
}

/** Create a vertical ~60 second Short from an existing video's opening beats. */
export function createShort(id: string): StoredVideo | null {
  const videos = loadVideos();
  const source = videos.find((v) => v.id === id);
  if (!source) return null;
  const shortScript = shortenScript(source.script);
  if (!shortScript) return null;
  const baseTitle = (source.youtubeTitle || source.title).replace(/\s*#shorts\s*$/i, '').trim();
  const short: StoredVideo = {
    ...source,
    id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: `${source.title} (Short)`,
    youtubeTitle: `${baseTitle.slice(0, 90)} #Shorts`,
    script: shortScript,
    aspectRatio: '9:16',
    createdAt: new Date().toISOString(),
    status: 'Pending',
    favorite: false,
    notes: '',
    episode: undefined,
    renderRunId: undefined,
    renderRunUrl: undefined,
    renderStatus: undefined,
    renderConclusion: undefined,
    renderStartedAt: undefined,
    renderUpdatedAt: undefined,
    renderProgress: undefined,
    youtubeUrl: undefined,
  };
  videos.unshift(short);
  return saveVideos(videos) ? short : null;
}

/** Remove one video from the library (frees browser storage). */
export function deleteVideo(id: string): boolean {
  return saveVideos(loadVideos().filter((v) => v.id !== id));
}

export function duplicateVideo(id: string): StoredVideo | null {
  const videos = loadVideos();
  const v = videos.find((x) => x.id === id);
  if (!v) return null;
  const copy: StoredVideo = { ...v, id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), status: 'Pending', renderRunId: undefined, renderRunUrl: undefined, renderStatus: undefined, renderConclusion: undefined, renderStartedAt: undefined, renderUpdatedAt: undefined, renderProgress: undefined, title: v.title + ' (copy)' };
  videos.unshift(copy);
  return saveVideos(videos) ? copy : null;
}

// Lightweight usage meter (free-tier awareness)
const USAGE_KEY = 'autotube:usage';
export interface UsageCounts { gemini: number; pixabay: number; renders: number; }
export function loadUsage(): UsageCounts {
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    if (!raw) return { gemini: 0, pixabay: 0, renders: 0 };
    const p = JSON.parse(raw);
    return { gemini: p.gemini ?? 0, pixabay: p.pixabay ?? 0, renders: p.renders ?? 0 };
  } catch { return { gemini: 0, pixabay: 0, renders: 0 }; }
}
export function trackUsage(kind: keyof UsageCounts, n = 1): void {
  try {
    const u = loadUsage();
    u[kind] = (u[kind] || 0) + n;
    localStorage.setItem(USAGE_KEY, JSON.stringify(u));
  } catch {
    // Usage tracking is cosmetic; never fail a generation because of it.
  }
}

// ---------------------------------------------------------------------------
// Content calendar: plan videos ahead of time.
// ---------------------------------------------------------------------------
export interface ScheduledItem {
  id: string;
  title: string;
  niche: string;
  length: string;
  aspectRatio: '16:9' | '9:16';
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  notes: string;
  done: boolean;
  createdAt: string;
}

const SCHEDULE_KEY = 'autotube:schedule';

export function loadSchedule(): ScheduledItem[] {
  try {
    const raw = localStorage.getItem(SCHEDULE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s: Partial<ScheduledItem>) => ({
      id: typeof s.id === 'string' ? s.id : `s_${Math.random().toString(36).slice(2)}`,
      title: typeof s.title === 'string' ? s.title : '',
      niche: typeof s.niche === 'string' ? s.niche : '',
      length: typeof s.length === 'string' ? s.length : '5 mins',
      aspectRatio: s.aspectRatio === '9:16' ? '9:16' : '16:9',
      date: typeof s.date === 'string' ? s.date : new Date().toISOString().slice(0, 10),
      time: typeof s.time === 'string' ? s.time : '09:00',
      notes: typeof s.notes === 'string' ? s.notes : '',
      done: s.done === true,
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
    })) as ScheduledItem[];
  } catch {
    return [];
  }
}

export function saveSchedule(items: ScheduledItem[]): void {
  try {
    localStorage.setItem(SCHEDULE_KEY, JSON.stringify(items));
  } catch {
    // Storage can be full; the caller keeps working with in-memory state.
  }
}

export function addScheduledItem(item: Omit<ScheduledItem, 'id' | 'createdAt'>): ScheduledItem {
  const items = loadSchedule();
  const created: ScheduledItem = {
    ...item,
    id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  items.push(created);
  saveSchedule(items);
  return created;
}

export function updateScheduledItem(id: string, patch: Partial<ScheduledItem>): void {
  saveSchedule(loadSchedule().map((s) => (s.id === id ? { ...s, ...patch } : s)));
}

export function deleteScheduledItem(id: string): void {
  saveSchedule(loadSchedule().filter((s) => s.id !== id));
}

function icsEscape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Build a calendar (.ics) file so planned uploads show up in any calendar app. */
export function buildIcs(items: ScheduledItem[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AutoTube//Content Calendar//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const item of items) {
    const [hour, minute] = (item.time || '09:00').split(':').map((n) => Number.parseInt(n, 10) || 0);
    const start = new Date(`${item.date}T00:00:00`);
    start.setHours(hour, minute, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (d: Date) =>
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${item.id}@autotube`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${icsEscape(item.title || 'Untitled video')}`,
      `DESCRIPTION:${icsEscape(`${item.niche}${item.notes ? ' - ' + item.notes : ''}`)}`,
      item.done ? 'STATUS:CONFIRMED' : 'STATUS:TENTATIVE',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// Hand-off from the calendar to the Create Video page.
const PREFILL_KEY = 'autotube:createPrefill';

export interface CreatePrefill {
  title: string;
  niche: string;
  length: string;
  aspectRatio: '16:9' | '9:16';
}

export function setCreatePrefill(prefill: CreatePrefill): void {
  try {
    localStorage.setItem(PREFILL_KEY, JSON.stringify(prefill));
  } catch {
    // Non-fatal: the user can still type the details on the Create page.
  }
}

export function takeCreatePrefill(): CreatePrefill | null {
  try {
    const raw = localStorage.getItem(PREFILL_KEY);
    if (!raw) return null;
    localStorage.removeItem(PREFILL_KEY);
    const p = JSON.parse(raw) as Partial<CreatePrefill>;
    return {
      title: typeof p.title === 'string' ? p.title : '',
      niche: typeof p.niche === 'string' ? p.niche : 'Islamic History',
      length: typeof p.length === 'string' ? p.length : '5 mins',
      aspectRatio: p.aspectRatio === '9:16' ? '9:16' : '16:9',
    };
  } catch {
    return null;
  }
}
