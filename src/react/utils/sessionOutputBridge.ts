/**
 * sessionOutputBridge — Frontend client for the session output tracking view.
 *
 * Sidebar mode has no request-response (BridgeTransport.request throws), so
 * the request is fire-and-forget via sendToBackend, with the aggregated result
 * arriving as a progress-channel event. Components subscribe via onSessionOutput.
 *
 * @module react/utils/sessionOutputBridge
 */

import { sendToBackend, getBridge, onBackendEvent } from "./bridge";
import type { SessionOutputSummary } from "../../types/sessionOutput";

/** Request the write-output summary for a session (result via onSessionOutput). */
export function fetchSessionOutput(sessionId: string): void {
  sendToBackend("session.getOutput", { sessionId });
}

/**
 * Subscribe to session output results. The callback receives the summary;
 * callers should compare summary.sessionId against the active session to
 * discard stale results after a session switch.
 */
export function onSessionOutput(
  cb: (summary: SessionOutputSummary) => void,
): () => void {
  const handler = (event: any) => {
    const detail = event?.detail ?? event;
    if (detail?.type === "session_outputResult" && detail.summary) {
      cb(detail.summary as SessionOutputSummary);
    }
  };
  // Subscribe to the progress channel (iframe bridge.on, or XUL fallback)
  const bridge = getBridge();
  if (bridge && typeof (bridge as any).on === "function") {
    return (bridge as any).on("progress", handler);
  }
  return onBackendEvent("progress", handler);
}
