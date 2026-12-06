import { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  Clapperboard,
  Mic,
  FileText,
  AlertTriangle,
  Copy,
  Check,
  Film,
  ExternalLink,
  KeyRound,
  Youtube,
  Tag,
  ArrowUp,
  ArrowDown,
  Trash2,
  Download,
  Volume2,
  ChevronDown,
  Camera,
  BookOpen,
  Swords,
  Moon,
  Palette,
  Cpu,
  Leaf,
  Wand2,
} from 'lucide-react';
import { generateScriptVideo, generateTitleIdeas } from '@/lib/generate';
import type { TitleIdea } from '@/lib/generate';
import type { GenerationResult } from '@/lib/generate';
import {
  loadSettings,
  loadVideos,
  addVideo,
  replaceVideo,
  saveSettings,
  EDGE_TTS_VOICES,
  updateVideoClips,
  updateVideoScript,
  updateVideoVisualStyle,
  updateVideoVoice,
  updateVideoThumbnail,
  trackUsage,
  takeCreatePrefill,
  VISUAL_STYLES,
  DEFAULT_VISUAL_STYLE,
} from '@/lib/storage';
import type { VisualStyle } from '@/lib/storage';
import {
  buildThumbnail,
  downloadThumbnail,
  pickBackground,
  THUMB_TEMPLATES,
} from '@/lib/thumbnail';
import type { ThumbTemplate } from '@/lib/thumbnail';

type Phase = 'idle' | 'script' | 'footage' | 'done' | 'error';

const steps = [
  { id: 'script', label: 'Writing your script with AI', icon: FileText },
  { id: 'voice', label: 'Picking voice style', icon: Mic },
  { id: 'footage', label: 'Fetching stock footage', icon: Clapperboard },
] as const;

const stepOrder = ['script', 'voice', 'footage', 'done'] as const;

function estimateRuntime(words: number): string {
  const minutes = Math.max(1, Math.round(words / 140));
  return `${minutes} min`;
}

