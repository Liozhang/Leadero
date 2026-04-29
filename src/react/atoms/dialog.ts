/**
 * Dialog state atom.
 */

import { atom } from 'jotai';
import React from 'react';

export interface DialogState {
  visible: boolean;
  component: React.FC | null;
}

export const dialogStateAtom = atom<DialogState>({
  visible: false,
  component: null,
});
