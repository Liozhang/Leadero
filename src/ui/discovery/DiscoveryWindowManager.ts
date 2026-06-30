/**
 * DiscoveryWindowManager — Singleton manager for the Domain Discovery window.
 *
 * Follows BrainWindowManager pattern.
 *
 * @module ui/discovery/DiscoveryWindowManager
 */

import { DiscoveryWindowBridge } from './DiscoveryWindowBridge';

class DiscoveryWindowManager {
  private discoveryWin: Window | null = null;
  private bridge: DiscoveryWindowBridge | null = null;

  async openDiscovery(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.discoveryWin && !(this.discoveryWin as any).closed) {
      if ((this.discoveryWin as any)._initFailed) {
        try { this.discoveryWin.close(); } catch { /* ignore */ }
        this.discoveryWin = null;
        this.bridge = null;
      } else {
        try {
          this.discoveryWin.focus();
          return;
        } catch {
          // focus failed — close stale window before reopening
          try { this.discoveryWin.close(); } catch { /* ignore */ }
          this.discoveryWin = null;
          this.bridge = null;
        }
      }
    }

    // Get main Zotero window
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Create bridge
    this.bridge = new DiscoveryWindowBridge();

    // Open XUL window
    const discoveryWin = mainWindow.openDialog(
      'chrome://leadero/content/discovery/discoveryWindow.xhtml',
      `leadero-discovery-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!discoveryWin) return;

    this.discoveryWin = discoveryWin;

    // Initialize bridge synchronously (same pattern as BrainWindowManager)
    this.bridge.initialize(discoveryWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge(详见 BrainWindowManager 注释)。
    // bridge.destroy 由 discoveryWindow.js 的 onUnload 处理。
    //
    // 只有当 unload 的窗口仍是当前管理的窗口时才清空状态——否则 reopen 路径中
    // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge(详见 BrainWindowManager 注释)。
    discoveryWin.addEventListener(
      'unload',
      () => {
        if (this.discoveryWin === discoveryWin) {
          this.discoveryWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closeDiscovery(): void {
    if (this.discoveryWin && !(this.discoveryWin as any).closed) {
      try {
        this.discoveryWin.close();
      } catch {
        // Ignore
      }
    }
    this.discoveryWin = null;
    this.bridge = null;
  }
}

export default new DiscoveryWindowManager();