import type { VideoStatus } from '@/lib/storage';

const statusStyles: Record<VideoStatus, { dot: string; text: string; bg: string }> = {
  Queued: { dot: 'bg-violet-400', text: 'text-violet-300', bg: 'bg-violet-400/10 border-violet-400/20' },
  Pending: { dot: 'bg-amber-400', text: 'text-amber-300', bg: 'bg-amber-400/10 border-amber-400/20' },
  Rendering: { dot: 'bg-sky-400', text: 'text-sky-300', bg: 'bg-sky-400/10 border-sky-400/20' },
  Rendered: { dot: 'bg-teal-400', text: 'text-teal-300', bg: 'bg-teal-400/10 border-teal-400/20' },
  Uploaded: { dot: 'bg-emerald-400', text: 'text-emerald-300', bg: 'bg-emerald-400/10 border-emerald-400/20' },
  Failed: { dot: 'bg-rose-400', text: 'text-rose-300', bg: 'bg-rose-400/10 border-rose-400/20' },
};

export function StatusBadge({ status }: { status: VideoStatus }) {
  const s = statusStyles[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${s.bg} ${s.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${status === 'Rendering' ? 'animate-pulse' : ''}`} />
      {status}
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
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
        enabled ? 'bg-emerald-500' : 'bg-surface-3 border border-surface-border'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}
