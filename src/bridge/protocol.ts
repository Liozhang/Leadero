/**
 * Bridge protocol types — Structured event types for Leadero bridge communication.
 * Defines the protocol envelope and all event types exchanged between
 * the main Zotero bundle and the React UI.
 */

/** Envelope for all bridge messages */
export interface BridgeMessage<T = any> {
  id: string;
  type: string;
  payload: T;
  timestamp: number;
  correlationId?: string;
}

/** Stream events from backend → React during agent execution */
export type StreamEvent =
  | { type: 'thinking_delta'; token: string }
  | { type: 'content_delta'; token: string }
  | { type: 'tool_start'; toolName: string; toolCallId: string }
  | { type: 'tool_progress'; toolCallId: string; progress: number }
  | { type: 'tool_complete'; toolCallId: string; result: any; success: boolean }
  | { type: 'iteration'; iteration: number; info: any }
  | { type: 'complete'; usage: any }
  | { type: 'error'; message: string };

/** Progress event types (backward compatible with existing CustomEvent) */
export type ProgressEventType =
  | 'execution_start'
  | 'iteration'
  | 'execution_end'
  | 'error'
  | 'user_message_added'
  | 'session_changed'
  | 'clear_messages'
  | 'toggle_sidebar'
  // Stream events
  | 'stream';
