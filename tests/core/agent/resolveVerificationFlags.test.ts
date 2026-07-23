/**
 * resolveVerificationFlags — pure-function tests for the linchpin that decides
 * which of the three verification layers (Citation / Claim / Metadata) run
 * inside AgentEngine.verifyContent.
 *
 * Extracted as an exported function specifically so this logic is testable
 * without instantiating AgentEngine (which pulls in Zotero globals + provider
 * state). The semantics here are the contract every preset relies on:
 *   - aggregate `disableVerification: true` skips all three
 *   - a granular flag, when EXPLICITLY set, overrides the aggregate for that
 *     layer only (this is how deep research keeps MetadataVerifier on while
 *     Citation/Claim stay off)
 *   - a granular flag of `undefined` falls back to the aggregate
 *
 * If anyone refactors `sub ?? agg` to `sub || agg` (or flips the default),
 * these tests must fail loudly — silent breakage here would either re-enable
 * expensive verification in deep research or disable fabrication detection.
 */
import { describe, it, expect } from "vitest";
import { resolveVerificationFlags } from "../../../src/core/agent/resolveVerificationFlags";

describe("resolveVerificationFlags", () => {
  it("skips all three layers when disableVerification: true and no granular flags", () => {
    const r = resolveVerificationFlags({ disableVerification: true });
    expect(r).toEqual({ skipCitation: true, skipClaim: true, skipMetadata: true });
  });

  it("enables all three layers when disableVerification: false", () => {
    const r = resolveVerificationFlags({ disableVerification: false });
    expect(r).toEqual({ skipCitation: false, skipClaim: false, skipMetadata: false });
  });

  it("treats undefined disableVerification as 'not set' (enables all)", () => {
    // Chat path: callers typically don't set disableVerification at all.
    const r = resolveVerificationFlags({});
    expect(r).toEqual({ skipCitation: false, skipClaim: false, skipMetadata: false });
  });

  it("granular flag EXPLICITLY false overrides aggregate true (the deep-research pattern)", () => {
    // This is the research-task review phase: disableVerification: true
    // (Citation+Claim off, pipeline runs its own verifyCitations) but
    // disableMetadataVerification: false (MetadataVerifier stays ON).
    const r = resolveVerificationFlags({
      disableVerification: true,
      disableMetadataVerification: false,
    });
    expect(r).toEqual({ skipCitation: true, skipClaim: true, skipMetadata: false });
  });

  it("granular flag EXPLICITLY true overrides aggregate false", () => {
    // A caller could keep Citation+Metadata on but selectively disable Claim.
    const r = resolveVerificationFlags({
      disableVerification: false,
      disableClaimVerification: true,
    });
    expect(r).toEqual({ skipCitation: false, skipClaim: true, skipMetadata: false });
  });

  it("granular flag undefined falls back to aggregate (true)", () => {
    const r = resolveVerificationFlags({
      disableVerification: true,
      disableCitationVerification: undefined,
    });
    expect(r.skipCitation).toBe(true);
  });

  it("granular flag undefined falls back to aggregate (false)", () => {
    const r = resolveVerificationFlags({
      disableVerification: false,
      disableMetadataVerification: undefined,
    });
    expect(r.skipMetadata).toBe(false);
  });

  it("each layer can be independently controlled", () => {
    // All three granular flags set differently — verify none bleed into another.
    const r = resolveVerificationFlags({
      disableVerification: true,
      disableCitationVerification: false,
      disableClaimVerification: undefined, // → agg true
      disableMetadataVerification: false,
    });
    expect(r).toEqual({ skipCitation: false, skipClaim: true, skipMetadata: false });
  });

  it("explicit granular true wins even when aggregate is also true (redundant but explicit)", () => {
    const r = resolveVerificationFlags({
      disableVerification: true,
      disableCitationVerification: true,
    });
    expect(r.skipCitation).toBe(true);
  });

  it("does NOT mutate the input object", () => {
    const input = { disableVerification: true, disableMetadataVerification: false };
    const snapshot = { ...input };
    resolveVerificationFlags(input);
    expect(input).toEqual(snapshot);
  });
});
