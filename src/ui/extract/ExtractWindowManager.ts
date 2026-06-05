/**
 * ExtractWindowManager — Singleton manager for the Extract References window.
 *
 * Follows UsageWindowManager pattern: openDialog → XUL window → iframe → React.
 *
 * @module ui/extract/ExtractWindowManager
 */

import { ExtractWindowBridge } from './ExtractWindowBridge';

class ExtractWindowManager {
  private extractWin: Window | null = null;
  private bridge: ExtractWindowBridge | null = null;

  async openExtract(): Promise<void> {
    // If window exists, focus it
    if (this.extractWin && !(this.extractWin as any).closed) {
      try {
        this.extractWin.focus();
        return;
      } catch {
        this.extractWin = null;
        this.bridge = null;
      }
    }

    // Create bridge before opening window
    this.bridge = new ExtractWindowBridge();

    // Open XUL window via Zotero's window mediator
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');

    const extractWin = mainWindow.openDialog(
      'chrome://leadero/content/extract/extractWindow.xhtml',
      'leadero-extract-window',
      'chrome,resizable,centerscreen,dialog=false,width=750,height=600',
    );

    if (!extractWin) {
      Zotero.debug('[Leadero] ExtractWindowManager: openDialog returned null');
      return;
    }

    this.extractWin = extractWin;
    this.bridge.initialize(extractWin);
    // Set on the XUL parent window (not iframe). The iframe uses __bridge (set by index.tsx).
    (extractWin as any).__extractBridge = this.bridge;
    Zotero.debug('[Leadero] ExtractWindowManager: bridge set on window, __extractBridge=' +
      ((extractWin as any).__extractBridge ? 'ok' : 'null'));

    extractWin.addEventListener('unload', () => {
      this.extractWin = null;
      this.bridge = null;
    }, { once: true });
  }

  destroy(): void {
    if (this.extractWin && !(this.extractWin as any).closed) {
      try { this.extractWin.close(); } catch { /* ignore */ }
    }
    if (this.bridge) {
      this.bridge.destroy();
      this.bridge = null;
    }
    this.extractWin = null;
  }
}

export default new ExtractWindowManager();
