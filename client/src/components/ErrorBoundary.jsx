import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[CF Daily ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0b1120] p-4 text-slate-100">
          <div className="max-w-md rounded-2xl border border-rose-500/40 bg-[#111a2e] p-6 text-center shadow-2xl">
            <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
            <h1 className="mt-3 text-base font-bold text-white">Something went wrong</h1>
            <p className="mt-1.5 text-xs text-slate-400">
              {this.state.error?.message || 'An unexpected UI error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
