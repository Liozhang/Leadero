/**
 * ChatWindowContext — interface that ChatWindow implements.
 *
 * Sub-modules receive this via constructor and use it to read state
 * and request mutations without direct coupling to the concrete class.
 */

import type { ChatMessage, ChatSession } from "../../types/chat";

export type ChatWindowInternalState = "idle" | "thinking" | "error";

export interface ChatWindowContext {
  // ── Read-only state (sub-modules read these) ──────────────────

  readonly sessionId: string;
  readonly soulId: string;
  readonly internalState: ChatWindowInternalState;
  readonly chatMode: "chat" | "agent";
  readonly messages: ChatMessage[];
  readonly sessions: ChatSession[];
  readonly customInstructions: string;
  readonly iframeDoc: Document | null;
  readonly messagesContainer: HTMLElement | null;
  readonly inputElement: HTMLTextAreaElement | null;
  readonly sendButton: HTMLButtonElement | null;
  readonly statusElement: HTMLElement | null;
  readonly container: HTMLElement | null;
  readonly nativeWindow: Window | null;
  readonly userCancelled: boolean;

  // ── Mutation callbacks (sub-modules call these) ───────────────

  updateState(state: ChatWindowInternalState): void;
  addMessage(msg: ChatMessage): Promise<void>;
  addSystemMessage(content: string): Promise<void>;
  loadSession(id: string): Promise<void>;
  loadSessions(): Promise<void>;
  scrollToBottom(): void;
  updateStatusBar(): void;
  escapeHtml(text: string): string;
  updateTitle(title: string): void;
  switchSoul(soulId: string): Promise<void>;
}
