/**
 * warningDisplay — parse machine-format research warnings into structured
 * items for human-facing rendering, plus small display helpers.
 *
 * The pipeline persists `report.warnings` as plain strings (see
 * src/core/validation/parseReview.ts reviewToWarnings, result-builder.ts and
 * citation-verification.ts generators). Historically these English debug
 * templates (`[CrossSoul:major] 3 major issue(s) found`, `→ [claim_unsupported]
 * Section 3: …`) were rendered verbatim. This module recognizes the known
 * generator formats so the UI can map them to localized, structured output.
 *
 * Fallback contract: anything unrecognized (including already-localized
 * warnings and warnings from old/new generators) passes through as
 * { kind: 'raw' } and renders unchanged — parsing never loses information.
 *
 * @module react/components/Research/warningDisplay
 */

/** Known ReviewFinding.type values (src/core/validation/types.ts FindingType). */
export const KNOWN_FINDING_TYPES = [
  "logical_gap",
  "evidence_weak",
  "claim_unsupported",
  "confirmation_bias",
  "structural_issue",
  "citation_problem",
] as const;

export type WarningSeverity = "critical" | "major" | "minor";

export interface RevisionInstructionView {
  severity: WarningSeverity;
  location: string;
  finding: string;
  action: string;
  detail?: string;
}

export type ParsedWarning =
  /** `[CrossSoul:sev] N … issue(s) found` */
  | {
      kind: "crosssoul-summary";
      severity: WarningSeverity;
      count: number;
    }
  /** `→ [type] location: description` */
  | {
      kind: "crosssoul-finding";
      type: string;
      location: string;
      detail: string;
    }
  /** `[CrossSoul] Reviewer recommends rejection — …` */
  | { kind: "crosssoul-reject" }
  /** `[Retracted] N citation(s) to retracted papers were stripped …` */
  | { kind: "retracted"; count: number }
  /** `[Coverage] Citations cover only X/Y discovered dimensions (Z%, threshold T%)` */
  | {
      kind: "coverage";
      covered: number;
      total: number;
      ratio: number;
      threshold: number;
    }
  /** `[Epistemic Risk] N claim(s) carry high uncertainty:` + claim lines */
  | {
      kind: "epistemic";
      count: number;
      claims: { claimId: string; score: number; signals: number }[];
    }
  /** `## Revision Instructions (from Cross-Soul Review)` block */
  | {
      kind: "revision";
      assessment: "revise" | "reject";
      counts: {
        total: number;
        critical: number;
        major: number;
        minor: number;
      };
      instructions: RevisionInstructionView[];
    }
  /** Unrecognized / already human-readable — render as-is. */
  | { kind: "raw"; text: string };

const CROSSSOUL_SUMMARY_RE =
  /^\[CrossSoul:(critical|major|minor)\]\s+(\d+)\s+\w+\s+issue\(s\)\s+found/;
const CROSSSOUL_FINDING_RE = /^\s*→\s*\[([\w-]+)\]\s*([^:]+):\s*(.*)$/;
const CROSSSOUL_REJECT_RE = /^\[CrossSoul\]\s+Reviewer recommends rejection/;
const RETRACTED_RE = /^\[Retracted\]\s+(\d+)\s+citation\(s\)/;
const COVERAGE_RE =
  /^\[Coverage\]\s+Citations cover only\s+(\d+)\/(\d+)\s+discovered dimensions\s+\((\d+)%,\s*threshold\s+(\d+)%\)/;
const EPISTEMIC_HEADER_RE =
  /^\[Epistemic Risk\]\s+(\d+)\s+claim\(s\)\s+carry high uncertainty:/;
const EPISTEMIC_CLAIM_RE =
  /^\s*-\s*\[(.+?)\]\s+uncertainty\s+(\d+)%\s+\((\d+)\s+signals\)/;
const REVISION_TITLE_RE =
  /^##\s+(?:REWRITE REQUIRED \(Cross-Soul Review: REJECT\)|Revision Instructions \(from Cross-Soul Review\))/;
