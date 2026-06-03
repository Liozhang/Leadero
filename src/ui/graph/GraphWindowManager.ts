/**
 * GraphWindowManager — Singleton manager for the Paper Graph window.
 *
 * Follows UsageWindowManager pattern: openDialog → XUL window → iframe → React.
 *
 * @module ui/graph/GraphWindowManager
 */

import { GraphWindowBridge } from './GraphWindowBridge';

class GraphWindowManager {
  private graphWin: Window | null = null;
  private bridge: GraphWindowBridge | null = null;

  async openGraph(): Promise<void> {
    // If window exists, focus it
    if (this.graphWin && !(this.graphWin as any).closed) {
      try {
        this.graphWin.focus();
        return;
      } catch {
        this.graphWin = null;
        this.bridge = null;
      }
    }

    // Create bridge before opening window
    this.bridge = new GraphWindowBridge();

    // Open XUL window via Zotero's window mediator
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');

    const graphWin = mainWindow.openDialog(
      'chrome://leadero/content/graph/graphWindow.xhtml',
      'leadero-graph-window',
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (graphWin) {
      this.graphWin = graphWin;
      this.bridge.initialize(graphWin);
      (graphWin as any).__graphBridge = this.bridge;

      graphWin.addEventListener('unload', () => {
        this.graphWin = null;
        this.bridge = null;
      }, { once: true });
    }
  }

  destroy(): void {
    if (this.graphWin && !(this.graphWin as any).closed) {
      try { this.graphWin.close(); } catch { /* ignore */ }
    }
    if (this.bridge) {
      this.bridge.destroy();
      this.bridge = null;
    }
    this.graphWin = null;
  }
}

export default new GraphWindowManager();
