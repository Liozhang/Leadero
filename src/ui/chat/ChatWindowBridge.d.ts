/**
 * ChatWindowBridge — Bridges the main esbuild bundle with the React UI.
 *
 * Supports two modes:
 * - Legacy: React in XUL window via BridgeTransport (sidebar)
 * - Iframe: React in iframe via postMessage (chat window)
 *
 * When iframeWindow is provided, progress/stream events are forwarded
 * to the iframe via postMessage, and iframe requests are routed to
 * the registered handlers.
 */
export declare class ChatWindowBridge {
    private win;
    private iframeWin;
    private sessionId;
    private soulId;
    private destroyCallbacks;
    private transport;
    private pendingApprovals;
    private activeResearchSessionId;
    initialize(win: Window, sessionId: string, soulId: string, iframeWindow?: Window): Promise<void>;
    /** Set iframe window reference (called after iframe loads) */
    setIframeWindow(iframeWin: Window): void;
    /**
     * Handle a postMessage from the iframe.
     * Routes 'leadero-req' to the registered handler and sends back the response.
     * Called by chatWindow.js.
     */
    handleIframeMessage(data: any, source: Window): void;
    destroy(): void;
    /** Single source of truth for action handler routing */
    private readonly actionHandlers;
    /** Register all request handlers on the transport */
    private registerHandlers;
    /**
     * Route a request from either BridgeTransport or postMessage to the
     * registered handler by method name.
     *
     * Supports two kinds of methods:
     * 1. Action handlers (no meaningful return) — fire-and-forget
     * 2. API query handlers (return data) — result sent back via leadero-res
     */
    private handleRequest;
    /** Send a structured response back to the request source (iframe or transport) */
    private sendResponse;
    /** Initialize MathRenderer and DiagramRenderer for React bridge API (legacy) */
    private initRenderers;
    updateSession(sessionId: string): void;
    /** Add a system message (used by hooks.ts for action results) */
    addSystemMessage(content: string): Promise<void>;
    /** Clear messages in current session (used by shortcuts) */
    clearMessages(): Promise<void>;
    /** Export current session as markdown (used by shortcuts) */
    exportSession(_format: string): Promise<string>;
    /** Toggle sidebar (used by shortcuts) — React will handle internally */
    toggleSidebar(): void;
    /** Send a structured notification via BridgeTransport + iframe postMessage */
    private notify;
    private handleSendMessage;
    /** Build interleaved timeline from actions and thinking steps */
    private buildTimeline;
    private handleLoadSession;
    private handleDeleteSession;
    private handleSwitchSoul;
    private handleUpdateTitle;
    private handleCancelExecution;
    /** Request tool approval from the user via frontend UI */
    private requestApproval;
    private handleApproval;
    private handleExportChat;
    private handleEditMessage;
    private handleRegenerateMessage;
    private handleSaveAsNote;
    private handleAttachItems;
    private handleResearchStart;
    private handleResearchCancel;
    /** Import selected articles into Zotero as journalArticle items */
    private handleImportArticles;
    /** Echo cancel review action back to React to hide ReviewCard */
    private handleCancelReview;
    /** Resume a paused research session */
    private handleResumeResearch;
}
