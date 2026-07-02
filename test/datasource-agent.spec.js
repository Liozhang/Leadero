/**
 * planStore + DatasourceManagerSession unit tests.
 */
const expect = window.expect;

describe('planStore', function () {
  this.timeout(5000);

  it('stores and retrieves a plan within TTL', async function () {
    const { savePlan, getPlan } = await Zotero.Leadero.testAccess.getPlanStore();
    const token = await savePlan({
      rows: [{ x: 1 }],
      plan: { insertCount: 1, updateCount: 0, noopCount: 0, olderOverwrites: [] },
    });
    expect(token).to.be.a('string');
    const retrieved = await getPlan(token);
    expect(retrieved).to.exist;
    expect(retrieved.plan.insertCount).to.equal(1);
  });

  it('returns null for expired token', async function () {
    const { savePlan, getPlan } = await Zotero.Leadero.testAccess.getPlanStore();
    const token = await savePlan({ rows: [], plan: {} }, 0); // TTL = 0ms
    await new Promise((r) => setTimeout(r, 10));
    const retrieved = await getPlan(token);
    expect(retrieved).to.equal(null);
  });

  it('evicts oldest when map exceeds MAX_ENTRIES', async function () {
    const { savePlan, getPlan, _resetForTest } = await Zotero.Leadero.testAccess.getPlanStore();
    _resetForTest();
    const tokens = [];
    for (let i = 0; i < 1100; i++) { // MAX_ENTRIES = 1000
      tokens.push(await savePlan({ rows: [], plan: { i } }));
    }
    const first = await getPlan(tokens[0]);
    expect(first).to.equal(null); // 最旧的被 evict
    const last = await getPlan(tokens[1099]);
    expect(last).to.exist;
  });
});

describe('DatasourceManagerSession', function () {
  this.timeout(5000);

  it('tracks session-scoped approvals', async function () {
    const { DatasourceManagerSession } = await Zotero.Leadero.testAccess.getSessionClass();
    const session = new DatasourceManagerSession('test-session');
    expect(session.isApproved('jcr', 'update')).to.equal(false);
    session.approve('jcr', 'update', 'session');
    expect(session.isApproved('jcr', 'update')).to.equal(true);
    expect(session.isApproved('cass', 'update')).to.equal(false); // 不同域不豁免
    expect(session.isApproved('jcr', 'delete')).to.equal(false); // 不同 op 不豁免
  });

  it('clear / clear-all / older-overwrite never approved by session scope', async function () {
    const { DatasourceManagerSession } = await Zotero.Leadero.testAccess.getSessionClass();
    const session = new DatasourceManagerSession('test-session');
    session.approve('jcr', 'clear', 'session'); // 即使调了
    expect(session.isApproved('jcr', 'clear')).to.equal(false); // 仍 false
  });
});
