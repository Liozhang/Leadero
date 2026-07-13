/**
 * session-model-snapshot — verifies that the AI model snapshot flows from
 * PipelineSession.config.modelId through toResearchSessionSummary, so the
 * research UI can render "this session used model X".
 *
 * toResearchSessionSummary is a pure adapter (object spread + null-safe field
 * reads), so this spec exercises it directly with a minimal session mock — no
 * DB / AgentEngine / preset runner required.
 *
 * Run via:  npm test   (boots Zotero, then `zotero-plugin test`)
 */

describe('toResearchSessionSummary — modelId snapshot', function () {
  this.timeout(10000);

  let toResearchSessionSummary;

  beforeEach(async function () {
    ({ toResearchSessionSummary } = await import(
      '../src/core/pipeline/sessionAdapters.js'
    ));
  });

  /** Minimal PipelineSession shape — only fields the adapter reads. */
  function makeSession(config) {
    return {
      sessionId: 'sess-1',
      question: config.question,
      status: 'executing',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pipelineType: 'research-task',
      outputCollectionId: undefined,
      config,
      result: { data: {} },
    };
  }

  it('maps config.modelId onto the summary', function () {
    const session = makeSession({ question: 'q', modelId: 'claude-x' });
    const summary = toResearchSessionSummary(session);
    expect(summary.modelId).to.equal('claude-x');
  });

  it('preserves modelId alongside other config-derived fields', function () {
    const session = makeSession({
      question: 'q',
      modelId: 'claude-x',
      topicName: 'Attention',
      keywords: ['transformer'],
      field: 'cs',
      scope: 'broad',
      collectionId: 42,
    });
    const summary = toResearchSessionSummary(session);
    // modelId flows through the same path as the other config snapshots.
    expect(summary.modelId).to.equal('claude-x');
    expect(summary.topicName).to.equal('Attention');
    expect(summary.keywords).to.deep.equal(['transformer']);
    expect(summary.field).to.equal('cs');
    expect(summary.scope).to.equal('broad');
    expect(summary.collectionId).to.equal(42);
  });

  it('returns modelId === undefined when config has no modelId (back-compat)', function () {
    const session = makeSession({ question: 'q' });
    const summary = toResearchSessionSummary(session);
    expect(summary.modelId).to.equal(undefined);
  });

  it('returns modelId === undefined when session has no config', function () {
    // Old persisted sessions may pre-date the modelId field. The adapter must
    // not throw — it should surface undefined just like topicName/keywords.
    const session = {
      sessionId: 'sess-2',
      question: 'q',
      status: 'completed',
      createdAt: Date.now(),
      pipelineType: 'research-task',
      result: { data: {} },
      // no config field at all
    };
    const summary = toResearchSessionSummary(session);
    expect(summary.modelId).to.equal(undefined);
    expect(summary.topicName).to.equal(undefined);
  });
});
