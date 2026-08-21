/**
 * Hook to subscribe to progress events from the backend.
 * In iframe mode: events arrive via PostMessageBridge ('progress' channel).
 * In legacy mode: events arrive via BridgeTransport ('progress' channel).
 */

import { useEffect, useCallback, useRef } from "react";
import { runningInIframe } from "../utils/bridge";
import { getString } from "../utils/locale";
import { getStore } from "../store";
import {
  messagesAtom,
  isExecutingAtom,
  progressStepsAtom,
  zoteroSelectionAtom,
  zoteroCollectionAtom,
  addToastAtom,
  activeSessionIdAtom,
  activeSoulIdAtom,
  streamingContentAtom,
  isStreamingAtom,
  pendingAssistantAtom,
} from "../atoms/chat";
import {
  executionStateAtom,
  approvalStateAtom,
  continuationStateAtom,
  reviewCardStateAtom,
  DEFAULT_APPROVAL_STATE,
  DEFAULT_CONTINUATION_STATE,
  undoStateAtom,
  bypassModeActiveAtom,
} from "../atoms/agent";
import type { ProgressStep } from "../atoms/chat";

/** Sort steps by completedAt if available; preserve original order otherwise. */
function sortStepsByTime(steps: ProgressStep[]): ProgressStep[] {
  const hasAnyTimestamp = steps.some((s) => s.completedAt != null);
  if (!hasAnyTimestamp) return steps;
  return [...steps].sort((a, b) => {
    const ta = a.completedAt ?? Number.MAX_SAFE_INTEGER;
    const tb = b.completedAt ?? Number.MAX_SAFE_INTEGER;
    if (ta !== tb) return ta - tb;
    return 0;
  });
}
import { dashboardFocusAtom, mapToolToFocus } from "../atoms/dashboardAtom";
import { prefsGetDynamic } from "../utils/prefsHelpers";
import { researchStateAtom, researchProgressAtom, researchUsageAtom, interruptRequestAtom, userInterventionsAtom } from "../atoms/research";
import { sessionsAtom, sidebarVisibleAtom } from "../atoms/sidebar";
import type { ResearchProgressSummary } from "../atoms/research";
import type { ChatMessage } from "../../types/chat";

