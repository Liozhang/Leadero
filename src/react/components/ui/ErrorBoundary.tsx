/**
 * ErrorBoundary — Catches React rendering errors to prevent blank pages.
 *
 * Displays a user-friendly error message with a retry button.
 * Used to wrap dashboard components that may receive unexpected data.
 *
 * @module react/components/ui/ErrorBoundary
 */

import React from 'react';
import { getString } from '../../utils/locale';

interface Props {
  children: React.ReactNode;
  fallbackMessage?: string;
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

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      const message = this.props.fallbackMessage || getString('error-boundary-message');
      const detail = this.state.error?.message
        ? String(this.state.error.message)
        : '';
      return (
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 40,
          textAlign: 'center',
          color: 'var(--fill-secondary)',
          fontFamily: 'sans-serif',
        }}>
          <div style={{ fontSize: 16, fontWeight: 500, color: 'var(--color-error, #dc2626)', marginBottom: 8 }}>
            {message}
          </div>
          {detail && (
            <div style={{ fontSize: 12, color: 'var(--fill-tertiary)', marginBottom: 16, maxWidth: 400, wordBreak: 'break-word' }}>
              {detail}
            </div>
          )}
          <button
            onClick={this.handleRetry}
            style={{
              padding: '8px 24px',
              borderRadius: 6,
              border: '1px solid var(--border-primary)',
              background: 'var(--fill-primary)',
              color: 'var(--fill-primary)',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            {getString('error-boundary-retry')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
