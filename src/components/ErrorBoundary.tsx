import React from 'react';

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
    return {
      hasError: true,
      message: error?.message || 'Unexpected display error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Beats UI error boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-[#09090b] text-white p-6">
          <div className="max-w-md w-full rounded-2xl border border-white/15 bg-white/5 p-6 text-center space-y-3">
            <h1 className="text-lg font-bold">Beats recovered from an error</h1>
            <p className="text-xs text-white/70 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-full text-xs font-semibold bg-[#ff7a1a] text-white hover:brightness-110 transition"
            >
              Reload Player
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
