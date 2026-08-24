/**
 * EvidenceChain — Claim-evidence bidirectional linking with contradiction detection.
 *
 * Standalone class (no EvidenceStore dependency). Callers in research-task.ts hooks
 * create links based on what they see in AI output and evidence entries.
 *
 * Integration points (for future implementation in research-task.ts):
 * 1. writingHooks.onToolResult: when [[itemId:N]] appears in assistant output,
 *    call chain.linkClaimToEvidence()
 * 2. verifyCitations(): after R9/P1/R10, call chain.linkClaimToEvidence()
 *    with source: 'verification'
 * 3. buildResult: call chain.detectContradictions() and include in warnings
 */

import type {
  ClaimEvidenceLink,
  ClaimConfidence,
  ContradictionRecord,
  LinkedEvidence,
  LinkedClaim,
  EvidenceChainState,
  EvidenceSummary,
} from './evidenceChainTypes';
import { safeDebug } from "../../utils/logger";

const MAX_LINKS = 1000; // LRU cap

export class EvidenceChain {
  private links: ClaimEvidenceLink[] = [];
  private claimIds = new Set<string>();

  // ── Core Operations ──

  /**
   * Add a claim-evidence link. Deduplicates by (claimId, evidenceId, relation).
   * If a duplicate exists, updates strength to the max of old and new.
   */
  linkClaimToEvidence(
    claimId: string,
    evidenceId: string,
    relation: ClaimEvidenceLink['relation'],
    opts?: { strength?: number; source?: ClaimEvidenceLink['source'] },
  ): void {
    // Register the claim
    this.claimIds.add(claimId);

    const strength = Math.min(1, Math.max(0, opts?.strength ?? 0.5));
    const source: ClaimEvidenceLink['source'] = opts?.source ?? 'agent';

    // Dedup: find existing link with same (claimId, evidenceId, relation)
    const existing = this.links.find(
      l => this.linkKey(l.claimId, l.evidenceId, l.relation) === this.linkKey(claimId, evidenceId, relation),
    );
    if (existing) {
      // Keep the stronger strength
      existing.strength = Math.max(existing.strength, strength);
      // Upgrade source from 'agent' to 'verification' if verified
      if (source === 'verification') {
        existing.source = 'verification';
      }
      return;
    }

    const link: ClaimEvidenceLink = {
      claimId,
      evidenceId,
      relation,
      strength,
      source,
      createdAt: Date.now(),
    };

    this.links.push(link);
    this.evictIfFull();
  }

  /** Get all evidence linked to a claim */
  getEvidenceForClaim(claimId: string): LinkedEvidence[] {
    const result: LinkedEvidence[] = [];
    for (const link of this.links) {
      if (link.claimId === claimId) {
        result.push({
          evidenceId: link.evidenceId,
          relation: link.relation,
          strength: link.strength,
          source: link.source,
        });
      }
    }
    return result;
  }

  /** Get all claims linked to an evidence entry */
  getClaimsForEvidence(evidenceId: string): LinkedClaim[] {
    const result: LinkedClaim[] = [];
    for (const link of this.links) {
      if (link.evidenceId === evidenceId) {
        result.push({
          claimId: link.claimId,
          relation: link.relation,
          strength: link.strength,
          source: link.source,
        });
      }
    }
    return result;
  }

  /**
   * Compute confidence for a claim based on linked evidence.
   * netConfidence ranges from -1 (fully contradicted) to 1 (fully supported).
   * Formula: (supporting - contradicting) / total evidence count.
   * Returns zero-confidence if no evidence is linked.
   */
  getConfidenceForClaim(claimId: string): ClaimConfidence {
    const evidence = this.getEvidenceForClaim(claimId);
    let supporting = 0;
    let contradicting = 0;
    let qualifying = 0;

    for (const e of evidence) {
      const weighted = e.strength;
      switch (e.relation) {
        case 'supports':
          supporting += weighted;
          break;
        case 'contradicts':
          contradicting += weighted;
          break;
        case 'qualifies':
          qualifying += weighted;
          break;
      }
    }

    const evidenceCount = evidence.length;
    const netConfidence = evidenceCount > 0
      ? (supporting - contradicting) / evidenceCount
      : 0;

    return {
      claimId,
      supporting,
      contradicting,
      qualifying,
      netConfidence: Math.max(-1, Math.min(1, netConfidence)),
      evidenceCount,
    };
  }

