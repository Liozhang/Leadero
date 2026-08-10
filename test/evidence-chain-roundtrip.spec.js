/**
 * M-5: EvidenceChain serialize/deserialize round-trip test.
 * Locks the C-A resume contract: buildPhaseState serializes via chain.serialize(),
 * onResume deserializes via new EvidenceChain() + deserialize(). If schema drifts,
 * links silently fail to restore → BeliefRevisor/ContradictionSync get empty data.
 */
describe('EvidenceChain round-trip (M-5)', function () {
  this.timeout(10000);

  it('serialize → deserialize preserves links and contradictions', async function () {
    const { EvidenceChain } = await import(
      '../src/core/research/EvidenceChain.js'
    );
    const chain1 = new EvidenceChain();
    // Add links including a contradiction (same claim, support + contradict)
    chain1.linkClaimToEvidence('claim-1', 'ev-1', 'supports');
    chain1.linkClaimToEvidence('claim-1', 'ev-2', 'contradicts');
    chain1.linkClaimToEvidence('claim-2', 'ev-3', 'supports');

    // Serialize
    const serialized = chain1.serialize();
    expect(serialized).to.be.a('string');
    expect(serialized.length).to.be.greaterThan(0);

    // Deserialize into a fresh chain
    const chain2 = new EvidenceChain();
    const ok = chain2.deserialize(serialized);
    expect(ok).to.equal(true);

    // Verify links restored: claim-1 should have 2 evidence entries
    const evidenceForClaim1 = chain2.getEvidenceForClaim('claim-1');
    expect(evidenceForClaim1.length, 'claim-1 evidence count').to.equal(2);

    // Verify contradictions detected after round-trip
    // claim-1 has both supports (ev-1) and contradicts (ev-2) → direct contradiction
    const contradictions = chain2.detectContradictions();
    expect(contradictions, 'contradictions array').to.be.an('array');
    expect(
      contradictions.length,
      'should detect at least one contradiction',
    ).to.be.greaterThan(0);
  });

  it('deserialize empty/invalid returns false gracefully', async function () {
    const { EvidenceChain } = await import(
      '../src/core/research/EvidenceChain.js'
    );
    const chain = new EvidenceChain();
    expect(chain.deserialize('')).to.equal(false);
    expect(chain.deserialize('not valid json')).to.equal(false);
    // Empty but valid JSON object — should succeed with no links
    expect(chain.deserialize('{}')).to.equal(true);
  });

  it('serialize empty chain produces valid JSON', async function () {
    const { EvidenceChain } = await import(
      '../src/core/research/EvidenceChain.js'
    );
    const chain = new EvidenceChain();
    const serialized = chain.serialize();
    expect(serialized).to.be.a('string');
    // Should be parseable JSON
    expect(() => JSON.parse(serialized)).to.not.throw();
  });
});