const REVISION_ASSESSMENT_RE = /^Assessment:\s*(revise|reject)/;
const REVISION_SUMMARY_RE =
  /^(\d+)\s+revision\(s\)\s+needed:\s+(\d+)\s+critical,\s+(\d+)\s+major,\s+(\d+)\s+minor/;
const REVISION_INSTRUCTION_RE = /^-\s*\[(critical|major|minor)\]\s*([^:]+):\s*(.+)$/;
const REVISION_ACTION_RE = /^\s*Action:\s*(\w+)\s*(?:—\s*(.*))?$/;

function severity(v: string): WarningSeverity {
  return v === "critical" || v === "major" || v === "minor" ? v : "minor";
}

/** Parse one raw warning string into a structured item (never throws). */
export function parseResearchWarning(raw: string): ParsedWarning {
  const text = typeof raw === "string" ? raw : String(raw ?? "");
  const lines = text.split("\n");

  // ── Multi-line blocks first (they own their leading tag) ──
  if (REVISION_TITLE_RE.test(lines[0] || "")) {
    let assessment: "revise" | "reject" = "revise";
    const counts = { total: 0, critical: 0, major: 0, minor: 0 };
    const instructions: RevisionInstructionView[] = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      let m = line.match(REVISION_ASSESSMENT_RE);
      if (m) {
        assessment = m[1] as "revise" | "reject";
        continue;
      }
      m = line.match(REVISION_SUMMARY_RE);
      if (m) {
        counts.total = Number(m[1]);
        counts.critical = Number(m[2]);
        counts.major = Number(m[3]);
        counts.minor = Number(m[4]);
        continue;
      }
      m = line.match(REVISION_INSTRUCTION_RE);
      if (m) {
        instructions.push({
          severity: severity(m[1]),
          location: m[2].trim(),
          finding: m[3].trim(),
          action: "",
        });
        continue;
      }
      m = line.match(REVISION_ACTION_RE);
      if (m && instructions.length > 0) {
        const last = instructions[instructions.length - 1];
        last.action = m[1];
        if (m[2]) last.detail = m[2].trim();
        continue;
      }
    }
    return { kind: "revision", assessment, counts, instructions };
  }

  if (EPISTEMIC_HEADER_RE.test(lines[0] || "")) {
    const m = lines[0].match(EPISTEMIC_HEADER_RE)!;
    const claims: { claimId: string; score: number; signals: number }[] = [];
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].match(EPISTEMIC_CLAIM_RE);
      if (c) {
        claims.push({
          claimId: c[1].trim(),
          score: Number(c[2]),
          signals: Number(c[3]),
        });
      }
    }
    return { kind: "epistemic", count: Number(m[1]), claims };
  }

  // ── Single-line formats (test against the first line only) ──
  const first = lines[0] || "";
  let m = first.match(CROSSSOUL_SUMMARY_RE);
  if (m) {
    return {
      kind: "crosssoul-summary",
      severity: severity(m[1]),
      count: Number(m[2]),
    };
  }
  m = first.match(CROSSSOUL_REJECT_RE);
  if (m) return { kind: "crosssoul-reject" };
  m = first.match(RETRACTED_RE);
  if (m) return { kind: "retracted", count: Number(m[1]) };
  m = first.match(COVERAGE_RE);
  if (m) {
    return {
      kind: "coverage",
      covered: Number(m[1]),
      total: Number(m[2]),
      ratio: Number(m[3]),
      threshold: Number(m[4]),
    };
  }
  if (text.includes("\n")) {
    // Multi-line but not a recognized block — raw passthrough preserves it.
    return { kind: "raw", text };
  }
  m = text.match(CROSSSOUL_FINDING_RE);
  if (m) {
    return {
      kind: "crosssoul-finding",
      type: m[1],
      location: m[2].trim(),
      detail: m[3].trim(),
    };
  }
  return { kind: "raw", text };
}

/**
 * Report-level confidence tier for header display (numeric 0–1).
 * Matches the evidence-entry convention: ≥0.7 high, ≥0.5 medium, else low.
 * Colors come from the existing research-dash-confidence-* text classes.
 */
export function reportConfidenceTier(
  value: number,
): "high" | "medium" | "low" {
  if (value >= 0.7) return "high";
  if (value >= 0.5) return "medium";
  return "low";
}
