/**
 * accumulateProgress — Pure function to merge a research progress event
 * into the accumulated progress state.
 *
 * Used by ResearchDashboard, useResearchHub, and TaskOverviewView to
 * keep phaseEvents / dimensions / sections / warnings in sync with the
 * latest backend events.
 */

export function accumulateProgress(prev: any, info: any): any {
  const next = { ...prev, version: prev.version + 1 };

  // Phase event: backend sends { type: 'phase', phase: { name, index, total, subIndex?, subTotal? }, detail }
  if (info?.type === 'phase' && info?.phase) {
    const existing = [...next.phaseEvents];
    const idx = existing.findIndex((e: any) => e.phase.name === info.phase.name);
    const entry = { phase: info.phase, detail: info.detail };
    if (idx >= 0) {
      existing[idx] = entry;
    } else {
      existing.push(entry);
    }
    next.phaseEvents = existing;
  }

  if (info?.dimensions) next.dimensions = info.dimensions;
  if (info?.sections) next.sections = info.sections;
  if (info?.toolCallCount != null) next.toolCallCount = info.toolCallCount;
  if (info?.detail) next.latestDetail = info.detail;
  if (info?.stage) next.stage = info.stage;
  if (info?.warnings?.length) {
    next.warnings = [...new Set([...next.warnings, ...info.warnings])];
  }
  // Per-subtask durations (mirrors useProgressEvents pattern)
  if (info?.dimensionsDurations) next.dimensionsDurations = info.dimensionsDurations;
  if (info?.sectionsDurations) next.sectionsDurations = info.sectionsDurations;
  // Per-phase duration accumulated from 'phase-complete' events.
  // Keyed by phase display NAME (canonical id used by PHASE_ORDER/StageWall).
  if (info?.type === 'phase-complete' && info.phase?.name != null && info.phase?.duration != null) {
    next.phaseDurations = {
      ...(next.phaseDurations ?? {}),
      [info.phase.name]: info.phase.duration,
    };
  }
  // Semantic progress snapshot (P2-11) — overwrite with latest from engine
  if (info?.semanticProgress) next.semanticProgress = info.semanticProgress;
  if (info?.directionHint) next.directionHint = info.directionHint;
  if (info?.directionDescription != null) next.directionDescription = info.directionDescription;
  if (info?.latestAlternativePath) next.latestAlternativePath = info.latestAlternativePath;

  return next;
}
