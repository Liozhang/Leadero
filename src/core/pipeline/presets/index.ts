/**
 * Pipeline Preset Registry
 *
 * Central registry for all pipeline presets. Each preset defines:
 * - PipelineDefinition (phases, tool restrictions)
 * - PhaseHooks (buildMessage, parseOutput, onToolResult per phase)
 * - Lifecycle hooks (beforePipeline, onResume, buildResult)
 */

import type { PipelinePreset } from "../types";

const presets = new Map<string, PipelinePreset>();

export function registerPreset(p: PipelinePreset): void {
  if (presets.has(p.definition.type)) {
    Zotero.debug(
      `[Leadero] registerPreset: duplicate type "${p.definition.type}", overwriting previous preset`,
    );
  }
  presets.set(p.definition.type, p);
}

export function getPreset(type: string): PipelinePreset | undefined {
  return presets.get(type);
}

export function listPresets(): Array<{
  type: string;
  label: string;
  description: string;
  phaseCount: number;
}> {
  return [...presets.values()].map((p) => ({
    type: p.definition.type,
    label: p.definition.label,
    description: p.definition.description,
    phaseCount: p.definition.phases.length,
  }));
}

// Register presets on import
import { literatureScanPreset } from "./literature-scan";
import { citationTracePreset } from "./citation-trace";
import { gapAnalysisPreset } from "./gap-analysis";
import { researchTaskPreset } from "./research-task";
import {
  researchProjectPreset,
  incrementalProjectPreset,
} from "./research-project";
import { biasAuditPreset } from "./bias-audit";

registerPreset(literatureScanPreset);
registerPreset(citationTracePreset);
registerPreset(gapAnalysisPreset);
registerPreset(researchTaskPreset);
registerPreset(researchProjectPreset);
registerPreset(incrementalProjectPreset);
registerPreset(biasAuditPreset);
