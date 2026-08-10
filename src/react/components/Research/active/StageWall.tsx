/**
 * StageWall — The 5-card phase wall.
 *
 * Renders one StageCard per phase in PHASE_ORDER, computing status from
 * completedNames / activeName. Embeds the right subtask list (dimensions for
 * deep-dive, sections for writing) and output metric tags per phase.
 *
 * Replaces the two conditional SubtaskList blocks previously rendered directly
 * in ActiveResearchView — those are now owned by StageCard internally to
 * colocate them with phase header/duration.
 *
 * Uses CSS classes from Task 3 (research-stage-wall). No new CSS here.
 *
 * Lifecycle: created Task 6.
 */

import React from 'react';
import { getString } from '../../../utils/locale';
import { PHASE_ORDER, PHASE_LABELS } from '../SubtaskList';
import { StageCard } from './StageCard';
import type { StageTag } from './StageCard';

/** Desc FTL key per phase display name. Mirrors Task 0's research-phase-*-desc keys. */
const DESC_KEYS: Record<string, string> = {
  exploration: 'research-phase-exploration-desc',
  'deep-dive': 'research-phase-deep-dive-desc',
  outline: 'research-phase-outline-desc',
  writing: 'research-phase-writing-desc',
  review: 'research-phase-review-desc',
};

/** Subset of progress.semanticProgress that StageWall reads. */
interface SemanticSlice {
  evidenceCount: number;
  dimensionsDiscovered: number;
  dimensionsInvestigated: number;
  learningsCount: number;
  sectionsCompleted: number;
  sectionsTotal: number;
}

interface StageWallProps {
  /** Phase display names already superseded by a later phase start */
  completedNames: Set<string>;
  /** Phase display name currently running (latest phase event's name) */
  activeName?: string;
  /** Per-phase durations keyed by display name */
  phaseDurations?: Record<string, number>;
  semantic?: SemanticSlice;
  /** Dimension titles (populated after exploration phase) */
  dimensions: string[];
  /** Section titles (populated after outline phase) */
  sections: string[];
  /** Per-dimension durations, parallel to `dimensions` */
  dimensionsDurations?: (number | undefined)[];
  /** Per-section durations, parallel to `sections` */
  sectionsDurations?: (number | undefined)[];
  /** Currently active subtask 1-based index (forwarded to the active card) */
  subIndex?: number;
}

export function StageWall(p: StageWallProps): React.ReactElement {
  return (
    <div className="research-stage-wall">
      {PHASE_ORDER.map((name, i) => {
        const status: 'completed' | 'active' | 'pending' = p.completedNames.has(name)
          ? 'completed'
          : name === p.activeName
            ? 'active'
            : 'pending';

        const common = {
          phaseName: name,
          index: i + 1,
          labelKey: PHASE_LABELS[name] || name,
          descKey: DESC_KEYS[name] || name,
          status,
          durationMs: p.phaseDurations?.[name],
        };

        // deep-dive → dimensions subtask list + dimensions metric tag
        if (name === 'deep-dive') {
          const tags: StageTag[] | undefined = p.semantic && p.semantic.dimensionsDiscovered > 0
            ? [{ label: getString('research-metric-dimensions'), value: `${p.semantic.dimensionsInvestigated}/${p.semantic.dimensionsDiscovered}` }]
            : undefined;
          return (
            <StageCard
              key={name}
              {...common}
              subtaskTitle={getString('research-dimensions-title')}
              subtaskItems={p.dimensions}
              subIndex={p.subIndex}
              subtaskDurations={p.dimensionsDurations}
              tags={tags}
            />
          );
        }

        // writing → sections subtask list + evidence/learnings tags
        if (name === 'writing') {
          const tags: StageTag[] | undefined = p.semantic && p.semantic.sectionsTotal > 0
            ? [
                { label: getString('common-evidence'), value: String(p.semantic.evidenceCount) },
                { label: getString('research-metric-learnings'), value: String(p.semantic.learningsCount) },
              ]
            : undefined;
          return (
            <StageCard
              key={name}
              {...common}
              subtaskTitle={getString('research-sections-title')}
              subtaskItems={p.sections}
              subIndex={p.subIndex}
              subtaskDurations={p.sectionsDurations}
              tags={tags}
            />
          );
        }

        // exploration → just an evidence tag (no subtask list)
        const tags: StageTag[] | undefined = name === 'exploration' && p.semantic
          ? [{ label: getString('common-evidence'), value: String(p.semantic.evidenceCount) }]
          : undefined;
        return <StageCard key={name} {...common} tags={tags} />;
      })}
    </div>
  );
}