  /**
   * Detect contradictions among linked evidence.
   *
   * - medium_conflict: Same evidenceId has both 'supports' and 'contradicts'
   *   links to different claims (medium severity).
   * - direct: Same claimId has both 'supports' and 'contradicts' evidence
   *   links (high severity).
   */
  detectContradictions(): ContradictionRecord[] {
    const results: ContradictionRecord[] = [];
    const now = Date.now();

    // Group links by evidenceId
    const byEvidence = new Map<string, ClaimEvidenceLink[]>();
    for (const link of this.links) {
      let group = byEvidence.get(link.evidenceId);
      if (!group) {
        group = [];
        byEvidence.set(link.evidenceId, group);
      }
      group.push(link);
    }

    // Detect medium_conflict: same evidence supports and contradicts different claims
    for (const [evidenceId, group] of byEvidence) {
      const hasSupports = group.some(l => l.relation === 'supports');
      const hasContradicts = group.some(l => l.relation === 'contradicts');
      if (hasSupports && hasContradicts) {
        // Find the specific claim pairs involved
        const supportClaims = new Set(group.filter(l => l.relation === 'supports').map(l => l.claimId));
        const contradictClaims = new Set(group.filter(l => l.relation === 'contradicts').map(l => l.claimId));
        // Only flag if the claims are different (same claim = direct, handled below)
        for (const sc of supportClaims) {
          for (const cc of contradictClaims) {
            if (sc !== cc) {
              results.push({
                evidenceIdA: `${sc}:${evidenceId}`,
                evidenceIdB: `${cc}:${evidenceId}`,
                type: 'medium_conflict',
                description: `Evidence "${evidenceId}" supports claim "${sc}" but contradicts claim "${cc}"`,
                detectedAt: now,
              });
            }
          }
        }
      }
    }

    // Group links by claimId
    const byClaim = new Map<string, ClaimEvidenceLink[]>();
    for (const link of this.links) {
      let group = byClaim.get(link.claimId);
      if (!group) {
        group = [];
        byClaim.set(link.claimId, group);
      }
      group.push(link);
    }

    // Detect direct: same claim has both supports and contradicts evidence
    for (const [claimId, group] of byClaim) {
      const supports = group.filter(l => l.relation === 'supports');
      const contradicts = group.filter(l => l.relation === 'contradicts');
      if (supports.length > 0 && contradicts.length > 0) {
        for (const s of supports) {
          for (const c of contradicts) {
            results.push({
              evidenceIdA: s.evidenceId,
              evidenceIdB: c.evidenceId,
              type: 'direct',
              description: `Claim "${claimId}" is both supported by "${s.evidenceId}" and contradicted by "${c.evidenceId}"`,
              detectedAt: now,
            });
          }
        }
      }
    }

    return results;
  }

  /** Get the total number of links */
  getLinkCount(): number {
    return this.links.length;
  }

  /** Get all registered claim IDs */
  getClaimIds(): string[] {
    return [...this.claimIds];
  }

  /** Get a summary of the chain state for frontend whitebox display */
  getEvidenceSummary(): EvidenceSummary {
    const claimConfidences = new Map<string, ReturnType<typeof this.getConfidenceForClaim>>();
    for (const claimId of this.claimIds) {
      claimConfidences.set(claimId, this.getConfidenceForClaim(claimId));
    }

    const claims = Array.from(claimConfidences.entries())
      .map(([claimId, conf]) => ({
        claimId,
        evidenceCount: conf.evidenceCount,
        netConfidence: conf.netConfidence,
        supporting: conf.supporting,
        contradicting: conf.contradicting,
      }))
      .sort((a, b) => b.evidenceCount - a.evidenceCount)
      .slice(0, 10);

    const contradictions = this.detectContradictions();

    return {
      totalLinks: this.links.length,
      totalClaims: this.claimIds.size,
      contradictionCount: contradictions.length,
      topClaims: claims,
    };
  }

