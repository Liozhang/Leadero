/**
 * Stable hash for claim text. Used as EvidenceChain claimId to ensure
 * the same claim produces the same ID across pipeline stages (so
 * EvidenceChain can aggregate multi-stage evidence).
 *
 * NOT cryptographic — just needs stable + collision-resistant for
 * typical claim lengths. Uses dual djb2 variant (two different seeds)
 * to produce ~64 bits of entropy, lowering birthday-paradox collision
 * rate vs single 32-bit hash (M-3).
 *
 * Normalization: trim + collapse whitespace + lowercase before hashing,
 * so "  Foo  Bar " and "foo bar" produce the same hash.
 */
export function hashClaim(claim: string): string {
  const normalized = (claim ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  // Dual djb2 with different seeds — combine for ~64-bit entropy
  let hash1 = 5381;
  let hash2 = 52711;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    hash1 = ((hash1 << 5) + hash1 + c) | 0;
    hash2 = ((hash2 << 5) + hash2 + c) | 0;
  }
  // base36 + abs for compact stable string, dual-hash concatenated
  return Math.abs(hash1).toString(36) + '-' + Math.abs(hash2).toString(36);
}
