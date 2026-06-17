/**
 * Acceptance Test Setup — 验收测试通用工具。
 *
 * 封装 DB 查询、session 创建、清理等操作，让测试文件专注于行为验证。
 * 依赖真实 Zotero 环境（zotero-plugin test runner）。
 */

import { setupTestEnv, teardownTestEnv, createTestItem, createTestNote, trackId, type CleanupHandle } from "./zotero-test-env";
import type { BridgeContext, BridgeState } from "../../src/bridge/handlers/BridgeContext";

// Re-export for test files
export { teardownTestEnv, type CleanupHandle };

const ACCEPTANCE_TAG = "_leadero_acceptance_test";

// ── Session ID 生成 ──

export function createTestSessionId(prefix: string): string {
  return `accept-${prefix}-${Date.now()}`;
}

// ── DB 查询辅助 ──

export async function querySession(sessionId: string): Promise<any> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT * FROM leadero_chat_sessions WHERE id = ?",
    [sessionId]
  );
  return rows?.[0] ?? null;
}

export async function queryMessages(sessionId: string): Promise<any[]> {
  return await (Zotero as any).DB.queryAsync(
    "SELECT * FROM leadero_chat_messages WHERE session_id = ? ORDER BY timestamp ASC",
    [sessionId]
  );
}

export async function queryChildNotes(parentItemId: number): Promise<any[]> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT itemID FROM items WHERE parentItemID = ?",
    [parentItemId]
  );
  return rows ?? [];
}

export async function querySessionCount(): Promise<number> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT COUNT(*) as cnt FROM leadero_chat_sessions WHERE id LIKE 'accept-%'"
  );
  return rows?.[0]?.cnt ?? 0;
}

// ── Provider 配置 ──

export function setProviderConfig(provider: string, apiKey: string, model: string): void {
  Zotero.Prefs.set("extensions.zotero.leadero.ai.provider", provider, true);
  Zotero.Prefs.set(`extensions.zotero.leadero.ai.${provider}.apiKey`, apiKey, true);
  Zotero.Prefs.set(`extensions.zotero.leadero.ai.${provider}.model`, model, true);
}

// ── 带标记的 Item 创建 ──

export async function createAcceptanceItem(itemType: string, fields: Record<string, string>): Promise<number> {
  const item = await createTestItem(itemType, fields);
  try {
    const zItem = (Zotero as any).Items.get(item);
    zItem.addTag(ACCEPTANCE_TAG);
    await zItem.saveTx();
  } catch { /* best-effort */ }
  return item;
}

// ── 清理 ──

export async function cleanupAcceptanceData(): Promise<void> {
  const libraryID = (Zotero as any).Libraries.userLibraryID;
  const tagID = Zotero.Tags.getID(ACCEPTANCE_TAG);
  if (!tagID) return;

  try {
    const itemIDs = await Zotero.Tags.getTagItems(libraryID, tagID);
    if (itemIDs?.length > 0) {
      const items = (Zotero as any).Items.get(itemIDs);
      for (const item of items) {
        try { await item.eraseTx(); } catch { /* best-effort */ }
      }
    }
  } catch { /* best-effort */ }

  try {
    await (Zotero as any).DB.queryAsync(
      "DELETE FROM leadero_chat_messages WHERE session_id LIKE 'accept-%'"
    );
    await (Zotero as any).DB.queryAsync(
      "DELETE FROM leadero_chat_sessions WHERE id LIKE 'accept-%'"
    );
  } catch { /* best-effort */ }
}

// ── 组合 setup/teardown ──

export async function setupAcceptanceTest(aiMockScenario?: string): Promise<CleanupHandle> {
  return setupTestEnv({ aiMockScenario });
}

// ── Real API Context（验收测试核心） ──
//
// 创建一个 BridgeContext，其中 chat/session API 使用真实的 ChatHistoryStore
// 写入/读取 Zotero DB，agent.execute 使用 mock 拦截 AI 调用。
// 这样 handleSendMessage 会真正写 DB，acceptance 测试能验证完整链路。

