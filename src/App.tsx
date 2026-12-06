import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Sidebar, MobileHeader } from '@/components/Sidebar';
import type { ViewId } from '@/components/Sidebar';
import { Dashboard } from '@/views/Dashboard';
import { CreateVideo } from '@/views/CreateVideo';
import { Schedule } from '@/views/Schedule';
import { MyVideos } from '@/views/MyVideos';
import { Settings } from '@/views/Settings';

const VIEW_IDS: ViewId[] = ['dashboard', 'create', 'schedule', 'videos', 'settings'];
const DEFAULT_VIEW: ViewId = 'dashboard';

/** Read the page from the URL (#/videos), so a refresh reopens that page. */
function viewFromLocation(): ViewId {
  const id = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return VIEW_IDS.includes(id as ViewId) ? (id as ViewId) : DEFAULT_VIEW;
}

function App() {
  const [view, setViewState] = useState<ViewId>(viewFromLocation);
  const [mobileOpen, setMobileOpen] = useState(false);

  const setView = useCallback((next: ViewId) => {
    setViewState(next);
    const target = `#/${next}`;
    if (window.location.hash !== target) {
      try {
        window.history.pushState(null, '', target);
      } catch {
        window.location.hash = `/${next}`;
      }
    }
  }, []);

  // Support the browser back/forward buttons and a hand-edited URL.
  useEffect(() => {
    const sync = () => setViewState(viewFromLocation());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    // Normalise the first load so the address bar always shows the page.
    if (window.location.hash !== `#/${viewFromLocation()}`) {
      try {
        window.history.replaceState(null, '', `#/${viewFromLocation()}`);
      } catch {
        // Ignore environments that block history changes.
      }
    }
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  return (
    <div className="min-h-screen bg-surface">
      <Sidebar
        view={view}
        onNavigate={setView}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="lg:pl-60">
        <MobileHeader onOpen={() => setMobileOpen(true)} />
        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-10 lg:py-10">
          {/* Keyed by view so an error in one page resets on navigation. */}
          <ErrorBoundary key={view}>
            {view === 'dashboard' && <Dashboard />}
            {view === 'create' && <CreateVideo />}
            {view === 'schedule' && <Schedule onNavigate={setView} />}
            {view === 'videos' && <MyVideos />}
            {view === 'settings' && <Settings />}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

export default App;
