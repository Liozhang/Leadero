/**
 * Stable hash for claim text. Used as EvidenceChain claimId to ensure
 * the same claim produces the same ID across pipeline stages (so
 * EvidenceChain can aggregate multi-stage evidence).
 *
 * NOT cryptographic — just needs stable + collision-resistant for
 * typical claim lengths. Uses djb2 variant (zero dependencies).
 *
 * Normalization: trim + collapse whitespace + lowercase before hashing,
 * so "  Foo  Bar " and "foo bar" produce the same hash.
 */
export function hashClaim(claim: string): string {
  const normalized = (claim ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  // djb2 variant
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) | 0;
  }
  // base36 + abs for compact stable string
  return Math.abs(hash).toString(36);
}
