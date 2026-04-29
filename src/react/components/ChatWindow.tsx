/**
 * ChatWindow — Thin wrapper for standalone chat window.
 *
 * Delegates all rendering to ChatPane.
 * Kept for backward compatibility (chatWindow.js calls renderChatWindow).
 */

import React from 'react';
import { Provider } from 'jotai';
import { getStore } from '../store';
import { ChatPane } from './Sidebar/ChatPane';
import { DialogContainer } from './ui/DialogContainer';
import { ToastContainer } from './Toast/ToastContainer';

export interface ChatWindowProps {
  sessionId: string;
  soulId: string;
}

export const ChatWindow: React.FC<ChatWindowProps> = (props) => {
  const store = getStore();
  return (
    <Provider store={store}>
      <ChatPane sessionId={props.sessionId} soulId={props.soulId} isWindow />
      <DialogContainer />
      <ToastContainer />
    </Provider>
  );
};