function formatDate(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

const TEMPLATES: { id: string; label: string; title: string; niche: string; length: string }[] = [
  { id: 'nuh', label: 'Hazrat Nuh (A.S) - The Ark', title: 'The Story of Prophet Nuh and the Great Flood', niche: 'Islamic History', length: '10 mins' },
  { id: 'adam', label: 'Hazrat Adam (A.S) - First Human', title: 'The Creation of Adam and the First Test', niche: 'Islamic History', length: '5 mins' },
  { id: 'khadija', label: 'Hazrat Khadija (R.A) - First Believer', title: 'The Life and Faith of Khadija tul Kubra', niche: 'Islamic History', length: '5 mins' },
  { id: 'moral-honesty', label: 'Moral Story - Honesty', title: 'The Boy Who Never Lied: A Moral Story', niche: 'Moral Stories', length: '5 mins' },
  { id: 'moral-kindness', label: 'Moral Story - Kindness', title: 'The Stranger and the Kind Heart', niche: 'Moral Stories', length: '5 mins' },
];

const NICHE_OPTIONS = [
  'Islamic History',
  'Moral Stories',
  'Tech & Gadgets',
  'Gaming',
  'Motivation',
  'Science',
  'History',
  'Finance',
  'Health & Fitness',
  'Travel',
  'Education',
  'Entertainment',
  'News',
  'Sports',
  'Food & Cooking',
];

export function CreateVideo() {
  const [title, setTitle] = useState('');
  const [length, setLength] = useState('5 mins');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [visualStyle, setVisualStyle] = useState<VisualStyle>(DEFAULT_VISUAL_STYLE);
  const [thumbTemplate, setThumbTemplate] = useState<ThumbTemplate>('banner');
  const [thumbPreview, setThumbPreview] = useState('');
  const [thumbBusy, setThumbBusy] = useState(false);
  const [thumbText, setThumbText] = useState('');
  const [titleIdeas, setTitleIdeas] = useState<TitleIdea[]>([]);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [template, setTemplate] = useState('');
  const [voice, setVoice] = useState(() => loadSettings().voice);
  const [niche, setNiche] = useState('Islamic History');
  const [nicheOpen, setNicheOpen] = useState(false);
  const nicheRef = useRef<HTMLDivElement>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [orderedClips, setOrderedClips] = useState<GenerationResult['clips']>([]);
  const [voicePreviewing, setVoicePreviewing] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState('');
  const [savedVideoId, setSavedVideoId] = useState<string | null>(null);
  const [applyMsg, setApplyMsg] = useState('');
  const [editScript, setEditScript] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTags, setEditTags] = useState('');

  useEffect(() => {
    if (result) setOrderedClips(result.clips);
  }, [result]);

  // A planned video from the Schedule page can hand its details over here.
  useEffect(() => {
    const prefill = takeCreatePrefill();
    if (!prefill) return;
    if (prefill.title) setTitle(prefill.title);
    if (prefill.niche) setNiche(prefill.niche);
    if (prefill.length) setLength(prefill.length);
    setAspectRatio(prefill.aspectRatio);
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (nicheRef.current && !nicheRef.current.contains(e.target as Node)) {
        setNicheOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const changeVoice = (v: string) => {
    setVoice(v);
    saveSettings({ ...loadSettings(), voice: v });
    // A video that is already saved keeps the voice it was created with, so
    // the cloud render would keep using the old one. Keep it in sync here.
    if (savedVideoId) {
      const ok = updateVideoVoice(savedVideoId, v);
      setVoiceMsg(
        ok
          ? `Saved. This video's next cloud render will use ${v}.`
          : 'Saved for new videos, but this video could not be updated (browser storage is full).',
      );
    } else {
      setVoiceMsg('Saved for new videos. A video is saved with this voice when you generate it.');
    }
    window.setTimeout(() => setVoiceMsg(''), 4000);
  };

  const running = phase === 'script' || phase === 'footage';
  const currentIdx = stepOrder.indexOf(phase as (typeof stepOrder)[number]);

  const startGeneration = async (regenerate = false) => {
    if (!title.trim() || running) return;
    setError('');
    setResult(null);
    setApplyMsg('');
    if (!regenerate) {
      // A new video starts clean instead of showing the previous preview.
      setThumbPreview('');
      setOrderedClips([]);
    }

    const settings = loadSettings();
    if (!settings.geminiKey || !settings.pixabayKey) {
      setError(
        !settings.geminiKey
          ? 'No Gemini API key found. Add your key on the Settings page first.'
          : 'No Pixabay API key found. Add your key on the Settings page first.',
      );
      setPhase('error');
      return;
    }

    setPhase('script');
    try {
      const res = await generateScriptVideo({
        topic: title.trim(),
        voice,
        niche,
        lengthMins: Number.parseInt(length, 10) || 5,
        geminiKey: settings.geminiKey,
        pixabayKey: settings.pixabayKey,
        pexelsKey: settings.pexelsKey,
        geminiModel: settings.geminiModel,
        visualStyle,
        aspectRatio,
        onStage: (stage) => setPhase(stage),
      });
      setResult(res);
      setEditScript(res.script);
      setEditTitle(res.youtubeTitle);
      setThumbText(res.thumbnailText);
      setEditDesc(res.description);
      setEditTags(res.tags.join(', '));
      setPhase('done');

      const words = res.script.trim().split(/\s+/).length;
      // Regenerating an already saved video updates it in place instead of
      // piling up duplicates in the library.
      const existing = regenerate && savedVideoId ? loadVideos().find((v) => v.id === savedVideoId) : undefined;
      const newId = existing?.id ?? `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const video = {
        id: newId,
        title: title.trim(),
        youtubeTitle: res.youtubeTitle,
        description: res.description,
        tags: res.tags,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        duration: estimateRuntime(words),
        status: 'Pending' as const,
        niche,
        voice,
        aspectRatio,
        visualStyle,
        thumbText: res.thumbnailText,
        thumbnailUrl: existing?.thumbnailUrl || thumbnailUrl.trim(),
        script: res.script,
        clips: res.clips,
      };
      const stored = existing
        ? replaceVideo({ ...existing, ...video, favorite: existing.favorite, notes: existing.notes })
        : addVideo(video);
      if (!stored) {
        setApplyMsg('Browser storage is full, so this video could not be saved. Delete old videos and try again.');
      }
      setSavedVideoId(newId);
      trackUsage('gemini');
      trackUsage('pixabay', res.clips.length || 1);
      // Auto-build a thumbnail only when the user did not supply one, so a
      // manual thumbnail is never overwritten.
      if (!video.thumbnailUrl) {
        void makeThumbnail(newId, res.thumbnailText || res.youtubeTitle || title.trim(), thumbTemplate);
      } else {
        setThumbPreview(video.thumbnailUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setPhase('error');
    }
  };

  const loadTitleIdeas = async () => {
    const settings = loadSettings();
    if (!settings.geminiKey) {
      setApplyMsg('Add your Gemini API key on the Settings page to get title ideas.');
      return;
    }
    setIdeasBusy(true);
    setTitleIdeas([]);
    try {
      const ideas = await generateTitleIdeas({
        topic: title.trim() || editTitle.trim(),
        script: editScript,
        geminiKey: settings.geminiKey,
        geminiModel: settings.geminiModel,
      });
      setTitleIdeas(ideas);
      if (ideas.length === 0) setApplyMsg('No title ideas came back. Try again.');
    } catch (err) {
      setApplyMsg(err instanceof Error ? err.message : 'Could not get title ideas.');
    } finally {
      setIdeasBusy(false);
    }
  };

  const makeThumbnail = async (videoId: string | null, titleText: string, template: ThumbTemplate) => {
    setThumbBusy(true);
    try {
      const dataUrl = await buildThumbnail({
        title: titleText,
        badge: niche,
        template,
        background: pickBackground({ style: visualStyle, niche, title: titleText }),
      });
      setThumbPreview(dataUrl);
      if (videoId && !updateVideoThumbnail(videoId, dataUrl)) {
        setApplyMsg('Thumbnail built, but browser storage is full - download it instead.');
      }
    } catch {
      setApplyMsg('Could not build the thumbnail in this browser.');
      window.setTimeout(() => setApplyMsg(''), 3000);
    } finally {
      setThumbBusy(false);
    }
  };

  const copyScript = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(editScript.trim() || result.script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable; ignore
    }
  };

  return (
    <div className="animate-fadeIn space-y-6">
      <div>
        <p className="eyebrow">Studio</p>
        <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight text-white">Create Video</h1>
        <p className="mt-1.5 text-sm text-slate-400">Describe your video and let the pipeline do the rest.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Form */}
        <div className="card space-y-5 self-start p-6">
          <div>
            <label htmlFor="template" className="mb-1.5 block text-sm font-medium text-slate-300">Story Template</label>
            <select
              id="template"
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value);
                const t = TEMPLATES.find((x) => x.id === e.target.value);
                if (t) { setTitle(t.title); setNiche(t.niche); setLength(t.length); }
              }}
              className="input-dark appearance-none"
            >
              <option value="">— Custom topic —</option>
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="title" className="mb-1.5 block text-sm font-medium text-slate-300">
              Video Topic / Title
            </label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. The Loneliest Man in History"
              className="input-dark"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="length" className="mb-1.5 block text-sm font-medium text-slate-300">Video Length</label>
              <select id="length" value={length} onChange={(e) => setLength(e.target.value)} className="input-dark appearance-none">
                <option>5 mins</option>
                <option>10 mins</option>
              </select>
            </div>
            <div>
              <label htmlFor="voice" className="mb-1.5 block text-sm font-medium text-slate-300">Voice Style</label>
              <select id="voice" value={voice} onChange={(e) => changeVoice(e.target.value)} className="input-dark appearance-none">
                {EDGE_TTS_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  try {
                    const synth = window.speechSynthesis;
                    if (!synth) { alert('Voice preview not supported in this browser.'); return; }
                    synth.cancel();
                    setVoicePreviewing(true);
                    const u = new SpeechSynthesisUtterance('السلام علیکم۔ یہ ایک نمونہ آواز ہے۔');
                    // The browser has no Edge-TTS engine, so pick the closest
                    // installed voice: Urdu first, then the matching gender.
                    const voices = synth.getVoices();
                    const female = /uzma|gul|sonia|female|zira|ayesha/i.test(voice);
                    const urdu = voices.filter((x) => /^ur/i.test(x.lang));
                    const chosen =
                      urdu.find((x) => female ? /female|uzma|gul/i.test(x.name) : /male|asad|salman/i.test(x.name)) ||
                      urdu[0];
                    if (chosen) { u.voice = chosen; u.lang = chosen.lang; } else { u.lang = 'ur-PK'; }
                    u.onend = () => setVoicePreviewing(false);
                    u.onerror = () => setVoicePreviewing(false);
                    synth.speak(u);
                  } catch { setVoicePreviewing(false); }
                }}
                disabled={voicePreviewing}
                title="Rough sample from your browser's own speech engine - the rendered video always uses the Edge-TTS voice selected above."
                className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
              >
                <Volume2 className="h-3.5 w-3.5" /> {voicePreviewing ? 'Playing…' : 'Rough browser sample'}
              </button>
              {voiceMsg && <p className="mt-1.5 text-xs text-emerald-400">{voiceMsg}</p>}
            </div>
            <div>
              <label htmlFor="niche" className="mb-1.5 block text-sm font-medium text-slate-300">Video Niche (any topic)</label>
              <div className="relative" ref={nicheRef}>
                <input
                  id="niche"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  onFocus={() => setNicheOpen(true)}
                  onClick={() => setNicheOpen(true)}
                  placeholder="e.g. Islamic History, Tech, Gaming, Motivation"
                  className="input-dark pr-9"
                  autoComplete="off"
                />
                <button
                  type="button"
                  aria-label="Open niche list"
                  onClick={() => setNicheOpen((o) => !o)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-200"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                {nicheOpen && (
                  <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-surface-border bg-surface-2 py-1 shadow-lg">
                    {NICHE_OPTIONS.map((n) => (
                      <li key={n}>
                        <button
                          type="button"
                          onClick={() => {
                            setNiche(n);
                            setNicheOpen(false);
                          }}
                          className="w-full px-4 py-2 text-left text-sm text-slate-100 hover:bg-surface-3"
                        >
                          {n}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="aspect" className="mb-1.5 block text-sm font-medium text-slate-300">Aspect Ratio</label>
              <select id="aspect" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')} className="input-dark appearance-none">
                <option value="16:9">16:9 Landscape (YouTube)</option>
                <option value="9:16">9:16 Vertical (Shorts/Reels)</option>
              </select>
            </div>
            <div className="flex items-end">
              <p className="text-xs text-slate-500">Vertical renders are cropped for Shorts/Reels/TikTok.</p>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">Visual Style</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {VISUAL_STYLES.map((style) => {
                const Icon =
                  style.id === 'cartoon3d'
                    ? Wand2
                    : style.id === 'action'
                      ? Swords
                      : style.id === 'devotional'
                        ? BookOpen
                        : style.id === 'noir'
                          ? Moon
                          : style.id === 'vintage'
                            ? Palette
                            : style.id === 'tech'
                              ? Cpu
                              : style.id === 'nature'
                                ? Leaf
                                : Camera;
                const active = visualStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => {
                      setVisualStyle(style.id);
                      if (savedVideoId) updateVideoVisualStyle(savedVideoId, style.id);
                    }}
                    title={style.blurb}
                    className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-all duration-200 ${
                      active
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-surface-border bg-surface-1 hover:border-slate-600'
                    }`}
                  >
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                    <span className="min-w-0">
                      <span className={`block truncate text-xs font-medium ${active ? 'text-emerald-200' : 'text-slate-300'}`}>
                        {style.label}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{style.blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Style changes the script direction, the footage searched and the colour grade of the render.
            </p>
          </div>

          <div>
            <label htmlFor="thumbnail" className="mb-1.5 block text-sm font-medium text-slate-300">
              Thumbnail URL
            </label>
            <input
              id="thumbnail"
              type="url"
              value={thumbnailUrl}
              onChange={(e) => setThumbnailUrl(e.target.value)}
              placeholder="https://example.com/thumbnail.jpg"
              className="input-dark"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Optional: paste a direct image link to use as the video thumbnail.
            </p>
          </div>

          <button onClick={() => void startGeneration()} disabled={running || !title.trim()} className="btn-primary w-full !py-3 !text-base">
            {running ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" /> Generating...
              </>
            ) : (
              <>
                <Sparkles className="h-5 w-5" /> Generate Script, Assets &amp; Metadata
              </>
            )}
          </button>
          <p className="text-center text-xs text-slate-500">
            Uses your Gemini key for the script, plus your Pixabay (and optional Pexels) keys for footage. Videos are saved to My Videos.
          </p>
        </div>

        {/* Preview / Status */}
        <div className="card flex min-h-[320px] flex-col p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Preview / Status</h2>
            {phase === 'done' && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved to My Videos
              </span>
            )}
          </div>

          {phase === 'idle' && (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed border-surface-border p-8 text-center">
              <Clapperboard className="h-10 w-10 text-slate-600" />
              <p className="mt-4 text-sm font-medium text-slate-400">Nothing in production yet</p>
              <p className="mt-1 max-w-[240px] text-xs text-slate-600">
                Fill in the form and hit generate to watch your video come to life here.
              </p>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/5 p-8 text-center">
              <AlertTriangle className="h-8 w-8 text-rose-400" />
              <p className="mt-3 text-sm font-medium text-white">Generation failed</p>
              <p className="mt-1 max-w-[280px] text-xs text-rose-300/80">{error}</p>
              {error.includes('Settings') && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <KeyRound className="h-3 w-3" /> Settings page → API Keys
                </p>
              )}
              <button onClick={() => void startGeneration()} disabled={!title.trim()} className="btn-primary mt-5 !py-2 !text-xs">
                <Sparkles className="h-3.5 w-3.5" /> Try Again
              </button>
            </div>
          )}

          {running && (
            <div className="flex-1 space-y-3">
              {steps.map((step) => {
                const stepIdx = stepOrder.indexOf(step.id as (typeof stepOrder)[number]);
                const isDone = currentIdx > stepIdx;
                const isActive = phase === step.id;
                return (
                  <div
                    key={step.id}
                    className={`flex items-center gap-3 rounded-xl border px-4 py-3.5 transition-all duration-300 ${
                      isDone
                        ? 'border-emerald-500/20 bg-emerald-500/5'
                        : isActive
                          ? 'border-sky-400/30 bg-sky-400/5'
                          : 'border-surface-border bg-surface-2 opacity-50'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isDone ? 'bg-emerald-500/15 text-emerald-400' : isActive ? 'bg-sky-400/15 text-sky-300' : 'bg-surface-3 text-slate-500'
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm font-medium ${isDone || isActive ? 'text-white' : 'text-slate-400'}`}>
                        {step.label}
                      </p>
                      {isActive && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full w-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 animate-shimmer" style={{ backgroundSize: '200% 100%' }} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {phase === 'done' && result && (
            <div className="flex-1 space-y-5 overflow-hidden">
              {/* Script */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <FileText className="h-3.5 w-3.5 text-emerald-400" /> Script
                  </p>
                  <button onClick={copyScript} className="btn-ghost !py-1 !px-2 text-xs">
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="rounded-xl border border-surface-border bg-surface-2 p-3">
                  <textarea
                    value={editScript}
                    onChange={(e) => setEditScript(e.target.value)}
                    rows={8}
                    className="w-full resize-y bg-transparent text-sm leading-relaxed text-slate-200 focus:outline-none"
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {editScript.trim() ? editScript.trim().split(/\s+/).length : 0} words · {formatDate(new Date().toISOString())}
                </p>
              </div>

              {/* YouTube metadata */}
              <div>
                <p className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Youtube className="h-3.5 w-3.5 text-emerald-400" /> YouTube Metadata
                </p>
                <div className="space-y-3 rounded-xl border border-surface-border bg-surface-2 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Title</p>
                      <button
                        type="button"
                        onClick={() => void loadTitleIdeas()}
                        disabled={ideasBusy}
                        className="btn-ghost !px-2 !py-0.5 text-[11px] disabled:opacity-40"
                      >
                        {ideasBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                        {ideasBusy ? 'Thinking...' : 'More title ideas'}
                      </button>
                    </div>
                    <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="input-dark mt-1 !py-1.5 !text-sm" />
                    {titleIdeas.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {titleIdeas.map((idea) => (
                          <button
                            key={idea.title}
                            type="button"
                            onClick={() => {
                              setEditTitle(idea.title);
                              setThumbText(idea.hook);
                              setTitleIdeas([]);
                              setApplyMsg('Title and thumbnail hook applied. Save edits to keep them.');
                            }}
                            className="block w-full rounded-lg border border-surface-border bg-surface-1 px-2.5 py-1.5 text-left text-xs text-slate-300 transition-colors hover:border-emerald-500/40 hover:text-white"
                          >
                            <span className="block font-medium">{idea.title}</span>
                            <span className="text-[11px] text-slate-500">Thumbnail: {idea.hook}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Description</p>
                    <textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={3} className="input-dark mt-1 !text-xs" />
                  </div>
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <Tag className="h-3 w-3" /> Tags
                    </p>
                    <input value={editTags} onChange={(e) => setEditTags(e.target.value)} placeholder="tag1, tag2" className="input-dark mt-1.5 !py-1.5 !text-xs" />
                  </div>
                </div>
              </div>

              {/* Clips */}
              <div>
                <p className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Film className="h-3.5 w-3.5 text-emerald-400" /> Stock Footage from Pixabay &amp; Pexels
                  <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-medium normal-case text-slate-400">
                    {result.clips.length} clips
                  </span>
                </p>
                {result.clips.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-surface-border p-4 text-xs text-slate-500">
                    No matching clips were found for this script. The script itself is saved.
                  </p>
                ) : (
                  <div className="grid max-h-[26rem] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                    {orderedClips.map((clip, idx) => (
                      <div key={clip.id} className="overflow-hidden rounded-xl border border-surface-border bg-surface-2">
                        <video
                          src={clip.url}
                          poster={clip.image || undefined}
                          controls
                          preload="metadata"
                          playsInline
                          className="aspect-video w-full bg-black"
                        />
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <p className="truncate text-[11px] text-slate-400">
                            {clip.width}×{clip.height} · {clip.duration}s · {clip.quality.toUpperCase()}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setOrderedClips((prev) => {
                                  if (idx === 0) return prev;
                                  const next = [...prev];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  return next;
                                });
                              }}
                              className="rounded p-1 text-slate-500 hover:bg-surface-3 hover:text-white"
                              aria-label="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOrderedClips((prev) => {
                                  if (idx === prev.length - 1) return prev;
                                  const next = [...prev];
                                  [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                  return next;
                                });
                              }}
                              className="rounded p-1 text-slate-500 hover:bg-surface-3 hover:text-white"
                              aria-label="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setOrderedClips((prev) => prev.filter((_, i) => i !== idx))}
                              className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-400"
                              aria-label="Remove clip"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <a
                              href={clip.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-1 text-slate-500 transition-colors hover:text-emerald-400"
                              aria-label="Open video file"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-[11px] text-slate-600">Keywords used: {result.keywords.join(', ')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!savedVideoId) return;
                      const saved = updateVideoScript(savedVideoId, {
                        youtubeTitle: editTitle.trim() || result?.youtubeTitle,
                        script: editScript.trim() || result?.script,
                        description: editDesc.trim(),
                        tags: editTags.split(',').map((t) => t.trim()).filter(Boolean),
                        thumbText: thumbText.trim() || result?.thumbnailText || '',
                      });
                      setApplyMsg(saved ? 'Metadata saved.' : 'Browser storage is full - edits could not be saved.');
                      window.setTimeout(() => setApplyMsg(''), saved ? 2000 : 5000);
                    }}
                    disabled={!savedVideoId}
                    className="btn-ghost !py-1.5 !px-3 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" /> Save edits
                  </button>
                  <button
                    type="button"
                    onClick={() => void startGeneration(true)}
                    disabled={running || !title.trim() || !savedVideoId}
                    className="btn-ghost !py-1.5 !px-3 text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!savedVideoId) return;
                      const saved = updateVideoClips(savedVideoId, orderedClips);
                      setApplyMsg(saved ? 'Clip order saved.' : 'Browser storage is full - clip order could not be saved.');
                      window.setTimeout(() => setApplyMsg(''), saved ? 2000 : 5000);
                    }}
                    disabled={!savedVideoId}
                    className="btn-ghost !py-1.5 !px-3 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" /> Apply clip order
                  </button>
                  <button
                    type="button"
                    disabled={thumbBusy}
                    onClick={() =>
                      void makeThumbnail(
                        savedVideoId,
                        thumbText.trim() || editTitle.trim() || result.youtubeTitle || title,
                        thumbTemplate,
                      )
                    }
                    className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-50"
                  >
                    {thumbBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    {thumbBusy ? 'Building thumbnail…' : 'Generate thumbnail'}
                  </button>
                  {applyMsg && <span className="self-center text-xs text-emerald-400">{applyMsg}</span>}
                </div>

              {/* Thumbnail studio */}
              <div>
                <p className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Camera className="h-3.5 w-3.5 text-emerald-400" /> Thumbnail Studio
                  <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-medium normal-case text-slate-400">
                    1280x720
                  </span>
                </p>
                <div className="rounded-xl border border-surface-border bg-surface-2 p-4">
                  <div className="flex flex-wrap gap-1.5">
                    {THUMB_TEMPLATES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        title={t.blurb}
                        disabled={thumbBusy}
                        onClick={() => {
                          setThumbTemplate(t.id);
                          void makeThumbnail(
                            savedVideoId,
                            thumbText.trim() || editTitle.trim() || result.youtubeTitle || title,
                            t.id,
                          );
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
                  <div className="mt-3">
                    <label htmlFor="thumb-text" className="mb-1 block text-[11px] font-medium text-slate-400">
                      Thumbnail text (the hook people see) — Urdu or English
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="thumb-text"
                        value={thumbText}
                        onChange={(e) => setThumbText(e.target.value)}
                        placeholder="e.g. بیبی ٹائیگر پھنس گیا! / White Tiger Trapped!"
                        className="input-dark !py-1.5 !text-sm"
                      />
                      <button
                        type="button"
                        disabled={thumbBusy}
                        onClick={() =>
                          void makeThumbnail(
                            savedVideoId,
                            thumbText.trim() || editTitle.trim() || result.youtubeTitle || title,
                            thumbTemplate,
                          )
                        }
                        className="btn-ghost shrink-0 !py-1.5 !px-3 text-xs disabled:opacity-40"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                  {thumbPreview ? (
                    <img
                      src={thumbPreview}
                      alt="Generated thumbnail preview"
                      className="mt-3 w-full rounded-lg border border-surface-border"
                    />
                  ) : (
                    <div className="mt-3 flex h-32 items-center justify-center rounded-lg border border-dashed border-surface-border text-xs text-slate-500">
                      Thumbnail auto-generates after a video is created.
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => downloadThumbnail(thumbPreview, thumbText.trim() || editTitle.trim() || title || 'thumbnail')}
                      disabled={!thumbPreview}
                      className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" /> Download JPG
                    </button>
                    <button
                      type="button"
                      disabled={!thumbPreview || !savedVideoId}
                      onClick={() => {
                        if (!savedVideoId || !thumbPreview) return;
                        const savedThumb = updateVideoThumbnail(savedVideoId, thumbPreview);
                        const savedText = thumbText.trim()
                          ? updateVideoScript(savedVideoId, { thumbText: thumbText.trim() })
                          : true;
                        setApplyMsg(
                          savedThumb && savedText
                            ? 'Thumbnail saved to the video.'
                            : 'Browser storage is full - download the image instead.',
                        );
                        window.setTimeout(() => setApplyMsg(''), savedThumb && savedText ? 2500 : 5000);
                      }}
                      className="btn-ghost !py-1.5 !px-3 text-xs disabled:opacity-40"
                    >
                      <Check className="h-3.5 w-3.5" /> Save to video
                    </button>
                  </div>
                </div>
              </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
