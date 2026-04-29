/**
 * DialogContainer — Modal dialog overlay.
 * Matches beaver-zotero's DialogContainer pattern:
 * - Full-screen backdrop + centered content
 * - ESC key dismissal
 * - Manages dialog visibility via atom
 */

import React, { useEffect, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { dialogStateAtom } from '../../atoms/dialog';

export const DialogContainer: React.FC = () => {
  const dialog = useAtomValue(dialogStateAtom);
  const setDialog = useSetAtom(dialogStateAtom);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && dialog.visible) {
      setDialog({ visible: false, component: null });
    }
  }, [dialog.visible, setDialog]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (!dialog.visible || !dialog.component) return null;

  const DialogComponent = dialog.component;

  return (
    <div className="dialog-overlay">
      <div className="dialog-backdrop" onClick={() => setDialog({ visible: false, component: null })} />
      <div className="dialog-content">
        <DialogComponent />
      </div>
    </div>
  );
};
