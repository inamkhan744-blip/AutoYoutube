import { useMemo, useRef, useState, useEffect, useCallback } from 'react';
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
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { loadVideos, updateVideoStatus, loadSettings, saveVideos, trackUsage } from '@/lib/storage';
import type { StoredVideo, VideoStatus, RenderStatus } from '@/lib/storage';
import { parseRepo, commitFile, triggerWorkflow, listRecentRuns, getRun, renderStatusToVideoStatus } from '@/lib/github';
import { StatusBadge } from '@/components/ui';

const filters: ('All' | VideoStatus)[] = ['All', 'Queued', 'Pending', 'Rendering', 'Rendered', 'Uploaded', 'Failed'];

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
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const messageTimer = useRef<number | undefined>(undefined);
  const pollTimers = useRef<Record<string, number>>({});

  const patchVideo = useCallback((id: string, patch: Partial<StoredVideo>) => {
    const videos = loadVideos().map((v) => (v.id === id ? { ...v, ...patch } : v));
    saveVideos(videos);
    setVideos(videos);
  }, []);

  const pollRun = useCallback(
    async (videoId: string, runId: number) => {
      const settings = loadSettings();
      const repo = parseRepo(settings.githubRepo);
      if (!repo || !settings.githubToken) return;
      try {
        const run = await getRun(settings.githubToken, repo.owner, repo.repo, runId);
        const { renderStatus, done } = renderStatusToVideoStatus(run);
        const patch: Partial<StoredVideo> = {
          renderStatus,
          renderConclusion: run.conclusion ?? undefined,
          renderRunUrl: run.html_url,
          renderUpdatedAt: new Date().toISOString(),
        };
        if (done) {
          patch.status = run.conclusion === 'success' ? 'Rendered' : 'Failed';
        } else {
          patch.status = 'Rendering';
        }
        patchVideo(videoId, patch);
        if (done) {
          if (pollTimers.current[videoId]) {
            window.clearInterval(pollTimers.current[videoId]);
            delete pollTimers.current[videoId];
          }
          setRenderingId(null);
          setMessage(
            run.conclusion === 'success'
              ? 'Cloud render finished. Open the run link to download the video (artifact) and check the YouTube upload.'
              : `Cloud render finished with conclusion: ${run.conclusion ?? 'unknown'}.`,
          );
          window.clearTimeout(messageTimer.current);
          messageTimer.current = window.setTimeout(() => setMessage(''), 8000);
        }
      } catch {
        // ignore transient polling errors
      }
    },
    [patchVideo],
  );

  const renderOnGitHub = async (video: StoredVideo) => {
    const settings = loadSettings();
    const repo = parseRepo(settings.githubRepo);
    if (!repo) {
      setMessage('Set a valid GitHub repository (owner/name) in Settings first.');
      return;
    }
    if (!settings.githubToken.trim()) {
      setMessage('Add a GitHub personal access token in Settings first.');
      return;
    }
    setRenderingId(video.id);
    setMessage('');
    try {
      const s = loadSettings();
      const payload = {
        title: video.youtubeTitle || video.title,
        description: video.description,
        tags: video.tags,
        script: video.script,
        voiceId: video.voice,
        aspectRatio: video.aspectRatio,
        videoUrls: video.clips.map((c) => c.url),
        thumbnailUrl: video.thumbnailUrl,
        musicEnabled: s.musicEnabled,
        musicUrl: s.musicUrl,
        musicVolume: s.musicVolume,
      };
      const startedAt = new Date().toISOString();
      await commitFile(
        settings.githubToken,
        repo.owner,
        repo.repo,
        settings.githubBranch || 'main',
        'input.json',
        JSON.stringify(payload, null, 2),
        `chore: update input payload for ${video.title}`,
      );
      trackUsage('renders');
      await triggerWorkflow(
        settings.githubToken,
        repo.owner,
        repo.repo,
        settings.githubWorkflow || 'run_automation.yml',
        settings.githubBranch || 'main',
      );

      // Find the run that was just triggered (poll briefly).
      let runId: number | null = null;
      let runUrl: string | undefined;
      for (let attempt = 0; attempt < 8; attempt++) {
        await new Promise((r) => window.setTimeout(r, 2000));
        try {
          const runs = await listRecentRuns(
            settings.githubToken,
            repo.owner,
            repo.repo,
            settings.githubWorkflow || 'run_automation.yml',
            settings.githubBranch || 'main',
            startedAt,
          );
          if (runs.length > 0) {
            runId = runs[0].id;
            runUrl = runs[0].html_url;
            break;
          }
        } catch {
          // retry
        }
      }

      patchVideo(video.id, {
        status: 'Rendering',
        renderStatus: 'queued',
        renderRunId: runId ?? undefined,
        renderRunUrl: runUrl,
        renderStartedAt: startedAt,
        renderUpdatedAt: new Date().toISOString(),
      });

      if (runId) {
        // Start polling.
        pollTimers.current[video.id] = window.setInterval(() => {
          void pollRun(video.id, runId);
        }, 15000);
        void pollRun(video.id, runId);
      } else {
        setRenderingId(null);
        setMessage('Workflow triggered, but the run id could not be found yet. Check GitHub Actions manually.');
      }
    } catch (err) {
      setRenderingId(null);
      setMessage(err instanceof Error ? err.message : 'Failed to trigger cloud render.');
    }
  };

  // Resume polling for any renders already in progress when the page loads.
  useEffect(() => {
    const videos = loadVideos();
    videos.forEach((v) => {
      if (v.renderRunId && (v.renderStatus === 'queued' || v.renderStatus === 'in_progress')) {
        pollTimers.current[v.id] = window.setInterval(() => {
          void pollRun(v.id, v.renderRunId!);
        }, 15000);
        void pollRun(v.id, v.renderRunId!);
      }
    });
    return () => {
      Object.values(pollTimers.current).forEach((t) => window.clearInterval(t));
      pollTimers.current = {};
    };
  }, [pollRun]);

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
    const s = loadSettings();
    const payload = {
      title: video.youtubeTitle || video.title,
      description: video.description,
      tags: video.tags,
      script: video.script,
      voiceId: video.voice,
      aspectRatio: video.aspectRatio,
      videoUrls: video.clips.map((clip) => clip.url),
      thumbnailUrl: video.thumbnailUrl,
      musicEnabled: s.musicEnabled,
      musicUrl: s.musicUrl,
      musicVolume: s.musicVolume,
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

      {(!loadSettings().githubRepo || !loadSettings().githubToken) && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="text-xs leading-relaxed text-amber-200/80">
            Cloud render is not configured yet. Add your GitHub repository and personal access token in Settings to enable
            one-click "Render on GitHub". Until then, use "Download Payload (JSON)" and run the GitHub Action manually.
          </p>
        </div>
      )}

      {/* Render jobs summary */}
      {videos.some((v) => v.renderRunId) && (
        <div className="card p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Render jobs</p>
          <div className="flex flex-wrap gap-3 text-xs">
            {(['queued', 'in_progress', 'completed', 'failed'] as const).map((s) => {
              const n = videos.filter((v) => v.renderStatus === s).length;
              return (
                <span key={s} className="rounded-full border border-surface-border bg-surface-2 px-3 py-1 text-slate-300">
                  {s}: <span className="font-semibold text-white">{n}</span>
                </span>
              );
            })}
          </div>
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
                    {v.renderRunUrl && (
                      <a
                        href={v.renderRunUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-sky-300"
                        title="Open GitHub Actions run"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Run
                      </a>
                    )}
                    {v.status !== 'Uploaded' && v.status !== 'Rendered' && (
                      <button
                        className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
                        disabled={renderingId === v.id}
                        onClick={() => void renderOnGitHub(v)}
                      >
                        {renderingId === v.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : v.status === 'Failed' ? (
                          <CloudUpload className="h-3.5 w-3.5" />
                        ) : (
                          <CloudUpload className="h-3.5 w-3.5" />
                        )}
                        {v.status === 'Failed' ? 'Retry render' : 'Render on GitHub'}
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
              {v.renderRunUrl && (
                <a
                  href={v.renderRunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-sky-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Run
                </a>
              )}
              {v.status !== 'Uploaded' && v.status !== 'Rendered' && (
                <button
                  className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
                  disabled={renderingId === v.id}
                  onClick={() => void renderOnGitHub(v)}
                >
                  {renderingId === v.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
                  {v.status === 'Failed' ? 'Retry render' : 'Render on GitHub'}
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
