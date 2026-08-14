/**
 * dimensions.ts — Generalized dimension parser.
 *
 * Upgraded from ResearchOrchestrator's parseDimensions (5-strategy fallback).
 * Now annotates each parsed dimension with an inferred entity type,
 * enabling the pipeline to route dimensions to the correct entity type.
 *
 * Used by shared-hooks.ts Phase 1 (exploration) parseOutput.
 */

import type { DimensionProposal } from "./types";

const MAX_DIMENSIONS = 10;

/**
 * Parse AI output into structured dimensions with entity type annotations.
 *
 * Strategies (in priority order):
 *  1. Numbered ### headers: `### 1. Dimension Title`
 *  2. Unnumbered ### headers: `### Dimension Title`
 *  3. Numbered ## headers: `## 1. Dimension Title`
 *  4. Keyword-prefixed lines: `Dimension: Title`, `维度：Title`
 *  5. Fallback: single "General Analysis"
 */
export function parseDimensions(
  content: string,
  options?: { inferTypes?: boolean; existingDimensions?: DimensionProposal[] },
): DimensionProposal[] {
  // I-5: Strip P1.5 claim-evidence JSON blocks + self-review tags before parsing.
  // Without this, JSON block content (```json, "claim", "evidenceItemId") could
  // match dimension extraction regexes in future, producing phantom dimensions.
  const cleanContent = (content || '')
    .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, '')
    .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, '');
  const titles = extractDimensionTitles(cleanContent);
  const existing = options?.existingDimensions;

  return titles.map((title) => {
    // Try to match against existing dimensions first (preserves user/AI config)
    if (existing) {
      const match = findMatchingDimension(title, existing);
      if (match) return match;
    }

    return {
      id: slugify(title),
      label: title,
      suggestedEntityType:
        options?.inferTypes !== false ? inferEntityType(title) : "custom",
      sampleQuery: `key findings about ${title}`,
      priority: 2,
      origin: "ai-discovered" as const,
    };
  });
}

// ── Title extraction (from ResearchOrchestrator) ──

function extractDimensionTitles(content: string): string[] {
  // Strategy 1: numbered ### headers
  // R8: align separator class with parseSections (supports CJK 、）in addition to .))
  const h3Match = content.match(/###\s+\d+[.、)\]）]\s+(.+)/g);
  if (h3Match) {
    return h3Match
      .slice(0, MAX_DIMENSIONS)
      .map((h) => h.replace(/###\s+\d+[.、)\]）]\s+/, "").trim());
  }
  // Strategy 2: unnumbered ### headers
  const h3Plain = content.match(/###\s+(.+)/g);
  if (h3Plain) {
    return h3Plain
      .slice(0, MAX_DIMENSIONS)
      .map((h) => h.replace("###", "").trim());
  }
  // Strategy 3: numbered ## headers
  const h2Match = content.match(/##\s+\d+[.)]\s+(.+)/g);
  if (h2Match) {
    return h2Match
      .slice(0, MAX_DIMENSIONS)
      .map((h) => h.replace(/##\s+\d+[.)]\s+/, "").trim());
  }
  // Strategy 4: keyword-prefixed lines
  const keywordMatch = content.match(
    /(?:Dimension|Aspect|维度|方向)[：:]\s*(.+)/g,
  );
  if (keywordMatch) {
    return keywordMatch
      .slice(0, MAX_DIMENSIONS)
      .map((h) =>
        h.replace(/(?:Dimension|Aspect|维度|方向)[：:]\s*/, "").trim(),
      );
  }
  // Fallback
  return ["General Analysis"];
}

// ── Entity type inference ──

const TYPE_HINTS: Array<{ keywords: string[]; entityType: string }> = [
  {
    keywords: [
      "researcher",
      "scientist",
      "professor",
      "PI",
      "author",
      "people",
      "person",
      "scholar",
      "clinician",
      "doctor",
      "investigator",
    ],
    entityType: "person",
  },
  {
    keywords: [
      "institution",
      "university",
      "lab",
      "organization",
      "company",
      "institute",
      "agency",
      "hospital",
      "consortium",
    ],
    entityType: "organization",
  },
  {
    keywords: [
      "journal",
      "conference",
      "venue",
      "publication",
      "workshop",
      "publisher",
      "preprint",
    ],
    entityType: "venue",
  },
  {
    keywords: [
      "paper",
      "publication",
      "article",
      "dataset",
      "software",
      "patent",
      "book",
      "thesis",
      "work",
      "code",
      "tool",
      "resource",
    ],
    entityType: "work",
  },
  {
    keywords: [
      "method",
      "technique",
      "algorithm",
      "approach",
      "framework",
      "protocol",
      "methodology",
      "model",
      "pipeline",
    ],
    entityType: "method",
  },
  {
    keywords: [
      "funding",
      "grant",
      "sponsor",
      "financial",
      "support",
      "scholarship",
    ],
    entityType: "funding",
  },
  {
    keywords: [
      "policy",
      "regulation",
      "standard",
      "law",
      "guideline",
      "ethics",
      "governance",
      "compliance",
    ],
    entityType: "policy",
  },
];

function inferEntityType(label: string): string {
  const lower = label.toLowerCase();
  for (const hint of TYPE_HINTS) {
    if (hint.keywords.some((kw) => lower.includes(kw))) return hint.entityType;
  }
  return "custom";
}

// ── Helpers ──

function findMatchingDimension(
  title: string,
  existing: DimensionProposal[],
): DimensionProposal | null {
  const lower = title.toLowerCase();
  for (const dim of existing) {
    if (dim.label.toLowerCase() === lower) return dim;
    if (dim.id === slugify(title)) return dim;
    // Check if title matches sub-types
    if (dim.subTypes?.some((st) => lower.includes(st.toLowerCase())))
      return dim;
  }
  return null;
}

// Note: titles made entirely of punctuation/symbols yield '' — defensive
// edge only (real dimension titles always contain letters, so callers can
// treat empty slug as a fallback id signal).
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}
