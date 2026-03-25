/**
 * Channel (communication) type definitions.
 */

export type ChannelType =
  | "chat"
  | "telegram"
  | "wecom"
  | "discord"
  | "slack"
  | "matrix"
  | "dingtalk"
  | "line"
  | "qq"
  | "wechat"
  | "whatsapp"
  | "signal";

export interface ChannelMessage {
  id: string;
  channelId: string;
  userId: string;
  userName: string;
  content: string;
  timestamp: number;
  replyTo?: string;
}

export interface IChannel {
  readonly id: ChannelType;
  readonly name: string;

  initialize(): Promise<void>;
  sendMessage(message: string, chatId: string): Promise<void>;
  onMessage(callback: (message: ChannelMessage) => Promise<void>): void;
  destroy(): Promise<void>;
  isEnabled(): boolean;
}
