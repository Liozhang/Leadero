describe('claimIdHash', function () {
  this.timeout(10000);

  it('returns a non-empty string', async function () {
    const { hashClaim } = await import('../src/core/research/claimIdHash.js');
    const h = hashClaim('Transformer uses self-attention');
    expect(h).to.be.a('string');
    expect(h.length).to.be.greaterThan(0);
  });

  it('is deterministic — same input produces same hash', async function () {
    const { hashClaim } = await import('../src/core/research/claimIdHash.js');
    const h1 = hashClaim('SSM outperforms Transformer on long sequences');
    const h2 = hashClaim('SSM outperforms Transformer on long sequences');
    expect(h1).to.equal(h2);
  });

  it('normalizes whitespace and case before hashing', async function () {
    const { hashClaim } = await import('../src/core/research/claimIdHash.js');
    const h1 = hashClaim('  SSM Outperforms Transformer  ');
    const h2 = hashClaim('ssm outperforms transformer');
    expect(h1).to.equal(h2);
  });

  it('produces different hashes for different claims', async function () {
    const { hashClaim } = await import('../src/core/research/claimIdHash.js');
    const h1 = hashClaim('SSM outperforms Transformer on long sequences');
    const h2 = hashClaim('Transformer outperforms SSM on short sequences');
    expect(h1).to.not.equal(h2);
  });

  it('handles empty string without throwing', async function () {
    const { hashClaim } = await import('../src/core/research/claimIdHash.js');
    expect(() => hashClaim('')).to.not.throw();
  });
});
