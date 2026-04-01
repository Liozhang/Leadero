import type { IChannel, ChannelMessage, ChannelType } from "../../../types/channel";

import { getPref } from "../../../utils/prefs";

/**
 * Built-in Zotero chat panel channel.
 * This is always available and routes through the ItemPane chat UI.
 */
export class ChatChannel implements IChannel {
  readonly id: ChannelType = "chat";
  readonly name = "Zotero Chat";

  private initialized = false;

  async initialize(): Promise<void> {
    this.initialized = true;
  }

  async sendMessage(message: string, _chatId: string): Promise<void> {
    // Messages are displayed directly in the chat panel UI
    // This is handled by ChatPanel, not through the channel send mechanism
  }

  onMessage(_callback: (message: ChannelMessage) => Promise<void>): void {
    // Chat channel messages are handled directly by ChatPanel
    // No external message routing needed
  }

  async destroy(): Promise<void> {
    this.initialized = false;
  }

  isEnabled(): boolean {
    return getPref("channel.chat.enabled") as boolean;
  }
}
