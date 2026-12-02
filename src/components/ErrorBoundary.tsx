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
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ backgroundColor: 'var(--ap-bg)', color: 'var(--ap-text)' }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
            }}
          >
            <h1 className="font-display text-lg font-bold">Something went wrong</h1>
            <p className="text-sm break-words" style={{ color: 'var(--ap-text-muted)' }}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              Reload ApplyPilot
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
