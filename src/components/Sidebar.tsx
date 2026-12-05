import {
  LayoutDashboard,
  Video,
  FolderOpen,
  Settings,
  Youtube,
  Menu,
  X,
  ChevronRight,
  CalendarDays,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadSettings, loadVideos } from '@/lib/storage';

export type ViewId = 'dashboard' | 'create' | 'schedule' | 'videos' | 'settings';

const labels: Record<'en' | 'ur', Record<ViewId, string>> = {
  en: { dashboard: 'Dashboard', create: 'Create Video', schedule: 'Schedule', videos: 'My Videos', settings: 'Settings' },
  ur: {
    dashboard: 'ڈیش بورڈ',
    create: 'ویڈیو بنائیں',
    schedule: 'شیڈول',
    videos: 'میری ویڈیوز',
    settings: 'ترتیبات',
  },
};

function navItems(lang: 'en' | 'ur'): { id: ViewId; label: string; icon: LucideIcon }[] {
  return [
    { id: 'dashboard', label: labels[lang].dashboard, icon: LayoutDashboard },
    { id: 'create', label: labels[lang].create, icon: Video },
    { id: 'schedule', label: labels[lang].schedule, icon: CalendarDays },
    { id: 'videos', label: labels[lang].videos, icon: FolderOpen },
    { id: 'settings', label: labels[lang].settings, icon: Settings },
  ];
}

interface SidebarProps {
  view: ViewId;
  onNavigate: (v: ViewId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function Brand() {
  return (
    <div className="flex items-center gap-3 px-5 py-6">
      <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-300 via-emerald-400 to-teal-600 shadow-[0_10px_24px_-10px_rgba(16,185,129,0.9)] ring-1 ring-white/20">
        <Youtube className="h-5 w-5 text-emerald-950" strokeWidth={2.4} />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 font-display text-[15px] font-extrabold tracking-tight text-white">
          AutoTube
          <span className="rounded-md border border-emerald-400/25 bg-emerald-400/10 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider text-emerald-300">
            Pro
          </span>
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">Automation Studio</p>
      </div>
    </div>
  );
}

function SidebarContent({ view, onNavigate }: Pick<SidebarProps, 'view' | 'onNavigate'>) {
  const [lang, setLang] = useState<'en' | 'ur'>(() => loadSettings().language || 'en');

  // Settings saves on another page; follow a language change without a reload.
  useEffect(() => {
    const sync = () => setLang(loadSettings().language || 'en');
    window.addEventListener('autotube:settings', sync);
    return () => window.removeEventListener('autotube:settings', sync);
  }, []);

  const items = navItems(lang);
  // Real count: videos created in the current calendar month in this browser.
  const month = new Date().toISOString().slice(0, 7);
  const used = loadVideos().filter((v) => v.createdAt.slice(0, 7) === month).length;

  return (
    <div className="flex h-full flex-col">
      <Brand />

      <div className="px-5 pb-2">
        <p className="eyebrow">{lang === 'ur' ? 'ورک اسپیس' : 'Workspace'}</p>
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {items.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                active
                  ? 'nav-active-bar border border-emerald-400/20 bg-gradient-to-r from-emerald-400/12 to-transparent text-white'
                  : 'border border-transparent text-slate-400 hover:bg-surface-2/70 hover:text-white'
              }`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                  active
                    ? 'bg-emerald-400/15 text-emerald-300'
                    : 'bg-surface-2 text-slate-500 group-hover:text-slate-300'
                }`}
              >
                <item.icon className="h-4 w-4" />
              </span>
              <span className="truncate">{item.label}</span>
              {active && <ChevronRight className="ml-auto h-4 w-4 text-emerald-400/70" />}
            </button>
          );
        })}
      </nav>

      <div className="mx-3 mb-4">
        <div className="relative overflow-hidden rounded-2xl border border-surface-border bg-surface-1/80 p-4">
          <div className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-emerald-500/15 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3 w-3 text-emerald-400" />
              {lang === 'ur' ? 'ماہانہ اپ لوڈز' : 'Monthly uploads'}
            </span>
            <span className="text-xs font-semibold text-white">
              {used}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 shadow-[0_0_12px_rgba(16,185,129,0.6)]"
              style={{ width: `${used === 0 ? 0 : Math.min(100, used * 20)}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {lang === 'ur' ? 'اس مہینے بنائی گئی ویڈیوز' : 'Created this month'}
          </p>
        </div>
        <p className="mt-4 text-center text-[10px] tracking-wide text-slate-600">
          AutoTube v1.0 · Built for creators
        </p>
      </div>
    </div>
  );
}

export function Sidebar({ view, onNavigate, mobileOpen, onCloseMobile }: SidebarProps) {
  const handleNavigate = (v: ViewId) => {
    onNavigate(v);
    onCloseMobile();
  };

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-surface-border/70 bg-surface-1/50 backdrop-blur-xl lg:block">
        <SidebarContent view={view} onNavigate={handleNavigate} />
      </aside>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-40 transition-opacity duration-300 lg:hidden ${
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} />
        <aside
          className={`absolute inset-y-0 left-0 w-64 border-r border-surface-border bg-surface-1 shadow-2xl transition-transform duration-300 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="absolute right-3 top-5 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-surface-3 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <SidebarContent view={view} onNavigate={handleNavigate} />
        </aside>
      </div>
    </>
  );
}

export function MobileHeader({ onOpen }: { onOpen: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-surface-border/70 bg-surface/75 px-4 py-3 backdrop-blur-xl lg:hidden">
      <button
        onClick={onOpen}
        aria-label="Open menu"
        className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-surface-3 hover:text-white"
      >
        <Menu className="h-5 w-5" />
      </button>
      <span className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-300 to-teal-600 shadow-[0_6px_16px_-8px_rgba(16,185,129,0.9)]">
          <Youtube className="h-4 w-4 text-emerald-950" strokeWidth={2.4} />
        </span>
        <span className="font-display text-sm font-extrabold tracking-tight text-white">AutoTube</span>
      </span>
    </header>
  );
}
