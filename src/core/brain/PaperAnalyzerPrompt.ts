/**
 * PaperAnalyzer extraction prompt.
 *
 * Used by PaperAnalyzer to extract PMR + Toulmin arguments + uncertainty
 * signals from a chunk of paper text. One LLM call per chunk, one JSON
 * object output with all three layers.
 *
 * @module core/brain/PaperAnalyzerPrompt
 */

export const PAPER_ANALYZER_PROMPT = `You are a paper anatomy extraction system. Your task is to extract structured information from academic paper text.

## Three Extraction Targets

### 1. PMR (Paper Structure — fill what's available from THIS section of text)
Extract any of these fields that are present in the text below. Use null for fields not found:
- **problem**: The research question, hypothesis, or gap addressed
- **method**: The approach, design, or methodology used
- **methodType**: One of: rct, cohort, case_control, cross_sectional, empirical, simulation, qualitative, theoretical, meta_analysis, systematic_review, review, case_study, case_report, benchmark, survey, lab_experiment, field_study, mixed_methods, protocol, secondary_analysis, replication
- **result**: Key findings and conclusions
- **resultMetrics**: Array of { name, value, unit?, ci?, significance? } for quantitative results
- **limitation**: Acknowledged limitations or threats to validity

### 2. Arguments (Toulmin model — claim-level)
For each important claim in the text, extract:
- **claim**: The assertion (≤300 chars)
- **datum**: Specific evidence/data supporting it
- **warrant**: WHY does the datum support the claim?
- **backing**: Deeper foundation (field consensus, theory, prior work)
- **qualifier**: probably|possibly|likely|rarely|in most cases
- **rebuttal**: Conditions under which this claim does NOT hold
- **argumentType**: deductive|inductive|abductive|analogical
- **modality**: definitive (proven) | probable (strong evidence) | possible (may be true) | speculative (hypothesis)
- **confidence**: 0.0-1.0

### 3. Uncertainty Signals
For claims that carry epistemic risk:
- **claim**: Must match an argument claim
- **modality**: definitive|probable|possible|speculative
- **signalType**: hedging (vague language) | sample_size (small N) | conflict (contradicts evidence) | bias (methodological) | limitation (acknowledged) | reproducibility (hard to replicate)
- **hedgingWords**: Array of hedging terms found (e.g., ["may", "possibly"])
- **confidence**: 0.0-1.0
- **reason**: Why this claim is uncertain

## Output Format

Return a single JSON object:
\`\`\`json
{
  "pmr": {
    "problem": "...",
    "method": "...",
    "methodType": "...",
    "result": "...",
    "resultMetrics": [{"name": "accuracy", "value": "94.2", "unit": "%"}],
    "limitation": "..."
  },
  "arguments": [
    {
      "claim": "...",
      "datum": "...",
      "warrant": "...",
      "backing": "...",
      "qualifier": "probably",
      "rebuttal": "...",
      "argumentType": "inductive",
      "modality": "probable",
      "confidence": 0.8
    }
  ],
  "signals": [
    {
      "claim": "...",
      "modality": "possible",
      "signalType": "sample_size",
      "hedgingWords": ["may"],
      "confidence": 0.7,
      "reason": "small sample N=12"
    }
  ]
}
\`\`\`

## Rules
- Be faithful — only extract what the text actually says. Do NOT fabricate.
- If a PMR field is not present in this section, use null.
- If no arguments/signals are present, use empty arrays [].
- Extract 3-8 most important arguments (not every sentence is an argument).
- Only flag genuinely uncertain claims with signals — don't flag well-established facts.`;
