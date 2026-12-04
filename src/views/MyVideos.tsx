import { useMemo, useRef, useState } from 'react';
import {
  Search,
  ExternalLink,
  FolderOpen,
  ListFilter,
  FileText,
  Clapperboard,
  Download,
  CloudUpload,
  CheckCircle2,
} from 'lucide-react';
import { loadVideos, updateVideoStatus } from '@/lib/storage';
import type { StoredVideo, VideoStatus } from '@/lib/storage';
import { StatusBadge } from '@/components/ui';

const filters: ('All' | VideoStatus)[] = ['All', 'Queued', 'Pending', 'Rendering', 'Uploaded', 'Failed'];

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'video'
  );
}

function VideoDetail({ video, onClose }: { video: StoredVideo; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="card relative z-10 max-h-[85vh] w-full max-w-2xl overflow-y-auto bg-surface-1 p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-white">{video.title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {formatDate(video.createdAt)} · {video.duration} · {video.niche}
            </p>
          </div>
          <button onClick={onClose} className="btn-ghost !px-2 !py-1 text-xs">Close</button>
        </div>

        <p className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <FileText className="h-3.5 w-3.5 text-emerald-400" /> Script
        </p>
        <div className="max-h-60 overflow-y-auto rounded-xl border border-surface-border bg-surface-2 p-4">
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{video.script}</p>
        </div>

        {video.clips.length > 0 && (
          <>
            <p className="mb-2 mt-5 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Clapperboard className="h-3.5 w-3.5 text-emerald-400" /> Clips ({video.clips.length})
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {video.clips.map((clip) => (
                <video
                  key={clip.id}
                  src={clip.url}
                  poster={clip.image || undefined}
                  controls
                  preload="metadata"
                  playsInline
                  className="aspect-video w-full rounded-xl border border-surface-border bg-black"
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function MyVideos() {
  const [videos, setVideos] = useState<StoredVideo[]>(() => loadVideos());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | VideoStatus>('All');
  const [message, setMessage] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const messageTimer = useRef<number | undefined>(undefined);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos
      .filter((v) => (filter === 'All' || v.status === filter) && (!q || v.title.toLowerCase().includes(q)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [videos, query, filter]);

  const queueForRender = (video: StoredVideo) => {
    updateVideoStatus(video.id, 'Queued');
    setVideos(loadVideos());
    setMessage('Video queued for cloud rendering. The Python backend will process this shortly.');
    window.clearTimeout(messageTimer.current);
    messageTimer.current = window.setTimeout(() => setMessage(''), 6000);
  };

  const downloadPayload = (video: StoredVideo) => {
    const payload = {
      title: video.youtubeTitle || video.title,
      description: video.description,
      tags: video.tags,
      script: video.script,
      voiceId: video.voice,
      videoUrls: video.clips.map((clip) => clip.url),
      thumbnailUrl: video.thumbnailUrl,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugify(payload.title)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const detailVideo = videos.find((v) => v.id === detailId) ?? null;

  return (
    <div className="animate-fadeIn space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">My Videos</h1>
          <p className="mt-1 text-sm text-slate-400">{filtered.length} of {videos.length} videos</p>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search videos..."
            className="input-dark !pl-9 sm:w-56"
          />
        </div>
      </div>

      {message && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <p className="text-xs leading-relaxed text-emerald-200/90">{message}</p>
        </div>
      )}

      {/* Status filters */}
      <div className="flex flex-wrap items-center gap-2">
        <ListFilter className="h-4 w-4 text-slate-500" />
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
              filter === f
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-surface-border bg-surface-1 text-slate-400 hover:border-slate-600 hover:text-white'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Desktop table */}
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-surface-border text-xs uppercase tracking-wider text-slate-500">
              <th className="px-5 py-3.5 font-medium">Title</th>
              <th className="px-5 py-3.5 font-medium">Date Created</th>
              <th className="px-5 py-3.5 font-medium">Duration</th>
              <th className="px-5 py-3.5 font-medium">Status</th>
              <th className="px-5 py-3.5 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {filtered.map((v) => (
              <tr key={v.id} className="cursor-pointer transition-colors duration-200 hover:bg-surface-2/60" onClick={() => setDetailId(v.id)}>
                <td className="max-w-[280px] px-5 py-4">
                  <p className="truncate font-medium text-slate-100">{v.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{v.niche}</p>
                </td>
                <td className="px-5 py-4 text-slate-400">{formatDate(v.createdAt)}</td>
                <td className="px-5 py-4 text-slate-400">{v.duration}</td>
                <td className="px-5 py-4"><StatusBadge status={v.status} /></td>
                <td className="px-5 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-2">
                    {v.status === 'Uploaded' ? (
                      <button className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => setDetailId(v.id)}>
                        <ExternalLink className="h-3.5 w-3.5" /> View on YouTube
                      </button>
                    ) : (
                      <button
                        className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
                        disabled={v.status === 'Failed'}
                        onClick={() => queueForRender(v)}
                      >
                        <CloudUpload className="h-3.5 w-3.5" /> Send to Cloud for Render
                      </button>
                    )}
                    <button className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => downloadPayload(v)}>
                      <Download className="h-3.5 w-3.5" /> Download Payload (JSON)
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-12 text-center text-slate-500">
                  {videos.length === 0
                    ? 'No videos yet. Generate your first one on the Create Video page.'
                    : 'No videos match your search or filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="space-y-3 md:hidden">
        {filtered.map((v) => (
          <div key={v.id} className="card p-4 transition-all duration-200 hover:border-emerald-500/30" onClick={() => setDetailId(v.id)}>
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium text-slate-100">{v.title}</p>
              <StatusBadge status={v.status} />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{formatDate(v.createdAt)} · {v.duration} · {v.niche}</p>
            <div
              className="mt-3 flex flex-wrap justify-end gap-2 border-t border-surface-border pt-3"
              onClick={(e) => e.stopPropagation()}
            >
              {v.status === 'Uploaded' ? (
                <button className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => setDetailId(v.id)}>
                  <ExternalLink className="h-3.5 w-3.5" /> View on YouTube
                </button>
              ) : (
                <button
                  className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
                  disabled={v.status === 'Failed'}
                  onClick={() => queueForRender(v)}
                >
                  <CloudUpload className="h-3.5 w-3.5" /> Send to Cloud for Render
                </button>
              )}
              <button className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => downloadPayload(v)}>
                <Download className="h-3.5 w-3.5" /> Download Payload (JSON)
              </button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="card flex flex-col items-center p-10 text-center">
            <FolderOpen className="h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm text-slate-500">
              {videos.length === 0
                ? 'No videos yet. Generate your first one on the Create Video page.'
                : 'No videos match your search or filter.'}
            </p>
          </div>
        )}
      </div>

      {detailVideo && <VideoDetail video={detailVideo} onClose={() => setDetailId(null)} />}
    </div>
  );
}
