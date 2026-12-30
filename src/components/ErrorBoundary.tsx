import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Cloud operation failed (${parsed.operationType || 'sync'}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error): void {
    console.error('Progress Tracker ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0E11] text-[#E6EDF3] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#13181F] border border-[#262D38] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#F59E0B]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="font-display text-lg font-semibold text-[#E6EDF3]">
                Something went wrong
              </h2>
            </div>
            <p className="text-sm text-[#8B949E] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-semibold transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Progress Tracker
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
