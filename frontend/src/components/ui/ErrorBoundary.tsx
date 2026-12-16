import React from 'react';

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // In production this would go to Sentry / error tracking
    console.error('ShepherdDNS error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="flex items-center justify-center min-h-64 p-8">
          <div className="text-center max-w-sm">
            <div className="text-4xl mb-3">🐑</div>
            <h2 className="text-base font-bold text-content-primary mb-2">
              Something went wrong
            </h2>
            <p className="text-sm text-content-muted mb-4">
              This part of the dashboard ran into a problem. Your family's protection is still active.
            </p>
            {this.state.error && (
              <details className="text-left mb-4">
                <summary className="text-xs text-content-muted cursor-pointer hover:text-content-secondary">
                  Error details
                </summary>
                <pre className="text-xs text-status-blocked bg-red-50 p-3 rounded mt-2 overflow-auto">
                  {this.state.error.message}
                </pre>
              </details>
            )}
            <button
              className="btn-primary text-sm"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Convenience wrapper for page-level boundaries
export function PageErrorBoundary({ children }: { children: React.ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}
