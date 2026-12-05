import { useState } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Sidebar, MobileHeader } from '@/components/Sidebar';
import type { ViewId } from '@/components/Sidebar';
import { Dashboard } from '@/views/Dashboard';
import { CreateVideo } from '@/views/CreateVideo';
import { Schedule } from '@/views/Schedule';
import { MyVideos } from '@/views/MyVideos';
import { Settings } from '@/views/Settings';

function App() {
  const [view, setView] = useState<ViewId>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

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
