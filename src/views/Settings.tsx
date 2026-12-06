import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, AlertTriangle, Cpu, RefreshCw, Loader2, Cloud, Link2, Mic, Palette, Sparkles, Download, Upload, HardDrive } from 'lucide-react';
import { parseRepo, getRepoInfo } from '@/lib/github';
import { Toggle } from '@/components/ui';
import { loadSettings, saveSettings, loadVideos, GEMINI_MODELS, EDGE_TTS_VOICES, loadUsage } from '@/lib/storage';
import { buildBackup, backupFileName, restoreBackup, autotubeStorageBytes } from '@/lib/backup';
import type { AppSettings } from '@/lib/storage';

interface FieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  type?: string;
  action?: ReactNode;
}

function Field({ label, hint, value, onChange, placeholder, type = 'text', action }: FieldProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label className="block text-sm font-medium text-slate-300">{label}</label>
        {action}
      </div>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input-dark font-mono text-xs sm:text-sm"
        autoComplete="off"
        spellCheck={false}
      />
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

interface SecretFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  action?: ReactNode;
}

// API keys are masked by default and can be cleared without editing the field.
function SecretField({ label, hint, value, onChange, placeholder, action }: SecretFieldProps) {
  const [visible, setVisible] = useState(false);
  const hasValue = value.length > 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label className="block text-sm font-medium text-slate-300">{label}</label>
        <div className="flex shrink-0 items-center gap-1.5">
          {action}
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="btn-ghost !px-2 !py-1 text-xs"
          >
            {visible ? 'Hide' : 'Show'}
          </button>
          {hasValue && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="btn-ghost !px-2 !py-1 text-xs"
            >
              Clear
            </button>
          )}
        </div>
      </div>
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input-dark font-mono text-xs sm:text-sm"
        autoComplete="off"
        spellCheck={false}
      />
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

interface GeminiModelOption {
  id: string;
  label: string;
}

