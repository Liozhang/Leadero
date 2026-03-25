import type { IChannel, ChannelType, ChannelMessage } from "../../types/channel";
import type { AgentInput } from "../../types/agent";
import AgentEngine from "../agent/AgentEngine";
import SoulManager from "../soul/SoulManager";
import { log, logError } from "../../utils/logger";
import { getPref } from "../../utils/prefs";

/**
 * Message bus that routes messages between channels and the agent.
 */
class ChannelManager {
  private channels: Map<ChannelType, IChannel> = new Map();
  private messageCallbacks: Map<ChannelType, (msg: ChannelMessage) => Promise<void>> =
    new Map();
  private initialized = false;
  private pollingTimers: Map<ChannelType, number> = new Map();

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Import and register all channels
    const { ChatChannel } = await import("./channels/ChatChannel");
    const { SlackChannel } = await import("./channels/SlackChannel");
    const { DiscordChannel } = await import("./channels/DiscordChannel");
    const { TelegramChannel } = await import("./channels/TelegramChannel");
    const { MatrixChannel } = await import("./channels/MatrixChannel");
    const { WeComChannel } = await import("./channels/WeComChannel");
    const { DingTalkChannel } = await import("./channels/DingTalkChannel");
    const { LINEChannel } = await import("./channels/LINEChannel");

    this.registerChannel(new ChatChannel());
    this.registerChannel(new SlackChannel());
    this.registerChannel(new DiscordChannel());
    this.registerChannel(new TelegramChannel());
    this.registerChannel(new MatrixChannel());
    this.registerChannel(new WeComChannel());
    this.registerChannel(new DingTalkChannel());
    this.registerChannel(new LINEChannel());

    this.initialized = true;
    log("ChannelManager initialized");
  }

  registerChannel(channel: IChannel): void {
    this.channels.set(channel.id, channel);
  }

  async startChannel(type: ChannelType): Promise<void> {
    const channel = this.channels.get(type);
    if (!channel) {
      logError(`Channel not found: ${type}`);
      return;
    }

    if (!channel.isEnabled()) {
      log(`Channel ${type} is disabled in preferences`);
      return;
    }

    try {
      await channel.initialize();
      channel.onMessage(async (msg) => this.handleIncomingMessage(type, msg));
      log(`Channel ${type} started`);
    } catch (e) {
      logError(`Failed to start channel ${type}:`, e);
    }
  }

  async stopChannel(type: ChannelType): Promise<void> {
    const channel = this.channels.get(type);
    if (!channel) return;

    try {
      await channel.destroy();
      const timer = this.pollingTimers.get(type);
      if (timer) {
        clearInterval(timer);
        this.pollingTimers.delete(type);
      }
      log(`Channel ${type} stopped`);
    } catch (e) {
      logError(`Failed to stop channel ${type}:`, e);
    }
  }

  async startAllEnabled(): Promise<void> {
    for (const [type, channel] of this.channels) {
      if (channel.isEnabled()) {
        await this.startChannel(type);
      }
    }
  }

  async stopAll(): Promise<void> {
    for (const [type] of this.channels) {
      await this.stopChannel(type);
    }
  }

  getChannel(type: ChannelType): IChannel | undefined {
    return this.channels.get(type);
  }

  listChannels(): Array<{ type: ChannelType; name: string; enabled: boolean }> {
    return Array.from(this.channels.values()).map((ch) => ({
      type: ch.id,
      name: ch.name,
      enabled: ch.isEnabled(),
    }));
  }

  private async handleIncomingMessage(
    channelType: ChannelType,
    msg: ChannelMessage,
  ): Promise<void> {
    log(
      `Received message from ${channelType} (${msg.userName}): ${msg.content}`,
    );

    try {
      const result = await AgentEngine.execute({
        message: msg.content,
        soulId: SoulManager.getActiveSoulId(),
        context: {
          channelId: channelType,
        },
      });

      // Send response back through the channel
      const channel = this.channels.get(channelType);
      if (channel) {
        await channel.sendMessage(result.content, msg.channelId);
      }
    } catch (e) {
      logError(`Failed to handle message from ${channelType}:`, e);
      const channel = this.channels.get(channelType);
      if (channel) {
        await channel.sendMessage(
          "Sorry, an error occurred while processing your message.",
          msg.channelId,
        );
      }
    }
  }
}

export default new ChannelManager();
