/**
 * DimensionRegistry — Per-domain dimension configuration.
 *
 * 7 universal base dimensions (person, organization, venue, work, method, funding, policy)
 * plus AI-discovered and user-custom dimensions.
 * Persisted to leadero_domain_dimensions table.
 */

import type { DimensionProposal, ResolvedValidationStandards } from "./types";
import { queryPlain as queryPlainShared } from "../data/queryPlain";

// ── Default 7 dimensions (cover all academic disciplines) ──

const DEFAULT_DIMENSIONS: DimensionProposal[] = [
  {
    id: "person",
    label: "People",
    suggestedEntityType: "person",
    sampleQuery: "leading researchers in {domain}",
    subTypes: [
      "researcher",
      "pi",
      "author",
      "reviewer",
      "clinician",
      "engineer",
      "curator",
    ],
    priority: 1,
    origin: "hardcoded",
  },
  {
    id: "organization",
    label: "Organizations",
    suggestedEntityType: "organization",
    sampleQuery: "key institutions and labs in {domain}",
    subTypes: [
      "university",
      "lab",
      "company",
      "institute",
      "hospital",
      "agency",
      "museum",
    ],
    priority: 1,
    origin: "hardcoded",
  },
  {
    id: "venue",
    label: "Venues",
    suggestedEntityType: "venue",
    sampleQuery: "top journals and conferences in {domain}",
    subTypes: [
      "journal",
      "conference",
      "workshop",
      "publisher",
      "preprint_server",
    ],
    priority: 1,
    origin: "hardcoded",
  },
  {
    id: "work",
    label: "Works",
    suggestedEntityType: "work",
    sampleQuery: "key publications, datasets, and tools in {domain}",
    subTypes: [
      "paper",
      "patent",
      "dataset",
      "software",
      "book",
      "thesis",
      "technical_report",
      "clinical_trial",
      "drug_candidate",
      "survey_data",
      "material",
      "codebase",
    ],
    priority: 1,
    origin: "hardcoded",
  },
  {
    id: "method",
    label: "Methods",
    suggestedEntityType: "method",
    sampleQuery: "main methods and techniques used in {domain}",
    subTypes: [
      "algorithm",
      "protocol",
      "framework",
      "methodology",
      "instrument",
      "technique",
    ],
    priority: 2,
    origin: "hardcoded",
  },
  {
    id: "funding",
    label: "Funding",
    suggestedEntityType: "funding",
    sampleQuery: "funding agencies and grants in {domain}",
    subTypes: [
      "grant",
      "contract",
      "scholarship",
      "agency",
      "program",
      "endowment",
    ],
    priority: 2,
    origin: "hardcoded",
  },
  {
    id: "policy",
    label: "Policy & Regulation",
    suggestedEntityType: "policy",
    sampleQuery: "relevant regulations and standards in {domain}",
    subTypes: [
      "regulation",
      "law",
      "standard",
      "guideline",
      "compliance",
      "ethics_review",
    ],
    priority: 2,
    origin: "hardcoded",
  },
];

// ── Default validation standards (P3-#17) ──

const DEFAULT_VALIDATION_STANDARDS: ResolvedValidationStandards = {
  minEvidenceCount: 3,
  minConfidence: "medium",
  strictCitationBalance: false,
  coverageThreshold: 0.5,
};

