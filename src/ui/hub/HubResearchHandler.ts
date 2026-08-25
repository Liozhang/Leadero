/**
 * HubResearchHandler — research.* RPC handlers extracted from HubWindowBridge.
 */

import type { HubWindowBridge } from "./HubWindowBridge";
import {
  getEngine,
  adaptProgressEvent,
  extractReport,
} from "./HubWindowBridge";
import { buildLeaderoAPI } from "../../bridge/LeaderoAPI";
import { toErrorMessage } from "../../utils/error";
import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../typings/i10n";
import {
  listSessions as ppListSessions,
  getSession as ppGetSession,
  deleteSession as ppDeleteSession,
} from "../../core/pipeline/PipelinePersistence";
import { toResearchSessionSummary } from "../../core/pipeline/sessionAdapters";

export async function handleResearchRequest(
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
      case "research.listSessions": {
        const sessions = await ppListSessions("research-task");
        result = (sessions as any[]).map(toResearchSessionSummary);
        break;
      }
      case "research.start": {
        const engine = await getEngine();
        const config = payload || {};

        if (bridge._researchInProgress || engine.isRunning()) {
          bridge.sendNotifyToIframe("research.error", {
            sessionId: bridge.activeResearchSessionId,
            error: "already_running",
          });
          result = { rejected: true };
          break;
        }
        bridge._researchInProgress = true;

        try {
          const { researchTaskPreset } =
            await import("../../core/pipeline/presets/research-task");

          const sessionId = engine.generateSessionId("research-task");
          bridge.activeResearchSessionId = sessionId;

          bridge.respond(id, { started: true, sessionId }, null, source);

          engine
            .startPipeline(
              researchTaskPreset,
              config,
              (event: any) => {
                if (event?.sessionId && !bridge.activeResearchSessionId) {
                  bridge.activeResearchSessionId = event.sessionId;
                }
                bridge.sendNotifyToIframe(
                  "research.progress",
                  adaptProgressEvent(event),
                );
              },
              sessionId,
            )
            .then((pipelineResult: any) => {
              bridge.activeResearchSessionId = null;
              bridge._researchInProgress = false;

              if (pipelineResult?.rejected || pipelineResult?.data?.error) {
                bridge.sendNotifyToIframe("research.error", {
                  sessionId: pipelineResult?.sessionId || sessionId,
                  error:
                    pipelineResult?.data?.error ||
                    getString("research-pipeline-failed"),
                });
                return;
              }

              const report = extractReport(pipelineResult);
              if (report?.fullContent) {
                bridge.sendNotifyToIframe("research.completed", {
                  sessionId: pipelineResult.sessionId,
                  report,
                });
              } else {
                bridge.sendNotifyToIframe("research.paused", {
                  sessionId: pipelineResult?.sessionId || sessionId,
                });
              }
            })
            .catch((e: any) => {
              bridge.activeResearchSessionId = null;
              bridge._researchInProgress = false;
              bridge.sendNotifyToIframe("research.error", {
                sessionId,
                error: toErrorMessage(e) || getString("research-pipeline-failed"),
              });
            });
        } catch (prepErr: any) {
          bridge._researchInProgress = false;
          bridge.activeResearchSessionId = null;
          bridge.sendNotifyToIframe("research.error", {
            sessionId: null,
            error:
              toErrorMessage(prepErr) ||
              getString("research-pipeline-failed"),
          });
          result = { rejected: true };
          break;
        }

        return; // Skip unified sendResponse
      }
      case "research.cancel": {
        const sid = payload?.sessionId ?? bridge.activeResearchSessionId;
        if (!sid) {
          error = "No active research session";
          break;
        }
        bridge.activeResearchSessionId = null;
        bridge._researchInProgress = false;
        const engine = await getEngine();
        await engine.cancel(sid);
        bridge.sendNotifyToIframe("research.paused", { sessionId: sid });
        result = { success: true };
        break;
      }
      case "research.resume": {
        const sid = payload?.sessionId;
        if (!sid) {
          error = "sessionId is required";
          break;
        }

        const engine = await getEngine();

        if (bridge._researchInProgress || engine.isRunning()) {
          bridge.sendNotifyToIframe("research.error", {
            sessionId: bridge.activeResearchSessionId,
            error: "already_running",
          });
          result = { rejected: true };
          break;
        }
        bridge._researchInProgress = true;

        bridge.activeResearchSessionId = sid;

        bridge.respond(
          id,
          { started: true, sessionId: sid },
          null,
          source,
        );

        engine
          .resumePipeline(sid, (event: any) => {
            bridge.sendNotifyToIframe(
              "research.progress",
              adaptProgressEvent(event),
            );
          })
          .then((pipelineResult: any) => {
            bridge.activeResearchSessionId = null;
            bridge._researchInProgress = false;

            if (pipelineResult?.rejected || pipelineResult?.data?.error) {
              bridge.sendNotifyToIframe("research.error", {
                sessionId: sid,
                error:
                  pipelineResult?.data?.error ||
                  "Resume failed (no error detail)",
              });
              return;
            }

            const report = extractReport(pipelineResult);
            if (report?.fullContent) {
              bridge.sendNotifyToIframe("research.completed", {
                sessionId: sid,
                report,
              });
            } else {
              bridge.sendNotifyToIframe("research.paused", { sessionId: sid });
            }
          })
          .catch((e: any) => {
            bridge.activeResearchSessionId = null;
            bridge._researchInProgress = false;
            bridge.sendNotifyToIframe("research.error", {
              sessionId: sid,
              error: toErrorMessage(e),
            });
          });

        return; // Skip unified sendResponse
      }
      case "research.deleteSession": {
        const deleteSid = payload?.sessionId;
        if (!deleteSid) {
          error = "sessionId is required";
          break;
        }
        await ppDeleteSession(deleteSid);
        result = { success: true };
        break;
      }
      case "research.getCollections": {
        const cols = await (Zotero as any).Collections.getByLibrary(
          (Zotero as any).Libraries.userLibraryID,
        );
        result = (cols || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          itemCount: c.getChildItems?.()?.length ?? 0,
          parentId: c.parentID ?? null,
        }));
        break;
      }
      case "research.openCollection": {
        const collectionId = payload?.collectionId;
        if (!collectionId) {
          error = "collectionId is required";
          break;
        }
        const collection = (Zotero as any).Collections.get(collectionId);
        if (!collection) {
          error = "Collection not found";
          break;
        }
        const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
        if (zoteroPane) {
          zoteroPane.collectionsView.selectCollection(collection.id);
        }
        result = { success: true };
        break;
      }
      case "research.openItem": {
        const itemId = payload?.itemId;
        if (!itemId) {
          error = "itemId is required";
          break;
        }
        const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
        if (zoteroPane) {
          zoteroPane.selectItems([itemId]);
        }
        result = { success: true };
        break;
      }
      case "research.addToFollowing": {
        const sessionId = payload?.sessionId;
        if (!sessionId) {
          error = "sessionId is required";
          break;
        }
        try {
          const { default: store } =
            await import("../../core/discovery/DomainEntityStore");
          const topicName =
            payload?.topicName || `Research ${sessionId.slice(0, 8)}`;
          const keywords = payload?.keywords || [];
          const field = payload?.field || "";
          const scope = field ? field : "";
          const domain = await store.createDomain({
            name: topicName,
            seedKeywords: keywords,
            scope,
          });
          if (domain.collection_id && payload?.researchCollectionId) {
            try {
              const researchCol = Zotero.Collections.get(
                payload.researchCollectionId,
              );
              if (researchCol) {
                researchCol.parentID = domain.collection_id;
                await researchCol.saveTx();
              }
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
              // reparent 失败非致命
            }
          }
          const session = await ppGetSession(sessionId);
          // session 存在即持久化 addedToDomainId——config 为 null 时旧代码整块跳过，
          // 标记丢失导致重开视图后按钮复活、重复建域（2026-08-24 截图审计实锤案例）。
          if (session) {
            const { default: MemoryStore } =
              await import("../../core/memory/MemoryStore");
            const updatedConfig = {
              ...session.config,
              addedToDomainId: domain.id,
            };
            await MemoryStore.create({
              id: `pipeline-${sessionId}`,
              soulId: "pipeline-sessions",
              tier: "facts",
              key: "session",
              content: JSON.stringify({ ...session, config: updatedConfig }),
              timestamp: Date.now(),
            });
          }
          const api = buildLeaderoAPI();
          const headline = topicName;
          const body = api.locale.getString(
            "research-add-to-following-success",
          );
          const pw = (Zotero as any).getMainWindow?.()?.document?.defaultView;
          if (pw) {
            (pw as any).Zotero?.progressWindow?.({
              closeOnClick: true,
              headline,
              body,
            });
          }
          result = { success: true, domainId: domain.id };
        } catch (err: any) {
          error = err?.message || String(err);
        }
        break;
      }
    }
  } catch (e: any) {
    error = toErrorMessage(e);
  }

  bridge.respond(id, result, error, source);
}
