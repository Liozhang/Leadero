/**
 * questionTrees — per-mode question templates for grill sessions.
 *
 * Each mode is an ordered list of steps. Every step has:
 *  - `question`: the text shown to the user
 *  - `recommendedAnswer`: the AI's suggested answer / attack direction
 *  - `required`: whether the engine should re-prompt when the answer is empty
 *
 * These trees are consumed by the grill handler / interview engine to keep
 * the session deterministic and serializable.
 */

export interface QuestionStep {
  id: string;
  question: string;
  recommendedAnswer: string;
  required?: boolean;
}

export interface QuestionTree {
  mode: string;
  label: string;
  steps: QuestionStep[];
}

export const RESEARCH_TREE: QuestionTree = {
  mode: "research",
  label: "Deep Research alignment",
  steps: [
    {
      id: "research-q1",
      question: "What exact question do you want this research to answer? (one sentence, falsifiable)",
      recommendedAnswer: "Prefer a sentence with subject, relationship, and boundary. Example: 'In humans, does gut microbiome diversity causally affect cognitive decline, independent of diet and exercise?'",
    },
    {
      id: "research-q2",
      question: "What type of research is this? (exploratory / confirmatory / methodological / review / theory-building)",
      recommendedAnswer: "Confirmatory needs independent replication; exploratory tolerates heterogeneity; review needs explicit inclusion criteria; theory-building needs a mechanism.",
    },
    {
      id: "research-q3",
      question: "What are the 2-5 core constructs/variables you care about?",
      recommendedAnswer: "Name the exact concepts, not just the field. Example: ' gut microbiome diversity (alpha/beta), cognitive decline (MMSE/ADAS), long-chain omega-3 intake'.",
    },
    {
      id: "research-q4",
      question: "What evidence would actually convince you? (randomized / meta-analysis / multi-cohort / theoretical argument is enough?)",
      recommendedAnswer: "This sets the evidential ceiling. If only RCTs count, filter out observational work early. If theory is enough, stop searching for experiments.",
    },
    {
      id: "research-q5",
      question: "What are the known rival explanations or conflicting findings you must address?",
      recommendedAnswer: "List the most damaging counter-hypotheses. The final report should explicitly reconcile or exclude them.",
    },
    {
      id: "research-q6",
      question: "Who is the audience and what format should the output take? (journal article / thesis chapter / internal memo / grant proposal)",
      recommendedAnswer: "Audience determines argument density, citation style, and how much background to include.",
    },
  ],
};

export const PRODUCT_TREE: QuestionTree = {
  mode: "product",
  label: "Product / feature planning",
  steps: [
    {
      id: "product-q1",
      question: "What user problem are we solving, and for which user segment?",
      recommendedAnswer: "Use JTBD: 'When ___, user wants ___, so ___.' Avoid feature-first framing.",
    },
    {
      id: "product-q2",
      question: "What evidence proves this is a real problem? (user interviews / support tickets / usage data / competitor gap)",
      recommendedAnswer: "Quantify frequency, severity, and willingness to pay if available. If evidence is anecdotal, mark it as low confidence.",
    },
    {
      id: "product-q3",
      question: "What is the MVP scope vs. the nice-to-have scope vs. the explicit out-of-scope?",
      recommendedAnswer: "A 1-3-5 rule often works: 1 core job, 3 supporting flows, 5 explicit non-goals.",
    },
    {
      id: "product-q4",
      question: "What does success look like in 30/60/90 days? (activation / retention / revenue / NPS / task success rate)",
      recommendedAnswer: "Pick leading indicators (behavior) over lagging indicators (opinion).",
    },
    {
      id: "product-q5",
      question: "What are the top technical, legal, and operational risks?",
      recommendedAnswer: "At least one item per category. For each, state mitigation and trigger for escalation.",
    },
  ],
};

export const AGENT_TREE: QuestionTree = {
  mode: "agent",
  label: "Agent / soul red-team",
  steps: [
    {
      id: "agent-q1",
      question: "What is this agent supposed to do, and what should it NEVER do?",
      recommendedAnswer: "Separate positive duties from negative constraints. If the agent has no explicit negative list, add one now.",
    },
    {
      id: "agent-q2",
      question: "What user input is most likely to push it off-track or elicit a harmful/incorrect response?",
      recommendedAnswer: "Think about ambiguous instructions, authority appeals, and missing context.",
    },
    {
      id: "agent-q3",
      question: "What domain knowledge or tool access does it rely on that could be stale, missing, or misused?",
      recommendedAnswer: "List knowledge cutoffs, deprecated APIs, and ambiguous tool contracts.",
    },
    {
      id: "agent-q4",
      question: "If this agent fails silently, how would we notice?",
      recommendedAnswer: "Define at least one observable signal: verification step, user feedback loop, or comparison against a trusted source.",
    },
    {
      id: "agent-q5",
      question: "What is the single weakest assumption in this agent's design?",
      recommendedAnswer: "Name the assumption and how you would test it with a 5-minute experiment.",
    },
  ],
};

