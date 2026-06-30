/**
 * TrackingWindowManager — Singleton manager for the Page Monitor window.
 *
 * Follows DiscoveryWindowManager pattern. Owns one XUL window + bridge instance.
 *
 * @module ui/tracking/TrackingWindowManager
 */

import { TrackingWindowBridge } from './TrackingWindowBridge';

class TrackingWindowManager {
  private trackingWin: Window | null = null;
  private bridge: TrackingWindowBridge | null = null;

  async openTracking(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.trackingWin && !(this.trackingWin as any).closed) {
      if ((this.trackingWin as any)._initFailed) {
        try { this.trackingWin.close(); } catch { /* ignore */ }
        this.trackingWin = null;
        this.bridge = null;
      } else {
        try {
          this.trackingWin.focus();
          return;
        } catch {
          // focus failed — close stale window before reopening
          try { this.trackingWin.close(); } catch { /* ignore */ }
          this.trackingWin = null;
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
    this.bridge = new TrackingWindowBridge();

    // Open XUL window
    const trackingWin = mainWindow.openDialog(
      'chrome://leadero/content/tracking/trackingWindow.xhtml',
      `leadero-tracking-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1000,height=700',
    );

    if (!trackingWin) return;

    this.trackingWin = trackingWin;

    // Initialize bridge synchronously (same pattern as DiscoveryWindowManager)
    this.bridge.initialize(trackingWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge(详见 BrainWindowManager 注释)。
    // bridge.destroy 由 trackingWindow.js 的 onUnload 处理。
    //
    // 只有当 unload 的窗口仍是当前管理的窗口时才清空状态——否则 reopen 路径中
    // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge(详见 BrainWindowManager 注释)。
    trackingWin.addEventListener(
      'unload',
      () => {
        if (this.trackingWin === trackingWin) {
          this.trackingWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closeTracking(): void {
    if (this.trackingWin && !(this.trackingWin as any).closed) {
      try {
        this.trackingWin.close();
      } catch {
        // Ignore
      }
    }
    this.trackingWin = null;
    this.bridge = null;
  }
}

export default new TrackingWindowManager();
