/**
 * BrainWindowManager - Singleton manager for the Academic Brain standalone window
 *
 * Follows the ChatWindowManager pattern but simplified for a single Brain window.
 *
 * @module ui/brain/BrainWindowManager
 */

import { BrainWindowBridge } from './BrainWindowBridge';

class BrainWindowManager {
  private brainWin: Window | null = null;
  private bridge: BrainWindowBridge | null = null;

  /**
   * Open the Brain Dashboard window (or focus if already open)
   */
  async openBrain(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.brainWin && !this.brainWin.closed) {
      if ((this.brainWin as any)._initFailed) {
        try { this.brainWin.close(); } catch (_e) { /* ignore */ }
        this.brainWin = null;
        this.bridge = null;
      } else {
        try {
          this.brainWin.focus();
          return;
        } catch (_e) {
          // focus failed — close stale window before reopening
          try { this.brainWin.close(); } catch (_ignored) { /* ignore */ }
          this.brainWin = null;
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
    this.bridge = new BrainWindowBridge();

    // Open XUL window
    const brainWin = mainWindow.openDialog(
      'chrome://leadero/content/brain/brainWindow.xhtml',
      'leadero-brain-window',
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!brainWin) return;

    this.brainWin = brainWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as ChatWindowManager).
    // openDialog() returns after XUL scripts execute and 'load' fires,
    // so we must set __brainBridge here — not inside a 'load' listener.
    this.bridge.initialize(brainWin);

    // Clean up on window close
    brainWin.addEventListener(
      'unload',
      () => {
        try { this.bridge?.destroy(); } catch {}
        this.brainWin = null;
        this.bridge = null;
      },
      { once: true },
    );
  }

  /**
   * Close the Brain window if open
   */
  closeBrain(): void {
    if (this.brainWin && !this.brainWin.closed) {
      try {
        this.brainWin.close();
      } catch (_e) {
        // Ignore
      }
    }
    this.brainWin = null;
    this.bridge = null;
  }
}

export default new BrainWindowManager();
