/**
 * ClipboardManager - System clipboard read/write wrapper
 *
 * Design considerations:
 * 1. Zotero 8 XUL environment prefers XPCOM nsIClipboard (sync, no permission required)
 * 2. Fallback to navigator.clipboard (async, requires user authorization)
 * 3. All methods are async with unified error handling
 * 4. Memory leak prevention: singleton pattern + destroy cleanup
 *
 * Lifecycle:
 * - initialize(): called once in onStartup()
 * - destroy(): called in onShutdown()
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
   * Read clipboard text
   * @returns clipboard text, or null if empty or inaccessible
   *
   * Read strategy (by priority):
   * 1. XPCOM nsIClipboard - Zotero XUL native API, sync, no permission required
   * 2. navigator.clipboard.readText() - modern browser API, requires user authorization
   */
  async readText(): Promise<string | null> {
    // Option A: XPCOM nsIClipboard (preferred in Zotero environment)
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
        } catch (e) {
          Zotero.debug("[Leadero] " + e);
          // getTransferData failed, continue
        }

        const supportsString = clipboardData.value?.QueryInterface?.(Ci.nsISupportsString);
        const text = supportsString?.data;

        if (text && text.length > 0) {
          return text;
        }
        return null;
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        // XPCOM failed, try fallback
      }
    }

    // Option B: navigator.clipboard (requires user authorization)
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const text = await navigator.clipboard.readText();
        if (text && text.length > 0) {
          return text;
        }
        return null;
      } catch (error: any) {
        if (error.name === "NotAllowedError") {
          throw new Error("clipboard-permission-denied", { cause: error });
        }
      }
    }

    return null;
  }

  /**
   * Write clipboard text
   * @param text text to copy
   * @returns true on success, false on failure
   *
   * Write strategy (by priority):
   * 1. Zotero.Clipboard.copy() - Zotero native sync API, widely used in the project
   * 2. XPCOM nsIClipboard - full control
   * 3. navigator.clipboard.writeText() - modern async API
   */
  async writeText(text: string): Promise<boolean> {
    if (!text) return false;

    // Option A: Zotero.Clipboard.copy() (standard approach in project)
    if (typeof Zotero !== "undefined" && (Zotero as any).Clipboard && typeof (Zotero as any).Clipboard.copy === "function") {
      try {
        (Zotero as any).Clipboard.copy(text);
        return true;
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        // Continue to fallback
      }
    }

    // Option B: XPCOM nsIClipboard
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
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        // XPCOM failed, try next
      }
    }

    // Option C: navigator.clipboard
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        // Failed
      }
    }

    return false;
  }

  /**
   * Check if the clipboard contains text
   */
  async hasText(): Promise<boolean> {
    const text = await this.readText();
    return text !== null;
  }

  /**
   * Write file paths to system clipboard so they can be pasted
   * in the OS file manager as actual file copies.
   *
   * Strategy:
   * 1. Single file: use XPCOM nsITransferable with application/x-moz-file flavor,
   *    matching Zotero's reader.js image-clipboard pattern (transferable.init(null)
   *    is mandatory; missing it silently fails in Gecko 115+).
   * 2. Multiple files: Gecko's nsIClipboard cannot reliably serialize more than one
   *    nsIFile per flavor across platforms (Linux has no multi-file native format,
   *    nsIMutableArray passed to setTransferData is silently dropped). Degrade to
   *    copying newline-separated paths as text/unicode so the user still gets a
   *    usable clipboard payload instead of a silent failure.
   *
   * nsIFile construction uses Zotero.File.pathToFile (FileUtils.File) — the Zotero 9
   * standard; `@mozilla.org/file/local;1` is reserved for legacy persistentDescriptor
   * decoding in Zotero source.
   */
  async writeFiles(filePaths: string[]): Promise<boolean> {
    if (!filePaths.length) return false;

    if (typeof window === "undefined" || !window.Cc || !window.Ci) {
      return false;
    }

    // Single file: native application/x-moz-file path
    if (filePaths.length === 1) {
      try {
        const pathToFile = (Zotero as any)?.File?.pathToFile;
        if (typeof pathToFile !== "function") {
          throw new Error("Zotero.File.pathToFile unavailable");
        }
        const file = pathToFile(filePaths[0]);

        const clipboardService = window.Cc['@mozilla.org/widget/clipboard;1']
          .getService(window.Ci.nsIClipboard);
        const transferable = window.Cc['@mozilla.org/widget/transferable;1']
          .createInstance(window.Ci.nsITransferable);
        // Mandatory per reader.js pattern; without init() the transferable is not
        // bound to a load context and setData silently drops the payload on Gecko 115+.
        transferable.init(null);
        transferable.addDataFlavor('application/x-moz-file');
        transferable.setTransferData('application/x-moz-file', file);
        clipboardService.setData(
          transferable, null, window.Ci.nsIClipboard.kGlobalClipboard
        );
        return true;
      } catch (e: any) {
        Zotero?.logError?.(e);
        // Fall through to path-text fallback so the user still gets feedback.
      }
    }

    // Multi-file, or single-file native write failed: degrade to path text.
    // Gecko has no reliable multi-file nsIClipboard mechanism across platforms.
    const text = filePaths.join("\n");
    return this.writeText(text);
  }

  /**
   * Whether initialized
   */
  isReady(): boolean {
    return this.isInitialized;
  }

  /**
   * Destroy (memory leak prevention).
   * Clear references for garbage collection.
   */
  destroy(): void {
    this.isInitialized = false;
    ClipboardManager.instance = null;
  }
}

// Export convenience functions
export async function readClipboard(): Promise<string | null> {
  return ClipboardManager.getInstance().readText();
}

export async function writeClipboard(text: string): Promise<boolean> {
  return ClipboardManager.getInstance().writeText(text);
}
