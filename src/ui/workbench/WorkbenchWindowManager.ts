/**
 * WorkbenchWindowManager - Singleton manager for the Research Design Workbench window
 *
 * Follows the BrainWindowManager pattern.
 *
 * @module ui/workbench/WorkbenchWindowManager
 */

import { WorkbenchWindowBridge } from './WorkbenchWindowBridge';

class WorkbenchWindowManager {
  private workbenchWin: Window | null = null;
  private bridge: WorkbenchWindowBridge | null = null;

  async openWorkbench(): Promise<void> {
    if (this.workbenchWin && !this.workbenchWin.closed) {
      if ((this.workbenchWin as any)._initFailed) {
        try { this.workbenchWin.close(); } catch (_e) { /* ignore */ }
        this.workbenchWin = null;
        this.bridge = null;
      } else {
        try {
          this.workbenchWin.focus();
          return;
        } catch (_e) {
          try { this.workbenchWin.close(); } catch (_ignored) { /* ignore */ }
          this.workbenchWin = null;
          this.bridge = null;
        }
      }
    }

    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    this.bridge = new WorkbenchWindowBridge();

    const workbenchWin = mainWindow.openDialog(
      'chrome://leadero/content/workbench/workbenchWindow.xhtml',
      'leadero-workbench-window',
      'chrome,resizable,centerscreen,dialog=false,width=1200,height=750',
    );

    if (!workbenchWin) return;

    this.workbenchWin = workbenchWin;
    this.bridge.initialize(workbenchWin);

    workbenchWin.addEventListener(
      'unload',
      () => {
        this.workbenchWin = null;
        this.bridge = null;
      },
      { once: true },
    );
  }

  closeWorkbench(): void {
    if (this.workbenchWin && !this.workbenchWin.closed) {
      try {
        this.workbenchWin.close();
      } catch (_e) { /* ignore */ }
    }
    this.workbenchWin = null;
    this.bridge = null;
  }
}

export default new WorkbenchWindowManager();