export function useProgressEvents(sessionId: string) {
  const store = getStore();

  // Use a ref for sessionId so the subscription never re-subscribes on
  // session changes.  This eliminates the gap window where events are lost
  // during un-subscribe / re-subscribe (Issue #2).
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;

  const handleProgress = useCallback((event: any) => {
    // BridgeTransport delivers { type, info, sessionId, error, ... } directly
    // CustomEvent delivers { type, info } in event.detail
    const detail = event?.detail ?? event;
    const { type, info, metadata } = detail || {};

    // Filter by sessionId (ignore events from other sessions).
    // All events from ChatWindowBridge carry sessionId; events without
    // sessionId are let through for backward compatibility only.
    // Issue #1: Always allow execution_end and error events through so
    // the UI never gets permanently stuck in executing state.
    const eventSessionId = detail?.sessionId;
    const currentSessionId = sessionIdRef.current;
    const isCritical = type === "execution_end" || type === "error";
    if (
      !isCritical &&
      eventSessionId != null &&
      eventSessionId !== "" &&
      eventSessionId !== currentSessionId
    )
      return;

    switch (type) {
      case "execution_start": {
        store.set(isExecutingAtom, true);
        store.set(executionStateAtom, "thinking");
        store.set(progressStepsAtom, []);
        store.set(streamingContentAtom, "");
        store.set(isStreamingAtom, false);
        store.set(pendingAssistantAtom, null);
        // Transition from paused to executing for research
        const currentResearch = store.get(researchStateAtom);
        if (currentResearch?.phase === "paused") {
          store.set(researchStateAtom, {
            ...currentResearch,
            phase: "executing" as const,
          });
        }
        // Read bypass mode state — drives the warning chip near chat input.
        // Reflects PermissionManager semantics: bypass is only active when
        // bypassMode=true AND (kind="all" OR whitelist is non-empty).
        // Best-effort: failure leaves the chip hidden, not a crash.
        Promise.all([
          prefsGetDynamic("security.bypassMode"),
          prefsGetDynamic("security.bypassModeKind"),
          prefsGetDynamic("security.bypassWhitelist"),
        ])
          .then(([mode, kind, whitelist]) => {
            if (mode !== true) {
              store.set(bypassModeActiveAtom, false);
              return;
            }
            if (kind === "all") {
              store.set(bypassModeActiveAtom, true);
              return;
            }
            let active: boolean;
            try {
              const parsed = JSON.parse(whitelist ?? "[]");
              active = Array.isArray(parsed) && parsed.length > 0;
            } catch (e) {
              Zotero.debug("[Leadero] useProgressEvents: " + e);
              active = false;
            }
            store.set(bypassModeActiveAtom, active);
          })
          .catch(() => {});
        break;
      }

      case "iteration": {
        // Set execution state based on iteration info status
        if (info?.status === "executing") {
          store.set(executionStateAtom, "executing");
        } else if (info?.status === "thinking") {
          store.set(executionStateAtom, "thinking");
        } else if (info?.status === "responding") {
          store.set(executionStateAtom, "responding");
        }

        // Build steps for this iteration event.
        // Always push a thinking step when status is 'thinking' to serve as
        // an anchor for the 'executing' replace logic.  Without this anchor,
        // consecutive 'executing' events append instead of replacing, causing
        // duplicate tool cards.
        const newSteps: ProgressStep[] = [];
        if (info.thinking) {
          newSteps.push({ type: "thinking", content: info.thinking });
        } else if (info?.status === "thinking") {
          // No thinking text, but still add an anchor step so the 'executing'
          // replace logic can find it.  Use a short placeholder that the
          // LiveProgress component will render as a minimal spinner row.
          newSteps.push({ type: "thinking", content: "…" });
        }
        if (info.tools && Array.isArray(info.tools)) {
          for (const tool of info.tools) {
            newSteps.push({
              type: "tool",
              content: tool.name || "tool",
              name: tool.name,
              success: tool.success,
              args: tool.arguments,
              result: tool.result,
              completedAt: tool.completedAt,
            });
            // Populate ReviewCard when literature search returns articles
            if (
              tool.name === "search-online-papers" &&
              tool.success &&
              tool.result?.articles
            ) {
              store.set(reviewCardStateAtom, {
                visible: true,
                articles: tool.result.articles.map((a: any) => ({
                  title: a.title,
                  authors: a.authors,
                  year: a.year,
                  source: a.source,
                  doi: a.doi,
                  citedBy: a.citationCount,
                  abstract: a.abstract,
                  url: a.url,
                })),
                selectedIndices: new Set<number>(),
              });
            }
            // Dashboard focus: map tool result to visualization
            if (tool.success && tool.result) {
              const focus = mapToolToFocus(tool.name, tool.result);
              if (focus) store.set(dashboardFocusAtom, focus);
            }
          }
        }
        if (info.compaction) {
          newSteps.push({ type: "system", content: info.compaction });
        }
        // Accumulate steps across iterations:
        // - 'thinking' status starts a new iteration block → append to existing
        // - 'executing' status updates the current iteration block → replace from last thinking step
        // - 'responding' status is the final step → no steps to add
        store.set(progressStepsAtom, (prev: ProgressStep[]) => {
          if (info?.status === "thinking") {
            // New iteration: append the thinking step
            const updated = [...prev, ...newSteps];
            // Cap at 20 entries to prevent unbounded growth
            const capped = updated.length > 20 ? updated.slice(-20) : updated;
            // Safety net: sort by completedAt if available, preserving stable order otherwise
            return sortStepsByTime(capped);
          }

          if (info?.status === "executing") {
            // Update current iteration: find where the last thinking step started
            // and replace from there with the latest snapshot.
            let replaceIdx = prev.length;
            for (let i = prev.length - 1; i >= 0; i--) {
              if (prev[i].type === "thinking") {
                replaceIdx = i;
                break;
              }
            }
            if (replaceIdx === prev.length) {
              // No thinking anchor found (edge case: first event was executing).
              // Replace the entire array to prevent accumulation / duplication.
              const replaced = newSteps.length > 20 ? newSteps.slice(-20) : newSteps;
              return sortStepsByTime(replaced);
            }
            const updated = [...prev.slice(0, replaceIdx), ...newSteps];
            const capped = updated.length > 20 ? updated.slice(-20) : updated;
            return sortStepsByTime(capped);
          }

          // For 'responding' or other statuses, don't add steps
          return prev;
        });
        break;
      }

      case "execution_end": {
        // Snapshot current streaming/progress before clearing so the UI can
        // continue displaying content until reloadMessages delivers the real message.
        const snapStreaming = store.get(streamingContentAtom);
        const snapSteps = store.get(progressStepsAtom);
        // Use event's session to avoid cross-session contamination when
        // execution_end bypasses the session filter (isCritical).
        const snapSession = eventSessionId || sessionIdRef.current;

        // Set pending placeholder regardless of session — it bridges the gap
        // for when the user switches back to the session that just ended.
        if (snapStreaming || snapSteps.length > 0) {
          store.set(pendingAssistantAtom, {
            content: snapStreaming,
            timeline: snapSteps,
            sessionId: snapSession,
          });
        }

        // Only reset execution atoms for the CURRENT session.
        // Without this guard, session B's execution_end would clear session A's
        // spinner/progress — a cross-session UI override bug.
        const isCurrentSession =
          !eventSessionId || eventSessionId === currentSessionId;
        if (!isCurrentSession) break;

        // Reset UI state IMMEDIATELY so the user never sees a stuck spinner,
        // even if reloadMessages fails (e.g. bridge destroyed mid-request).
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, "idle");
        store.set(progressStepsAtom, []);
        store.set(reviewCardStateAtom, null);
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        store.set(bypassModeActiveAtom, false);
        store.set(streamingContentAtom, "");
        store.set(isStreamingAtom, false);
        // M-31: a stream that ended via error/abort never sends stream_end —
        // stop the 150ms flush timer here too, not only in the stream handler.
        if (flushTimerRef.current) {
          clearInterval(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        // execution_end fires after every agent step, so only clear when
        // research was actually in 'executing' phase (not during mid-step ends).
        const endResearch = store.get(researchStateAtom);
        if (endResearch?.phase === "executing") {
          store.set(researchStateAtom, null);
          store.set(researchProgressAtom, {
            version: 0,
            phaseEvents: [],
            latestDetail: "",
            stage: "",
            dimensions: [],
            sections: [],
            toolCallCount: 0,
          });
        } else if (!endResearch) {
          store.set(researchProgressAtom, {
            version: 0,
            phaseEvents: [],
            latestDetail: "",
            stage: "",
            dimensions: [],
            sections: [],
            toolCallCount: 0,
          });
        }
        // Reload messages in the background — LiveProgress tool cards will
        // appear on the next render cycle, which is still fast enough to
        // avoid the "disappear → reappear" flash.
        reloadMessages(store, sessionIdRef.current);
        break;
      }

      case "error": {
        // Snapshot for pending placeholder (same as execution_end)
        const errStreaming = store.get(streamingContentAtom);
        const errSteps = store.get(progressStepsAtom);
        const errSession = eventSessionId || sessionIdRef.current;

        if (errStreaming || errSteps.length > 0) {
          store.set(pendingAssistantAtom, {
            content: errStreaming,
            timeline: errSteps,
            sessionId: errSession,
          });
        }

        // Only reset execution atoms for the CURRENT session.
        const isCurrentSession =
          !eventSessionId || eventSessionId === currentSessionId;
        if (!isCurrentSession) break;

        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, "error");
        store.set(progressStepsAtom, []);
        store.set(reviewCardStateAtom, null);
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        store.set(bypassModeActiveAtom, false);
        store.set(streamingContentAtom, "");
        store.set(isStreamingAtom, false);
        // For research mode: preserve progress, transition to paused for resume
        const errorResearch = store.get(researchStateAtom);
        if (errorResearch?.phase === "executing") {
          store.set(researchStateAtom, {
            ...errorResearch,
            phase: "paused" as const,
          });
        } else {
          store.set(researchProgressAtom, {
            version: 0,
            phaseEvents: [],
            latestDetail: "",
            stage: "",
            dimensions: [],
            sections: [],
            toolCallCount: 0,
          });
        }
        reloadMessages(store, sessionIdRef.current);
        break;
      }

      case "user_message_added":
        reloadMessages(store, sessionIdRef.current);
        break;

      case "messages_updated":
        reloadMessages(store, sessionIdRef.current);
        break;

      case "clear_messages":
        store.set(messagesAtom, []);
        break;

      case "approval_request": {
        const { approvalId, skillId, argsSummary, sessionId } = detail;
        store.set(approvalStateAtom, {
          ...DEFAULT_APPROVAL_STATE,
          active: true,
          skillId: skillId || "",
          argsSummary: argsSummary || "",
          approvalId: approvalId || "",
          sessionId: sessionId || "",
        });
        store.set(executionStateAtom, "approving");
        break;
      }

      case "approval_resolved": {
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        // Restore executing state after approval (tools are still running)
        const currentExecState = store.get(executionStateAtom);
        if (currentExecState === "approving") {
          store.set(executionStateAtom, "executing");
        }
        break;
      }

      case "continuation_request": {
        const { continuationId, iterations } = detail;
        store.set(continuationStateAtom, {
          ...DEFAULT_CONTINUATION_STATE,
          active: true,
          iterations: iterations || 0,
          continuationId: continuationId || "",
        });
        break;
      }

      case "continuation_resolved":
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        break;

      case "research_progress": {
        store.set(researchProgressAtom, (prev: ResearchProgressSummary) => {
          const next: ResearchProgressSummary = {
            version: prev.version + 1,
            phaseEvents: [...prev.phaseEvents],
            latestDetail: prev.latestDetail,
            dimensions: [...prev.dimensions],
            sections: [...prev.sections],
            dimensionsDurations:
              info?.dimensionsDurations ?? prev.dimensionsDurations,
            sectionsDurations:
              info?.sectionsDurations ?? prev.sectionsDurations,
            phaseDurations: prev.phaseDurations
              ? { ...prev.phaseDurations }
              : undefined,
            stage: info?.stage || prev.stage,
            toolCallCount: info?.toolCallCount ?? prev.toolCallCount,
            reasoningText: prev.reasoningText,
            latestToolRunning: prev.latestToolRunning,
            lastCompletedTool: prev.lastCompletedTool,
            latestAlternativePath: prev.latestAlternativePath,
          };

          if (info?.type === "phase" && info.phase) {
            // Deduplicate: replace existing entry with same phase name
            const existIdx = next.phaseEvents.findIndex(
              (e) => e.phase.name === info.phase!.name,
            );
            if (existIdx >= 0) {
              next.phaseEvents[existIdx] = {
                phase: info.phase,
                detail: info.detail,
              };
            } else {
              next.phaseEvents.push({ phase: info.phase, detail: info.detail });
            }
            // Clear latestDetail to prevent duplicate display — the phase info
            // already carries the structured label; stale report() detail text
            // (e.g. "Phase 1/5: Initial research") would be appended by buildDetailText.
            next.latestDetail = "";
          }

          // Accumulate per-phase duration from 'phase-complete' events.
          // Keyed by phase display NAME (e.g. 'deep-dive'/'writing'), which is the
          // canonical identifier used by PHASE_ORDER/PHASE_LABELS/completedNames
          // throughout the research UI. We intentionally use .name (mapped via
          // PHASE_DISPLAY_NAMES on emit) rather than the raw preset .id (e.g.
          // 'investigation'/'section-writing'), so StageWall lookups match.
          // Last write wins — a re-run phase overwrites the prior duration.
          if (
            info?.type === "phase-complete" &&
            info.phase?.name != null &&
            info.phase.duration != null
          ) {
            next.phaseDurations = {
              ...(next.phaseDurations ?? {}),
              [info.phase.name]: info.phase.duration,
            };
          }

          // Extract structured metadata (dimensions/sections) when available
          if (info?.dimensions && info.dimensions.length > 0) {
            next.dimensions = info.dimensions;
          }
          if (info?.sections && info.sections.length > 0) {
            next.sections = info.sections;
          }

          if (info?.detail && info?.type !== "phase") {
            next.latestDetail = info.detail;
          }

          // Phase 3: accumulate token usage from phase/subtask completion events
          if (info?.usage) {
            next.usage = info.usage;
            store.set(researchUsageAtom, (prev) => ({
              promptTokens: prev.promptTokens + (info.usage?.promptTokens ?? 0),
              completionTokens: prev.completionTokens + (info.usage?.completionTokens ?? 0),
              reasoningTokens: prev.reasoningTokens + (info.usage?.reasoningTokens ?? 0),
              cacheReadTokens: prev.cacheReadTokens + (info.usage?.cacheReadTokens ?? 0),
              cacheWriteTokens: prev.cacheWriteTokens + (info.usage?.cacheWriteTokens ?? 0),
              totalTokens: prev.totalTokens + (info.usage?.promptTokens ?? 0) + (info.usage?.completionTokens ?? 0),
            }));
          }

          // Whitebox L2: reasoning stream (capped at 8000 chars to prevent memory leaks)
          if (info?.type === "reasoning_delta" && typeof info.delta === "string") {
            const prevText = prev.reasoningText || "";
            const cap = 8000;
            const trimmed = prevText.length >= cap
              ? prevText
              : (prevText + info.delta).slice(0, cap);
            next.reasoningText = trimmed;
          }

          // Whitebox L1: real-time tool status (avoids duplicating progressStepsAtom
          // which is already populated by the pipeline's makeOnIteration callback)
          if (info?.type === "tool_start") {
            next.latestToolRunning = {
              toolCallId: info.toolCallId || "",
              toolName: info.toolName || "",
            };
          } else if (info?.type === "tool_end") {
            next.lastCompletedTool = {
              toolCallId: info.toolCallId || "",
              toolName: info.toolName || "",
              success: info.isError !== true,
              duration: info.duration,
            };
            next.latestToolRunning = undefined;
          }

          // Whitebox L2-2: alternative path evaluation
          if (info?.type === "path_evaluated") {
            next.latestAlternativePath = {
              iteration: info.iteration ?? 0,
              chosen: info.chosen ?? [],
              rejected: info.rejected ?? [],
              reason: info.reason || "",
            };
          }

          return next;
        });

        // Don't clear researchState on 'done' — let execution_end handle final cleanup.
        // Clearing here causes the progress card to vanish prematurely because
        // handleResearchStart still needs to save messages before sending execution_end.
        if (info?.stage === "error") {
          // Keep state for potential resume
        } else if (info?.type === "phase") {
          const rpCurrent = store.get(researchStateAtom);
          if (rpCurrent?.phase === "paused") {
            store.set(researchStateAtom, {
              ...rpCurrent,
              phase: "executing" as const,
            });
          }
        }
        break;
      }

      case "research_paused": {
        // Cancel triggered — orchestrator saves state, mark as paused
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, "idle");
        store.set(progressStepsAtom, []);
        store.set(pendingAssistantAtom, null);
        // L-32: research_paused bypassed stream_end — clear the streaming
        // leftovers (and timer) like session_changed/execution_end do.
        store.set(streamingContentAtom, "");
        store.set(isStreamingAtom, false);
        if (flushTimerRef.current) {
          clearInterval(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        store.set(researchStateAtom, (prev: any) => ({
          phase: "paused" as const,
          question: prev?.question || "",
          sessionId: info?.sessionId,
        }));
        break;
      }

      case "cancel_review":
        store.set(reviewCardStateAtom, null);
        break;

      case "zotero_selection_changed": {
        const selectionItems = info?.items;
        if (!Array.isArray(selectionItems) || selectionItems.length === 0) {
          store.set(zoteroSelectionAtom, []);
        } else {
          // Replace with current selection (not append) so deselected items disappear
          store.set(zoteroSelectionAtom, selectionItems);
        }
        break;
      }

      case "zotero_collection_changed": {
        const collectionData = detail?.collection ?? info?.collection;
        if (collectionData) {
          store.set(zoteroCollectionAtom, collectionData);
        }
        break;
      }

      case "undo_success": {
        store.set(addToastAtom, {
          message: info?.description || getString("undo-success"),
          severity: "success",
        });
        reloadMessages(store, sessionIdRef.current);
        break;
      }

      case "undo_failed": {
        store.set(addToastAtom, {
          message: info?.message || getString("undo-failed"),
          severity: "error",
        });
        break;
      }

      case "undo_empty": {
        store.set(addToastAtom, {
          message: getString("undo-nothing"),
          severity: "info",
        });
        store.set(undoStateAtom, { depth: 0, description: null });
        break;
      }

      case "undo_state": {
        const depth = metadata?.depth ?? 0;
        const desc = info?.description ?? null;
        store.set(undoStateAtom, { depth, description: desc });
        break;
      }

      case "execution_cancelled": {
        // User cancelled during streaming — notify that partial content is not saved
        store.set(addToastAtom, {
          message: getString("chat-execution-cancelled"),
          severity: "info",
        });
        break;
      }

      case "session_retarget": {
        // 宿主发起的会话/角色切换（chat.open 复用路径，融合 Stage 2 T2.3）：
        // 对齐 React 侧 active session/soul，再执行与 session_changed 同款的
        // 执行态清理 + 清空消息（React 未走自身切换路径，消息需在此清）。
        const retargetSid = detail?.sessionId;
        const retargetSoul = detail?.soulId;
        if (typeof retargetSid === "string" && retargetSid) {
          store.set(activeSessionIdAtom, retargetSid);
          store.set(messagesAtom, []);
        }
        if (typeof retargetSoul === "string" && retargetSoul) {
          store.set(activeSoulIdAtom, retargetSoul);
        }
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, "idle");
        store.set(progressStepsAtom, []);
        store.set(reviewCardStateAtom, null);
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        store.set(pendingAssistantAtom, null);
        store.set(undoStateAtom, { depth: 0, description: null });
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        store.set(streamingContentAtom, "");
        store.set(isStreamingAtom, false);
        break;
      }

      case "session_changed": {
        // Defensive cleanup: clear all execution/card states when backend switches sessions.
        // Primary session switching is handled by activeSessionIdAtom in React.
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, "idle");
        store.set(progressStepsAtom, []);
        store.set(reviewCardStateAtom, null);
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        store.set(pendingAssistantAtom, null);
        // Reset undo state — will be re-synced by ChatInput useEffect
        store.set(undoStateAtom, { depth: 0, description: null });
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        store.set(streamingContentAtom, "");
        store.set(isStreamingAtom, false);
        break;
      }

      case "session_title_updated": {
        const updatedSid = detail?.sessionId;
        const updatedTitle = detail?.title;
        if (updatedSid && updatedTitle) {
          store.set(sessionsAtom, (prev: any[]) =>
            prev.map((s: any) =>
              s.id === updatedSid ? { ...s, title: updatedTitle } : s,
            ),
          );
        }
        break;
      }

      case "toggle_sidebar": {
        store.set(sidebarVisibleAtom, (prev: boolean) => !prev);
        break;
      }

      case "interrupt_request": {
        store.set(interruptRequestAtom, {
          interruptId: info.interruptId,
          sessionId: info.sessionId,
          iteration: info.iteration,
          toolCalls: info.toolCalls,
          reason: info.reason,
          timestamp: info.timestamp,
        });
        break;
      }

      case "interrupt_resolved": {
        const current = store.get(interruptRequestAtom);
        if (current?.interruptId === info.interruptId) {
          store.set(interruptRequestAtom, null);
        }
        break;
      }

      case "user_intervention": {
        store.set(userInterventionsAtom, (prev) => [
          ...prev,
          {
            type: info.type === 'interrupt_approve' ? 'interrupt_approve'
              : info.type === 'interrupt_respond' ? 'interrupt_respond'
              : 'interrupt_reject',
            sessionId: info.sessionId || '',
            timestamp: info.timestamp || Date.now(),
            detail: info.detail || '',
            toolCallIds: info.toolCallIds || [],
            interruptId: info.interruptId || '',
            decision: info.decision,
          },
        ]);
        break;
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // store is a singleton from getStore()

  // Token buffer: accumulate tokens in a closure variable and flush to atom
  // at ~150ms intervals. This prevents 30-50 full markdown parses/sec that
  // occur when every token triggers a React re-render of LiveProgress streaming text.
  const tokenBufferRef = useRef("");
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const flushTokens = useCallback(() => {
    if (tokenBufferRef.current) {
      const buffered = tokenBufferRef.current;
      tokenBufferRef.current = "";
      store.set(streamingContentAtom, (prev: string) => prev + buffered);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // store is a singleton from getStore()

  const handleStream = useCallback((event: any) => {
    const detail = event?.detail ?? event;
    const { type } = detail || {};

    switch (type) {
      case "content_delta":
        if (detail.token) {
          // Buffer the token instead of writing to atom immediately
          tokenBufferRef.current += detail.token;
          // Start flush timer on first token if not already running
          if (!flushTimerRef.current) {
            flushTimerRef.current = setInterval(flushTokens, 150);
          }
          store.set(isStreamingAtom, true);
        }
        break;
      case "stream_end":
        // Flush remaining tokens immediately, then stop timer
        flushTokens();
        if (flushTimerRef.current) {
          clearInterval(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        store.set(isStreamingAtom, false);
        break;
      case "tool_call_delta":
        // Tool call progress — future: show inline tool execution
        break;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // store singleton, flushTokens stable ref

  useEffect(() => {
    // In iframe mode: events arrive via postMessage (routed through __bridge.on())
    // In legacy mode: events arrive via BridgeTransport
    const pmBridge = (window as any).__bridge as any;
    const transport = (window as any).__bridgeTransport as any;
    let unsubBridge: (() => void) | undefined;
    let unsubStream: (() => void) | undefined;

    const bridge = pmBridge || transport;
    if (bridge && typeof bridge.on === "function") {
      unsubBridge = bridge.on("progress", handleProgress);
      unsubStream = bridge.on("stream", handleStream);
    }

    return () => {
      unsubBridge?.();
      unsubStream?.();
      // Flush any remaining buffered tokens and clean up timer
      flushTokens();
      if (flushTimerRef.current) {
        clearInterval(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // handlers are stable (empty deps)
}

async function reloadMessages(
  store: ReturnType<typeof getStore>,
  sessionId: string,
) {
  try {
    let msgs: ChatMessage[];
    if (runningInIframe()) {
      const bridge = (window as any).__bridge;
      if (!bridge) return;
      const res = await bridge.request("chat.getMessages", { sessionId });
      msgs = res?.data || [];
    } else {
      const api = (window as any).leaderoAPI;
      if (!api?.chat?.getMessages) return;
      msgs = await api.chat.getMessages(sessionId);
    }
    if (store.get(activeSessionIdAtom) !== sessionId) return;
    store.set(messagesAtom, msgs);
    // Clear pending placeholder — the real message is now in messagesAtom
    store.set(pendingAssistantAtom, null);
  } catch (err: any) {
    // Surface reload errors via toast so they're visible
    try {
      const { getStore: gs } = await import("../store");
      const s = gs();
      const { toastsAtom } = await import("../atoms/chat");
      const id = `reload-err-${Date.now()}`;
      s.set(toastsAtom, [
        ...(s.get(toastsAtom) || []),
        {
          id,
          message: `Failed to reload messages: ${(err.message || String(err)).slice(0, 80)}`,
          severity: "error" as const,
          duration: 5000,
        },
      ]);
    } catch (e) {
      Zotero.debug(
        "[Leadero] useProgressEvents: show reload error toast failed: " + e,
      );
    }
    // Clear pending placeholder on failure to avoid stale display
    store.set(pendingAssistantAtom, null);
  }
}
