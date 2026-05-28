/**
 * mockBridgeContext — shared factory for scenario tests.
 *
 * Creates a lightweight BridgeContext mock with:
 * - notifications array: records all notify() calls
 * - state: mutable BridgeState
 * - api: mock LeaderoAPI with sinon stubs
 */

import sinon from "sinon";
import type { BridgeState, BridgeContext } from "../../src/bridge/handlers/BridgeContext";

// ── BridgeState defaults ──

const defaultState: BridgeState = {
  sessionId: "test-session-1",
  soulId: "default",
  sessionPersisted: true,
  steeringQueue: [],
  activeResearchSessionId: null,
  isSidebarMode: false,
};

// ── Mock API factory ──

export interface MockApi {
  chat: {
    addMessage: sinon.SinonStub;
    getMessages: sinon.SinonStub;
    deleteSession: sinon.SinonStub;
    updateSessionTitle: sinon.SinonStub;
    updateMessage: sinon.SinonStub;
  };
  agent: {
    execute: sinon.SinonStub;
  };
  research: {
    start: sinon.SinonStub;
    resume: sinon.SinonStub;
    cancel: sinon.SinonStub;
    deleteSession: sinon.SinonStub;
  };
  session: {
    getSession: sinon.SinonStub;
  };
  config: {
    getCustomInstructions: sinon.SinonStub;
  };
}

export function createMockApi(overrides?: Partial<MockApi>): MockApi {
  return {
    chat: {
      addMessage: sinon.stub().resolves({ id: "msg-1" }),
      getMessages: sinon.stub().resolves([]),
      deleteSession: sinon.stub().resolves(),
      updateSessionTitle: sinon.stub().resolves(),
      updateMessage: sinon.stub().resolves(),
      ...overrides?.chat,
    },
    agent: {
      execute: sinon.stub().resolves({
        content: "AI response",
        actions: [],
        thinkingSteps: [],
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
      }),
      ...overrides?.agent,
    },
    research: {
      start: sinon.stub().resolves({ report: { fullContent: "research report" } }),
      resume: sinon.stub().resolves({ report: { fullContent: "resumed report" } }),
      cancel: sinon.stub(),
      deleteSession: sinon.stub().resolves(),
      ...overrides?.research,
    },
    session: {
      getSession: sinon.stub().resolves({ id: "test-session-1", context: {} }),
      ...overrides?.session,
    },
    config: {
      getCustomInstructions: sinon.stub().returns(""),
      ...overrides?.config,
    },
  };
}

// ── Notification record ──

export interface NotificationRecord {
  channel: "progress" | "stream";
  event: any;
}

// ── Mock Context factory ──

export interface MockContextBundle {
  ctx: BridgeContext;
  notifications: NotificationRecord[];
  state: BridgeState;
  api: MockApi;
}

export function createMockContext(overrides?: {
  state?: Partial<BridgeState>;
  api?: Partial<MockApi>;
  sidebarMode?: boolean;
}): MockContextBundle {
  const state: BridgeState = { ...defaultState, ...overrides?.state };
  const api = createMockApi(overrides?.api);
  const notifications: NotificationRecord[] = [];
  const _sidebarMode = overrides?.sidebarMode ?? false;

  const ctx: BridgeContext = {
    getApi: () => api as any,
    notify: (channel: "progress" | "stream", event: any) => {
      notifications.push({ channel, event });
    },
    getState: () => state,
    setState: (patch: Partial<BridgeState>) => {
      Object.assign(state, patch);
    },
    ensureSessionPersisted: async () => {
      if (!state.sessionPersisted) {
        const session = await api.session.getSession(state.sessionId).catch(() => null);
        if (!session) {
          await api.chat.addMessage(state.sessionId, state.soulId, "system", "Session created");
        }
        state.sessionPersisted = true;
      }
    },
    addSystemMessage: async (content: string) => {
      await api.chat.addMessage(state.sessionId, state.soulId, "system", content);
      notifications.push({
        channel: "progress",
        event: { type: "system_message", sessionId: state.sessionId, content },
      });
    },
    isSidebarMode: () => _sidebarMode,
  };

  return { ctx, notifications, state, api };
}

// ── Helpers ──

/** Find notifications by type */
export function findNotifications(bundle: MockContextBundle, type: string): NotificationRecord[] {
  return bundle.notifications.filter((n) => n.event?.type === type);
}

/** Get the last notification of a given type */
export function lastNotification(bundle: MockContextBundle, type: string): NotificationRecord | undefined {
  const matches = findNotifications(bundle, type);
  return matches[matches.length - 1];
}