class DimensionRegistry {
  /** Load dimensions for a domain, falling back to defaults */
  async load(domainId: string): Promise<DimensionProposal[]> {
    try {
      const rows = await queryPlain<{ dimensions: string }>(
        `SELECT dimensions FROM leadero_domain_dimensions WHERE domain_id = ?`,
        [domainId],
      );
      if (rows?.[0]) {
        const parsed = JSON.parse(rows[0].dimensions);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      // table may not exist yet on first run; log other DB errors for diagnosis
      Zotero.debug(
        "[Leadero] DimensionRegistry.load: DB error (falling back to defaults): " +
          e,
      );
    }
    return DEFAULT_DIMENSIONS;
  }

  /** Merge AI/user proposals into existing dimensions and persist */
  async mergeAndSave(
    domainId: string,
    proposals: DimensionProposal[],
  ): Promise<DimensionProposal[]> {
    const existing = await this.load(domainId);
    const merged = [...existing];

    for (const p of proposals) {
      const idx = merged.findIndex((m) => m.id === p.id);
      if (idx >= 0 && p.origin !== "hardcoded") {
        merged[idx] = p;
      } else if (idx < 0) {
        merged.push(p);
      }
      // Hardcoded dimensions are never overwritten by AI/user proposals
    }

    await this.persist(domainId, merged);
    return merged;
  }

  /** Override all dimensions for a domain (used by migration) */
  async save(domainId: string, dimensions: DimensionProposal[]): Promise<void> {
    await this.persist(domainId, dimensions);
  }

  /** Get only the dimension entity types (for nav counts) */
  async getDimensionTypes(domainId: string): Promise<string[]> {
    const dims = await this.load(domainId);
    return dims.map((d) => d.suggestedEntityType);
  }

  /**
   * Get validation standards for a domain (P3-#17).
   *
   * Aggregates per-dimension validationStandards across all dimensions in
   * the domain, picking the strictest value for each field:
   *   - minEvidenceCount: highest value wins
   *   - minConfidence:    'high' > 'medium' > 'low'
   *   - strictCitationBalance: true wins over false (OR semantics)
   *   - coverageThreshold: highest value wins (stricter coverage bar)
   *
   * Domains without any validationStandards return defaults — backward
   * compatible with pre-P3 domains and hardcoded DEFAULT_DIMENSIONS.
   *
   * Returns synchronously after the async load resolves; callers should
   * `await` this once and cache the result (e.g. in RunState.mutable).
   */
  async getValidationStandards(
    domainId?: string,
  ): Promise<ResolvedValidationStandards> {
    if (!domainId) return { ...DEFAULT_VALIDATION_STANDARDS };

    let domainDims: DimensionProposal[];
    try {
      domainDims = await this.load(domainId);
    } catch (e) {
      Zotero.debug("[Leadero] DimensionRegistry: " + e);
      return { ...DEFAULT_VALIDATION_STANDARDS };
    }
    if (!domainDims?.length) return { ...DEFAULT_VALIDATION_STANDARDS };

    let minEvidence = DEFAULT_VALIDATION_STANDARDS.minEvidenceCount;
    let minConfidence = DEFAULT_VALIDATION_STANDARDS.minConfidence;
    let strictBalance = DEFAULT_VALIDATION_STANDARDS.strictCitationBalance;
    let coverageThreshold = DEFAULT_VALIDATION_STANDARDS.coverageThreshold;

    const confidenceRank: Record<"high" | "medium" | "low", number> = {
      high: 3,
      medium: 2,
      low: 1,
    };

    for (const dim of domainDims) {
      const vs = dim.validationStandards;
      if (!vs) continue;
      if (
        typeof vs.minEvidenceCount === "number" &&
        vs.minEvidenceCount > minEvidence
      ) {
        minEvidence = vs.minEvidenceCount;
      }
      if (
        vs.minConfidence &&
        confidenceRank[vs.minConfidence] > confidenceRank[minConfidence]
      ) {
        minConfidence = vs.minConfidence;
      }
      if (vs.strictCitationBalance) strictBalance = true;
      if (
        typeof vs.coverageThreshold === "number" &&
        vs.coverageThreshold > coverageThreshold &&
        vs.coverageThreshold <= 1
      ) {
        coverageThreshold = vs.coverageThreshold;
      }
    }

    return {
      minEvidenceCount: minEvidence,
      minConfidence: minConfidence,
      strictCitationBalance: strictBalance,
      coverageThreshold: coverageThreshold,
    };
  }

  private async persist(
    domainId: string,
    dimensions: DimensionProposal[],
  ): Promise<void> {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_dimensions (domain_id, dimensions, updated_at)
       VALUES (?, ?, ?)`,
      [domainId, JSON.stringify(dimensions), Date.now()],
    );
  }
}

/**
 * Typed wrapper around the shared queryPlain (src/core/data/queryPlain).
 *
 * Delegates column-name resolution to the canonical implementation which
 * parses the SELECT clause / uses PRAGMA table_info. Previously this file
 * had a local copy that used the row value as the key
 * (`obj[String(row.getResultByIndex(i))] = row.getResultByIndex(i)`),
 * which produced objects keyed by the value itself — broken for any
 * non-string column and semantically wrong for all columns.
 */
async function queryPlain<T = Record<string, any>>(
  sql: string,
  params?: any[],
): Promise<T[]> {
  return queryPlainShared(sql, params) as Promise<T[]>;
}

export default new DimensionRegistry();
export { DEFAULT_DIMENSIONS };
