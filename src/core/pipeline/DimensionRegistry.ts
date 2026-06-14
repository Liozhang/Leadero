/**
 * DimensionRegistry — Per-domain dimension configuration.
 *
 * 7 universal base dimensions (person, organization, venue, work, method, funding, policy)
 * plus AI-discovered and user-custom dimensions.
 * Persisted to leadero_domain_dimensions table.
 */

import type { DimensionProposal } from './types';

// ── Default 7 dimensions (cover all academic disciplines) ──

const DEFAULT_DIMENSIONS: DimensionProposal[] = [
  {
    id: 'person',
    label: 'People',
    suggestedEntityType: 'person',
    sampleQuery: 'leading researchers in {domain}',
    subTypes: ['researcher', 'pi', 'author', 'reviewer', 'clinician', 'engineer', 'curator'],
    priority: 1,
    origin: 'hardcoded',
  },
  {
    id: 'organization',
    label: 'Organizations',
    suggestedEntityType: 'organization',
    sampleQuery: 'key institutions and labs in {domain}',
    subTypes: ['university', 'lab', 'company', 'institute', 'hospital', 'agency', 'museum'],
    priority: 1,
    origin: 'hardcoded',
  },
  {
    id: 'venue',
    label: 'Venues',
    suggestedEntityType: 'venue',
    sampleQuery: 'top journals and conferences in {domain}',
    subTypes: ['journal', 'conference', 'workshop', 'publisher', 'preprint_server'],
    priority: 1,
    origin: 'hardcoded',
  },
  {
    id: 'work',
    label: 'Works',
    suggestedEntityType: 'work',
    sampleQuery: 'key publications, datasets, and tools in {domain}',
    subTypes: [
      'paper', 'patent', 'dataset', 'software', 'book', 'thesis', 'technical_report',
      'clinical_trial', 'drug_candidate', 'survey_data', 'material', 'codebase',
    ],
    priority: 1,
    origin: 'hardcoded',
  },
  {
    id: 'method',
    label: 'Methods',
    suggestedEntityType: 'method',
    sampleQuery: 'main methods and techniques used in {domain}',
    subTypes: ['algorithm', 'protocol', 'framework', 'methodology', 'instrument', 'technique'],
    priority: 2,
    origin: 'hardcoded',
  },
  {
    id: 'funding',
    label: 'Funding',
    suggestedEntityType: 'funding',
    sampleQuery: 'funding agencies and grants in {domain}',
    subTypes: ['grant', 'contract', 'scholarship', 'agency', 'program', 'endowment'],
    priority: 2,
    origin: 'hardcoded',
  },
  {
    id: 'policy',
    label: 'Policy & Regulation',
    suggestedEntityType: 'policy',
    sampleQuery: 'relevant regulations and standards in {domain}',
    subTypes: ['regulation', 'law', 'standard', 'guideline', 'compliance', 'ethics_review'],
    priority: 2,
    origin: 'hardcoded',
  },
];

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
    } catch { /* table may not exist yet */ }
    return DEFAULT_DIMENSIONS;
  }

  /** Merge AI/user proposals into existing dimensions and persist */
  async mergeAndSave(domainId: string, proposals: DimensionProposal[]): Promise<DimensionProposal[]> {
    const existing = await this.load(domainId);
    const merged = [...existing];

    for (const p of proposals) {
      const idx = merged.findIndex(m => m.id === p.id);
      if (idx >= 0 && p.origin !== 'hardcoded') {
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
    return dims.map(d => d.suggestedEntityType);
  }

  private async persist(domainId: string, dimensions: DimensionProposal[]): Promise<void> {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_dimensions (domain_id, dimensions, updated_at)
       VALUES (?, ?, ?)`,
      [domainId, JSON.stringify(dimensions), Date.now()],
    );
  }
}

/**
 * Lightweight queryPlain matching DomainEntityStore's pattern.
 * Returns array of plain objects from Zotero.DB.
 */
async function queryPlain<T = Record<string, any>>(
  sql: string, params?: any[],
): Promise<T[]> {
  const rows: T[] = [];
  await Zotero.DB.queryAsync(sql, params, {
    onRow: (row: any) => {
      const obj: Record<string, any> = {};
      try {
        for (let i = 0; i < row.numEntries; i++) {
          try {
            obj[String(row.getResultByIndex(i))] = row.getResultByIndex(i);
          } catch { /* skip unreadable columns */ }
        }
      } catch {
        // If numEntries fails, fall back to single-column result
        try { obj['value'] = row.getResultByIndex(0); } catch { /* skip */ }
      }
      rows.push(obj as T);
    },
  });
  return rows;
}

export default new DimensionRegistry();
export { DEFAULT_DIMENSIONS };
