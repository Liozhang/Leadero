/**
 * ErrorBoundary — Catches React rendering errors to prevent blank pages.
 *
 * Displays a user-friendly error message with a retry button.
 * Used to wrap dashboard components that may receive unexpected data.
 *
 * @module react/components/ui/ErrorBoundary
 */

import React from "react";
import { getString } from "../../utils/locale";
import Button from "./button";
import { safeDebug } from "../../../utils/logger";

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
      safeDebug(`[Leadero] ErrorBoundary caught: ${error.message}`);
      if (info?.componentStack) {
        safeDebug(
          `[Leadero] ErrorBoundary componentStack: ${info.componentStack}`,
        );
      }
    } catch (e) {
      safeDebug("[Leadero] " + e);
      // Zotero may be unavailable in test contexts — swallow.
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      const message =
        this.props.fallbackMessage || getString("error-boundary-message");
      const detail = this.state.error?.message
        ? String(this.state.error.message)
        : "";
      return (
        <div className="error-boundary flex-1 flex flex-col items-center justify-center p-[var(--space-8)] text-center text-[var(--text-secondary)] font-[var(--font-sans)]">
          <div className="error-boundary-message text-[length:var(--text-lg)] font-[var(--font-weight-medium)] text-[var(--color-error)] mb-[var(--space-2)]">
            {message}
          </div>
          {detail && (
            <div className="error-boundary-detail text-[length:var(--text-xs)] text-[var(--text-tertiary)] mb-[var(--space-4)] max-w-[400px] break-words">
              {detail}
            </div>
          )}
          <Button
            variant="outline"
            size="default"
            className="error-boundary-retry rounded-[var(--radius-btn)] border border-solid border-[var(--action-primary)] bg-[var(--action-primary)] text-[var(--text-on-accent)] cursor-pointer text-[length:var(--text-base)]"
            onClick={this.handleRetry}
          >
            {getString("btn-retry")}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