  // ── Serialization ──

  /**
   * Serialize the chain state for checkpoint persistence.
   * Claims (Set) are serialized as an array of strings.
   */
  serialize(): string {
    try {
      const state: EvidenceChainState = {
        links: this.links,
        claims: [...this.claimIds],
      };
      return JSON.stringify(state);
    } catch (e) {
      safeDebug("[Leadero] EvidenceChain: " + e);
      // Minimal fallback: empty state
      return JSON.stringify({ links: [], claims: [] });
    }
  }

  /**
   * Deserialize and restore chain state from a previously serialized string.
   * Merges with current state: links are deduplicated by (claimId, evidenceId, relation),
   * claims are unioned. Returns true on success, false on parse failure.
   */
  deserialize(data: string): boolean {
    try {
      const parsed = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object') {
        return false;
      }

      // Accept both old format (no 'links' key → init empty) and new format
      const incomingLinks: ClaimEvidenceLink[] = Array.isArray(parsed.links) ? parsed.links : [];
      const incomingClaims: string[] = Array.isArray(parsed.claims) ? parsed.claims : [];

      // Merge links: dedup by (claimId, evidenceId, relation)
      const existingKeys = new Set(
        this.links.map(l => this.linkKey(l.claimId, l.evidenceId, l.relation)),
      );
      for (const link of incomingLinks) {
        if (!this.isValidLink(link)) continue;
        const key = this.linkKey(link.claimId, link.evidenceId, link.relation);
        if (existingKeys.has(key)) {
          // Merge: keep stronger strength (clamped to [0,1]), upgrade source
          const existing = this.links.find(
            l => this.linkKey(l.claimId, l.evidenceId, l.relation) === key,
          )!;
          existing.strength = Math.min(1, Math.max(0, Math.max(existing.strength, link.strength)));
          if (link.source === 'verification') {
            existing.source = 'verification';
          }
        } else {
          this.links.push(link);
          existingKeys.add(key);
        }
      }

      // Merge claims (union)
      for (const claimId of incomingClaims) {
        if (typeof claimId === 'string') {
          this.claimIds.add(claimId);
        }
      }

      this.evictIfFull();
      return true;
    } catch (e) {
      safeDebug("[Leadero] EvidenceChain: " + e);
      return false;
    }
  }

  // ── LRU Eviction ──

  /**
   * Remove oldest links when over MAX_LINKS.
   * Oldest = lowest createdAt timestamp.
   */
  private evictIfFull(): void {
    if (this.links.length <= MAX_LINKS) return;

    // Sort by createdAt ascending (oldest first), remove excess
    this.links.sort((a, b) => a.createdAt - b.createdAt);
    this.links.splice(0, this.links.length - MAX_LINKS);

    // Clean up claimIds that no longer have any links
    const remainingClaimIds = new Set(this.links.map(l => l.claimId));
    for (const claimId of this.claimIds) {
      if (!remainingClaimIds.has(claimId)) {
        this.claimIds.delete(claimId);
      }
    }
  }

  /**
   * Build a collision-safe dedup key for a claim-evidence link.
   *
   * Uses JSON.stringify rather than `:`-delimited concatenation so that IDs
   * containing the delimiter character (e.g. "doi:10.1/abc") cannot collide
   * with each other. Called from both linkClaimToEvidence and deserialize.
   */
  private linkKey(claimId: string, evidenceId: string, relation: string): string {
    return JSON.stringify([claimId, evidenceId, relation]);
  }

  /**
   * Validate a deserialized link has the required shape.
   */
  private isValidLink(link: any): link is ClaimEvidenceLink {
    return (
      link
      && typeof link.claimId === 'string'
      && typeof link.evidenceId === 'string'
      && (link.relation === 'supports' || link.relation === 'contradicts' || link.relation === 'qualifies')
      && typeof link.strength === 'number'
      && typeof link.createdAt === 'number'
    );
  }
}
