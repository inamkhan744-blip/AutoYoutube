import { useState } from 'react';
import { KeyRound, Clock, Check, Zap, AlertTriangle, Cpu } from 'lucide-react';
import { Toggle } from '@/components/ui';
import { loadSettings, saveSettings, GEMINI_MODELS } from '@/lib/storage';
import type { AppSettings } from '@/lib/storage';

interface FieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  type?: string;
}

function Field({ label, hint, value, onChange, placeholder, type = 'text' }: FieldProps) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-300">{label}</label>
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

export function Settings() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const handleSave = () => {
    saveSettings(settings);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="animate-fadeIn max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">Connect your API keys and automate your upload schedule.</p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p className="text-xs leading-relaxed text-amber-200/80">
          Your keys are stored in this browser only (localStorage) and sent directly to Gemini and Pixabay when you
          generate a video. For personal use this is fine — just avoid saving them on shared computers.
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
          <Field
            label="Gemini API Key"
            hint="Writes your scripts. Get a free key at aistudio.google.com/apikey"
            value={settings.geminiKey}
            onChange={(v) => set('geminiKey', v)}
            placeholder="AIza..."
          />
          <Field
            label="Pixabay API Key"
            hint="Fetches stock footage. Get a free key at pixabay.com/api/documentation"
            value={settings.pixabayKey}
            onChange={(v) => set('pixabayKey', v)}
            placeholder="Your Pixabay API key"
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
              {GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">
              Used to write your scripts. Switch here if Google retires a model.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field
              label="YouTube API Client ID"
              value={settings.youtubeClientId}
              onChange={(v) => set('youtubeClientId', v)}
              placeholder="xxxxxxxx.apps.googleusercontent.com"
            />
            <Field
              label="YouTube API Client Secret"
              value={settings.youtubeClientSecret}
              onChange={(v) => set('youtubeClientSecret', v)}
              placeholder="Your OAuth client secret"
              type="password"
            />
          </div>
        </div>
      </section>

      {/* Automation */}
      <section className="card divide-y divide-surface-border">
        <div className="flex items-start justify-between gap-4 p-6">
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
              <Zap className="h-[18px] w-[18px] text-emerald-400" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">Auto-Upload</h2>
              <p className="mt-0.5 text-xs text-slate-500">Automatically upload finished videos to YouTube.</p>
            </div>
          </div>
          <Toggle enabled={settings.autoUpload} onChange={(v) => set('autoUpload', v)} label="Auto-Upload" />
        </div>

        <div className="flex items-start justify-between gap-4 p-6">
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
              <Clock className="h-[18px] w-[18px] text-emerald-400" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">Daily Schedule</h2>
              <p className="mt-0.5 text-xs text-slate-500">Generate and upload one video every day at a set time.</p>
            </div>
          </div>
          <Toggle enabled={settings.scheduleEnabled} onChange={(v) => set('scheduleEnabled', v)} label="Daily Schedule" />
        </div>

        <div
          className={`grid grid-cols-1 items-center gap-4 p-6 transition-all duration-300 sm:grid-cols-2 ${
            settings.scheduleEnabled ? 'opacity-100' : 'pointer-events-none opacity-40'
          }`}
        >
          <p className="text-sm text-slate-300">Daily upload time</p>
          <input
            type="time"
            value={settings.scheduleTime}
            onChange={(e) => set('scheduleTime', e.target.value)}
            className="input-dark sm:justify-self-end sm:w-40"
          />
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
