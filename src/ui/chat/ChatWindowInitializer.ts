/**
 * ChatWindowInitializer — initialization and lifecycle methods for ChatWindow.
 *
 * Extracted from ChatWindow to reduce its size. Contains:
 * - cacheDOMReferences()
 * - setupWindowListeners()
 * - setupDragDrop()
 * - initMathRenderer()
 * - initDiagramRenderer()
 * - destroy()
 */

import undoStore from "../../core/agent/UndoStore";

export class ChatWindowInitializer {
  constructor(private cw: any) {}  // ChatWindow instance

  /**
   * Cache DOM element references
   */
  cacheDOMReferences(root: Element | Document): void {
    const cw = this.cw;
    cw.messagesContainer = root.querySelector(".chat-messages");
    cw.inputElement = root.querySelector(".chat-input-container textarea");
    cw.sendButton = root.querySelector(".chat-input-container .send-btn");
    cw.statusElement = root.querySelector(".chat-status");
    cw.soulSelect = root.querySelector("#leadero-soul-select");
    cw.sidebar = root.querySelector(".chat-sidebar");
    cw.sidebarToggle = root.querySelector(".sidebar-toggle-btn");
    cw.searchInput = root.querySelector(".sidebar-search input");
    // Progress container
    cw.boundHandlers.set("progress-container", root.querySelector(".progress-container-wrapper"));
    // Get skill select
    let skillElem = root.querySelector("#leadero-skill-select");

    // If not found in root, try in document (for iframe context)
    if (!skillElem && 'document' in root) {
      skillElem = (root as Document).getElementById("leadero-skill-select");
    }

    cw.skillSelect = skillElem as HTMLElement;
  }

  /**
   * Setup window-level event listeners
   */
  setupWindowListeners(): void {
    const cw = this.cw;
    if (!cw.nativeWindow) return;

    // Save state before closing
    cw.windowUnloadHandler = () => {
      // Window state will be saved by ChatWindowManager
    };
    cw.nativeWindow.addEventListener("beforeunload", cw.windowUnloadHandler);

    // Handle window resize
    cw.windowResizeHandler = () => {
      // Update window bounds in state
    };
    cw.nativeWindow.addEventListener("resize", cw.windowResizeHandler);

    // Drag-and-drop for Zotero items (on outer document to catch cross-window drags)
    this.setupDragDrop();
  }

