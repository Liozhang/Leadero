/**
 * UsageWindowManager — Singleton manager for the Token Usage window.
 *
 * Follows BrainWindowManager pattern: openDialog → XUL window → iframe → React.
 *
 * @module ui/usage/UsageWindowManager
 */

import { UsageWindowBridge } from './UsageWindowBridge';

class UsageWindowManager {
  private usageWin: Window | null = null;
  private bridge: UsageWindowBridge | null = null;

  async openUsage(options?: { tab?: string }): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.usageWin && !(this.usageWin as any).closed) {
      if ((this.usageWin as any)._initFailed) {
        try { this.usageWin.close(); } catch { /* ignore */ }
        this.usageWin = null;
        this.bridge = null;
      } else {
        try {
          this.usageWin.focus();
          return;
        } catch {
          // focus failed — close stale window before reopening
          try { this.usageWin.close(); } catch { /* ignore */ }
          this.usageWin = null;
          this.bridge = null;
        }
      }
    }

    // Create bridge before opening window
    this.bridge = new UsageWindowBridge();

    // Open XUL window via Zotero's window mediator
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');

    const usageWin = mainWindow.openDialog(
      'chrome://leadero/content/usage/usageWindow.xhtml',
      'leadero-usage-window',
      'chrome,resizable,centerscreen,dialog=false,width=1000,height=700',
    );

    if (usageWin) {
      this.usageWin = usageWin;
      this.bridge.initialize(usageWin);
      (usageWin as any).__usageBridge = this.bridge;
      if (options?.tab) {
        (usageWin as any).__initialTab = options.tab;
      }

      // Cleanup reference on window close; XUL onUnload handles bridge.destroy()
      usageWin.addEventListener('unload', () => {
        this.usageWin = null;
        this.bridge = null;
      }, { once: true });
    }
  }

  destroy(): void {
    if (this.usageWin && !(this.usageWin as any).closed) {
      try { this.usageWin.close(); } catch { /* ignore */ }
    }
    if (this.bridge) {
      this.bridge.destroy();
      this.bridge = null;
    }
    this.usageWin = null;
  }
}

export default new UsageWindowManager();
