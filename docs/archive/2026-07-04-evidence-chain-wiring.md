# EvidenceChain Wiring (P1.5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire EvidenceChain into Deep Research pipeline so it accumulates real claim-evidence data across exploration/investigation/section-writing phases, fixing P1's ContradictionSync dead code and providing P2 data foundation.

**Architecture:** New `ClaimEvidenceLinkParser` + `claimIdHash` modules. Modify `research-task.ts` to instantiate EvidenceChain at pipeline start and call `linkClaimToEvidence` from each phase's `onSubTaskComplete` hook. Modify 3 `FALLBACK_*_PROMPT` constants in `prompts.ts` to emit JSON claim-evidence blocks.

**Tech Stack:** TypeScript, Zotero pipeline (PipelineEngine / PhaseHooks / RunState), no new dependencies (djb2 hash variant).

**Spec reference:** `docs/superpowers/specs/2026-07-04-evidence-chain-wiring-design.md`

---

## Conventions

- **TDD loop per task**: write failing test → run to confirm fail → implement → run to confirm pass → commit.
- **Commit message format**: `✨ feat(p1.5): <desc>` / `🔧 fix(p1.5): <desc>` / `✅ test(p1.5): <desc>`.
- **Test constraint**: subagent CANNOT run `npm test` (Zotero GUI file-lock). Verify via `npx tsc --noEmit` + static inspection. Main session batch-runs tests after multiple tasks complete.
- **CLAUDE.md rules**: no `console.log` (use `Zotero.debug`); `??` for nullable defaults; parameter-bound LIKE in test cleanup; no over-engineering.
- **Test cleanup**: `afterEach` deletes test-prefixed rows; `before` clears all lens/research tables (scaffold profile pollution guard).
- **JSON fields**: `claim` (string, parser truncates to 200 chars), `evidenceItemId` (integer), `relation` (`'supports'|'contradicts'|'qualifies'`, parser normalizes case).

---

## File Structure

**Create:**
| Path | Responsibility |
|---|---|
| `src/core/research/claimIdHash.ts` | Stable djb2 hash of normalized claim text → claimId |
| `src/core/research/ClaimEvidenceLinkParser.ts` | Parse LLM markdown for `<!-- claim-evidence-links -->` JSON block |
| `test/claim-id-hash.spec.js` | claimIdHash unit tests |
| `test/evidence-chain-parser.spec.js` | ClaimEvidenceLinkParser unit tests |

**Modify:**
| Path | Change |
|---|---|
| `src/core/pipeline/presets/research-task.ts` | Instantiate `EvidenceChain` at pipeline init; add `linkClaimsToEvidence` helper; call it from 3 phases' `onSubTaskComplete` |
| `src/core/research/prompts.ts` | Append JSON emission instruction to `FALLBACK_EXPLORATION_PROMPT` / `FALLBACK_DEEP_DIVE_PROMPT` / `FALLBACK_SECTION_WRITING_PROMPT` |