export function Settings() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [saved, setSaved] = useState(false);
  const [models, setModels] = useState<GeminiModelOption[]>(GEMINI_MODELS);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testingGh, setTestingGh] = useState(false);
  const [ghTestMsg, setGhTestMsg] = useState('');

  // Backup & restore
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [backupStats, setBackupStats] = useState(() => ({
    videos: loadVideos().length,
    bytes: autotubeStorageBytes(),
  }));
  const backupFileRef = useRef<HTMLInputElement>(null);

  const downloadBackup = () => {
    try {
      const blob = new Blob([buildBackup(includeSecrets)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = backupFileName();
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setBackupMsg('Backup downloaded. Keep the file somewhere safe.');
    } catch {
      setBackupMsg('Could not create the backup file.');
    }
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const result = restoreBackup(await file.text());
      setBackupMsg(result.message);
      if (result.ok) {
        setSettings(loadSettings());
        setBackupStats({ videos: loadVideos().length, bytes: autotubeStorageBytes() });
        window.dispatchEvent(new Event('autotube:settings'));
      }
    } catch {
      setBackupMsg('Could not read that file. Choose an AutoTube backup (.json).');
    } finally {
      if (backupFileRef.current) backupFileRef.current.value = '';
    }
  };

  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const fetchModels = async () => {
    const key = settings.geminiKey.trim();
    if (!key) {
      alert('Add your Gemini API key first.');
      return;
    }

    setFetchingModels(true);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
      );
      if (!res.ok) throw new Error(`Request failed (${res.status})`);

      const json = await res.json();
      const fetched: GeminiModelOption[] = (Array.isArray(json?.models) ? json.models : [])
        .filter((m: { supportedGenerationMethods?: unknown }) =>
          Array.isArray(m?.supportedGenerationMethods)
            ? m.supportedGenerationMethods.includes('generateContent')
            : false,
        )
        .map((m: { name?: unknown; displayName?: unknown }) => {
          const id = String(m?.name ?? '').replace(/^models\//, '');
          return { id, label: typeof m?.displayName === 'string' && m.displayName ? m.displayName : id };
        })
        .filter((m: GeminiModelOption) => m.id.length > 0);

      if (fetched.length === 0) throw new Error('No compatible models returned');

      setModels(fetched);
      if (!fetched.some((m) => m.id === settings.geminiModel)) {
        set('geminiModel', fetched[0].id);
      }
    } catch {
      setModels(GEMINI_MODELS);
      alert('Could not fetch models, using default list.');
    } finally {
      setFetchingModels(false);
    }
  };

  const modelOptions: GeminiModelOption[] = models.some((m) => m.id === settings.geminiModel)
    ? models
    : [{ id: settings.geminiModel, label: settings.geminiModel }, ...models];

  const testGhConnection = async () => {
    const repo = parseRepo(settings.githubRepo);
    if (!repo) {
      setGhTestMsg('Enter a valid repository (owner/name).');
      return;
    }
    if (!settings.githubToken.trim()) {
      setGhTestMsg('Enter a GitHub token first.');
      return;
    }
    setTestingGh(true);
    setGhTestMsg('');
    try {
      const info = await getRepoInfo(settings.githubToken, repo.owner, repo.repo);
      setGhTestMsg(`Connected. Default branch: ${info.default_branch}`);
    } catch (err) {
      setGhTestMsg(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setTestingGh(false);
    }
  };

  const handleSave = () => {
    if (!saveSettings(settings)) {
      alert('Browser storage is full, so these settings could not be saved. Clear some space and try again.');
      return;
    }
    // Let the sidebar pick up a language change without a page reload.
    window.dispatchEvent(new Event('autotube:settings'));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="animate-fadeIn max-w-4xl space-y-6">
      <div>
        <p className="eyebrow">Configuration</p>
        <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight text-white">Settings</h1>
        <p className="mt-1.5 text-sm text-slate-400">Connect your API keys and automate your upload schedule.</p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p className="text-xs leading-relaxed text-amber-200/80">
          Your keys are stored in this browser only (localStorage) and sent directly to Gemini, Pixabay, Pexels and the
          GitHub API when you generate or render a video. For personal use this is fine — just avoid saving them on shared
          computers.
        </p>
      </div>

      {/* API Keys */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Cpu className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">AI Model &amp; API Keys</h2>
            <p className="text-xs text-slate-500">Used directly from your browser when generating videos.</p>
          </div>
        </div>
        <div className="space-y-5">
          <SecretField
            label="Gemini API Key"
            hint="Writes your scripts. Get a free key at aistudio.google.com/apikey"
            value={settings.geminiKey}
            onChange={(v) => set('geminiKey', v)}
            placeholder="AIza..."
            action={
              <button
                type="button"
                onClick={fetchModels}
                disabled={fetchingModels}
                className="btn-ghost shrink-0 !px-2.5 !py-1 text-xs"
              >
                {fetchingModels ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {fetchingModels ? 'Fetching...' : 'Fetch Models'}
              </button>
            }
          />
          <SecretField
            label="Pixabay API Key"
            hint="Fetches stock footage. Get a free key at pixabay.com/api/documentation"
            value={settings.pixabayKey}
            onChange={(v) => set('pixabayKey', v)}
            placeholder="Your Pixabay API key"
          />
          <SecretField
            label="Pexels API Key (optional)"
            hint="Free, no card: adds real HD/4K cinematic b-roll. Get a key at pexels.com/api"
            value={settings.pexelsKey}
            onChange={(v) => set('pexelsKey', v)}
            placeholder="Your Pexels API key"
          />
          <div>
            <label htmlFor="gemini-model" className="mb-1.5 block text-sm font-medium text-slate-300">
              Gemini Model
            </label>
            <select
              id="gemini-model"
              value={settings.geminiModel}
              onChange={(e) => set('geminiModel', e.target.value)}
              className="input-dark appearance-none"
            >
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">
              Used to write your scripts. Switch here if Google retires a model.
            </p>
          </div>
          <div>
            <label htmlFor="voice-style" className="mb-1.5 block text-sm font-medium text-slate-300">
              Voice Style
            </label>
            <select
              id="voice-style"
              value={settings.voice}
              onChange={(e) => set('voice', e.target.value)}
              className="input-dark appearance-none"
            >
              {EDGE_TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">
              Edge-TTS voice used for new videos. To change the voice of a video you already created, open it in My
              Videos and press the pencil (Edit) button.
            </p>
          </div>
        </div>
      </section>

      {/* GitHub cloud render */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Cloud className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">GitHub Cloud Render (free)</h2>
            <p className="text-xs text-slate-500">
              Render and upload videos on free GitHub Actions runners instead of your own machine. Needs a repo with the
              AutoTube workflow and a personal access token (workflow scope).
            </p>
          </div>
        </div>
        <div className="space-y-5">
          <Field
            label="Repository"
            hint="owner/name, e.g. inamkhan744-blip/AutoYoutube"
            value={settings.githubRepo}
            onChange={(v) => set('githubRepo', v)}
            placeholder="owner/repo"
          />
          <SecretField
            label="Personal Access Token"
            hint="GitHub → Settings → Developer settings → Personal access tokens (classic), scope: workflow. Stored in this browser only."
            value={settings.githubToken}
            onChange={(v) => set('githubToken', v)}
            placeholder="ghp_..."
          />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field
              label="Branch"
              value={settings.githubBranch}
              onChange={(v) => set('githubBranch', v)}
              placeholder="main"
            />
            <Field
              label="Workflow file"
              value={settings.githubWorkflow}
              onChange={(v) => set('githubWorkflow', v)}
              placeholder="run_automation.yml"
            />
          </div>
          <div>
            <label htmlFor="upload-privacy" className="mb-1.5 block text-sm font-medium text-slate-300">
              YouTube upload privacy
            </label>
            <select
              id="upload-privacy"
              value={settings.privacy}
              onChange={(e) => set('privacy', e.target.value as AppSettings['privacy'])}
              className="input-dark appearance-none"
            >
              <option value="public">Public — everyone can watch</option>
              <option value="unlisted">Unlisted — only people with the link</option>
              <option value="private">Private — only you</option>
            </select>
            <p className="mt-1.5 text-xs text-slate-500">
              The cloud renderer uses this when it uploads the finished video. Leave it Public to publish automatically.
            </p>
          </div>
          <p className="rounded-lg border border-surface-border bg-surface-2 p-3 text-xs leading-relaxed text-slate-400">
            For YouTube uploads add two repository secrets under Settings → Secrets and variables → Actions:{' '}
            <span className="font-mono text-slate-300">YOUTUBE_CLIENT_SECRETS</span> (contents of client_secrets.json) and{' '}
            <span className="font-mono text-slate-300">YOUTUBE_TOKEN_PICKLE_B64</span> (base64 of token.pickle from one local run,
            refreshed whenever your OAuth token expires). Without them the render still finishes and is saved as an artifact.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void testGhConnection()}
              disabled={testingGh}
              className="btn-ghost !py-1.5 !px-3 text-xs"
            >
              {testingGh ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              {testingGh ? 'Testing...' : 'Test connection'}
            </button>
            {ghTestMsg && <p className="text-xs text-slate-400">{ghTestMsg}</p>}
          </div>
        </div>
      </section>

      {/* Usage meter */}
      <section className="card p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Cpu className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Usage meter (free tier)</h2>
            <p className="text-xs text-slate-500">Approximate counts of calls made from this browser.</p>
          </div>
        </div>
        {(() => {
          const u = loadUsage();
          return (
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-surface-border bg-surface-2 p-3">
                <p className="text-lg font-bold text-white">{u.gemini}</p>
                <p className="text-[11px] text-slate-500">Gemini calls</p>
              </div>
              <div className="rounded-xl border border-surface-border bg-surface-2 p-3">
                <p className="text-lg font-bold text-white">{u.pixabay}</p>
                <p className="text-[11px] text-slate-500">Pixabay clips</p>
              </div>
              <div className="rounded-xl border border-surface-border bg-surface-2 p-3">
                <p className="text-lg font-bold text-white">{u.renders}</p>
                <p className="text-[11px] text-slate-500">Cloud renders</p>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Backup & restore */}
      <section className="card p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <HardDrive className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Backup &amp; Restore</h2>
            <p className="text-xs text-slate-500">Your videos and calendar live only in this browser.</p>
          </div>
        </div>
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-400">
            Download a backup before clearing browser data, switching phones or reinstalling. Restoring merges the file
            into what you have now and never deletes existing videos.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={downloadBackup} className="btn-ghost !px-3 !py-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> Download backup
            </button>
            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="btn-ghost !px-3 !py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" /> Restore backup
            </button>
            <input
              ref={backupFileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleRestoreFile(file);
              }}
            />
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={includeSecrets}
                onChange={(e) => setIncludeSecrets(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Include API keys in the file
            </label>
          </div>
          <p className="text-xs text-slate-500">
            {backupStats.videos} videos · {(backupStats.bytes / 1024).toFixed(0)} KB used in this browser
            {backupStats.bytes > 3.5 * 1024 * 1024 && ' · almost full, download a backup and remove old videos'}
          </p>
          {backupMsg && <p className="text-xs text-emerald-300">{backupMsg}</p>}
        </div>
      </section>

      {/* Background music */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Cpu className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Background Music (free)</h2>
            <p className="text-xs text-slate-500">Mixed into the rendered video at low volume under the narration.</p>
          </div>
        </div>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-300">Enable background music</span>
            <Toggle enabled={settings.musicEnabled} onChange={(v) => set('musicEnabled', v)} label="Enable background music" />
          </div>
          <Field label="Music URL (mp3)" hint="Direct link to a royalty-free mp3. Leave empty to skip." value={settings.musicUrl} onChange={(v) => set('musicUrl', v)} placeholder="https://.../music.mp3" />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">Music volume ({Math.round(settings.musicVolume * 100)}%)</label>
            <input type="range" min={0} max={0.5} step={0.01} value={settings.musicVolume} onChange={(e) => set('musicVolume', Number(e.target.value))} className="w-full" />
          </div>
        </div>
      </section>

      {/* Subtitle styling */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Cpu className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Subtitle Styling</h2>
            <p className="text-xs text-slate-500">Burnt-in Urdu subtitle appearance in rendered video.</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">Font size ({settings.subtitleFontSize}px)</label>
            <input type="range" min={16} max={48} step={2} value={settings.subtitleFontSize} onChange={(e) => set('subtitleFontSize', Number(e.target.value))} className="w-full" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">Subtitle color</label>
            <input type="color" value={settings.subtitleColor} onChange={(e) => set('subtitleColor', e.target.value)} className="h-10 w-20 cursor-pointer rounded-lg border border-surface-border bg-transparent" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">Position</label>
            <select value={settings.subtitlePosition} onChange={(e) => set('subtitlePosition', e.target.value as 'bottom' | 'top' | 'center')} className="input-dark appearance-none">
              <option value="bottom">Bottom</option>
              <option value="top">Top</option>
              <option value="center">Center</option>
            </select>
          </div>
        </div>
      </section>

      {/* Narration delivery */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Mic className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Narration Delivery</h2>
            <p className="text-xs text-slate-500">How the voiceover reads: pace and tone.</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <label htmlFor="narration-style" className="mb-1.5 block text-sm font-medium text-slate-300">Narration style</label>
            <select
              id="narration-style"
              value={settings.narrationStyle}
              onChange={(e) => {
                const style = e.target.value as AppSettings['narrationStyle'];
                const presets = {
                  calm: { speechRate: -8, speechPitch: 0 },
                  dramatic: { speechRate: -15, speechPitch: -20 },
                  energetic: { speechRate: 8, speechPitch: 15 },
                } as const;
                setSettings((s) => ({ ...s, narrationStyle: style, ...presets[style] }));
              }}
              className="input-dark appearance-none"
            >
              <option value="calm">Calm storyteller (recommended)</option>
              <option value="dramatic">Dramatic — slow, deep</option>
              <option value="energetic">Energetic — fast, bright</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              Speech rate ({settings.speechRate > 0 ? '+' : ''}{settings.speechRate}%)
            </label>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={settings.speechRate}
              onChange={(e) => set('speechRate', Number(e.target.value))}
              className="w-full"
            />
            <p className="mt-1.5 text-xs text-slate-500">Negative is slower, positive is faster.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
              Pitch ({settings.speechPitch > 0 ? '+' : ''}{settings.speechPitch} Hz)
            </label>
            <input
              type="range"
              min={-40}
              max={40}
              step={5}
              value={settings.speechPitch}
              onChange={(e) => set('speechPitch', Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>
      </section>

      {/* AI scene visuals */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Sparkles className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">AI Scene Visuals</h2>
            <p className="text-xs text-slate-500">A generated image for every beat of the script, turned into moving film shots by the renderer.</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="text-sm text-slate-300">Use AI scenes instead of stock clips</span>
            <p className="mt-0.5 text-xs text-slate-500">Free with your Gemini key. The visual style above decides the look.</p>
          </div>
          <Toggle enabled={settings.aiScenesEnabled} onChange={(v) => set('aiScenesEnabled', v)} label="AI scene visuals" />
        </div>
        <p className="mt-4 text-xs text-slate-500">
          The cloud renderer creates one image per script beat, then adds a slow camera move, crossfades and the style grade,
          so a long video looks like an AI-made film. It adds a few minutes per render; disabling it uses the stock clips again.
          Images use your free Gemini key, so add the same key to the repository as the <span className="font-mono text-slate-400">GEMINI_API_KEY</span> Actions secret.
          The renderer tries the current Gemini image models in order; if none of them is available for your key it falls
          back to free Pollinations images, and to stock clips if that also fails, so the render never dies here.
        </p>
      </section>

      {/* Render quality */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Cpu className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Render Quality &amp; Speed</h2>
            <p className="text-xs text-slate-500">Applied by the cloud renderer when it builds the MP4.</p>
          </div>
        </div>
        <div>
          <label htmlFor="render-quality" className="mb-1.5 block text-sm font-medium text-slate-300">Preset</label>
          <select
            id="render-quality"
            value={settings.renderQuality}
            onChange={(e) => set('renderQuality', e.target.value as AppSettings['renderQuality'])}
            className="input-dark appearance-none"
          >
            <option value="fast">Fast — quickest render, larger file</option>
            <option value="balanced">Balanced (recommended)</option>
            <option value="high">High — best quality, slowest</option>
          </select>
        </div>
      </section>

      {/* Channel watermark */}
      <section className="card p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Palette className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Channel Watermark</h2>
            <p className="text-xs text-slate-500">Small channel name burned into the top corner of the video.</p>
          </div>
        </div>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-300">Show watermark</span>
            <Toggle enabled={settings.watermarkEnabled} onChange={(v) => set('watermarkEnabled', v)} label="Show watermark" />
          </div>
          <Field
            label="Watermark text"
            hint="Usually your channel name, e.g. @YourChannel"
            value={settings.watermarkText}
            onChange={(v) => set('watermarkText', v)}
            placeholder="@YourChannel"
          />
        </div>
      </section>

      {/* Language */}
      <section className="card p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
              <Cpu className="h-[18px] w-[18px] text-emerald-400" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">Interface Language</h2>
              <p className="mt-0.5 text-xs text-slate-500">Switch navigation labels between English and Urdu.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => set('language', 'en')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${settings.language === 'en' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-surface-border text-slate-400'}`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => set('language', 'ur')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${settings.language === 'ur' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-surface-border text-slate-400'}`}
            >
              Urdu
            </button>
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <button onClick={handleSave} className="btn-primary">
          {saved ? (
            <>
              <Check className="h-4 w-4" /> Saved
            </>
          ) : (
            'Save Settings'
          )}
        </button>
      </div>
    </div>
  );
}
