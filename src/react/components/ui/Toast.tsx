/**
 * Toast — Auto-dismissing notification toast (atom + provider).
 *
 * Usage:
 *   // 1. Mount provider at tree top (index.tsx, alongside ConfirmProvider)
 *   <ToastProvider><App /></ToastProvider>
 *
 *   // 2. Call from any component
 *   const toast = useToast();
 *   toast.success('已复制');           // shortcut: success tone, 3s auto-dismiss
 *   toast.error('操作失败');           // shortcut: error tone, 5s (longer for errors)
 *   toast.show({ tone: 'info', message: '...', duration: 4000 });
 *
 * Tones match Badge: success=green, error=red, info=blue, warning=yellow.
 * Toasts stack top-right, slide in from right, auto-dismiss after duration.
 *
 * @module react/components/ui/Toast
 */

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastOptions {
  tone?: ToastTone;
  message: string;
  /** Auto-dismiss ms. Default: success/info/warning=3000, error=5000. 0=no auto-dismiss. */
  duration?: number;
  /** Optional action button (e.g. Retry). When provided, renders a clickable
   *  button after the message. Toast auto-dismisses as usual unless duration=0. */
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface ToastEntry extends Required<Pick<ToastOptions, 'tone' | 'message' | 'duration'>> {
  id: number;
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  show: (opts: ToastOptions) => void;
  success: (message: string, duration?: number) => void;
  error: (message: string, duration?: number, action?: ToastOptions['action']) => void;
  info: (message: string, duration?: number) => void;
  warning: (message: string, duration?: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Get the toast API. Must be used within <ToastProvider>. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used within <ToastProvider>');
  return api;
}

const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 3000,
  info: 3000,
  warning: 3000,
  error: 5000,
};

const TONE_CLASS: Record<ToastTone, string> = {
  success: 'leadero-toast--success',
  error: 'leadero-toast--error',
  info: 'leadero-toast--info',
  warning: 'leadero-toast--warning',
};

/** Provider: mounts the toast container and exposes the toast API via context. */
export function ToastProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const idRef = useRef(0);
  // Track pending dismiss timers so we can clear them on unmount or manual dismiss.
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const show = useCallback((opts: ToastOptions) => {
    const tone = opts.tone ?? 'info';
    const id = ++idRef.current;
    const duration = opts.duration ?? DEFAULT_DURATION[tone];
    setToasts(prev => [...prev, { id, tone, message: opts.message, duration, action: opts.action }]);
    if (duration > 0) {
      const timer = setTimeout(() => dismiss(id), duration);
      timersRef.current.set(id, timer);
    }
  }, [dismiss]);

  // Cleanup all pending timers on unmount (prevents setState after unmount).
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(t => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const api: ToastApi = React.useMemo(() => ({
    show,
    success: (message, duration) => show({ tone: 'success', message, duration }),
    error: (message, duration, action) => show({ tone: 'error', message, duration, action }),
    info: (message, duration) => show({ tone: 'info', message, duration }),
    warning: (message, duration) => show({ tone: 'warning', message, duration }),
  }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="leadero-toast-container" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map(t => (
          <ToastItem key={t.id} entry={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Single toast item with slide-in animation + dismiss button + optional action. */
function ToastItem({ entry, onDismiss }: { entry: ToastEntry; onDismiss: () => void }): React.ReactElement {
  return (
    <div className={`leadero-toast ${TONE_CLASS[entry.tone]}`} role="alert">
      <span className="leadero-toast-message">{entry.message}</span>
      {entry.action && (
        <button
          type="button"
          className="leadero-toast-action"
          onClick={() => { entry.action!.onClick(); onDismiss(); }}
        >
          {entry.action.label}
        </button>
      )}
      <button
        type="button"
        className="leadero-toast-close"
        onClick={onDismiss}
        aria-label="Dismiss"
      >✕</button>
    </div>
  );
}

export default ToastProvider;
