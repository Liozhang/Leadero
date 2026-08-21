/**
 * methodHandlers — ChatWindowBridge.handleRequest 的 API 查询 handler 表。
 *
 * 背景：原 handleRequest 内联了一个 ~290 行、57 个 case 的 switch，把
 * leaderoAPI 的表面复制了一份——每加一个 API 方法都要在 buildLeaderoAPI()
 * 和 switch 里各登记一次，漏一处就是静默的 "Unknown method"。
 * 本模块把 case 体平移为表驱动：handler = (payload, api, ctx) => Promise<any>，
 * handleRequest 只剩查表 + 统一错误通道。
 *
 * 与动作类 handler（buildHandlerMap 生成，fire-and-forget）的分工不变：
 * 本表只承载「有返回值的查询类」方法。
 *
 * 注意：leaderoAPI 的类型是 LeaderoAPI（bridge/types.ts），但方法表面众多，
 * 这里用宽松的 any 读取以保持平移忠实度；新增方法时在 buildLeaderoAPI()
 * 与本表各登记一次（与 switch 时代一致）。
 */

import { replaceUndefined } from "./PostMessageBridge";

export interface MethodHandlerCtx {
  /** 当前 soul（chat.createSession 默认值 / context.getInfo 兜底） */
  soulId: string;
  /** 当前会话（context.getInfo 兜底） */
  sessionId: string;
  /** toast 转发目标（独立窗口 iframe；null = 侧栏模式无转发） */
  iframeWin: Window | null;
}

export type MethodHandler = (
  payload: any,
  api: any,
  ctx: MethodHandlerCtx,
) => Promise<any>;

