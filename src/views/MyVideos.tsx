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
  Star,
  Play,
  Pencil,
  StickyNote,
  CheckSquare,
  Square,
  ArrowUpDown,
  Copy as CopyIcon,
  Image as ImageIcon,
  Wand2,
  Trash2,
  Volume2,
  Smartphone,
} from 'lucide-react';
import { loadVideos, loadSettings, saveVideos, trackUsage, duplicateVideo, deleteVideo, toggleVideoFavorite, updateVideoNotes, updateVideoScript, updateVideoThumbnail, updateVideoVoice, updateVideoSeries, createShort, EDGE_TTS_VOICES } from '@/lib/storage';
import type { StoredVideo, VideoStatus } from '@/lib/storage';
import { parseRepo, commitFile, triggerWorkflow, listRecentRuns, getRun, getRunJobs, computeRunProgress, renderStatusToVideoStatus, getFileText } from '@/lib/github';
import { StatusBadge } from '@/components/ui';
import { buildThumbnail, downloadThumbnail, pickBackground, THUMB_TEMPLATES } from '@/lib/thumbnail';
import type { ThumbTemplate } from '@/lib/thumbnail';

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

        {video.thumbnailUrl && (
          <img
            src={video.thumbnailUrl}
            alt="Video thumbnail"
            className="mb-4 w-full rounded-xl border border-surface-border"
          />
        )}

        {video.youtubeUrl && (
          <a
            href={video.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/15"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Watch on YouTube
          </a>
        )}

        <p className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <FileText className="h-3.5 w-3.5 text-emerald-400" /> Script
        </p>
        <div className="max-h-60 overflow-y-auto rounded-xl border border-surface-border bg-surface-2 p-4">
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{video.script}</p>
        </div>
        {video.notes && (
          <>
            <p className="mb-2 mt-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <StickyNote className="h-3.5 w-3.5 text-emerald-400" /> Notes
            </p>
            <p className="text-sm text-slate-300">{video.notes}</p>
          </>
        )}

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

function VideoPreview({ clips, title, script }: { clips: StoredVideo['clips']; title: string; script?: string }) {
  const [idx, setIdx] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    setIdx(0);
  }, [clips]);

  const stopNarration = () => {
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    setSpeaking(false);
  };

  // Stock b-roll has no audio track, so the preview is silent. Read the script
  // with the browser's own Urdu voice so the user can hear the narration.
  const startNarration = () => {
    const synth = window.speechSynthesis;
    if (!synth || !script || !script.trim()) return;
    synth.cancel();
    const voice = synth.getVoices().find((v) => /^ur/i.test(v.lang));
    const sentences = script
      .replace(/\s+/g, ' ')
      .split(/[۔؟!.]+\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length === 0) return;
    setSpeaking(true);
    sentences.forEach((sentence, i) => {
      const u = new SpeechSynthesisUtterance(sentence);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = 'ur-PK'; }
      if (i === sentences.length - 1) u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      synth.speak(u);
    });
  };

  useEffect(() => () => {
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  }, []);

  if (!clips || clips.length === 0) {
    return <p className="p-6 text-center text-sm text-slate-500">No clips to preview.</p>;
  }
  const clip = clips[idx];
  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
        <video
          ref={videoRef}
          key={clip.id}
          src={clip.url}
          autoPlay
          controls
          playsInline
          onEnded={() => setIdx((i) => (i + 1 < clips.length ? i + 1 : i))}
          className="h-full w-full"
        />
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white/80">
          <span className="rounded bg-black/60 px-2 py-1">{title}</span>
          <span className="rounded bg-black/60 px-2 py-1">{idx + 1} / {clips.length}</span>
        </div>
      </div>
      {script && script.trim() && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface-2/50 px-3 py-2">
          <p className="text-[11px] text-slate-500">
            Stock clips are silent b-roll - the real Urdu narration is added in the cloud render.
          </p>
          <button
            type="button"
            onClick={speaking ? stopNarration : startNarration}
            className="btn-ghost !py-1.5 !px-3 text-xs"
          >
            <Volume2 className="h-3.5 w-3.5" /> {speaking ? 'Stop narration' : 'Hear script (sample)'}
          </button>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <button disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-40">Prev</button>
        <div className="flex gap-1 overflow-x-auto">
          {clips.map((c, i) => (
            <button
              key={c.id}
              onClick={() => setIdx(i)}
              className={`h-2 w-6 rounded-full ${i === idx ? 'bg-emerald-400' : 'bg-slate-600'}`}
              aria-label={`Clip ${i + 1}`}
            />
          ))}
        </div>
        <button disabled={idx === clips.length - 1} onClick={() => setIdx((i) => Math.min(clips.length - 1, i + 1))} className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-40">Next</button>
      </div>
    </div>
  );
}

