describe('ClaimEvidenceLinkParser', function () {
  this.timeout(10000);
  let parseClaimEvidenceLinks;

  beforeEach(async function () {
    ({ parseClaimEvidenceLinks } = await import(
      '../src/core/research/ClaimEvidenceLinkParser.js'
    ));
  });

  it('parses a well-formed claim-evidence block', function () {
    const markdown = `Some analysis text.

<!-- claim-evidence-links -->
\`\`\`json
{
  "links": [
    {"claim": "Claim A", "evidenceItemId": 123, "relation": "supports"},
    {"claim": "Claim B", "evidenceItemId": 456, "relation": "contradicts"}
  ]
}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(2);
    expect(links[0].claim).to.equal('Claim A');
    expect(links[0].evidenceItemId).to.equal(123);
    expect(links[0].relation).to.equal('supports');
    expect(links[1].relation).to.equal('contradicts');
  });

  it('returns [] when no claim-evidence block present', function () {
    const markdown = 'Just a normal analysis without any JSON block.';
    expect(parseClaimEvidenceLinks(markdown)).to.deep.equal([]);
  });

  it('returns [] when JSON is malformed', function () {
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{ this is not valid json
\`\`\`
<!-- /claim-evidence-links -->`;
    expect(parseClaimEvidenceLinks(markdown)).to.deep.equal([]);
  });

  it('filters out invalid items (empty claim, non-numeric itemId, bad relation)', function () {
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{
  "links": [
    {"claim": "", "evidenceItemId": 123, "relation": "supports"},
    {"claim": "Valid", "evidenceItemId": "not-a-number", "relation": "supports"},
    {"claim": "Also valid", "evidenceItemId": 456, "relation": "invalid-relation"},
    {"claim": "Good", "evidenceItemId": 789, "relation": "qualifies"}
  ]
}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(1);
    expect(links[0].claim).to.equal('Good');
    expect(links[0].relation).to.equal('qualifies');
  });

  it('normalizes relation case (e.g. Supports → supports)', function () {
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{"links": [{"claim": "X", "evidenceItemId": 1, "relation": "Supports"}]}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(1);
    expect(links[0].relation).to.equal('supports');
  });

  it('truncates claim text longer than 200 chars', function () {
    const longClaim = 'a'.repeat(300);
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{"links": [{"claim": "${longClaim}", "evidenceItemId": 1, "relation": "supports"}]}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(1);
    expect(links[0].claim.length).to.equal(200);
  });

  it('deduplicates identical claim+evidence+relation combinations', function () {
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{
  "links": [
    {"claim": "Same claim", "evidenceItemId": 100, "relation": "supports"},
    {"claim": "Same claim", "evidenceItemId": 100, "relation": "supports"}
  ]
}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(1);
  });

  it('uses first block when multiple claim-evidence markers present', function () {
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{"links": [{"claim": "First", "evidenceItemId": 1, "relation": "supports"}]}
\`\`\`
<!-- /claim-evidence-links -->

More text.

<!-- claim-evidence-links -->
\`\`\`json
{"links": [{"claim": "Second", "evidenceItemId": 2, "relation": "supports"}]}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(1);
    expect(links[0].claim).to.equal('First');
  });

  // M-4: string-encoded evidenceItemId (some LLMs output numbers as strings)
  it('accepts string-encoded evidenceItemId and coerces to number', function () {
    const markdown = `<!-- claim-evidence-links -->
\`\`\`json
{"links": [{"claim": "String ID test", "evidenceItemId": "12345", "relation": "supports"}]}
\`\`\`
<!-- /claim-evidence-links -->`;
    const links = parseClaimEvidenceLinks(markdown);
    expect(links).to.have.lengthOf(1);
    expect(links[0].evidenceItemId).to.equal(12345);
    expect(typeof links[0].evidenceItemId).to.equal('number');
  });
});
