/**
 * methodBadge.ts — pipelineType → badge class + i18n key mapping (spec §10).
 *
 * Color mapping (spec §10):
 *   research-task   = brand
 *   literature-scan = blue
 *   citation-trace  = neutral
 *   gap-analysis    = caramel
 *
 * The corresponding FTL translations + CSS styles are added in Task 7;
 * this util only emits the class/key strings.
 */

export type ResearchMethod = 'research-task' | 'literature-scan' | 'citation-trace' | 'gap-analysis';

/** pipelineType → leadero-badge class (spec §10) */
export function methodBadgeClass(pipelineType: string | undefined): string {
  switch (pipelineType) {
    case 'research-task': return 'leadero-badge--brand';
    case 'literature-scan': return 'leadero-badge--blue';
    case 'citation-trace': return 'leadero-badge--neutral';
    case 'gap-analysis': return 'leadero-badge--caramel';
    default: return 'leadero-badge--neutral';
  }
}

/** pipelineType → Badge tone（用于 Badge 组件，替代手写 class） */
export function methodBadgeTone(pipelineType: string | undefined): 'brand' | 'info' | 'neutral' | 'warning' {
  switch (pipelineType) {
    case 'research-task': return 'brand';
    case 'literature-scan': return 'info';
    case 'gap-analysis': return 'warning';
    default: return 'neutral';
  }
}

/** pipelineType → i18n key (short method label; FTL added in Task 7) */
export function methodLabelKey(pipelineType: string | undefined): string {
  switch (pipelineType) {
    case 'research-task': return 'hub-research-method-research';
    case 'literature-scan': return 'hub-research-method-scan';
    case 'citation-trace': return 'hub-research-method-cite';
    case 'gap-analysis': return 'hub-research-method-gap';
    default: return 'hub-research-method-research';
  }
}

/**
 * pipelineType → ultra-short abbreviation for compact display (e.g. TaskCard meta row).
 * Returns a 2-letter code; callers may use the full labelKey for a tooltip title.
 */
export function methodShortLabel(pipelineType: string | undefined): string {
  switch (pipelineType) {
    case 'research-task': return 'DR';
    case 'literature-scan': return 'LS';
    case 'citation-trace': return 'CT';
    case 'gap-analysis': return 'GA';
    default: return 'DR';
  }
}