**Key corrections vs spec** (discovered during plan exploration):
- Actual hook name: **`onSubTaskComplete`** (not `afterSubTask`)
- Investigation's `systemPromptKey` is **`'research-deep-dive'`** (not `'research-investigation'`)
- Prompts live in **`src/core/research/prompts.ts`** as `FALLBACK_*_PROMPT` constants (not `addon/content/prompts/*.md` — those files don't exist for these phases)
- All 3 phases (exploration/investigation/section-writing) have `hasSubTasks: true`, so `onSubTaskComplete` fires for each sub-task

---

## Task 1: claimIdHash + Unit Tests

**Files:**
- Create: `src/core/research/claimIdHash.ts`
- Create: `test/claim-id-hash.spec.js`

- [ ] **Step 1: Write the failing tests**

Create `test/claim-id-hash.spec.js`:

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --grep "claimIdHash"` (note: subagent cannot run; main session will batch)
Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Implement claimIdHash**

Create `src/core/research/claimIdHash.ts`:

```typescript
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
```

- [ ] **Step 4: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/research/claimIdHash.ts test/claim-id-hash.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(p1.5): claimIdHash — 稳定 djb2 hash 用于 claim ID 跨阶段一致

normalize(trim + collapse whitespace + lowercase) + djb2 variant + base36。
非密码学，只求稳定 + 跨阶段一致。零依赖。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 2: ClaimEvidenceLinkParser + Unit Tests

**Files:**
- Create: `src/core/research/ClaimEvidenceLinkParser.ts`
- Create: `test/evidence-chain-parser.spec.js`

- [ ] **Step 1: Write the failing tests**

Create `test/evidence-chain-parser.spec.js`:

```javascript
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Implement ClaimEvidenceLinkParser**

Create `src/core/research/ClaimEvidenceLinkParser.ts`:

```typescript
/**
 * Parse claim-evidence links from LLM markdown output.
 *
 * LLM is instructed (via FALLBACK_*_PROMPT additions) to append a
 * claim-evidence block at the END of its analysis:
 *
 *   <!-- claim-evidence-links -->
 *   ```json
 *   { "links": [ { "claim": "...", "evidenceItemId": 123, "relation": "supports" } ] }
 *   ```
 *   <!-- /claim-evidence-links -->
 *
 * Parser is robust: returns [] on any parse failure. Never throws.
 * Logs malformed samples via Zotero.debug for prompt iteration.
 *
 * Pattern follows parseReview.ts (3-layer fallback) but specialized
 * for the marker-delimited JSON block format.
 */

const START_MARKER = '<!-- claim-evidence-links -->';
const END_MARKER = '<!-- /claim-evidence-links -->';
const VALID_RELATIONS = new Set(['supports', 'contradicts', 'qualifies']);
const MAX_CLAIM_LENGTH = 200;

export interface ParsedLink {
  claim: string;
  evidenceItemId: number;
  relation: 'supports' | 'contradicts' | 'qualifies';
}

/**
 * Extract claim-evidence links from LLM markdown.
 * Returns [] on any failure. Never throws.
 */
export function parseClaimEvidenceLinks(markdown: string): ParsedLink[] {
  if (!markdown || typeof markdown !== 'string') return [];

  const block = extractFirstBlock(markdown);
  if (!block) return [];

  const jsonString = extractJsonFromBlock(block);
  if (!jsonString) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (e) {
    Zotero.debug(
      `[Leadero] ClaimEvidenceLinkParser: malformed JSON in claim-evidence block: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
    return [];
  }

  return normalizeLinks(parsed);
}

/**
 * Extract content between the first START_MARKER ... END_MARKER pair.
 */
function extractFirstBlock(markdown: string): string | null {
  const startIdx = markdown.indexOf(START_MARKER);
  if (startIdx < 0) return null;
  const afterStart = startIdx + START_MARKER.length;
  const endIdx = markdown.indexOf(END_MARKER, afterStart);
  if (endIdx < 0) return null;
  return markdown.slice(afterStart, endIdx);
}

/**
 * Extract the first ```json ... ``` fenced block content.
 */
function extractJsonFromBlock(block: string): string | null {
  const fenceMatch = block.match(/```json\s*\n([\s\S]*?)\n```/);
  if (fenceMatch) return fenceMatch[1];
  // Fallback: try unfenced JSON object/array
  const objMatch = block.match(/\{[\s\S]*\}/);
  return objMatch ? objMatch[0] : null;
}

/**
 * Normalize parsed JSON into validated ParsedLink[].
 * Filters invalid items, normalizes relation case, truncates claims,
 * deduplicates by (claim+evidenceItemId+relation).
 */
