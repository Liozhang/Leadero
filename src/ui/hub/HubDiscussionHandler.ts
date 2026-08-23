/**
 * HubDiscussionHandler — discussion.* RPC handlers + 讨论事件订阅转发。
 *
 * 编排器只发 AgentEventBus（不持窗口引用）；本 handler 的订阅函数把
 * discussion:* 事件转发到 Hub iframe（流式身份阻断项的扇出侧）。
 */

import type { HubWindowBridge } from "./HubWindowBridge";
import { DISCUSSION_EVENTS } from "../../types/discussion";
import { agentEvents } from "../../core/agent/AgentEventBus";
import discussionOrchestrator from "../../core/discussion/DiscussionOrchestrator";
import discussionStore from "../../core/discussion/DiscussionStore";
import { toErrorMessage } from "../../utils/error";

export async function handleDiscussionRequest(
  bridge: HubWindowBridge,
  method: string,
  payload: any,
  id: string | number,
  source: Window,
): Promise<void> {
  let result: any = null;
  let error: string | null = null;

  try {
    switch (method) {
      case "discussion.create": {
        if (!Array.isArray(payload?.participants) || payload.participants.length < 2) {
          error = "discussion.create: participants (>=2 soulIds) required";
          break;
        }
        result = await discussionOrchestrator.create({
          participants: payload.participants,
          topicItemId: payload.topicItemId,
          topicText: payload.topicText,
          title: payload.title,
        });
        break;
      }

      case "discussion.quickStart": {
        if (!payload?.text) {
          error = "discussion.quickStart: text required";
          break;
        }
        result = await discussionOrchestrator.quickStart({
          text: payload.text,
          topicItemId: payload.topicItemId,
        });
        break;
      }

      case "discussion.list": {
        result = await discussionStore.listSessions();
        break;
      }

      case "discussion.get": {
        if (!payload?.sessionId) {
          error = "discussion.get: sessionId required";
          break;
        }
        result = await discussionStore.getSession(payload.sessionId);
        if (!result) error = "Discussion session not found";
        break;
      }

      case "discussion.getMessages": {
        if (!payload?.sessionId) {
          error = "discussion.getMessages: sessionId required";
          break;
        }
        result = await discussionStore.getMessages(
          payload.sessionId,
          payload.limit ?? 500,
        );
        break;
      }

      case "discussion.proceed": {
        if (!payload?.sessionId) {
          error = "discussion.proceed: sessionId required";
          break;
        }
        result = await discussionOrchestrator.proceed(
          payload.sessionId,
          payload.speakerSoulId,
        );
        break;
      }

      case "discussion.interject": {
        if (!payload?.sessionId || !payload?.content) {
          error = "discussion.interject: sessionId + content required";
          break;
        }
        result = await discussionOrchestrator.interject(
          payload.sessionId,
          payload.content,
        );
        break;
      }

      case "discussion.transitionPhase": {
        if (!payload?.sessionId || !payload?.phase) {
          error = "discussion.transitionPhase: sessionId + phase required";
          break;
        }
        await discussionOrchestrator.transitionPhase(
          payload.sessionId,
          payload.phase,
        );
        result = await discussionStore.getSession(payload.sessionId);
        break;
      }

      case "discussion.cancelTurn": {
        if (!payload?.sessionId) {
          error = "discussion.cancelTurn: sessionId required";
          break;
        }
        result = { cancelled: await discussionOrchestrator.cancelTurn(payload.sessionId) };
        break;
      }

      case "discussion.stop": {
        if (!payload?.sessionId) {
          error = "discussion.stop: sessionId required";
          break;
        }
        await discussionOrchestrator.stop(payload.sessionId);
        result = { stopped: true };
        break;
      }

      case "discussion.resume": {
        if (!payload?.sessionId) {
          error = "discussion.resume: sessionId required";
          break;
        }
        result = await discussionOrchestrator.resume(payload.sessionId);
        break;
      }

      case "discussion.setParticipants": {
        if (!payload?.sessionId || !Array.isArray(payload?.participants)) {
          error = "discussion.setParticipants: sessionId + participants required";
          break;
        }
        await discussionOrchestrator.setParticipants(
          payload.sessionId,
          payload.participants,
        );
        result = await discussionStore.getSession(payload.sessionId);
        break;
      }

      case "discussion.addParticipant": {
        if (!payload?.sessionId || !payload?.soulId) {
          error = "discussion.addParticipant: sessionId + soulId required";
          break;
        }
        result = await discussionOrchestrator.addParticipant(
          payload.sessionId,
          payload.soulId,
        );
        break;
      }

      case "discussion.removeParticipant": {
        if (!payload?.sessionId || !payload?.soulId) {
          error = "discussion.removeParticipant: sessionId + soulId required";
          break;
        }
        result = await discussionOrchestrator.removeParticipant(
          payload.sessionId,
          payload.soulId,
        );
        break;
      }

      case "discussion.setTurnOptions": {
        if (!payload?.sessionId) {
          error = "discussion.setTurnOptions: sessionId required";
          break;
        }
        await discussionOrchestrator.setTurnOptions(payload.sessionId, {
          autoAdvance: payload.autoAdvance,
          autoApproveSession: payload.autoApproveSession,
        });
        result = await discussionStore.getSession(payload.sessionId);
        break;
      }

      case "discussion.resolveApproval": {
        if (!payload?.sessionId || !payload?.approvalId || !payload?.decision) {
          error = "discussion.resolveApproval: sessionId + approvalId + decision required";
          break;
        }
        result = {
          resolved: await discussionOrchestrator.resolveApproval(
            payload.sessionId,
            payload.approvalId,
            payload.decision,
          ),
        };
        break;
      }

      case "discussion.intervene": {
        if (!payload?.sessionId) {
          error = "discussion.intervene: sessionId required";
          break;
        }
        result = await discussionOrchestrator.requestIntervention(
          payload.sessionId,
        );
        break;
      }

      case "discussion.generateSummary": {
        if (!payload?.sessionId) {
          error = "discussion.generateSummary: sessionId required";
          break;
        }
        result = await discussionOrchestrator.generateSummary(
          payload.sessionId,
        );
        break;
      }

      case "discussion.exportSummary": {
        if (!payload?.sessionId) {
          error = "discussion.exportSummary: sessionId required";
          break;
        }
        const session = await discussionStore.getSession(payload.sessionId);
        if (!session?.summary) {
          error = "No summary to export — generate it first";
          break;
        }
        if (payload.format === "note") {
          // 决策 10：Zotero 附注（复用 api.zotero.saveNote 的 markdown→HTML 管线）
          const { buildLeaderoAPI } = await import("../../bridge/LeaderoAPI");
          const api: any = buildLeaderoAPI();
          const note = await api.zotero.saveNote(
            `# ${session.title}\n\n${session.summary}`,
            session.topicItemId,
          );
          result = { saved: true, noteId: note.id };
        } else {
          // 决策 10：Markdown 导出（UI 复制到剪贴板）
          result = { markdown: `# ${session.title}\n\n${session.summary}` };
        }
        break;
      }

      case "discussion.createSoul": {
        // 决策 2：临时角色内联创建（SoulManager.addCustomSoul 落库，跨讨论可复用）
        const name = String(payload?.name ?? "").trim();
        const personality = String(payload?.personality ?? "").trim();
        if (!name || !personality) {
          error = "discussion.createSoul: name + personality required";
          break;
        }
        const { default: SoulManager } = await import("../../core/soul/SoulManager");
        const id = `disc-soul-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await SoulManager.addCustomSoul({
          id,
          name,
          personality,
          values: undefined,
          constraints: undefined,
          isPreset: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        result = { id, name };
        break;
      }

      case "discussion.delete": {
        if (!payload?.sessionId) {
          error = "discussion.delete: sessionId required";
          break;
        }
        await discussionOrchestrator.stop(payload.sessionId);
        // 删除竞态防护：stop 的 cancel 是异步生效——runTurn 的后处理（消息
        // 落库/状态推进）可能还在飞。有界等待引擎收尾后再删，超时则拒绝
        // 删除（比静默 FK 失败诚实）。
        const waitStart = Date.now();
        while (
          discussionOrchestrator.isRunning(payload.sessionId) &&
          Date.now() - waitStart < 8000
        ) {
          await new Promise((r) => setTimeout(r, 100));
        }
        if (discussionOrchestrator.isRunning(payload.sessionId)) {
          error = "Turn still winding down — try deleting again in a moment";
          break;
        }
        await discussionStore.deleteSession(payload.sessionId);
        // 资源回收：房间运行时 + engine 实例（factory Map 只增不减，
        // 不清理则每场讨论泄漏一个 AgentEngine）
        discussionOrchestrator.cleanupRoom(payload.sessionId);
        result = { deleted: true };
        break;
      }

      default:
        error = `Unknown discussion method: ${method}`;
    }
  } catch (e) {
    error = toErrorMessage(e);
  }

  bridge.respond(id, result, error, source);
}

/**
 * 订阅 AgentEventBus 的 discussion:* 事件并转发到 Hub iframe。
 * 返回退订函数（HubWindowBridge.destroy 时调用）。
 */
export function subscribeDiscussionEventsToBridge(
  bridge: HubWindowBridge,
): () => void {
  const forward = (event: string) => (data: any) => {
    bridge.sendNotifyToIframe(event, data);
  };

  const entries: Array<[string, (data: any) => void]> = [
    [DISCUSSION_EVENTS.SPEAKER_START, forward(DISCUSSION_EVENTS.SPEAKER_START)],
    [DISCUSSION_EVENTS.SPEAKER_END, forward(DISCUSSION_EVENTS.SPEAKER_END)],
    [DISCUSSION_EVENTS.PHASE_CHANGE, forward(DISCUSSION_EVENTS.PHASE_CHANGE)],
    [DISCUSSION_EVENTS.STATUS_CHANGE, forward(DISCUSSION_EVENTS.STATUS_CHANGE)],
    [DISCUSSION_EVENTS.MESSAGE_SAVED, forward(DISCUSSION_EVENTS.MESSAGE_SAVED)],
    [DISCUSSION_EVENTS.TURN_ERROR, forward(DISCUSSION_EVENTS.TURN_ERROR)],
    [DISCUSSION_EVENTS.APPROVAL_REQUEST, forward(DISCUSSION_EVENTS.APPROVAL_REQUEST)],
    [DISCUSSION_EVENTS.TURN_PROGRESS, forward(DISCUSSION_EVENTS.TURN_PROGRESS)],
  ];

  for (const [event, handler] of entries) {
    agentEvents.on(event, handler);
  }

  return () => {
    for (const [event, handler] of entries) {
      agentEvents.off(event, handler);
    }
  };
}
