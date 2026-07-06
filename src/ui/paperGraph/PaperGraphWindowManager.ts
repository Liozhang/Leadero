/**
 * PaperGraphWindowManager — Singleton manager for the Paper Graph standalone window.
 *
 * Follows the BrainWindowManager pattern exactly:
 * - nsIWindowMediator focus protection (no .closed stale-wrapper issues)
 * - Unique window name to avoid Gecko reuse
 * - Synchronous bridge initialization after openDialog
 * - Unload cleanup via window 'unload' listener
 */

import { PaperGraphWindowBridge } from './PaperGraphWindowBridge';

class PaperGraphWindowManager {
  private pgWin: Window | null = null;
  private bridge: PaperGraphWindowBridge | null = null;

  async openPaperGraph(seedItemId?: number): Promise<void> {
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // Focus protection: fresh reference via nsIWindowMediator
    const existing = wm.getMostRecentWindow('leadero:paper-graph');
    if (existing && !existing.closed) {
      try { existing.focus(); } catch (_e) { /* ignore */ }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    this.bridge = new PaperGraphWindowBridge();

    const pgWin = mainWindow.openDialog(
      'chrome://leadero/content/paperGraph/paperGraphWindow.xhtml',
      `leadero-pg-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1200,height=750',
    );

    if (!pgWin) return;
    this.pgWin = pgWin;

    // Pass seed item ID via window expando before bridge init
    if (seedItemId) {
      (pgWin as any).__leaderoSeedItemId = seedItemId;
    }

    this.bridge.initialize(pgWin);

    pgWin.addEventListener(
      'unload',
      () => {
        if (this.pgWin === pgWin) {
          this.pgWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closePaperGraph(): void {
    if (this.pgWin && !this.pgWin.closed) {
      try { this.pgWin.close(); } catch (_e) { /* ignore */ }
    }
    this.pgWin = null;
    this.bridge = null;
  }
}

export default new PaperGraphWindowManager();
