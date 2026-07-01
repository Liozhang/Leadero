/**
 * formatCategory — map a Protocol/Pipeline category enum value to a
 * localized label. Falls back to the raw value for unknown categories
 * (defensive against future enum additions not yet covered here).
 */

import { getString } from "../../utils/locale";
import type { FluentMessageId } from "../../../../typings/i10n";

const CATEGORY_KEY: Record<string, FluentMessageId> = {
  experiment: "pipeline-category-experiment",
  computational: "pipeline-category-computational",
  analysis: "pipeline-category-analysis",
  sop: "pipeline-category-sop",
  custom: "pipeline-category-custom",
  mixed: "pipeline-category-mixed",
  uncategorized: "pipeline-category-uncategorized",
};

export function formatCategory(cat: string): string {
  const k = CATEGORY_KEY[cat];
  return k ? getString(k) : cat;
}
