/**
 * Pure functions for parsing AI output XML blocks into structured data.
 *
 * Tolerant parsing: if the XML block is malformed or missing,
 * falls back to rendering raw markdown.
 */

import type { MethodCandidate, AuditFinding, AuditReport } from '../../atoms/workbench';

/** Extract content between XML tags, tolerant of whitespace variations */
function extractXmlBlock(text: string, tag: string): string | null {
  const patterns = [
    new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'),
    new RegExp(`<${tag}[^>]*>([\\s\\S]*)$`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1].trim();
  }
  return null;
}

/** Try to parse a confidence value (0-1 or 0-100), clamped to [0,1] */
function parseConfidence(value: string): number {
  const m = value.match(/[\d.]+/);
  if (!m) return 0;
  const num = parseFloat(m[0]);
  if (isNaN(num)) return 0;
  const normalized = num > 1 ? num / 100 : num;
  return Math.max(0, Math.min(1, normalized));
}

/**
 * Parse <method-match> XML block from AI response.
 * Returns null if no valid block found (caller should render raw markdown).
 */
export function parseMethodMatch(text: string): MethodCandidate[] | null {
  const block = extractXmlBlock(text, 'method-match');
  if (!block) return null;

  const candidates: MethodCandidate[] = [];

  // Match each <candidate> block
  const candidatePattern = /<candidate>([\s\S]*?)<\/candidate>/gi;
  let match: RegExpExecArray | null;

  while ((match = candidatePattern.exec(block)) !== null) {
    const xml = match[1];
    const get = (tag: string) => {
      const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? m[1].trim() : '';
    };

    const name = get('name');
    if (!name) continue;

    candidates.push({
      name,
      matchConfidence: parseConfidence(get('match-confidence') || get('matchConfidence')),
      feasibilityConfidence: parseConfidence(get('feasibility-confidence') || get('feasibilityConfidence')),
      rationale: get('rationale'),
      blockers: get('blockers'),
      references: get('references'),
    });
  }

  return candidates.length > 0 ? candidates : null;
}

/**
 * Parse <design-audit> XML block from AI response.
 * Returns null if no valid block found.
 *
 * Uses two-stage parsing: first extract <finding> blocks,
 * then extract attributes — avoids fragile regex ordering.
 */
export function parseDesignAudit(text: string): AuditReport | null {
  const block = extractXmlBlock(text, 'design-audit');
  if (!block) return null;

  const get = (tag: string) => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? m[1].trim() : '';
  };

  const reportingStandard = get('reporting-standard') || get('reportingStandard');

  const findings: AuditFinding[] = [];

  // Stage 1: extract each <finding ...>...</finding> block
  const findingBlockPattern = /<finding([^>]*)>([\s\S]*?)<\/finding>/gi;
  let fMatch: RegExpExecArray | null;

  while ((fMatch = findingBlockPattern.exec(block)) !== null) {
    const attrsStr = fMatch[1]; // attribute string
    const xml = fMatch[2];     // inner content

    // Stage 2: extract severity and dimension from attributes
    const severityMatch = attrsStr.match(/severity=["']([^"']+)["']/i);
    const dimensionMatch = attrsStr.match(/dimension=["']([^"']+)["']/i);

    const severity = (severityMatch?.[1] ?? 'suggestion') as AuditFinding['severity'];
    const dimension = dimensionMatch?.[1] ?? '';

    const getValue = (tag: string) => {
      const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? m[1].trim() : '';
    };

    findings.push({
      severity,
      dimension,
      title: getValue('title'),
      detail: getValue('detail'),
      impact: getValue('impact'),
      recommendation: getValue('recommendation'),
    });
  }

  return findings.length > 0 ? { reportingStandard, findings } : null;
}
