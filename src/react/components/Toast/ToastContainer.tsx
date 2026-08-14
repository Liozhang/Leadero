/**
 * ToastContainer — Fixed top-right toast notification stack.
 */

import { useAtomValue, useSetAtom } from "jotai";
import { toastsAtom, removeToastAtom } from "../../atoms/chat";
import { ToastItem } from "./ToastItem";

export function ToastContainer() {
  const toasts = useAtomValue(toastsAtom);
  const removeToast = useSetAtom(removeToastAtom);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-container">
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          id={toast.id}
          message={toast.message}
          severity={toast.severity}
          duration={toast.duration}
          action={toast.action}
          refreshedAt={toast.refreshedAt}
          onDismiss={removeToast}
        />
      ))}
    </div>
  );
}
