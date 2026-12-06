import {
  loadSettings,
  saveSettings,
  loadVideos,
  saveVideos,
  loadSchedule,
  saveSchedule,
  normalizeVideos,
} from '@/lib/storage';
import type { AppSettings, ScheduledItem, StoredVideo } from '@/lib/storage';

const BACKUP_APP = 'autotube';
const BACKUP_VERSION = 1;

// Secrets are never exported unless the user explicitly asks for them.
const SECRET_FIELDS: (keyof AppSettings)[] = ['geminiKey', 'pixabayKey', 'pexelsKey', 'githubToken'];

interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  videos: StoredVideo[];
  schedule: ScheduledItem[];
  settings: Partial<AppSettings>;
}

/** Everything the app keeps in this browser, as a downloadable JSON string. */
export function buildBackup(includeSecrets = false): string {
  const settings: Partial<AppSettings> = { ...loadSettings() };
  if (!includeSecrets) {
    for (const key of SECRET_FIELDS) delete settings[key];
  }
  const backup: BackupFile = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    videos: loadVideos(),
    schedule: loadSchedule(),
    settings,
  };
  return JSON.stringify(backup, null, 2);
}

export function backupFileName(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `autotube-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

function validScheduleItem(item: unknown): item is ScheduledItem {
  if (!item || typeof item !== 'object') return false;
  const s = item as Partial<ScheduledItem>;
  return typeof s.id === 'string' && typeof s.title === 'string' && typeof s.date === 'string';
}

export interface RestoreResult {
  ok: boolean;
  message: string;
}

/**
 * Merge a backup into what is already stored. Nothing is deleted: videos and
 * calendar items with the same id are refreshed, the rest are added. API keys
 * already in the browser are always kept, even if the file carried its own.
 */
export function restoreBackup(text: string): RestoreResult {
  let parsed: Partial<BackupFile>;
  try {
    parsed = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    return { ok: false, message: 'That file is not valid JSON.' };
  }
  if (!parsed || parsed.app !== BACKUP_APP || !Array.isArray(parsed.videos)) {
    return { ok: false, message: 'That is not an AutoTube backup file.' };
  }

  const incomingVideos = normalizeVideos(parsed.videos);
  const videosById = new Map(loadVideos().map((v) => [v.id, v]));
  let added = 0;
  let updated = 0;
  for (const video of incomingVideos) {
    if (videosById.has(video.id)) updated++;
    else added++;
    videosById.set(video.id, video);
  }
  const mergedVideos = [...videosById.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!saveVideos(mergedVideos)) {
    return { ok: false, message: 'Browser storage is full, so the backup could not be restored. Delete a few videos and try again.' };
  }

  const incomingSchedule = Array.isArray(parsed.schedule) ? parsed.schedule.filter(validScheduleItem) : [];
  if (incomingSchedule.length > 0) {
    const scheduleById = new Map(loadSchedule().map((s) => [s.id, s]));
    for (const item of incomingSchedule) scheduleById.set(item.id, item);
    saveSchedule([...scheduleById.values()]);
  }

  const current = loadSettings();
  if (parsed.settings && typeof parsed.settings === 'object') {
    const incoming: Partial<AppSettings> = { ...parsed.settings };
    for (const key of SECRET_FIELDS) delete incoming[key];
    saveSettings({
      ...current,
      ...incoming,
      geminiKey: current.geminiKey,
      pixabayKey: current.pixabayKey,
      pexelsKey: current.pexelsKey,
      githubToken: current.githubToken,
    });
  }

  const parts = [`${incomingVideos.length} videos restored (${added} new, ${updated} updated)`];
  if (incomingSchedule.length > 0) parts.push(`${incomingSchedule.length} calendar items`);
  return { ok: true, message: `${parts.join(' and ')}.` };
}

/** Bytes used by this app in the browser (roughly what the 5 MB quota covers). */
export function autotubeStorageBytes(): number {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('autotube:')) continue;
      total += (localStorage.getItem(key)?.length ?? 0) * 2; // UTF-16
    }
  } catch {
    return 0;
  }
  return total;
}
