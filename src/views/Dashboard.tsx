import { useState } from 'react';
import { TrendingUp, Video, Upload, Users, DollarSign, Eye, ArrowUpRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { loadVideos } from '@/lib/storage';
import type { StoredVideo } from '@/lib/storage';
import { StatusBadge } from '@/components/ui';

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

function buildStats(videos: StoredVideo[]) {
  // The browser cannot see the YouTube side, so count finished cloud renders
  // (including uploads already marked) instead of an always-zero counter.
  const rendered = videos.filter(
    (v) => v.status === 'Rendered' || v.status === 'Uploaded' || v.renderStatus === 'completed',
  ).length;
  return [
    { id: 'videos', label: 'Total Videos Generated', value: String(videos.length), delta: 'from your library' },
    { id: 'uploaded', label: 'Videos Rendered', value: String(rendered), delta: `${videos.length - rendered} not rendered yet` },
    { id: 'subs', label: 'YouTube Subscribers', value: '—', delta: 'connect YouTube API' },
    { id: 'revenue', label: 'Estimated Revenue', value: '—', delta: 'connect YouTube API' },
  ];
}

const statIcons: Record<string, LucideIcon> = {
  videos: Video,
  uploaded: Upload,
  subs: Users,
  revenue: DollarSign,
};

const statAccents: Record<string, { chip: string; glow: string }> = {
  videos: { chip: 'from-emerald-400/20 to-emerald-500/5 text-emerald-300 ring-emerald-400/25', glow: 'bg-emerald-500/20' },
  uploaded: { chip: 'from-sky-400/20 to-sky-500/5 text-sky-300 ring-sky-400/25', glow: 'bg-sky-500/20' },
  subs: { chip: 'from-violet-400/20 to-violet-500/5 text-violet-300 ring-violet-400/25', glow: 'bg-violet-500/20' },
  revenue: { chip: 'from-amber-400/20 to-amber-500/5 text-amber-300 ring-amber-400/25', glow: 'bg-amber-500/20' },
};

export function Dashboard() {
  const [videos] = useState<StoredVideo[]>(() => loadVideos());
  const stats = buildStats(videos);
  const recent: StoredVideo[] = [...videos]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  // Analytics breakdowns
  const statusCounts = (['Queued', 'Pending', 'Rendering', 'Rendered', 'Uploaded', 'Failed'] as const).map((s) => ({
    label: s,
    count: videos.filter((v) => v.status === s).length,
  }));
  const nicheMap = new Map<string, number>();
  videos.forEach((v) => nicheMap.set(v.niche || 'Unknown', (nicheMap.get(v.niche || 'Unknown') ?? 0) + 1));
  const nicheCounts = [...nicheMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxStatus = Math.max(1, ...statusCounts.map((s) => s.count));
  const maxNiche = Math.max(1, ...nicheCounts.map((n) => n[1]));
  const monthLabel = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="animate-fadeIn space-y-7">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Overview</p>
          <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight text-white">Dashboard</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Everything happening across your channels, in one place.
          </p>
        </div>
        <span className="stat-chip self-start sm:self-auto">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {monthLabel}
        </span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => {
          const Icon = statIcons[s.id];
          const accent = statAccents[s.id];
          return (
            <div key={s.id} className="card card-hover group overflow-hidden p-5">
              <div
                className={`pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full blur-2xl transition-opacity duration-300 group-hover:opacity-100 ${accent.glow} opacity-60`}
              />
              <div className="relative flex items-start justify-between">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ${accent.chip}`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <TrendingUp className="h-4 w-4 text-slate-700 transition-colors group-hover:text-slate-500" />
              </div>
              <p className="relative mt-4 font-display text-[26px] font-extrabold leading-none tracking-tight text-white">
                {s.value}
              </p>
              <p className="relative mt-2 text-xs font-medium text-slate-400">{s.label}</p>
              <p className="relative mt-1.5 text-[11px] text-slate-500">{s.delta}</p>
            </div>
          );
        })}
      </div>

      {/* Recent activity */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-surface-border/70 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-white">Recent activity</h2>
            <p className="mt-0.5 text-xs text-slate-500">Your latest generations</p>
          </div>
          <span className="stat-chip">Last 5</span>
        </div>
        {recent.length === 0 ? (
          <div className="flex flex-col items-center p-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-surface-border bg-surface-2">
              <Video className="h-5 w-5 text-slate-500" />
            </span>
            <p className="mt-4 text-sm font-medium text-slate-400">No videos yet</p>
            <p className="mt-1 text-xs text-slate-500">Generate your first video from the Create Video page.</p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-border/60">
            {recent.map((v) => (
              <li
                key={v.id}
                className="group flex items-center gap-4 px-5 py-3.5 transition-colors duration-200 hover:bg-surface-2/50"
              >
                <span className="hidden h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-surface-border bg-surface-3 sm:block">
                  {v.thumbnailUrl ? (
                    <img src={v.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center">
                      <Video className="h-4 w-4 text-slate-500" />
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-100">{v.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {formatDate(v.createdAt)} · {v.duration} · {v.niche}
                  </p>
                </div>
                <div className="hidden sm:block">
                  <StatusBadge status={v.status} />
                </div>
                <ArrowUpRight className="h-4 w-4 text-slate-700 transition-colors group-hover:text-emerald-400" />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Analytics charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Pipeline status</h2>
            <span className="stat-chip">{videos.length} total</span>
          </div>
          <div className="space-y-3">
            {statusCounts.map((s) => (
              <div key={s.label} className="flex items-center gap-3">
                <span className="w-20 text-xs text-slate-400">{s.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3/80">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 shadow-[0_0_10px_rgba(16,185,129,0.35)]"
                    style={{ width: `${(s.count / maxStatus) * 100}%` }}
                  />
                </div>
                <span className="w-6 text-right text-xs font-semibold tabular-nums text-white">{s.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Top niches</h2>
            <span className="stat-chip">By volume</span>
          </div>
          {nicheCounts.length === 0 ? (
            <p className="text-xs text-slate-500">No videos yet.</p>
          ) : (
            <div className="space-y-3">
              {nicheCounts.map(([label, count]) => (
                <div key={label} className="flex items-center gap-3">
                  <span className="w-28 truncate text-xs text-slate-400">{label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3/80">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 shadow-[0_0_10px_rgba(56,189,248,0.3)]"
                      style={{ width: `${(count / maxNiche) * 100}%` }}
                    />
                  </div>
                  <span className="w-6 text-right text-xs font-semibold tabular-nums text-white">{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick info */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="card card-hover flex items-center gap-4 p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10">
            <Upload className="h-5 w-5 text-emerald-300" />
          </span>
          <div>
            <p className="text-sm font-semibold text-white">Cloud render</p>
            <p className="text-xs text-slate-500">Runs when you press "Render on GitHub" in My Videos.</p>
          </div>
        </div>
        <div className="card card-hover flex items-center gap-4 p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-400/20 bg-sky-400/10">
            <Eye className="h-5 w-5 text-sky-300" />
          </span>
          <div>
            <p className="text-sm font-semibold text-white">Total views this month</p>
            <p className="text-xs text-slate-500">Connect the YouTube API to see real analytics.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
