import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Download,
  Wand2,
  ArrowLeft,
} from 'lucide-react';
import {
  loadSchedule,
  addScheduledItem,
  updateScheduledItem,
  deleteScheduledItem,
  buildIcs,
  setCreatePrefill,
} from '@/lib/storage';
import type { ScheduledItem } from '@/lib/storage';

const NICHES = [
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

const pad2 = (n: number) => String(n).padStart(2, '0');

// Local calendar date. toISOString() is UTC, so it shows yesterday for anyone
// east of UTC in the early morning (e.g. Pakistan before 5am).
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function nowTime(): string {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function Schedule({ onNavigate }: { onNavigate?: (v: 'create') => void }) {
  const [items, setItems] = useState<ScheduledItem[]>(() => loadSchedule());
  const [title, setTitle] = useState('');
  const [niche, setNiche] = useState('Islamic History');
  const [length, setLength] = useState('5 mins');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState('09:00');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const refresh = () => setItems(loadSchedule());

  const sorted = useMemo(
    () =>
      [...items].sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)),
    [items],
  );

  const upcoming = sorted.filter((s) => !s.done && `${s.date}T${s.time}` >= `${todayIso()}T00:00`);
  const past = sorted.filter((s) => !upcoming.includes(s));

  const add = () => {
    if (!title.trim()) {
      setError('Add a working title for the planned video.');
      return;
    }
    if (!date) {
      setError('Pick a publish date.');
      return;
    }
    addScheduledItem({
      title: title.trim(),
      niche,
      length,
      aspectRatio,
      date,
      time: time || '09:00',
      notes: notes.trim(),
      done: false,
    });
    setTitle('');
    setNotes('');
    setError('');
    refresh();
  };

  const exportIcs = () => {
    if (items.length === 0) {
      setError('Add at least one planned video first.');
      return;
    }
    const blob = new Blob([buildIcs(items)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'autotube-schedule.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const createNow = (item: ScheduledItem) => {
    setCreatePrefill({
      title: item.title,
      niche: item.niche,
      length: item.length,
      aspectRatio: item.aspectRatio,
    });
    onNavigate?.('create');
  };

  const renderItem = (item: ScheduledItem) => {
    const overdue = !item.done && `${item.date}T${item.time}` < `${todayIso()}T${nowTime()}`;
    return (
      <li
        key={item.id}
        className={`flex flex-col gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center ${
          item.done
            ? 'border-surface-border bg-surface-2/40 opacity-60'
            : overdue
              ? 'border-amber-400/30 bg-amber-400/5'
              : 'border-surface-border bg-surface-2 hover:border-emerald-500/30'
        }`}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <p className={`truncate text-sm font-medium ${item.done ? 'text-slate-400 line-through' : 'text-white'}`}>
              {item.title}
            </p>
            {item.done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
            {overdue && (
              <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                overdue
              </span>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3 w-3" /> {item.date}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" /> {item.time}
            </span>
            <span>· {item.niche}</span>
            <span>· {item.length}</span>
            <span>· {item.aspectRatio}</span>
          </p>
          {item.notes && <p className="text-xs text-slate-500">{item.notes}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => createNow(item)}
            className="btn-ghost !py-1.5 !px-3 text-xs hover:!text-emerald-300"
            title="Open Create Video with these details"
          >
            <Wand2 className="h-3.5 w-3.5" /> Create now
          </button>
          <button
            type="button"
            onClick={() => {
              updateScheduledItem(item.id, { done: !item.done });
              refresh();
            }}
            className="btn-ghost !py-1.5 !px-3 text-xs"
          >
            {item.done ? 'Reopen' : 'Mark done'}
          </button>
          <button
            type="button"
            onClick={() => {
              deleteScheduledItem(item.id);
              refresh();
            }}
            className="rounded p-1.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-400"
            aria-label="Delete planned video"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="animate-fadeIn space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Calendar</p>
          <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight text-white">Schedule</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Plan your uploads across all channels, then create them with one click.
          </p>
        </div>
        <button type="button" onClick={exportIcs} className="btn-ghost !py-2 !px-3 text-xs">
          <Download className="h-3.5 w-3.5" /> Export calendar (.ics)
        </button>
      </div>

      {/* Add planned video */}
      <section className="card p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10">
            <Plus className="h-[18px] w-[18px] text-emerald-400" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Plan a video</h2>
            <p className="text-xs text-slate-500">Queue an idea with a publish date and time.</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="plan-title" className="mb-1.5 block text-sm font-medium text-slate-300">
              Working title
            </label>
            <input
              id="plan-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. The Man Who Never Gave Up"
              className="input-dark"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="plan-niche" className="mb-1.5 block text-sm font-medium text-slate-300">
                Niche
              </label>
              <select id="plan-niche" value={niche} onChange={(e) => setNiche(e.target.value)} className="input-dark appearance-none">
                {NICHES.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="plan-length" className="mb-1.5 block text-sm font-medium text-slate-300">
                Length
              </label>
              <select id="plan-length" value={length} onChange={(e) => setLength(e.target.value)} className="input-dark appearance-none">
                <option>5 mins</option>
                <option>10 mins</option>
              </select>
            </div>
            <div>
              <label htmlFor="plan-date" className="mb-1.5 block text-sm font-medium text-slate-300">
                Publish date
              </label>
              <input id="plan-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-dark" />
            </div>
            <div>
              <label htmlFor="plan-time" className="mb-1.5 block text-sm font-medium text-slate-300">
                Time
              </label>
              <input id="plan-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input-dark" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="plan-aspect" className="mb-1.5 block text-sm font-medium text-slate-300">
                Format
              </label>
              <select
                id="plan-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')}
                className="input-dark appearance-none"
              >
                <option value="16:9">16:9 Landscape (YouTube)</option>
                <option value="9:16">9:16 Vertical (Shorts/Reels)</option>
              </select>
            </div>
            <div>
              <label htmlFor="plan-notes" className="mb-1.5 block text-sm font-medium text-slate-300">
                Notes (optional)
              </label>
              <input
                id="plan-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Angle, sources, thumbnail idea..."
                className="input-dark"
              />
            </div>
          </div>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <button type="button" onClick={add} className="btn-primary !py-2.5">
            <Plus className="h-4 w-4" /> Add to calendar
          </button>
        </div>
      </section>

      {/* Upcoming */}
      <section className="card p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Upcoming ({upcoming.length})</h2>
          <span className="text-xs text-slate-500">Next planned uploads first</span>
        </div>
        {upcoming.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border-2 border-dashed border-surface-border p-8 text-center">
            <CalendarDays className="h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm text-slate-500">Nothing planned yet.</p>
            <p className="mt-1 text-xs text-slate-600">Add a video above to build your content calendar.</p>
          </div>
        ) : (
          <ul className="space-y-3">{upcoming.map(renderItem)}</ul>
        )}
      </section>

      {/* Past / done */}
      {past.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-sm font-semibold text-white">Past &amp; done ({past.length})</h2>
          <ul className="space-y-3">{past.map(renderItem)}</ul>
        </section>
      )}

      {onNavigate && (
        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Create Video
        </button>
      )}
    </div>
  );
}
