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
  youtubeClientId: string;
  youtubeClientSecret: string;
  autoUpload: boolean;
  scheduleEnabled: boolean;
  scheduleTime: string;
}

export type VideoStatus = 'Pending' | 'Rendering' | 'Uploaded' | 'Failed';

export interface StoredVideo {
  id: string;
  title: string;
  createdAt: string;
  duration: string;
  status: VideoStatus;
  niche: string;
  script: string;
  clips: Clip[];
}

const SETTINGS_KEY = 'autotube:settings';
const VIDEOS_KEY = 'autotube:videos';

export const GEMINI_MODELS = [
  { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
  { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
  { id: 'gemini-1.0-pro', label: 'Gemini 1.0 Pro (retired by Google)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (current)' },
];

const defaultSettings: AppSettings = {
  geminiKey: '',
  pixabayKey: '',
  geminiModel: 'gemini-1.5-flash',
  youtubeClientId: '',
  youtubeClientSecret: '',
  autoUpload: true,
  scheduleEnabled: false,
  scheduleTime: '09:00',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaultSettings };
    const parsed = JSON.parse(raw);
    return { ...defaultSettings, ...parsed };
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
    return Array.isArray(parsed) ? parsed : [];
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
