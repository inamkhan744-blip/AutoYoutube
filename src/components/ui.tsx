import type { VideoStatus } from '@/lib/storage';

const statusStyles: Record<VideoStatus, { dot: string; text: string; bg: string; ring: string }> = {
  Queued: { dot: 'bg-violet-400', text: 'text-violet-200', bg: 'bg-violet-400/10', ring: 'ring-violet-400/25' },
  Pending: { dot: 'bg-amber-400', text: 'text-amber-200', bg: 'bg-amber-400/10', ring: 'ring-amber-400/25' },
  Rendering: { dot: 'bg-sky-400', text: 'text-sky-200', bg: 'bg-sky-400/10', ring: 'ring-sky-400/25' },
  Rendered: { dot: 'bg-teal-400', text: 'text-teal-200', bg: 'bg-teal-400/10', ring: 'ring-teal-400/25' },
  Uploaded: { dot: 'bg-emerald-400', text: 'text-emerald-200', bg: 'bg-emerald-400/10', ring: 'ring-emerald-400/25' },
  Failed: { dot: 'bg-rose-400', text: 'text-rose-200', bg: 'bg-rose-400/10', ring: 'ring-rose-400/25' },
};

const fallbackStatus = { dot: 'bg-slate-400', text: 'text-slate-200', bg: 'bg-slate-400/10', ring: 'ring-slate-400/25' };

export function StatusBadge({ status }: { status: VideoStatus }) {
  const s = statusStyles[status] ?? fallbackStatus;
  const label = statusStyles[status] ? status : 'Pending';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${s.bg} ${s.text} ${s.ring}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${s.dot} ${status === 'Rendering' ? 'animate-pulse' : ''} ${
          status === 'Rendering' ? 'shadow-[0_0_8px_currentColor]' : ''
        }`}
      />
      {label}
    </span>
  );
}

export function Toggle({
  enabled,
  onChange,
  label,
}: {
  enabled: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      onClick={() => onChange(!enabled)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
        enabled
          ? 'bg-gradient-to-r from-emerald-400 to-teal-500 shadow-[0_0_16px_-4px_rgba(16,185,129,0.8)]'
          : 'border border-surface-border bg-surface-3'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-md transition-transform duration-200 ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}
