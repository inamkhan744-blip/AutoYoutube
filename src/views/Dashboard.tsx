import { useState } from 'react';
import { TrendingUp, Video, Upload, Users, DollarSign, Eye } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { loadVideos } from '@/lib/storage';
import type { StoredVideo } from '@/lib/storage';
import { StatusBadge } from '@/components/ui';

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

function buildStats(videos: StoredVideo[]) {
  const uploaded = videos.filter((v) => v.status === 'Uploaded').length;
  return [
    { id: 'videos', label: 'Total Videos Generated', value: String(videos.length), delta: 'from your library' },
    { id: 'uploaded', label: 'Videos Uploaded', value: String(uploaded), delta: `${videos.length - uploaded} not yet uploaded` },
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

  return (
    <div className="animate-fadeIn space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-400">Here is how your channel automation is performing.</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => {
          const Icon = statIcons[s.id];
          return (
            <div
              key={s.id}
              className="card group relative overflow-hidden p-5 transition-all duration-300 hover:border-emerald-500/30 hover:shadow-lg hover:shadow-emerald-500/5"
            >
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
                  <Icon className="h-5 w-5" />
                </span>
                <TrendingUp className="h-4 w-4 text-slate-600 transition-colors group-hover:text-emerald-400/60" />
              </div>
              <p className="mt-4 text-2xl font-bold tracking-tight text-white">{s.value}</p>
              <p className="mt-1 text-xs font-medium text-slate-400">{s.label}</p>
              <p className="mt-2 text-[11px] font-medium text-slate-500">{s.delta}</p>
            </div>
          );
        })}
      </div>

      {/* Recent activity */}
      <div className="card">
        <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
          <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
          <span className="text-xs text-slate-500">Latest generations</span>
        </div>
        {recent.length === 0 ? (
          <div className="flex flex-col items-center p-10 text-center">
            <Video className="h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm text-slate-500">No videos yet.</p>
            <p className="mt-1 text-xs text-slate-600">Generate your first video from the Create Video page.</p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-border">
            {recent.map((v) => (
              <li key={v.id} className="flex items-center gap-4 px-5 py-4 transition-colors duration-200 hover:bg-surface-2/60">
                <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 sm:flex">
                  <Video className="h-[18px] w-[18px] text-slate-400" />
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
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Analytics charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-white">Status breakdown</h2>
          <div className="space-y-2">
            {statusCounts.map((s) => (
              <div key={s.label} className="flex items-center gap-3">
                <span className="w-20 text-xs text-slate-400">{s.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" style={{ width: `${(s.count / maxStatus) * 100}%` }} />
                </div>
                <span className="w-6 text-right text-xs font-semibold text-white">{s.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-white">Top niches</h2>
          {nicheCounts.length === 0 ? (
            <p className="text-xs text-slate-500">No videos yet.</p>
          ) : (
            <div className="space-y-2">
              {nicheCounts.map(([label, count]) => (
                <div key={label} className="flex items-center gap-3">
                  <span className="w-28 truncate text-xs text-slate-400">{label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400" style={{ width: `${(count / maxNiche) * 100}%` }} />
                  </div>
                  <span className="w-6 text-right text-xs font-semibold text-white">{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick info */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="card flex items-center gap-4 p-5 transition-all duration-300 hover:border-emerald-500/30">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Upload className="h-5 w-5 text-emerald-400" />
          </span>
          <div>
            <p className="text-sm font-semibold text-white">Next auto-upload</p>
            <p className="text-xs text-slate-500">Simulated — uploads run when you press the button.</p>
          </div>
        </div>
        <div className="card flex items-center gap-4 p-5 transition-all duration-300 hover:border-emerald-500/30">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Eye className="h-5 w-5 text-emerald-400" />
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