function normalizeLinks(parsed: unknown): ParsedLink[] {
  if (!parsed || typeof parsed !== 'object') return [];
  const linksRaw = (parsed as { links?: unknown }).links;
  if (!Array.isArray(linksRaw)) return [];

  const seen = new Set<string>();
  const result: ParsedLink[] = [];

  for (const item of linksRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    // claim: non-empty string, truncated to MAX_CLAIM_LENGTH
    const rawClaim = obj.claim;
    if (typeof rawClaim !== 'string' || rawClaim.trim().length === 0) continue;
    const claim = rawClaim.trim().slice(0, MAX_CLAIM_LENGTH);

    // evidenceItemId: integer (allow numeric string)
    const rawId = obj.evidenceItemId;
    const itemId =
      typeof rawId === 'number'
        ? rawId
        : typeof rawId === 'string'
          ? Number(rawId)
          : NaN;
    if (!Number.isFinite(itemId) || itemId <= 0) continue;

    // relation: lowercase + validate against enum
    const rawRelation = obj.relation;
    if (typeof rawRelation !== 'string') continue;
    const relation = rawRelation.toLowerCase().trim();
    if (!VALID_RELATIONS.has(relation)) continue;

    // dedup
    const dedupKey = `${claim}|${itemId}|${relation}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    result.push({
      claim,
      evidenceItemId: Math.floor(itemId),
      relation: relation as ParsedLink['relation'],
    });
  }

  return result;
}
```

- [ ] **Step 4: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/research/ClaimEvidenceLinkParser.ts test/evidence-chain-parser.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(p1.5): ClaimEvidenceLinkParser — 鲁棒解析 LLM JSON 块

提取 <!-- claim-evidence-links --> 标记之间的 ```json 块，
3 层 fallback（标记 → fenced → unfenced），
字段校验 + relation normalize + claim 截断 + dedup。
失败返回 [] 不抛错，malformed 样本 Zotero.debug 记录。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 3: Instantiate EvidenceChain + Inject into Pipeline State

**Files:**
- Modify: `src/core/pipeline/presets/research-task.ts`

This task sets up the integration point but doesn't wire any hooks yet — that's Task 4-5. Verification is via `tsc` (types) + main-session integration test (later).

- [ ] **Step 1: Read current pipeline init point**

Read `src/core/pipeline/presets/research-task.ts` to find where the pipeline is built. Look for:
- `export const researchTaskPreset: PipelinePreset` definition
- Where `state.mutable` is first populated (search `_evidence` or `_sectionDraftNoteIds` — these are existing mutable fields set during init)
- The `hooks` map structure

The cleanest injection point is **inside the `researchTaskPreset` definition** as a top-level setup function, OR in an existing `buildPipeline` helper if one exists.

- [ ] **Step 2: Add EvidenceChain import + init helper**

At the top of `src/core/pipeline/presets/research-task.ts`, add imports:

```typescript
import { EvidenceChain } from '../../research/EvidenceChain';
import { parseClaimEvidenceLinks } from '../../research/ClaimEvidenceLinkParser';
import { hashClaim } from '../../research/claimIdHash';
```

Add a helper function near other helpers (e.g., near `buildCitationUniverse` at line ~86):

```typescript
/**
 * P1.5: Wire claim-evidence links from a sub-task's LLM output into
 * the pipeline's EvidenceChain instance. Called from each phase's
 * onSubTaskComplete hook (exploration/investigation/section-writing).
 *
 * Robust: if _evidenceChain is missing or parser fails, silently
 * returns (pipeline must not break on linking failure).
 */
function linkClaimsToEvidence(
  output: string,
  state: RunState,
): void {
  try {
    const chain = state.mutable._evidenceChain as
      | EvidenceChain
      | undefined;
    if (!chain) return;
    const links = parseClaimEvidenceLinks(output);
    for (const link of links) {
      const claimId = hashClaim(link.claim);
      chain.linkClaimToEvidence(
        claimId,
        String(link.evidenceItemId),
        link.relation,
      );
    }
  } catch (e) {
    Zotero.debug(
      `[Leadero] linkClaimsToEvidence failed (non-blocking): ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
}
```

- [ ] **Step 3: Instantiate EvidenceChain at pipeline init**

Find the existing pipeline init point. The most reliable location is inside the `researchTaskPreset.hooks` object — add a new init hook OR inject at the first phase's `onPhaseComplete`.

**Preferred approach**: Look for an existing `buildPipeline` or `init` function. If none exists, inject lazily — at the START of each phase's `onSubTaskComplete`, ensure `_evidenceChain` exists:

Add this lazy-init helper near `linkClaimsToEvidence`:

```typescript
/**
 * Lazy-init _evidenceChain on first access. Avoids needing a pipeline
 * init hook (which may not exist).
 */
function ensureEvidenceChain(state: RunState): EvidenceChain {
  let chain = state.mutable._evidenceChain as EvidenceChain | undefined;
  if (!chain) {
    chain = new EvidenceChain();
    state.mutable._evidenceChain = chain;
  }
  return chain;
}
```

And update `linkClaimsToEvidence` to call it:

```typescript
function linkClaimsToEvidence(output: string, state: RunState): void {
  try {
    const chain = ensureEvidenceChain(state);
    const links = parseClaimEvidenceLinks(output);
    for (const link of links) {
      const claimId = hashClaim(link.claim);
      chain.linkClaimToEvidence(
        claimId,
        String(link.evidenceItemId),
        link.relation,
      );
    }
  } catch (e) {
    Zotero.debug(
      `[Leadero] linkClaimsToEvidence failed (non-blocking): ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
}
```

- [ ] **Step 4: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS (EvidenceChain import resolves; helpers typed correctly; `state.mutable._evidenceChain` access via `as` cast is allowed since mutable is `Record<string, any>`)

- [ ] **Step 5: Commit**

```bash
git add src/core/pipeline/presets/research-task.ts
git commit -m "$(cat <<'EOF'
✨ feat(p1.5): EvidenceChain 注入 pipeline state + linkClaimsToEvidence helper

新增 ensureEvidenceChain 懒初始化（避免需要 pipeline init hook）。
新增 linkClaimsToEvidence 解析 LLM 输出 + 调 chain.linkClaimToEvidence。
非阻塞：失败只 Zotero.debug，不影响 pipeline。
Task 4-5 将在 3 阶段 onSubTaskComplete 调用此 helper。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 4: Wire exploration phase + Prompt modification (minimal closed loop)

**This is the critical milestone**: after Task 4, a Deep Research run should populate EvidenceChain with real claim-evidence links from the exploration phase. If this works, Task 5 is straightforward extension.

**Files:**
- Modify: `src/core/pipeline/presets/research-task.ts` (explorationHooks)
- Modify: `src/core/research/prompts.ts` (FALLBACK_EXPLORATION_PROMPT)

- [ ] **Step 1: Find explorationHooks wiring**

Read `src/core/pipeline/presets/research-task.ts`. Find the `'exploration'` key in the `hooks` object (around line 550-612, where `createExplorationHooks({ isProject: false })` is called and enhanced).

Note: exploration phase has `hasSubTasks: true, maxSubTasks: MAX_DIMENSIONS`, so `onSubTaskComplete` fires for each dimension's exploration.

- [ ] **Step 2: Add linkClaimsToEvidence to explorationHooks.onSubTaskComplete**

In the exploration hooks IIFE (the `(() => { const base = createExplorationHooks(...); return { ...base, ... }; })()` block), add or extend `onSubTaskComplete`:

```typescript
'exploration': (() => {
  const base = createExplorationHooks({ isProject: false });
  return {
    ...base,
    buildMessage: async (ctx: PhaseContext, subTask?: SubTaskDef): Promise<string> => {
      // ... existing buildMessage logic unchanged ...
    },
    onPhaseComplete: async (_output: any, state: RunState) => {
      // ... existing onPhaseComplete logic unchanged ...
    },
    // P1.5 NEW: wire claim-evidence links from each sub-task output
    onSubTaskComplete: async (
      _subIndex: number,
      _subTask: SubTaskDef,
      output: string,
      state: RunState,
    ): Promise<void> => {
      linkClaimsToEvidence(output, state);
    },
  };
})(),
```

**Important**: If `base` already has an `onSubTaskComplete`, you must call it too (don't overwrite). Use composition:

```typescript
const baseOnSubTaskComplete = base.onSubTaskComplete;
// ... in the returned object:
onSubTaskComplete: async (subIndex, subTask, output, state) => {
  // Call existing hook first (preserves any base behavior)
  if (baseOnSubTaskComplete) {
    await baseOnSubTaskComplete(subIndex, subTask, output, state);
  }
  // Then wire claim-evidence links
  linkClaimsToEvidence(output, state);
},
```

- [ ] **Step 3: Modify FALLBACK_EXPLORATION_PROMPT**

Open `src/core/research/prompts.ts`. Find `FALLBACK_EXPLORATION_PROMPT` (line ~90). It's a template literal ending with backtick.

Read the full prompt to understand its existing structure and output instructions. Then, AT THE END of the template literal (just before the closing backtick), append this JSON emission instruction:

```typescript
// Append inside the FALLBACK_EXPLORATION_PROMPT template literal, at the end:

## Claim-Evidence Links (REQUIRED OUTPUT)

After completing your analysis above, you MUST append a claim-evidence links block at the VERY END of your output. Use this exact format:

<!-- claim-evidence-links -->
\`\`\`json
{
  "links": [
    {
      "claim": "Brief statement of a claim you made (≤200 chars)",
      "evidenceItemId": <Zotero item ID integer you cited>,
      "relation": "supports" | "contradicts" | "qualifies"
    }
  ]
}
\`\`\`
<!-- /claim-evidence-links -->

Rules:
- Only include claims EXPLICITLY supported/contradicted/qualified by cited evidence in your analysis above
- "evidenceItemId" must be a Zotero item ID you actually referenced
- "relation" is exactly one of: "supports" (evidence backs the claim), "contradicts" (evidence opposes the claim), "qualifies" (evidence adds nuance/condition)
- If no clear claim-evidence relationships exist in your analysis, output an empty array: { "links": [] }
- This JSON block does NOT replace your analysis — append it AFTER your normal output
```

**Note on escaping**: Inside a JS template literal, the triple backticks must be escaped as `\`\`\`` to avoid breaking the template. Same for any `${}` (none expected here).

- [ ] **Step 4: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/pipeline/presets/research-task.ts src/core/research/prompts.ts
git commit -m "$(cat <<'EOF'
✨ feat(p1.5): exploration 阶段接线 EvidenceChain + prompt 改造

- explorationHooks.onSubTaskComplete 调 linkClaimsToEvidence
- FALLBACK_EXPLORATION_PROMPT 末尾追加 JSON emission 指令

最小闭环：exploration 跑完后 chain.links 应非空。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 5: Wire investigation + section-writing phases (full 3-phase)

**Files:**
- Modify: `src/core/pipeline/presets/research-task.ts` (investigation hooks + writingHooks)
- Modify: `src/core/research/prompts.ts` (FALLBACK_DEEP_DIVE_PROMPT + FALLBACK_SECTION_WRITING_PROMPT)

- [ ] **Step 1: Add linkClaimsToEvidence to investigation hooks**

Find the `'investigation'` key in the `hooks` object (around line 613-673). It uses `createInvestigationHooks({ isProject: false })` and already has an `onSubTaskComplete`.

Extend the existing `onSubTaskComplete` (don't replace it):

```typescript
'investigation': (() => {
  const base = createInvestigationHooks({ isProject: false });
  const baseOnSubTaskComplete = base.onSubTaskComplete;
  return {
    ...base,
    buildMessage: async (ctx: PhaseContext, subTask?: SubTaskDef): Promise<string> => {
      // ... existing ...
    },
    onSubTaskStart: (subIndex: number, subTask: SubTaskDef, state: RunState) => {
      // ... existing ...
    },
    onSubTaskComplete: async (
      subIndex: number,
      subTask: SubTaskDef,
      output: string,
      state: RunState,
    ): Promise<void> => {
      // Call base hook first (existing logic: record iteration summary etc.)
      if (baseOnSubTaskComplete) {
        await baseOnSubTaskComplete(subIndex, subTask, output, state);
      }
      // P1.5: wire claim-evidence links
      linkClaimsToEvidence(output, state);
    },
  };
})(),
```

- [ ] **Step 2: Add linkClaimsToEvidence to writingHooks**

The `writingHooks` constant (around line 102-345) already has an `onSubTaskComplete` (for note archival). Extend it.

Find the existing `onSubTaskComplete` in `writingHooks`:

```typescript
onSubTaskComplete: async (subIndex: number, subTask: SubTaskDef, output: string, state: RunState) => {
  // ... existing note archival logic (lines ~289-308) ...
  // (don't touch this — leave it intact)

  // P1.5 NEW: append at the very end of onSubTaskComplete
  linkClaimsToEvidence(output, state);
},
```

Just add `linkClaimsToEvidence(output, state);` as the last line inside the existing `onSubTaskComplete` body.

- [ ] **Step 3: Modify FALLBACK_DEEP_DIVE_PROMPT**

In `src/core/research/prompts.ts`, find `FALLBACK_DEEP_DIVE_PROMPT` (line ~144). Append the SAME JSON emission instruction block as Task 4 Step 3 (you can copy verbatim — it's phase-agnostic).

- [ ] **Step 4: Modify FALLBACK_SECTION_WRITING_PROMPT**

In `src/core/research/prompts.ts`, find `FALLBACK_SECTION_WRITING_PROMPT` (line ~232). Append the SAME JSON emission instruction block.

- [ ] **Step 5: Verify with tsc**

Run: `npx tsc --noEmit`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/core/pipeline/presets/research-task.ts src/core/research/prompts.ts
git commit -m "$(cat <<'EOF'
✨ feat(p1.5): investigation + section-writing 阶段接线 EvidenceChain

- investigationHooks.onSubTaskComplete 调 linkClaimsToEvidence（composition）
- writingHooks.onSubTaskComplete 末尾追加 linkClaimsToEvidence
- FALLBACK_DEEP_DIVE_PROMPT + FALLBACK_SECTION_WRITING_PROMPT 加 JSON 指令

完整 3 阶段接线，pipeline 跑完后 chain.links 跨阶段聚合 claim-evidence。

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 6: End-to-End Verification (manual)

**No code changes** — this task verifies the wiring works in a real Deep Research run.

- [ ] **Step 1: Confirm branch + clean working tree**

```bash
git branch --show-current  # should be on feature branch
git status --short          # should be clean
```

- [ ] **Step 2: Build the addon**

```bash
npm run build
```

Expected: build completes successfully (no errors).

- [ ] **Step 3: Restart Zotero with new build**

```bash
npm run restart
```

- [ ] **Step 4: Run a small Deep Research task**

In Zotero, open Leadero chat, trigger a Deep Research on a small scope:
- Research question: pick something with clear opposing views (e.g., "transformer vs state space models for long-context modeling")
- Scope: 3-5 papers from your library (small to keep it fast)
- Run it

Wait for pipeline to complete all 5 phases (exploration → investigation → outline → writing → review).

- [ ] **Step 5: Verify EvidenceChain has data**

Open Zotero DevTools (Ctrl+Shift+J). In console, inspect the pipeline state (this requires checking where the last pipeline run's state is exposed — may need to look at `Zotero.Leadero.researchPipeline` or similar):

```javascript
// Find a way to access the last pipeline run's _evidenceChain
// This may require temporary debug code or checking Zotero.Leadero internals
// Key checks:
//   - chain is not undefined
//   - chain.links.length > 0
//   - chain.detectContradictions() returns array (may be empty if no conflicts)
```

If chain access isn't directly available, the indirect verification is via the contradictions table:

```sql
-- Check contradictions table (run via Zotero DevTools or DB tool)
SELECT COUNT(*) FROM leadero_brain_contradictions WHERE status = 'active';
```

Expected: count may be > 0 if any contradictions were detected (not guaranteed — depends on whether papers actually conflict). If papers have clear opposing claims, count should be non-zero.

- [ ] **Step 6: Verify Lens UI shows non-zero contradictions**

Open Brain Dashboard → "领域透视" tab → create or select an inquiry → switch to "矛盾" sub-tab.

Expected: if contradictions were detected, the count badge shows > 0 and the list shows real entries (not the "0 / empty" state that P1 had before this fix).

**If count is still 0**: this could mean either (a) papers genuinely don't conflict, or (b) the wiring has a bug. Diagnose:
- Re-check Step 5 chain inspection — if `chain.links.length > 0` but contradictions is 0, the issue is in `detectContradictions` / ContradictionSync
- If `chain.links.length === 0`, the LLM isn't emitting the JSON block — check prompt changes are in the correct template, and inspect raw LLM output via DevTools or logs

- [ ] **Step 7: Document findings**

If verification passes: note in commit message or PR description that P1.5 closes the P1 dead-code loop.

If verification fails: diagnose per Step 6 fallback section, fix in a follow-up commit, re-verify.

- [ ] **Step 8: Final commit (verification log only — no code)**

If any small fixes were made during verification, commit them. Otherwise no commit needed.

```bash
# Only if changes were made during verification:
git add -A
git commit -m "🔧 fix(p1.5): 验证期间发现的问题修复"
```

---

## Self-Review Checklist (run after writing all tasks)

**Spec coverage**:
- [x] ClaimEvidenceLinkParser (Task 2) — covers spec §六.1
- [x] claimIdHash (Task 1) — covers spec §六.1
- [x] EvidenceChain instantiation + injection (Task 3) — covers spec §六.2
- [x] exploration hook + prompt (Task 4) — covers spec §六.2-3 (1st phase)
- [x] investigation + section-writing hooks + prompts (Task 5) — covers spec §六.2-3 (remaining 2 phases)
- [x] Edge cases (Task 2 tests) — covers spec §七
- [x] End-to-end verification (Task 6) — covers spec §十一
- [x] No-console.log / `??` / try-catch — covered in Task code

**Placeholder scan**: none — all code blocks are complete.

**Type consistency**:
- `parseClaimEvidenceLinks(markdown: string): ParsedLink[]` (Task 2) matches usage in Task 3's `linkClaimsToEvidence`
- `hashClaim(claim: string): string` (Task 1) matches usage in Task 3
- `linkClaimsToEvidence(output: string, state: RunState)` signature consistent across Tasks 3/4/5
- `EvidenceChain.linkClaimToEvidence(claimId: string, evidenceId: string, relation, opts?)` — matches Task 3 call site

---

## Out of Scope (defer)

Per spec §十二:
- **EvidenceChain full-link persistence** (P1.6) — only contradictions persist via existing ContradictionSync; supports/qualifies links stay in-memory and are lost when pipeline ends
- **P2 four-property assessor** — P1.5 is its prerequisite, separate plan
- **Per-claim evidence query API for UI** — needs P1.6 first
- **Performance optimization** — Task 6 verifies no regression; deep perf work deferred
