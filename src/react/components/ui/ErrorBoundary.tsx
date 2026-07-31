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
import Button from './Button';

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

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log to Zotero debug so caught crashes are not silently lost — without
    // this, a rendering crash is shown to the user but never recorded, making
    // reproduction impossible. componentStack identifies which subtree failed.
    try {
      Zotero.debug(`[Leadero] ErrorBoundary caught: ${error.message}`);
      if (info?.componentStack) {
        Zotero.debug(`[Leadero] ErrorBoundary componentStack: ${info.componentStack}`);
      }
    } catch {
      // Zotero may be unavailable in test contexts — swallow.
    }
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
        <div className="error-boundary">
          <div className="error-boundary-message">
            {message}
          </div>
          {detail && (
            <div className="error-boundary-detail">
              {detail}
            </div>
          )}
          <Button
            variant="outline"
            size="md"
            className="error-boundary-retry"
            onClick={this.handleRetry}
          >
            {getString('btn-retry')}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
