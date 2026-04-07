/**
 * ClipboardManager - 系统剪贴板读写封装
 *
 * 设计考虑:
 * 1. Zotero 8 XUL 环境优先使用 XPCOM nsIClipboard (同步, 无需权限)
 * 2. fallback 到 navigator.clipboard (异步, 需用户授权)
 * 3. 所有方法异步，统一错误处理
 * 4. 符合内存泄漏防护：单例模式 + destroy 清理
 *
 * 参考实现:
 * - zotero-gpt: src/modules/Meet/Zotero.ts (getClipboardText)
 * - zotero-plugin-toolkit: dist/helpers/clipboard.js (ClipboardHelper)
 *
 * 生命周期:
 * - initialize(): 在 onStartup() 中调用一次
 * - destroy(): 在 onShutdown() 中调用
 *
 * @since 2026-04-07
 */

export class ClipboardManager {
  private static instance: ClipboardManager | null = null;
  private isInitialized = false;

  static getInstance(): ClipboardManager {
    if (!ClipboardManager.instance) {
      ClipboardManager.instance = new ClipboardManager();
    }
    return ClipboardManager.instance;
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;
    this.isInitialized = true;
  }

  /**
   * 读取剪贴板文本
   * @returns 剪贴板文本，如果为空或不可访问则返回 null
   *
   * 读取策略 (按优先级):
   * 1. XPCOM nsIClipboard - Zotero XUL 环境原生 API，同步，无需权限
   * 2. navigator.clipboard.readText() - 现代浏览器 API，需用户授权
   */
  async readText(): Promise<string | null> {
    // 方案 A: XPCOM nsIClipboard (Zotero 环境首选)
    if (typeof window !== "undefined" && window.Cc && window.Ci) {
      try {
        const clipboardService = window.Cc['@mozilla.org/widget/clipboard;1']
          .getService(Ci.nsIClipboard);
        const transferable = window.Cc['@mozilla.org/widget/transferable;1']
          .createInstance(Ci.nsITransferable);

        transferable.addDataFlavor('text/unicode');
        clipboardService.getData(transferable, clipboardService.kGlobalClipboard);

        const clipboardData = {} as any;
        try {
          transferable.getTransferData('text/unicode', clipboardData, {} as any);
        } catch {
          // getTransferData failed, continue
        }

        const supportsString = clipboardData.value?.QueryInterface?.(Ci.nsISupportsString);
        const text = supportsString?.data;

        if (text && text.length > 0) {
          return text;
        }
        return null;
      } catch {
        // XPCOM failed, try fallback
      }
    }

    // 方案 B: navigator.clipboard (需用户授权)
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const text = await navigator.clipboard.readText();
        if (text && text.length > 0) {
          return text;
        }
        return null;
      } catch (error: any) {
        if (error.name === "NotAllowedError") {
          throw new Error("clipboard-permission-denied");
        }
      }
    }

    return null;
  }

  /**
   * 写入剪贴板文本
   * @param text 要复制的文本
   * @returns 成功返回 true，失败返回 false
   *
   * 写入策略 (按优先级):
   * 1. Zotero.Clipboard.copy() - Zotero 原生同步 API，项目中广泛使用
   * 2. XPCOM nsIClipboard - 完整控制
   * 3. navigator.clipboard.writeText() - 现代异步 API
   */
  async writeText(text: string): Promise<boolean> {
    if (!text) return false;

    // 方案 A: Zotero.Clipboard.copy() (项目中标准方式)
    if (typeof Zotero !== "undefined" && (Zotero as any).Clipboard && typeof (Zotero as any).Clipboard.copy === "function") {
      try {
        (Zotero as any).Clipboard.copy(text);
        return true;
      } catch {
        // Continue to fallback
      }
    }

    // 方案 B: XPCOM nsIClipboard
    if (typeof window !== "undefined" && window.Cc && window.Ci) {
      try {
        const clipboardService = window.Cc['@mozilla.org/widget/clipboard;1']
          .getService(Ci.nsIClipboard);
        const transferable = window.Cc['@mozilla.org/widget/transferable;1']
          .createInstance(Ci.nsITransferable);

        transferable.addDataFlavor('text/unicode');
        const stringData = window.Cc['@mozilla.org/supports-string;1']
          .createInstance(Ci.nsISupportsString);
        stringData.data = text;
        transferable.setTransferData('text/unicode', stringData, text.length * 2);

        clipboardService.setData(transferable, null, Ci.nsIClipboard.kGlobalClipboard);
        return true;
      } catch {
        // XPCOM failed, try next
      }
    }

    // 方案 C: navigator.clipboard
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Failed
      }
    }

    return false;
  }

  /**
   * 检查剪贴板是否包含文本
   */
  async hasText(): Promise<boolean> {
    const text = await this.readText();
    return text !== null;
  }

  /**
   * 是否已初始化
   */
  isReady(): boolean {
    return this.isInitialized;
  }

  /**
   * 销毁（符合内存泄漏防护）
   * 清空引用，便于垃圾回收
   */
  destroy(): void {
    this.isInitialized = false;
    ClipboardManager.instance = null;
  }
}

// 导出便捷函数
export async function readClipboard(): Promise<string | null> {
  return ClipboardManager.getInstance().readText();
}

export async function writeClipboard(text: string): Promise<boolean> {
  return ClipboardManager.getInstance().writeText(text);
}