export function MyVideos() {
  const [videos, setVideos] = useState<StoredVideo[]>(() => loadVideos());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | VideoStatus>('All');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [message, setMessage] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'date' | 'title' | 'status' | 'favorite'>('date');
  const [editVoice, setEditVoice] = useState('');
  const [editSeries, setEditSeries] = useState('');
  const [editEpisode, setEditEpisode] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editScript, setEditScript] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTags, setEditTags] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [thumbVideoId, setThumbVideoId] = useState<string | null>(null);
  const [thumbTemplate, setThumbTemplate] = useState<ThumbTemplate>('banner');
  const [thumbPreview, setThumbPreview] = useState('');
  const [thumbBusy, setThumbBusy] = useState(false);
  const [thumbText, setThumbText] = useState('');
  const messageTimer = useRef<number | undefined>(undefined);
  const pollTimers = useRef<Record<string, number>>({});

  const patchVideo = useCallback((id: string, patch: Partial<StoredVideo>) => {
    const videos = loadVideos().map((v) => (v.id === id ? { ...v, ...patch } : v));
    if (!saveVideos(videos)) {
      setMessage('Browser storage is full, so the latest status could not be saved. Delete a video to free space.');
    }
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
        let progress: number | undefined;
        try {
          progress = computeRunProgress(await getRunJobs(settings.githubToken, repo.owner, repo.repo, runId));
        } catch {
          // progress is best-effort; never block the status update
        }
        const patch: Partial<StoredVideo> = {
          renderStatus,
          renderConclusion: run.conclusion ?? undefined,
          renderRunUrl: run.html_url,
          renderUpdatedAt: new Date().toISOString(),
          renderProgress: done ? 100 : progress,
        };
        if (done) {
          patch.status = run.conclusion === 'success' ? 'Rendered' : 'Failed';
        } else {
          patch.status = 'Rendering';
        }
        // The workflow commits the YouTube upload result, so a finished run can
        // mark the video Uploaded and link to it.
        if (done && run.conclusion === 'success') {
          try {
            const raw = await getFileText(
              settings.githubToken,
              repo.owner,
              repo.repo,
              settings.githubBranch || 'main',
              `upload_results/${videoId}.json`,
            );
            if (raw) {
              const result = JSON.parse(raw) as { videoId?: unknown; url?: unknown };
              if (typeof result.videoId === 'string' && result.videoId) {
                patch.status = 'Uploaded';
                patch.youtubeUrl =
                  typeof result.url === 'string' && result.url
                    ? result.url
                    : `https://youtu.be/${result.videoId}`;
              }
            }
          } catch {
            // No upload report available; keep the Rendered status.
          }
        }
        patchVideo(videoId, patch);
        if (done) {
          if (pollTimers.current[videoId]) {
            window.clearInterval(pollTimers.current[videoId]);
            delete pollTimers.current[videoId];
          }
          setRenderingId(null);
          setMessage(
            patch.status === 'Uploaded'
              ? `Uploaded to YouTube: ${patch.youtubeUrl}`
              : run.conclusion === 'success'
                ? 'Cloud render finished. Open the run link to download the video (artifact) - no upload was reported.'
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
    // Preflight: catch the mistakes that make a cloud render fail after the
    // wait, while the fix is still one click away.
    if (!video.script.trim()) {
      setMessage('This video has no narration script, so the render would produce a silent video. Regenerate or paste a script first.');
      return;
    }
    if (video.clips.length === 0 && !settings.aiScenesEnabled) {
      setMessage(
        'This video has no footage clips and AI Scene Visuals are off, so the render would fail. Turn on AI Scene Visuals in Settings, or regenerate the video.',
      );
      return;
    }
    if (!video.voice.trim()) {
      setMessage('This video has no voice selected. Open it with the pencil (Edit) button and pick a voice.');
      return;
    }
    if (settings.musicEnabled && !settings.musicUrl.trim()) {
      setMessage('Background music is turned on but no music URL is set. Add a music link in Settings, or turn the music off.');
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
        visualStyle: video.visualStyle,
        niche: video.niche,
        series: video.series,
        episode: video.episode,
        videoUrls: video.clips.map((c) => c.url),
        thumbnailUrl: video.thumbnailUrl,
        musicEnabled: s.musicEnabled,
        musicUrl: s.musicUrl,
        musicVolume: s.musicVolume,
        subtitleFontSize: s.subtitleFontSize,
        subtitleColor: s.subtitleColor,
        subtitlePosition: s.subtitlePosition,
        speechRate: s.speechRate,
        speechPitch: s.speechPitch,
        narrationStyle: s.narrationStyle,
        renderQuality: s.renderQuality,
        watermarkEnabled: s.watermarkEnabled,
        watermarkText: s.watermarkText,
        aiScenes: s.aiScenesEnabled,
        privacy: s.privacy,
      };
      const startedAt = new Date().toISOString();
      // Every render gets its own payload file, otherwise two renders started
      // close together overwrite each other's input.json before the runner
      // checks the repository out.
      const payloadPath = `payloads/${video.id}.json`;
      await commitFile(
        settings.githubToken,
        repo.owner,
        repo.repo,
        settings.githubBranch || 'main',
        payloadPath,
        JSON.stringify(payload, null, 2),
        `chore: add render payload for ${video.title}`,
      );
      trackUsage('renders');
      await triggerWorkflow(
        settings.githubToken,
        repo.owner,
        repo.repo,
        settings.githubWorkflow || 'run_automation.yml',
        settings.githubBranch || 'main',
        { payload: payloadPath },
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

      if (!runId) {
        // Do not mark the video as Rendering when no run could be found:
        // without a run id the poller never starts and the status sticks.
        setRenderingId(null);
        setMessage('Workflow triggered, but the run id could not be found yet. Check GitHub Actions manually.');
        return;
      }

      patchVideo(video.id, {
        status: 'Rendering',
        renderStatus: 'queued',
        renderRunId: runId,
        renderRunUrl: runUrl,
        renderStartedAt: startedAt,
        renderUpdatedAt: new Date().toISOString(),
      });

      if (runId) {
        // Start polling (never leave a previous interval running for this video).
        if (pollTimers.current[video.id]) {
          window.clearInterval(pollTimers.current[video.id]);
          delete pollTimers.current[video.id];
        }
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
        if (pollTimers.current[v.id]) window.clearInterval(pollTimers.current[v.id]);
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
    const base = videos.filter(
              (v) =>
          (filter === 'All' || v.status === filter) &&
          (!favoritesOnly || v.favorite) &&
          (!q ||
            v.title.toLowerCase().includes(q) ||
            (v.niche || '').toLowerCase().includes(q) ||
            (v.series || '').toLowerCase().includes(q)),
    );
    const sorters: Record<string, (a: StoredVideo, b: StoredVideo) => number> = {
      date: (a, b) => b.createdAt.localeCompare(a.createdAt),
      title: (a, b) => a.title.localeCompare(b.title),
      status: (a, b) => a.status.localeCompare(b.status),
      favorite: (a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || b.createdAt.localeCompare(a.createdAt),
    };
    return [...base].sort(sorters[sortBy]);
  }, [videos, query, filter, favoritesOnly, sortBy]);

  const bulkRender = async () => {
    const targets = videos.filter((v) => selected.has(v.id));
    if (targets.length === 0) {
      setMessage('Select at least one video to render.');
      return;
    }
    for (const v of targets) {
      await renderOnGitHub(v);
      await new Promise((r) => window.setTimeout(r, 500));
    }
    setRenderingId(null);
    setSelected(new Set());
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
      visualStyle: video.visualStyle,
      niche: video.niche,
      series: video.series,
      episode: video.episode,
      videoUrls: video.clips.map((clip) => clip.url),
      thumbnailUrl: video.thumbnailUrl,
      musicEnabled: s.musicEnabled,
      musicUrl: s.musicUrl,
      musicVolume: s.musicVolume,
      subtitleFontSize: s.subtitleFontSize,
      subtitleColor: s.subtitleColor,
      subtitlePosition: s.subtitlePosition,
      speechRate: s.speechRate,
      speechPitch: s.speechPitch,
      narrationStyle: s.narrationStyle,
      renderQuality: s.renderQuality,
      watermarkEnabled: s.watermarkEnabled,
      watermarkText: s.watermarkText,
      aiScenes: s.aiScenesEnabled,
      privacy: s.privacy,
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

  const buildThumb = async (
    video: StoredVideo,
    template: ThumbTemplate,
    hook?: string,
    persist = true,
  ) => {
    setThumbBusy(true);
    const text = (hook ?? thumbText).trim() || video.thumbText || video.youtubeTitle || video.title;
    try {
      const dataUrl = await buildThumbnail({
        title: text,
        badge: video.niche,
        template,
        background: pickBackground({
          style: video.visualStyle,
          niche: video.niche,
          title: `${text} ${video.title}`,
        }),
      });
      setThumbPreview(dataUrl);
      // Editing a template only previews it; the saved thumbnail is replaced
      // when the user presses Save, so opening the editor never overwrites it.
      if (persist) {
        if (updateVideoThumbnail(video.id, dataUrl)) {
          setVideos(loadVideos());
        } else {
          setMessage('Thumbnail built, but browser storage is full - use Download JPG instead.');
        }
      }
    } catch {
      setMessage('Could not build the thumbnail in this browser.');
    } finally {
      setThumbBusy(false);
    }
  };

  const openThumbnailEditor = (video: StoredVideo) => {
    const hook = video.thumbText || video.youtubeTitle || video.title;
    setThumbVideoId(video.id);
    setThumbTemplate('banner');
    setThumbText(hook);
    setThumbPreview(video.thumbnailUrl?.startsWith('data:') ? video.thumbnailUrl : '');
    void buildThumb(video, 'banner', hook, false);
  };

  const fillMissingThumbnails = async () => {
    const missing = videos.filter((v) => !v.thumbnailUrl);
    if (missing.length === 0) {
      setMessage('Every video already has a thumbnail.');
      return;
    }
    let made = 0;
    for (const v of missing) {
      try {
        const hook = v.thumbText || v.youtubeTitle || v.title;
        const dataUrl = await buildThumbnail({
          title: hook,
          badge: v.niche,
          template: 'banner',
          background: pickBackground({ style: v.visualStyle, niche: v.niche, title: `${hook} ${v.title}` }),
        });
        if (!updateVideoThumbnail(v.id, dataUrl)) break;
        made += 1;
      } catch {
        // Storage full or canvas failed: report what actually got made.
        break;
      }
    }
    setVideos(loadVideos());
    setMessage(
      made === missing.length
        ? `Generated thumbnails for ${made} video(s).`
        : `Generated ${made} of ${missing.length} thumbnails - browser storage is full, delete some videos and try again.`,
    );
  };

  const removeVideo = (video: StoredVideo) => {
    if (!window.confirm(`Delete "${video.title}"? This cannot be undone.`)) return;
    // Stop polling a render that no longer has a row to update.
    if (pollTimers.current[video.id]) {
      window.clearInterval(pollTimers.current[video.id]);
      delete pollTimers.current[video.id];
    }
    if (deleteVideo(video.id)) {
      setVideos(loadVideos());
      if (detailId === video.id) setDetailId(null);
      setMessage('Video deleted. Use this to free space when browser storage is full.');
    } else {
      setMessage('Could not delete the video - browser storage refused the write.');
    }
  };

  const detailVideo = videos.find((v) => v.id === detailId) ?? null;

  return (
    <div className="animate-fadeIn space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Library</p>
          <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight text-white">My Videos</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            {filtered.length} of {videos.length} videos
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void fillMissingThumbnails()} className="btn-ghost !py-2 !px-3 text-xs">
            <ImageIcon className="h-3.5 w-3.5" /> Auto thumbnails
          </button>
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

      {/* Status filters + sort + bulk */}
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
        <button
          type="button"
          onClick={() => setFavoritesOnly((o) => !o)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium ${favoritesOnly ? 'border-amber-400/30 bg-amber-400/10 text-amber-300' : 'border-surface-border bg-surface-1 text-slate-400'}`}
        >
          <Star className="mr-1 inline h-3 w-3" /> Favorites
        </button>
        <div className="ml-auto flex items-center gap-2">
          <ArrowUpDown className="h-4 w-4 text-slate-500" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'date' | 'title' | 'status' | 'favorite')}
            className="input-dark !py-1.5 !text-xs"
          >
            <option value="date">Sort: Newest</option>
            <option value="title">Sort: Title</option>
            <option value="status">Sort: Status</option>
            <option value="favorite">Sort: Favorites</option>
          </select>
          {selected.size > 0 && (
            <button onClick={() => void bulkRender()} className="btn-primary !py-1.5 !px-3 !text-xs">
              <CloudUpload className="h-3.5 w-3.5" /> Render selected ({selected.size})
            </button>
          )}
        </div>
      </div>

      {/* Desktop table */}
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-surface-border text-xs uppercase tracking-wider text-slate-500">
              <th className="px-3 py-3.5 font-medium w-8"></th>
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
                <td className="px-3 py-4" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected((prev) => {
                        const n = new Set(prev);
                        if (n.has(v.id)) n.delete(v.id); else n.add(v.id);
                        return n;
                      });
                    }}
                    className="text-slate-400 hover:text-emerald-400"
                  >
                    {selected.has(v.id) ? <CheckSquare className="h-4 w-4 text-emerald-400" /> : <Square className="h-4 w-4" />}
                  </button>
                </td>
                <td className="max-w-[320px] px-5 py-4">
                  <div className="flex items-center gap-3">
                    {v.thumbnailUrl ? (
                      <img
                        src={v.thumbnailUrl}
                        alt=""
                        className="h-10 w-16 shrink-0 rounded-md border border-surface-border object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded-md border border-dashed border-surface-border text-slate-600">
                        <ImageIcon className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-100">{v.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {v.niche}
                        {v.series ? ` · ${v.series}${v.episode ? ` · Ep ${v.episode}` : ''}` : ''}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-5 py-4 text-slate-400">{formatDate(v.createdAt)}</td>
                <td className="whitespace-nowrap px-5 py-4 text-slate-400">{v.duration}</td>
                <td className="px-5 py-4">
                  <StatusBadge status={v.status} />
                  {v.status === 'Rendering' && typeof v.renderProgress === 'number' && (
                    <div className="mt-1.5 w-24">
                      <div className="h-1 overflow-hidden rounded-full bg-surface-3">
                        <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400" style={{ width: `${v.renderProgress}%` }} />
                      </div>
                      <p className="mt-1 text-[10px] text-slate-500">{v.renderProgress}%</p>
                    </div>
                  )}
                </td>
                <td className="px-5 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openThumbnailEditor(v)}
                      className="btn-ghost !py-1.5 !px-2 text-xs"
                      title="Edit thumbnail"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!toggleVideoFavorite(v.id)) {
                          setMessage('Browser storage is full, so the favorite could not be saved.');
                        }
                        setVideos(loadVideos());
                      }}
                      className="btn-ghost !py-1.5 !px-2 text-xs"
                      title="Toggle favorite"
                    >
                      <Star className={`h-3.5 w-3.5 ${v.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-500'}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewId(v.id)}
                      className="btn-ghost !py-1.5 !px-2 text-xs"
                      title="Preview clips"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(v.id);
                        setEditTitle(v.youtubeTitle || v.title);
                        setEditScript(v.script);
                        setEditDesc(v.description);
                        setEditTags(v.tags.join(', '));
                        setEditVoice(v.voice);
                        setEditSeries(v.series ?? '');
                        setEditEpisode(v.episode ? String(v.episode) : '');
                        setNotesDraft(v.notes ?? '');
                      }}
                      className="btn-ghost !py-1.5 !px-2 text-xs"
                      title="Edit script & metadata"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const c = duplicateVideo(v.id);
                        if (c) {
                          setVideos(loadVideos());
                          setMessage('Video duplicated.');
                        } else {
                          setMessage('Could not duplicate: browser storage is full. Delete some videos and try again.');
                        }
                      }}
                      className="btn-ghost !py-1.5 !px-2 text-xs"
                      title="Duplicate"
                    >
                      <CopyIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const created = createShort(v.id);
                        if (created) {
                          setVideos(loadVideos());
                          setMessage('Short created (vertical 9:16, about a minute). Open it and press Render on GitHub.');
                        } else {
                          setMessage('Could not create the Short: this video has no script, or browser storage is full.');
                        }
                      }}
                      className="btn-ghost !py-1.5 !px-2 text-xs"
                      title="Create a vertical ~60 second Short from this video"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                    </button>
                    {v.youtubeUrl && (
                      <a
                        href={v.youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
                        title="Open the uploaded video on YouTube"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> YouTube
                      </a>
                    )}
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
                    <button
                      className="btn-ghost !py-1.5 !px-3 text-xs"
                      onClick={() => {
                        const text = `Title: ${v.youtubeTitle || v.title}\n\nDescription:\n${v.description}\n\nTags: ${v.tags.join(', ')}`;
                        navigator.clipboard.writeText(text).catch(() => {});
                        setMessage('Metadata copied to clipboard.');
                      }}
                    >
                      <CopyIcon className="h-3.5 w-3.5" /> Copy Meta
                    </button>
                    <button className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => downloadPayload(v)}>
                      <Download className="h-3.5 w-3.5" /> Payload JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => removeVideo(v)}
                      className="btn-ghost !py-1.5 !px-2 text-xs hover:!text-rose-300"
                      title="Delete video"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center text-slate-500">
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
              <div className="shrink-0 text-right">
                <StatusBadge status={v.status} />
                {v.status === 'Rendering' && typeof v.renderProgress === 'number' && (
                  <p className="mt-1 text-[10px] text-slate-500">{v.renderProgress}%</p>
                )}
              </div>
            </div>
            {v.thumbnailUrl && (
              <img
                src={v.thumbnailUrl}
                alt=""
                className="mt-3 w-full rounded-lg border border-surface-border object-cover"
              />
            )}
            <p className="mt-1.5 text-xs text-slate-500">{formatDate(v.createdAt)} · {v.duration} · {v.niche}</p>
            <div
              className="mt-3 flex flex-wrap justify-end gap-2 border-t border-surface-border pt-3"
              onClick={(e) => e.stopPropagation()}
            >
              {v.youtubeUrl && (
                <a
                  href={v.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> YouTube
                </a>
              )}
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
                <Download className="h-3.5 w-3.5" /> Payload JSON
              </button>
              <button
                type="button"
                onClick={() => removeVideo(v)}
                className="btn-ghost !py-1.5 !px-2 text-xs hover:!text-rose-300"
                aria-label="Delete video"
              >
                <Trash2 className="h-3.5 w-3.5" />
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

      {/* Thumbnail editor */}
      {thumbVideoId && (() => {
        const v = videos.find((x) => x.id === thumbVideoId);
        if (!v) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setThumbVideoId(null)} />
            <div className="card relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-surface-1 p-6">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-bold text-white">Thumbnail</h3>
                  <p className="mt-0.5 truncate text-xs text-slate-500">{v.youtubeTitle || v.title}</p>
                </div>
                <button onClick={() => setThumbVideoId(null)} className="btn-ghost !px-2 !py-1 text-xs">Close</button>
              </div>

              <div className="mb-4">
                <label htmlFor="thumb-hook" className="mb-1 block text-[11px] font-medium text-slate-400">
                  Thumbnail text (hook) — Urdu or English
                </label>
                <input
                  id="thumb-hook"
                  value={thumbText}
                  onChange={(e) => setThumbText(e.target.value)}
                  placeholder="e.g. بے بی ٹائیگر پھنس گیا!"
                  className="input-dark !py-1.5 !text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {THUMB_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.blurb}
                    disabled={thumbBusy}
                    onClick={() => {
                      setThumbTemplate(t.id);
                      void buildThumb(v, t.id, thumbText, false);
                    }}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                      thumbTemplate === t.id
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-surface-border bg-surface-1 text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="relative mt-4">
                {thumbPreview ? (
                  <img src={thumbPreview} alt="Thumbnail preview" className="w-full rounded-xl border border-surface-border" />
                ) : (
                  <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-surface-border text-xs text-slate-500">
                    {thumbBusy ? 'Building thumbnail...' : 'No thumbnail yet'}
                  </div>
                )}
                {thumbBusy && thumbPreview && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40">
                    <Loader2 className="h-6 w-6 animate-spin text-white" />
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={!thumbPreview}
                  onClick={() => downloadThumbnail(thumbPreview, v.youtubeTitle || v.title)
                  }
                  className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" /> Download JPG
                </button>
                <button
                  type="button"
                  disabled={thumbBusy}
                  onClick={() => void buildThumb(v, thumbTemplate, thumbText, false)}
                  className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-40"
                >
                  {thumbBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                  Regenerate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const savedThumb = thumbPreview ? updateVideoThumbnail(v.id, thumbPreview) : true;
                    const savedText = thumbText.trim()
                      ? updateVideoScript(v.id, { thumbText: thumbText.trim() })
                      : true;
                    setVideos(loadVideos());
                    if (!savedThumb || !savedText) {
                      setMessage('Browser storage is full, so the thumbnail could not be saved - use Download JPG instead.');
                    }
                    setThumbVideoId(null);
                  }}
                  className="btn-primary !py-1.5 !px-3 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Save thumbnail
                </button>
              </div>
              <p className="mt-3 text-[11px] text-slate-500">
                Saved thumbnails are sent with the render, so the YouTube upload uses them automatically.
              </p>
            </div>
          </div>
        );
      })()}

      {/* Preview player */}
      {previewId && (() => {
        const v = videos.find((x) => x.id === previewId);
        if (!v) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setPreviewId(null)} />
            <div className="card relative z-10 w-full max-w-3xl bg-surface-1 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Preview: {v.title}</h3>
                <button onClick={() => setPreviewId(null)} className="btn-ghost !px-2 !py-1 text-xs">Close</button>
              </div>
              <VideoPreview clips={v.clips} title={v.youtubeTitle || v.title} script={v.script} />
            </div>
          </div>
        );
      })()}

      {/* Edit script & metadata */}
      {editingId && (() => {
        const v = videos.find((x) => x.id === editingId);
        if (!v) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setEditingId(null)} />
            <div className="card relative z-10 max-h-[85vh] w-full max-w-2xl overflow-y-auto bg-surface-1 p-6">
              <div className="mb-4 flex items-start justify-between gap-4">
                <h3 className="text-lg font-bold text-white">Edit: {v.title}</h3>
                <button onClick={() => setEditingId(null)} className="btn-ghost !px-2 !py-1 text-xs">Close</button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-300">YouTube Title</label>
                  <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="input-dark" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-300">Script</label>
                  <textarea value={editScript} onChange={(e) => setEditScript(e.target.value)} rows={8} className="input-dark" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-300">Description</label>
                  <textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={4} className="input-dark" />
                </div>
                <div>
                  <label htmlFor="edit-voice" className="mb-1.5 block text-sm font-medium text-slate-300">
                    Voice Style
                  </label>
                  <select
                    id="edit-voice"
                    value={editVoice}
                    onChange={(e) => setEditVoice(e.target.value)}
                    className="input-dark appearance-none"
                  >
                    {EDGE_TTS_VOICES.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Used the next time this video is rendered in the cloud.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-300">Series (optional)</label>
                    <input
                      value={editSeries}
                      onChange={(e) => setEditSeries(e.target.value)}
                      placeholder="e.g. Anbiya ki kahaniyan"
                      className="input-dark"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-300">Episode</label>
                    <input
                      type="number"
                      min={1}
                      value={editEpisode}
                      onChange={(e) => setEditEpisode(e.target.value)}
                      placeholder="1"
                      className="input-dark"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-300">Tags (comma separated)</label>
                  <input value={editTags} onChange={(e) => setEditTags(e.target.value)} className="input-dark" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-300">Notes</label>
                  <textarea value={notesDraft} onChange={(e) => setNotesDraft(e.target.value)} rows={2} className="input-dark" placeholder="Personal notes about this video..." />
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setEditingId(null)} className="btn-ghost">Cancel</button>
                  <button
                    onClick={() => {
                      updateVideoScript(editingId, {
                        youtubeTitle: editTitle.trim() || v.title,
                        script: editScript.trim() || v.script,
                        description: editDesc.trim(),
                        tags: editTags.split(',').map((t) => t.trim()).filter(Boolean),
                      });
                      if (editVoice) updateVideoVoice(editingId, editVoice);
                      updateVideoSeries(editingId, editSeries, editEpisode.trim() ? Number(editEpisode) : undefined);
                      updateVideoNotes(editingId, notesDraft.trim());
                      setVideos(loadVideos());
                      setEditingId(null);
                      setNotesDraft('');
                      setMessage('Video updated.');
                    }}
                    className="btn-primary"
                  >
                    Save changes
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