  /**
   * Setup drag-and-drop for Zotero items on the outer window document.
   * Zotero drags use application/x-moz-item-id or text/x-moz-url data.
   */
  setupDragDrop(): void {
    const cw = this.cw;
    const outerDoc = cw.nativeWindow?.document;
    if (!outerDoc) return;

    const handleDragOver = (e: DragEvent) => {
      // Check if drag data contains Zotero item identifiers
      const types = Array.from(e.dataTransfer?.types || []);
      const hasZoteroItem = types.some(t =>
        t === "application/x-moz-item-id" ||
        t === "text/x-moz-url" ||
        t === "application/x-moz-file-promise"
      );
      if (hasZoteroItem) {
        e.preventDefault();
        e.dataTransfer!.dropEffect = "copy";
        // Add visual feedback to the input area
        cw.container?.classList.add("drag-over");
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      cw.container?.classList.remove("drag-over");
    };

    const handleDrop = async (e: DragEvent) => {
      cw.container?.classList.remove("drag-over");

      const dt = e.dataTransfer;
      if (!dt) return;

      e.preventDefault();

      const itemIds: number[] = [];

      // Try application/x-moz-item-id first (Zotero-specific)
      const mozItemId = dt.getData("application/x-moz-item-id");
      if (mozItemId) {
        const id = parseInt(mozItemId, 10);
        if (id) itemIds.push(id);
      }

      // Try text/x-moz-url (may contain zotero://select/item/{id})
      if (itemIds.length === 0) {
        const mozUrl = dt.getData("text/x-moz-url");
        if (mozUrl) {
          const match = mozUrl.match(/zotero:\/\/select\/items\/(\d+)/);
          if (match) itemIds.push(parseInt(match[1], 10));
        }
      }

      // Try extracting item IDs from text/plain as last resort
      if (itemIds.length === 0) {
        const text = dt.getData("text/plain");
        if (text) {
          const matches = text.matchAll(/zotero:\/\/select\/items\/(\d+)/g);
          for (const m of matches) {
            itemIds.push(parseInt(m[1], 10));
          }
        }
      }

      if (itemIds.length > 0) {
        cw.addAttachedItems(itemIds);
      }
    };

    outerDoc.addEventListener("dragover", handleDragOver);
    outerDoc.addEventListener("dragleave", handleDragLeave);
    outerDoc.addEventListener("drop", handleDrop);

    // Store references for cleanup
    cw.boundHandlers.set("dragover", handleDragOver);
    cw.boundHandlers.set("dragleave", handleDragLeave);
    cw.boundHandlers.set("drop", handleDrop);
  }

  /**
   * Initialize MathRenderer (KaTeX) — lazy load
   */
  async initMathRenderer(): Promise<void> {
    try {
      const { MathRenderer } = await import("../../core/utils/MathRenderer");
      this.cw.mathRenderer = MathRenderer.getInstance();
      await this.cw.mathRenderer.initialize();
    } catch (error) {
      this.cw.mathRenderer = null;
    }
  }

  /**
   * Initialize DiagramRenderer (mermaid) — lazy load
   */
  async initDiagramRenderer(): Promise<void> {
    if (!this.cw.iframeDoc) return;

    try {
      const { DiagramRenderer } = await import("../../core/utils/DiagramRenderer");
      this.cw.diagramRenderer = DiagramRenderer.getInstance();
      this.cw.diagramRenderer.setHtmlDocument(this.cw.iframeDoc);
      await this.cw.diagramRenderer.initialize();
    } catch (error) {
      this.cw.diagramRenderer = null;
    }
  }

  /**
   * Destroy the chat window — cleanup all resources and event listeners
   */
  destroy(): void {
    const cw = this.cw;

    // Unbind all DOM events
    for (const [selector, handler] of cw.boundHandlers) {
      // Skip non-DOM handlers (like "agent:*" which are already handled)
      if (selector.startsWith("agent:")) continue;
      const element = cw.container?.querySelector(selector);
      if (element) {
        element.removeEventListener("click", handler as EventListener);
      }
    }
    cw.boundHandlers.clear();

    // Remove window-level event listeners
    if (cw.nativeWindow) {
      if (cw.windowUnloadHandler) {
        cw.nativeWindow.removeEventListener("beforeunload", cw.windowUnloadHandler);
        cw.windowUnloadHandler = null;
      }
      if (cw.windowResizeHandler) {
        cw.nativeWindow.removeEventListener("resize", cw.windowResizeHandler);
        cw.windowResizeHandler = null;
      }
    }

    // Unsubscribe from progress tracker
    if (cw.progressUnsubscribe) {
      cw.progressUnsubscribe();
      cw.progressUnsubscribe = null;
    }

    // Destroy virtual list
    if (cw.virtualList) {
      cw.virtualList.destroy();
      cw.virtualList = null;
    }

    // Clear references
    cw.container = null;
    cw.messagesContainer = null;
    cw.iframeDoc = null;
    cw.inputElement = null;
    cw.sendButton = null;
    cw.statusElement = null;
    cw.soulSelect = null;
    cw.sidebar = null;
    cw.sidebarToggle = null;
    cw.searchInput = null;
    cw.skillSelect = null;

    // Resolve any pending approval card as "block" to unblock AgentEngine
    if (cw.approvalResolver) {
      cw.approvalResolver("block");
      cw.approvalResolver = null;
    }

    // Clear undo stack for this session
    if (cw.sessionId) {
      undoStore.clear(cw.sessionId);
    }

    // Destroy math renderer (KaTeX)
    if (cw.mathRenderer) {
      cw.mathRenderer.destroy();
      cw.mathRenderer = null;
    }

    // Destroy diagram renderer (mermaid)
    if (cw.diagramRenderer) {
      cw.diagramRenderer.destroy();
      cw.diagramRenderer = null;
    }
  }
}