export const METHOD_HANDLERS: Record<string, MethodHandler> = {
  // ── chat.* ──
  "chat.listSessions": async (p, api) => api.chat.listSessions(p?.soulId),
  "chat.listSessionsPaged": async (p, api) =>
    api.chat.listSessionsPaged(p?.soulId, {
      limit: p?.limit,
      offset: p?.offset,
    }),
  "chat.createSession": async (p, api, ctx) =>
    api.chat.createSession(p?.soulId || ctx.soulId, p?.context),
  "chat.deleteSession": async (p, api) => {
    await api.chat.deleteSession(p?.id);
    return { success: true };
  },
  "chat.getMessages": async (p, api) => api.chat.getMessages(p?.sessionId),
  "chat.searchSessions": async (p, api) =>
    api.chat.searchSessions(p?.query, p?.soulId),
  "chat.updateSessionTitle": async (p, api) => {
    await api.chat.updateSessionTitle(p?.id, p?.title);
    return { success: true };
  },
  "chat.addMessage": async (p, api) =>
    api.chat.addMessage(
      p?.sessionId,
      p?.soulId,
      p?.role,
      p?.content,
      p?.metadata,
    ),
  "chat.clearSessionMessages": async (p, api) => {
    await api.chat.clearSessionMessages(p?.sessionId);
    return { success: true };
  },
  "chat.updateMessage": async (p, api) =>
    api.chat.updateMessage(p?.id, p?.newContent),
  "chat.searchMessages": async (p, api) =>
    api.chat.searchMessages(p?.sessionId, p?.query),

  // ── soul.* ──
  "soul.list": async (_p, api) => api.soul.list(),
  "soul.getActive": async (_p, api) => api.soul.getActive(),
  "soul.switchSoul": async (p, api) => api.soul.switchSoul(p?.id),

  // ── agent.* ──
  "agent.listAgents": async (_p, api) => api.agent.listAgents(),
  "agent.updateAgent": async (p, api) =>
    api.agent.updateAgent(p?.id, p?.patch),

  // ── session.* ──
  "session.getSession": async (p, api) => api.session.getSession(p?.id),
  "session.toggleSessionPin": async (p, api) =>
    api.session.toggleSessionPin(p?.id),

  // ── config.* ──
  "config.getAllProviders": async (_p, api) => api.config.getAllProviders(),
  "config.getModelsByProvider": async (p, api) =>
    api.config.getModelsByProvider(p?.providerId),
  "config.getModelForFeature": async (p, api) =>
    api.config.getModelForFeature(p?.feature),
  "config.setModelForFeature": async (p, api) => {
    api.config.setModelForFeature(p?.feature, p?.modelId);
    return { success: true };
  },
  "config.testApiKey": async (p, api) =>
    api.config.testApiKey(p?.providerId, p?.apiKey),
  "config.setApiKeyForProvider": async (p, api) => {
    api.config.setApiKeyForProvider(p?.providerId, p?.apiKey);
    return { success: true };
  },
  "config.openPreferences": async (_p, api) => {
    api.config.openPreferences();
    return { success: true };
  },

  // ── hub.* ──
  // 通用 Hub 深链（融合 Stage 2 T2.1）：任何持有 bridge 的面（Chat 窗口/
  // 侧栏）都可打开/聚焦 Hub 并落到指定 tab。config.openPreferences 是只落
  // settings 的特例；此处泛化 tab/section/openPalette，另带 discuss 深链
  // seedSessionId（HubRoot 写入 discussSeedAtom，DiscussPane 消费）。
  "hub.open": async (payload) => {
    const { hubWindowManager } = await import("../ui/hub/HubWindowManager");
    await hubWindowManager.openHub();
    const tab =
      typeof payload?.tab === "string" && payload.tab ? payload.tab : "home";
    hubWindowManager.getBridge()?.setActiveTab(
      tab,
      Boolean(payload?.openPalette),
      typeof payload?.section === "string" ? payload.section : undefined,
      typeof payload?.seedSessionId === "string"
        ? payload.seedSessionId
        : undefined,
    );
    return { opened: true };
  },

  // ── discussion.*（chat 桥转发；Hub 桥走 HubDiscussionHandler 直连） ──
  // 融合 Stage 2 T2.2：Chat 窗口/侧栏的 /discuss 命令经此升级当前会话为
  // 多角色讨论。orchestrator 直连（与 HubDiscussionHandler 同源单例）。
  "discussion.createFromChat": async (p) => {
    const { discussionOrchestrator } = await import(
      "../core/discussion/DiscussionOrchestrator"
    );
    return discussionOrchestrator.createFromChat({
      chatSessionId: p?.chatSessionId,
    });
  },

  // ── model.* ──
  "model.list": async (_p, api) => api.model.list(),

  // ── tools.* ──
  "tools.list": async (_p, api) => api.tools.list(),

  // ── prompt.* ──
  "prompts.list": async (_p, api) => api.prompts.list(),

  // ── prefs.* ──
  "prefs.get": async (p, api) => api.prefs.get(p?.key),
  "prefs.getDynamic": async (p, api) => api.prefs.getDynamic(p?.key),
  "prefs.setDynamic": async (p, api) => {
    api.prefs.setDynamic(p?.key, p?.value);
    return { success: true };
  },

  // ── cost.* ──
  "cost.getTotal": async (p, api) => api.cost.getTotal(p?.sessionId),

  // ── context.* ──
  "context.getInfo": async (p, api, ctx) => {
    const sid = p?.sessionId || ctx.sessionId;
    const { buildContextInfo } = await import("../core/agent/ContextInfo");
    return buildContextInfo(sid, ctx.soulId);
  },

  // ── image.* ──
  "image.saveToFile": async (p, api) =>
    api.image.saveToFile(p?.content, p?.filename),
  "image.openInSystem": async (p, api) => {
    await api.image.openInSystem(p?.content, p?.ext);
    return { success: true };
  },

  // ── zotero.* ──
  "zotero.getSelectedItems": async (_p, api) => api.zotero.getSelectedItems(),
  "zotero.saveNote": async (p, api) =>
    api.zotero.saveNote(p?.content, p?.parentId),
  "zotero.searchLibrary": async (p, api) =>
    api.zotero.searchLibrary(p?.query, p?.maxResults),

  // ── research.* ──
  "research.listPausedSessions": async (_p, api) =>
    api.research.listPausedSessions(),

  // ── note.* ──
  "note.listVersions": async (p, api) =>
    api.note.listVersions(p?.noteId, p?.limit),
  "note.getVersion": async (p, api) => api.note.getVersion(p?.versionId),
  "note.restoreVersion": async (p, api) =>
    api.note.restoreVersion(p?.versionId),

  // ── translate.* ──
  "translate.translateText": async (p, api) => api.translate.translateText(p),

  // ── tasks.* ──
  "tasks.list": async (_p, api) => api.tasks.list(),
  "tasks.cancel": async (p) => {
    // 原实现通过 getDefaultOrchestrator(taskRegistry) 直接调用，避免在
    // 每个 handler 里重复装配。保持与原 switch 一致的直接调用。
    const { getDefaultOrchestrator } = await import(
      "../core/agent/AgentOrchestrator"
    );
    const taskRegistry = (await import("../core/agent/TaskRegistry")).default;
    return getDefaultOrchestrator(taskRegistry).cancel(p.taskId);
  },
  "tasks.markNotified": async (p) => {
    const taskRegistry = (await import("../core/agent/TaskRegistry")).default;
    taskRegistry.update(p.taskId, { notified: true });
    return { marked: true };
  },

  // ── toast — 转发到 iframe（独立窗口）─ 无 iframe 时静默（侧栏 toast 由宿主走 toast 系统）
  toast: async (payload, _api, ctx) => {
    if (ctx.iframeWin) {
      try {
        ctx.iframeWin.postMessage(
          { type: "leadero-toast", payload: replaceUndefined(payload) },
          "*",
        );
      } catch (e) {
        Zotero.debug(
          "[Leadero] ChatWindowBridge: forward toast to iframe failed: " + e,
        );
      }
    }
    return { success: true };
  },

  // ── datasource.* ──
  "datasource.pickFile": async (p, api) => api.datasource.pickFile(p),

  // ── crossDomain.* ──
  "crossDomain.createSession": async (p, api) =>
    api.crossDomain.createSession(p?.problem, p?.hints),
  "crossDomain.startAnalysis": async (p, api) =>
    api.crossDomain.startAnalysis(p?.sessionId),
  "crossDomain.sendMessage": async (p, api) =>
    api.crossDomain.sendMessage(p?.sessionId, p?.content),
  "crossDomain.getSessions": async (_p, api) => api.crossDomain.getSessions(),
  "crossDomain.getSessionHistory": async (p, api) =>
    api.crossDomain.getSessionHistory(p?.sessionId),
  "crossDomain.deleteSession": async (p, api) =>
    api.crossDomain.deleteSession(p?.sessionId),
  "crossDomain.saveEntity": async (p, api) =>
    api.crossDomain.saveEntity(p?.sessionId, p?.candidateId),

  // ── render.* — async citation rendering for the chat/report Markdown view ──
  "render.citations": async (p, api) =>
    api.render.citations(p?.itemIds, p?.style),

  // ── (Author, Year) citation-click resolution → item(s) for navigation ──
  "citations.resolveAuthorYear": async (p, api) =>
    api.citations.resolveAuthorYear(p?.author, p?.year),
  "settings.getCitationStyles": async (_p, api) =>
    api.settings.getCitationStyles(),
};
