import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Keeps one broken view from blanking the whole app: shows the error and a
 * reload button instead of an empty screen.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="card max-w-lg p-6 text-center">
          <h2 className="text-lg font-bold text-white">Something went wrong</h2>
          <p className="mt-2 text-sm text-slate-400">
            This page hit an unexpected error. Your saved videos and settings are still in this browser.
          </p>
          <p className="mt-3 break-words rounded-lg bg-surface-2 p-3 text-left font-mono text-[11px] text-rose-300">
            {error.message || 'Unknown error'}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="btn-ghost !py-2 !px-3 text-xs"
            >
              Try again
            </button>
            <button type="button" onClick={() => window.location.reload()} className="btn-primary !py-2 !px-3 text-xs">
              Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
