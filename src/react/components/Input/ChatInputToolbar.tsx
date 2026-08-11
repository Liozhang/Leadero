/** Extracted from ChatInput.tsx */
import React, { useState, useEffect, useRef } from "react";
import { useAtomValue } from "jotai";
import { isExecutingAtom, activeSessionIdAtom } from "../../atoms/chat";
import { undoStateAtom } from "../../atoms/agent";
import {
  SendIcon,
  StopIcon,
  FileUpIcon,
  UndoIcon,
  PlusIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { Spinner } from "@/components/ui/Spinner";
import Button from "@/components/ui/button";
import { getString } from "../../utils/locale";
import { sendToBackend } from "../../utils/bridge";

/** Undo timeout fallback (ms) — if depth doesn't drop within this window,
 * assume the undo failed and surface a toast. */
const UNDO_TIMEOUT_MS = 30000;

/** i18n key for the pick-data-file button — registered in Task 14.
 *  Until then, getString() returns the raw key; detect that and fall back
 *  to an English literal so users don't see a bare key in the tooltip. */
const PICK_DATA_FILE_KEY = "chat-input-pick-data-file";
const PICK_DATA_FILE_FALLBACK = "Pick data file";

interface ChatInputToolbarProps {
  /** Non-executing mode: whether send is allowed */
  canSend: boolean;
  /** Executing mode: whether to show the steering-send button (text.trim() truthy + onSteer present) */
  showSteerSend: boolean;
  onCancel: () => void;
  onSend: () => void;
  onOpenItemPicker: () => void;
  /** Open native file picker to attach data files (CSV/JSON/TXT) via absolute path */
  onOpenFilePathPicker: () => void;
}

/**
 * Floating action toolbar rendered inside the textarea area (.chat-input-float):
 * - Undo button (with depth badge) — visible when session active and not executing
 * - Attach (ItemPicker trigger) button
 * - Send / Stop / Steering-send buttons depending on execution state
 */
export function ChatInputToolbar({
  canSend,
  showSteerSend,
  onCancel,
  onSend,
  onOpenItemPicker,
  onOpenFilePathPicker,
}: ChatInputToolbarProps) {
  const isExecuting = useAtomValue(isExecutingAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const undoState = useAtomValue(undoStateAtom);
  const [undoing, setUndoing] = useState(false);

  // Resolve pick-data-file label: getString returns the raw key when the
  // translation is missing (Task 14 adds it); fall back to a literal then.
  const pickDataFileLabel = (() => {
    const v = getString(PICK_DATA_FILE_KEY);
    return v === PICK_DATA_FILE_KEY ? PICK_DATA_FILE_FALLBACK : v;
  })();

  // Capture depth at the moment undo was triggered; reset spinner when depth
  // drops below that baseline (undo applied) or after a 30s timeout.
  const undoBaselineDepthRef = useRef<number>(0);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!undoing) return;
    // Undo completed: depth decreased from the baseline value
    if (undoState.depth < undoBaselineDepthRef.current) {
      setUndoing(false);
    }
  }, [undoing, undoState.depth]);

  // Timeout fallback — clear spinner only. Toast for undo failure is
  // already emitted by useProgressEvents on the `undo_failed` event;
  // duplicating it here caused double toasts when the event arrived
  // but depth didn't change within the 30s window.
  useEffect(() => {
    if (!undoing) return;
    undoTimeoutRef.current = setTimeout(() => {
      setUndoing(false);
      undoBaselineDepthRef.current = 0;
    }, UNDO_TIMEOUT_MS);
    return () => {
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
        undoTimeoutRef.current = null;
      }
    };
  }, [undoing]);

  return (
    <div className="chat-input-float">
      {!isExecuting && sessionId && (
        <Button
          variant="ghost"
          size="icon"
          className={`attachment-btn${undoing || undoState.depth === 0 ? " disabled" : ""}`}
          disabled={undoing || undoState.depth === 0}
          onClick={() => {
            if (undoing || undoState.depth === 0) return;
            // Snapshot depth so the effect above can detect when the backend
            // has applied the undo (depth will drop after the next progress event).
            undoBaselineDepthRef.current = undoState.depth;
            setUndoing(true);
            // Fire-and-forget; spinner clears via depth effect or 30s timeout.
            sendToBackend("executeUndo", { sessionId });
          }}
          tooltip={
            undoState.description
              ? `${getString("chat-action-undo")}: ${undoState.description}`
              : getString("chat-action-undo")
          }
          aria-label={getString("chat-action-undo")}
        >
          {undoing ? <Spinner size={ICON.lg} /> : <UndoIcon size={ICON.lg} />}
          {undoState.depth > 0 && (
            <span className="undo-badge">{undoState.depth}</span>
          )}
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="attachment-btn"
        onClick={onOpenItemPicker}
        tooltip={getString("chat-input-attach-file")}
        aria-label={getString("chat-input-attach-file")}
      >
        <FileUpIcon size={ICON.lg} />
      </Button>
      {/* Pick data file via native file picker — attaches absolute path.
           i18n key chat-input-pick-data-file is added in Task 14; until then
           getString() would return the raw key, so we fallback to a literal. */}
      <Button
        variant="ghost"
        size="icon"
        className="attachment-btn"
        onClick={onOpenFilePathPicker}
        tooltip={pickDataFileLabel}
        aria-label={pickDataFileLabel}
      >
        <PlusIcon size={ICON.lg} />
      </Button>
      {isExecuting ? (
        <>
          {showSteerSend && (
            <Button
              variant="ghost"
              size="icon"
              className="send-btn steer ready"
              onClick={onSend}
              tooltip={getString("chat-action-send-steering")}
              aria-label={getString("chat-action-send-steering")}
            >
              <SendIcon size={ICON.lg} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="send-btn stop"
            onClick={onCancel}
            tooltip={getString("action-stop")}
            aria-label={getString("action-stop")}
          >
            <StopIcon size={ICON.lg} />
          </Button>
        </>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className={`send-btn${!canSend ? " disabled" : ""}${canSend ? " ready" : ""}`}
          disabled={!canSend}
          onClick={onSend}
          tooltip={getString("chat-input-send")}
          aria-label={getString("chat-input-send")}
        >
          <SendIcon size={ICON.lg} />
        </Button>
      )}
    </div>
  );
}
