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
  geminiModel: string;
  voice: string;
  youtubeClientId: string;
  youtubeClientSecret: string;
  autoUpload: boolean;
  scheduleEnabled: boolean;
  scheduleTime: string;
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
}

const SETTINGS_KEY = 'autotube:settings';
const VIDEOS_KEY = 'autotube:videos';

// Fallback list, used until the live model list is fetched from the Gemini API.
export const GEMINI_MODELS = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
];

const RETIRED_MODELS = ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-1.0-pro'];

// Edge-TTS voices used by the Python renderer.
export const EDGE_TTS_VOICES = [
  { id: 'ur-PK-AsadNeural', label: 'ur-PK-AsadNeural (Urdu Male)' },
  { id: 'ur-PK-UzmaNeural', label: 'ur-PK-UzmaNeural (Urdu Female)' },
  { id: 'ur-IN-GulNeural', label: 'ur-IN-GulNeural (Urdu India Female)' },
  { id: 'en-US-ChristopherNeural', label: 'en-US-ChristopherNeural (US Male)' },
  { id: 'en-GB-SoniaNeural', label: 'en-GB-SoniaNeural (UK Female)' },
];

export const DEFAULT_VOICE = 'ur-PK-AsadNeural';

const defaultSettings: AppSettings = {
  geminiKey: '',
  pixabayKey: '',
  geminiModel: 'gemini-2.0-flash',
  voice: DEFAULT_VOICE,
  youtubeClientId: '',
  youtubeClientSecret: '',
  autoUpload: true,
  scheduleEnabled: false,
  scheduleTime: '09:00',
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
    if (!merged.geminiModel || RETIRED_MODELS.includes(merged.geminiModel)) {
      merged.geminiModel = defaultSettings.geminiModel;
    }
    // Videos are narrated in Urdu now; move the old English default over.
    if (!merged.voice || merged.voice === 'en-US-ChristopherNeural') {
      merged.voice = DEFAULT_VOICE;
    }
    return merged;
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadVideos(): StoredVideo[] {
  try {
    const raw = localStorage.getItem(VIDEOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Older saved videos predate the SEO metadata / voice fields.
    return parsed.map((v: Partial<StoredVideo>) => ({
      ...v,
      youtubeTitle: v.youtubeTitle ?? '',
      description: v.description ?? '',
      tags: Array.isArray(v.tags) ? v.tags : [],
      voice: v.voice ?? DEFAULT_VOICE,
      thumbnailUrl: v.thumbnailUrl ?? '',
      aspectRatio: (v.aspectRatio === '9:16' ? '9:16' : '16:9'),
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
    })) as StoredVideo[];
  } catch {
    return [];
  }
}

export function saveVideos(videos: StoredVideo[]): void {
  localStorage.setItem(VIDEOS_KEY, JSON.stringify(videos));
}

export function addVideo(video: StoredVideo): void {
  const videos = loadVideos();
  videos.unshift(video);
  saveVideos(videos);
}

export function updateVideoStatus(id: string, status: VideoStatus): void {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, status } : v));
  saveVideos(videos);
}

export function updateVideoClips(id: string, clips: Clip[]): void {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, clips } : v));
  saveVideos(videos);
}

export function updateVideoThumbnail(id: string, thumbnailUrl: string): void {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, thumbnailUrl } : v));
  saveVideos(videos);
}

export function updateVideoScript(id: string, patch: Partial<Pick<StoredVideo, 'script' | 'youtubeTitle' | 'description' | 'tags'>>): void {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, ...patch } : v));
  saveVideos(videos);
}

export function toggleVideoFavorite(id: string): void {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, favorite: !v.favorite } : v));
  saveVideos(videos);
}

export function updateVideoNotes(id: string, notes: string): void {
  const videos = loadVideos().map((v) => (v.id === id ? { ...v, notes } : v));
  saveVideos(videos);
}

export function duplicateVideo(id: string): StoredVideo | null {
  const videos = loadVideos();
  const v = videos.find((x) => x.id === id);
  if (!v) return null;
  const copy: StoredVideo = { ...v, id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), status: 'Pending', renderRunId: undefined, renderRunUrl: undefined, renderStatus: undefined, renderConclusion: undefined, renderStartedAt: undefined, renderUpdatedAt: undefined, title: v.title + ' (copy)' };
  videos.unshift(copy);
  saveVideos(videos);
  return copy;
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
  const u = loadUsage();
  u[kind] = (u[kind] || 0) + n;
  localStorage.setItem(USAGE_KEY, JSON.stringify(u));
}
