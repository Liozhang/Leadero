/** Extracted from ChatInput.tsx */
import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  isExecutingAtom,
  activeSessionIdAtom,
} from '../../atoms/chat';
import { undoStateAtom } from '../../atoms/agent';
import { SendIcon, StopIcon, FileUpIcon, UndoIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { Spinner } from '../ui/Spinner';
import { getString } from '../../utils/locale';
import { sendToBackend } from '../../utils/bridge';

interface ChatInputToolbarProps {
  /** Non-executing mode: whether send is allowed */
  canSend: boolean;
  /** Executing mode: whether to show the steering-send button (text.trim() truthy + onSteer present) */
  showSteerSend: boolean;
  onCancel: () => void;
  onSend: () => void;
  onOpenItemPicker: () => void;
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
}: ChatInputToolbarProps) {
  const isExecuting = useAtomValue(isExecutingAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const undoState = useAtomValue(undoStateAtom);
  const [undoing, setUndoing] = React.useState(false);

  return (
    <div className="chat-input-float">
      {!isExecuting && sessionId && (
        <button
          className={`attachment-btn${undoing || undoState.depth === 0 ? ' disabled' : ''}`}
          type="button"
          disabled={undoing || undoState.depth === 0}
          onClick={() => {
            if (undoing || undoState.depth === 0) return;
            setUndoing(true);
            sendToBackend('executeUndo', { sessionId });
            setTimeout(() => setUndoing(false), 2000);
          }}
          title={undoState.description
            ? `${getString('chat-action-undo')}: ${undoState.description}`
            : getString('chat-action-undo')}
          aria-label={getString('chat-action-undo')}
        >
          {undoing ? <Spinner size={ICON.lg} /> : <UndoIcon size={ICON.lg} />}
          {undoState.depth > 0 && (
            <span className="undo-badge">{undoState.depth}</span>
          )}
        </button>
      )}
      <button
        className="attachment-btn"
        type="button"
        onClick={onOpenItemPicker}
        title={getString('chat-input-attach-file')}
        aria-label={getString('chat-input-attach-file')}
      >
        <FileUpIcon size={ICON.lg} />
      </button>
      {isExecuting ? (
        <>
          {showSteerSend && (
            <button
              className="send-btn steer ready"
              type="button"
              onClick={onSend}
              title={getString('chat-action-send-steering')}
              aria-label={getString('chat-action-send-steering')}
            >
              <SendIcon size={ICON.lg} />
            </button>
          )}
          <button
            className="send-btn stop"
            type="button"
            onClick={onCancel}
            title={getString('chat-action-stop')}
            aria-label={getString('chat-action-stop')}
          >
            <StopIcon size={ICON.lg} />
          </button>
        </>
      ) : (
        <button
          className={`send-btn${!canSend ? ' disabled' : ''}${canSend ? ' ready' : ''}`}
          type="button"
          disabled={!canSend}
          onClick={onSend}
          title={getString('chat-input-send')}
          aria-label={getString('chat-input-send')}
        >
          <SendIcon size={ICON.lg} />
        </button>
      )}
    </div>
  );
}