interface RealApiBundle {
  ctx: BridgeContext;
  notifications: Array<{ channel: string; event: any }>;
  state: BridgeState;
}

const defaultState: BridgeState = {
  sessionId: "test-session-1",
  soulId: "default",
  sessionPersisted: false,
  steeringQueue: [],
  activeResearchSessionId: null,
  isSidebarMode: false,
};

export function createRealApiContext(overrides?: {
  state?: Partial<BridgeState>;
}): RealApiBundle {
  const state: BridgeState = { ...defaultState, ...overrides?.state };
  const notifications: Array<{ channel: string; event: any }> = [];

  // 延迟加载真实 store
  let _chatStore: any = null;
  async function getChatStore() {
    if (!_chatStore) {
      const mod = await import("../../src/core/memory/ChatHistoryStore");
      _chatStore = mod.default;
      await _chatStore.initialize();
    }
    return _chatStore;
  }

  const ctx: BridgeContext = {
    getApi: () => ({
      chat: {
        addMessage: async (sessionId: string, soulId: string, role: string, content: string, metadata?: any) => {
          const store = await getChatStore();
          return store.addMessage(sessionId, soulId, role, content, metadata);
        },
        getMessages: async (sessionId: string) => {
          const store = await getChatStore();
          return store.getMessages(sessionId);
        },
        deleteSession: async () => {},
        updateSessionTitle: async (id: string, title: string) => {
          const store = await getChatStore();
          return store.updateSessionTitle(id, title);
        },
        updateMessage: async () => {},
      },
      agent: {
        // Return mock AI response directly.
        // The __LEADERO_MOCK_AI__ global is set by enableAIMock().
        // When no mock is configured, simulate an API error so that error-path
        // tests (e.g. invalid API key) can verify error feedback.
        execute: async (request: any) => {
          const __mock = (globalThis as any).__LEADERO_MOCK_AI__ as any;
          if (!__mock) {
            throw Object.assign(new Error("Invalid API key"), { code: "auth_error" });
          }
          if (__mock.error) {
            const e = new Error(__mock.error.message);
            (e as any).code = __mock.error.code;
            if (__mock.delay) await new Promise(r => setTimeout(r, __mock.delay));
            throw e;
          }
          if (__mock?.delay) await new Promise(r => setTimeout(r, __mock.delay));
          const resp: any = {
            content: __mock?.content || "",
            toolCalls: __mock?.toolCalls || [],
            usage: __mock?.usage,
            finishReason: __mock?.finishReason || "stop",
            actions: __mock?.actions || [],
            thinkingSteps: [],
            modelId: __mock?.modelId || "mock-model",
          };
          if (request?.onStream && resp.content) {
            request.onStream({ type: "content_delta", token: resp.content });
          }
          return resp;
        },
      },
      research: {
        start: async () => ({ report: { fullContent: "" } }),
        resume: async () => ({ report: { fullContent: "" } }),
        cancel: () => {},
        deleteSession: async () => {},
      },
      session: {
        getSession: async (id: string) => {
          const store = await getChatStore();
          return store.getSession(id);
        },
      },
      config: {
        getCustomInstructions: () => "",
      },
    }),
    notify: (channel: string, event: any) => {
      notifications.push({ channel, event });
    },
    getState: () => state,
    setState: (patch: Partial<BridgeState>) => {
      Object.assign(state, patch);
    },
    ensureSessionPersisted: async () => {
      if (!state.sessionPersisted) {
        const store = await getChatStore();
        const session = await store.getSession(state.sessionId).catch((): null => null);
        if (!session) {
          // Create session via createSession (not addMessage) to satisfy FK constraint
          await store.createSession(state.soulId, undefined, undefined, state.sessionId);
        }
        state.sessionPersisted = true;
      }
    },
    addSystemMessage: async (content: string) => {
      const api = ctx.getApi();
      await api.chat.addMessage(state.sessionId, state.soulId, "system", content);
      notifications.push({
        channel: "progress",
        event: { type: "system_message", sessionId: state.sessionId, content },
      });
    },
    isSidebarMode: () => false,
  };

  return { ctx, notifications, state };
}