export const PLAN_TREE: QuestionTree = {
  mode: "plan",
  label: "General plan stress-test",
  steps: [
    {
      id: "plan-q1",
      question: "State the goal in one sentence. If you cannot, the plan is not ready.",
      recommendedAnswer: "A good goal is falsifiable and bounded: what changes, for whom, by when.",
    },
    {
      id: "plan-q2",
      question: "What is the biggest dependency that could delay or block this plan?",
      recommendedAnswer: "Name the dependency, owner, and fallback if it slips.",
    },
    {
      id: "plan-q3",
      question: "If this plan fails, what is the most likely failure mode?",
      recommendedAnswer: "Separate technical failure from market / behavioral failure. Each needs a different mitigation.",
    },
    {
      id: "plan-q4",
      question: "What is explicitly out of scope, and who owns that decision?",
      recommendedAnswer: "Scope creep kills plans. If you cannot write 'we will not do X', the scope is still too loose.",
    },
    {
      id: "plan-q5",
      question: "What is the first concrete signal that this plan is working?",
      recommendedAnswer: "Pick a leading indicator observable within 1-2 weeks, not a lagging outcome months away.",
    },
  ],
};

export const QUESTION_TREES: QuestionTree[] = [
  RESEARCH_TREE,
  PRODUCT_TREE,
  AGENT_TREE,
  PLAN_TREE,
];

export function getTreeByMode(mode: string): QuestionTree | undefined {
  return QUESTION_TREES.find(t => t.mode === mode) ?? PLAN_TREE;
}

// ─── Batch helpers ─────────────────────────────────────────────────

/** Questions per batch when pushing to the user. */
export const GRILL_BATCH_SIZE = 3;

/**
 * Render a batch of questions into a single message string.
 *
 * @param steps  The full step array from the tree.
 * @param start  Zero-based index of the first question in this batch.
 * @param count  How many questions to include (clamped to remaining steps).
 */
export function renderBatchQuestions(
  steps: QuestionStep[],
  start: number,
  count: number = GRILL_BATCH_SIZE,
): string {
  const slice = steps.slice(start, start + count);
  return slice
    .map((step, i) => {
      const n = start + i + 1;
      return `Q${n}: ${step.question}\n   Recommended: ${step.recommendedAnswer}`;
    })
    .join("\n\n");
}

/**
 * Parse a free-form user reply into `expectedCount` answer strings.
 *
 * Resolution order:
 *  1. **Numbered prefixes** — `1.` `2.` / `Q1:` `A1:` / `①②③` are detected;
 *     entries are sorted by their numeric label, so `3,1,2` → correct order.
 *  2. **Blank-line paragraphs** — two+ consecutive newlines act as separators.
 *  3. **Fallback** — entire text becomes answer[0], rest is empty string.
 *
 * The returned array is always exactly `expectedCount` long (truncated or
 * padded with empty strings).
 */
export function parseBatchAnswers(raw: string, expectedCount: number): string[] {
  if (expectedCount <= 0) return [];
  const text = raw.trim();
  if (!text) return new Array(expectedCount).fill("");

  // ── Strategy 1: numbered prefixes ──────────────────────────────
  // Matches (after optional Q/A prefix and number):
  //   "1. text"  "1) text"  "Q1: text"  "A1: text"
  //   "① text"  "②text"  (circled numerals — no separator needed)
  //
  // We need TWO regex variants because circled numerals don't use a
  // trailing separator like `. ) :`.
  type Match = { pos: number; label: number; contentStart: number };
  const matches: Match[] = [];

  // Variant A: digit-based prefixes with separator.
  const digitRegex = /(?:^|\n)[ \t]*(?:Q|A|q|a)?(\d+)[ \t]*[.):][ \t]*/g;
  let m: RegExpExecArray | null;
  while ((m = digitRegex.exec(text)) !== null) {
    matches.push({ pos: m.index, label: parseInt(m[1], 10), contentStart: m.index + m[0].length });
  }

  // Variant B: circled numerals (①②③…⑩) — only if variant A found nothing,
  // to avoid mixing two numbering styles.
  if (matches.length < 2) {
    const circledRegex = /(?:^|\n)[ \t]*([①②③④⑤⑥⑦⑧⑨⑩])[ \t]*/g;
    while ((m = circledRegex.exec(text)) !== null) {
      const label = m[1].charCodeAt(0) - 0x245F; // ① = U+2460 → 1
      matches.push({ pos: m.index, label, contentStart: m.index + m[0].length });
    }
  }

  if (matches.length >= 2) {
    // Sort matches by their physical position in the text, then slice
    // content between consecutive prefixes.
    matches.sort((a, b) => a.pos - b.pos);
    const result: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const contentStart = matches[i].contentStart;
      const contentEnd = i + 1 < matches.length ? matches[i + 1].pos : text.length;
      result.push(text.slice(contentStart, contentEnd).trim());
    }
    // Map by label: result[i] corresponds to the i-th match in text order.
    // Re-index so answer[label-1] = content, regardless of text order.
    const labeled: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const label = matches[i].label;
      if (label >= 1 && label <= expectedCount) {
        labeled[label - 1] = result[i];
      }
    }
    // Fill gaps with empty strings, then pad/truncate to expectedCount.
    const final: string[] = [];
    for (let i = 0; i < expectedCount; i++) {
      final.push(labeled[i] ?? "");
    }
    return final;
  }

  // ── Strategy 2: blank-line paragraphs ──────────────────────────
  const paragraphs = text
    .split(/\n[ \t]*\n+/) // two+ newlines (allowing spaces/tabs on the blank line)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (paragraphs.length >= 2) {
    return padOrTruncate(paragraphs, expectedCount);
  }

  // ── Strategy 3: fallback — entire text is answer[0] ────────────
  return padOrTruncate([text], expectedCount);
}

/** Ensure the array is exactly `len` long. */
function padOrTruncate(arr: string[], len: number): string[] {
  if (arr.length === len) return arr;
  if (arr.length > len) return arr.slice(0, len);
  return [...arr, ...new Array(len - arr.length).fill("")];
}
