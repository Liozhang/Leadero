import { ShortcutContext, ShortcutHandler } from "./types";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { getSelectedItemIds } from "../modules/menuManager";
import { executeTool } from "../core/tool/builtin/registry";
import progressWindowManager from "../core/progress/ProgressWindowManager";
import { openChatAndReady } from "./helpers";

import { windowShortcuts } from "./window";
import { copyShortcuts } from "./copy";
import { batchShortcuts } from "./batch";
import { analysisShortcuts } from "./analysis";
import { annotationShortcuts } from "./annotations";
import { quickActionShortcuts } from "./quickActions";
import { exportShortcuts } from "./export";
import { chatShortcuts } from "./chat";
import { trackingShortcuts } from "./tracking";

export const shortcutHandlers: Record<string, ShortcutHandler> = {
  ...copyShortcuts,
  ...windowShortcuts,
  ...batchShortcuts,
  ...analysisShortcuts,
  ...annotationShortcuts,
  ...quickActionShortcuts,
  ...exportShortcuts,
  ...chatShortcuts,
  ...trackingShortcuts,
};

const ctx: ShortcutContext = {
  getSelectedItemIds,
  chatWindowManager,
  executeTool,
  openChatAndReady,
  progressWindowManager,
};

export async function handleShortcut(type: string): Promise<void> {
  const handler = shortcutHandlers[type];
  if (handler) {
    await handler(ctx);
  } else {
    // Unknown action types are ignored, but log them so menu/handler drift
    // is detectable instead of a silent no-op (UX-L22).
    Zotero.debug(`[Leadero] Unknown shortcut action ignored: ${type}`);
  }
}
