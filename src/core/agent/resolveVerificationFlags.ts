/**
 * resolveVerificationFlags — pure helper that decides which of AgentEngine's
 * three verification layers (Citation / Claim / Metadata) should run.
 *
 * Extracted to its own module so it can be unit-tested in isolation —
 * importing from AgentEngine.ts pulls in the entire provider/Zotero dependency
 * graph, which is unavailable under vitest's Node runner.
 *
 * Granular flags (disableCitationVerification / disableClaimVerification /
 * disableMetadataVerification) take precedence when explicitly defined;
 * otherwise fall back to the aggregate disableVerification. This keeps
 * backward compatibility (a caller setting only disableVerification=true
 * still skips all three) while allowing pipelines to selectively enable a
 * single layer (e.g. deep research keeps metadata verification ON while
 * citation/claim stay off because the pipeline runs its own verifyCitations).
 *
 * Semantics: `sub ?? agg` — if the granular flag is undefined, use aggregate;
 * if it's explicitly true/false, it wins. Note this means setting a granular
 * flag to `false` on a phase with `disableVerification: true` will ENABLE that
 * one layer — exactly the deep-research review-phase pattern.
 */

export interface VerificationFlagInput {
  disableVerification?: boolean;
  disableCitationVerification?: boolean;
  disableClaimVerification?: boolean;
  disableMetadataVerification?: boolean;
}

export interface VerificationFlags {
  skipCitation: boolean;
  skipClaim: boolean;
  skipMetadata: boolean;
}

export function resolveVerificationFlags(input: VerificationFlagInput): VerificationFlags {
  const agg = input.disableVerification === true;
  return {
    skipCitation: input.disableCitationVerification ?? agg,
    skipClaim: input.disableClaimVerification ?? agg,
    skipMetadata: input.disableMetadataVerification ?? agg,
  };
}
