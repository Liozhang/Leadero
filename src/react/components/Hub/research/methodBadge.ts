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
