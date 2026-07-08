/**
 * HubWindowManager — Hub 窗口单例。
 * 模式参考：src/ui/tracking/TrackingWindowManager.ts（单窗口 + focus 保护 + unload 清理）。
 *
 * windowtype: leadero:hub
 * 唯一 name: leadero-hub-window-${Date.now()}（避免 Gecko 复用）
 */
import { HubWindowBridge } from './HubWindowBridge';

class HubWindowManager {
  private hubWin: Window | null = null;
  private bridge: HubWindowBridge | null = null;

  async openHub(): Promise<void> {
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);

    // Focus 保护：用 nsIWindowMediator 重新查找（fresh 引用，.closed 准确）。
    const existing = wm.getMostRecentWindow('leadero:hub');
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // 创建 Bridge + 同步 initialize（openDialog 前构造，避免竞态）
    this.bridge = new HubWindowBridge();

    const hubWin = mainWindow.openDialog(
      'chrome://leadero/content/hub/hubWindow.xhtml',
      `leadero-hub-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1280,height=860',
    );

    if (!hubWin) return;

    this.bridge.initialize(hubWin);
    this.hubWin = hubWin;

    // unload 清理 Manager 状态（bridge.destroy 由 hubWindow.js 处理）。
    // 只有当 unload 的窗口仍是当前管理的窗口时才清空——否则 reopen 路径中
    // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge。
    hubWin.addEventListener('unload', () => {
      if (this.hubWin === hubWin) {
        this.hubWin = null;
        this.bridge = null;
      }
    }, { once: true });
  }

  /** 供 hubWindow.js 取 bridge（转发 iframe message） */
  getBridge(): HubWindowBridge | null {
    return this.bridge;
  }
}

export const hubWindowManager = new HubWindowManager();
