/**
 * AgentVerifier — post-hoc verification layers for agent output
 *
 * Extracted from AgentEngine.verifyContent.
 * Owns the three verification layers (citation, claim-source, metadata)
 * and returns the verified content plus any metadata mismatches.
 */

import { CitationVerifier } from "../verification/CitationVerifier";
import { ClaimSourceVerifier } from "../verification/ClaimSourceVerifier";
import { MetadataVerifier } from "../verification/MetadataVerifier";
import type { MetadataMismatch } from "../verification/MetadataVerifier";
import type { AgentOutput } from "../../types/agent";
import { getString } from "../../utils/locale";

export class AgentVerifier {
  /**
   * Run post-hoc verification layers on final agent output.
   *
   * Per-layer control via VerificationFlags (each flag is the resolved "skip"
   * boolean for that layer — callers compute these from AgentInput's granular
   * disable* flags + the aggregate disableVerification).
   *
   * Layer 1 (CitationVerifier) and Layer 2 (ClaimSourceVerifier) mutate content
   * in place (annotate/strip). Layer 3 (MetadataVerifier) is read-only and
   * returns mismatches which we surface back to the caller via the return
   * object so it can render them as warnings.
   *
   * Short-circuits when content is empty, no actions were collected, or ALL
   * three layers are skipped (mirrors the legacy single-skip behavior).
   */
  static async verify(
    content: string,
    actions: any[],
    claimVerifier: ClaimSourceVerifier | null,
    flags: {
      skipCitation: boolean;
      skipClaim: boolean;
      skipMetadata: boolean;
    },
  ): Promise<{
    content: string;
    metadataMismatches: MetadataMismatch[];
    verificationReport: NonNullable<AgentOutput["verificationReport"]>;
  }> {
    const noActions = actions.length === 0;
    const allSkipped =
      flags.skipCitation && flags.skipClaim && flags.skipMetadata;
    if (!content || noActions || allSkipped) {
      // Short-circuited — no layers ran. Surface this so callers can show
      // "not checked" rather than implying "verified".
      return { content, metadataMismatches: [], verificationReport: { ran: false } };
    }
    try {
      let verified = content;
      const report: NonNullable<AgentOutput["verificationReport"]> = { ran: true };
      const degraded: string[] = [];
      // V1: Citation verification (mutates content — annotates/strips invalid citations)
      if (!flags.skipCitation) {
        const citationResult = CitationVerifier.verify(verified, actions);
        verified = citationResult.annotatedContent;
        report.citation = {
          ran: true,
          total: citationResult.totalCount,
          valid: citationResult.validCount,
          flagged: citationResult.totalCount - citationResult.validCount,
        };
      }
      // V2: Claim-source verification (async: Jaccard + optional embedding cosine; mutates)
      if (!flags.skipClaim && claimVerifier) {
        const claimResult = await claimVerifier.verify(verified);
        verified = claimResult.annotatedContent;
        // Flagging only matters when there were claims to check; absence of
        // [[itemId:N]] markers means claim verification had nothing to work on.
        if (claimResult.totalClaims > 0 && !claimResult.embeddingUsed) {
          degraded.push("claim-embedding-unavailable");
        }
        report.claim = {
          ran: true,
          total: claimResult.totalClaims,
          verified: claimResult.verifiedClaims,
          flagged: claimResult.totalClaims - claimResult.verifiedClaims,
          embeddingUsed: claimResult.embeddingUsed,
        };
      }
      // V3: Metadata verification (read-only — returns mismatches, does NOT modify content).
      // Previously the return value was discarded, which meant title/year fabrication
      // detection never surfaced anywhere. Capture it now so callers can warn the user.
      let metadataMismatches: MetadataMismatch[] = [];
      if (!flags.skipMetadata) {
        const mdResult = MetadataVerifier.verify(verified);
        metadataMismatches = mdResult.mismatches;
        report.metadata = { ran: true, mismatches: metadataMismatches.length };
      }
      if (degraded.length > 0) report.degraded = degraded;
      return { content: verified, metadataMismatches, verificationReport: report };
    } catch (e) {
      Zotero.debug("[Leadero] AgentVerifier: verification failed: " + e);
      // Append a visible warning so the user knows the output was not verified.
      // Verification covers: citation accuracy, claim-source matching, metadata integrity.
      return {
        content: `${content}\n\n---\n> ⚠️ **${getString("chat-verification-failed")}**\n> ${getString("chat-verification-failed-detail")}`,
        metadataMismatches: [],
        verificationReport: { ran: false, degraded: ["verification-threw"] },
      };
    }
  }
}
