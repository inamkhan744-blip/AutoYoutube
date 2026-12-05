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
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { loadSettings } from '@/lib/storage';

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

function SidebarContent({ view, onNavigate }: Pick<SidebarProps, 'view' | 'onNavigate'>) {
  const lang = loadSettings().language || 'en';
  const items = navItems(lang);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 shadow-lg shadow-emerald-500/25">
          <Youtube className="h-5 w-5 text-emerald-950" />
        </span>
        <div>
          <p className="text-sm font-bold tracking-tight text-white">AutoTube</p>
          <p className="text-[11px] text-slate-500">Automation Studio</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {items.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                active
                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                  : 'text-slate-400 hover:text-white hover:bg-surface-2 border border-transparent'
              }`}
            >
              <item.icon className={`h-4.5 w-4.5 h-[18px] w-[18px] ${active ? 'text-emerald-400' : 'text-slate-500 group-hover:text-slate-300'} transition-colors`} />
              {item.label}
              {active && <ChevronRight className="ml-auto h-4 w-4 opacity-50" />}
            </button>
          );
        })}
      </nav>

      <div className="mx-3 mb-4 rounded-xl bg-surface-1 border border-surface-border p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">Monthly uploads</span>
          <span className="font-semibold text-white">18 / 30</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" />
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Resets Jan 1, 2027</p>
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
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-surface-border bg-surface-1/60 backdrop-blur lg:block">
        <SidebarContent view={view} onNavigate={handleNavigate} />
      </aside>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-40 lg:hidden transition-opacity duration-300 ${
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
        <aside
          className={`absolute inset-y-0 left-0 w-64 border-r border-surface-border bg-surface-1 shadow-2xl transition-transform duration-300 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="absolute right-3 top-5 rounded-lg p-1.5 text-slate-400 hover:bg-surface-3 hover:text-white transition-colors"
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
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-surface-border bg-surface/80 px-4 py-3 backdrop-blur lg:hidden">
      <button
        onClick={onOpen}
        aria-label="Open menu"
        className="rounded-lg p-2 text-slate-300 hover:bg-surface-3 hover:text-white transition-colors"
      >
        <Menu className="h-5 w-5" />
      </button>
      <span className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500">
          <Youtube className="h-4 w-4 text-emerald-950" />
        </span>
        <span className="text-sm font-bold text-white">AutoTube</span>
      </span>
    </header>
  );
}
