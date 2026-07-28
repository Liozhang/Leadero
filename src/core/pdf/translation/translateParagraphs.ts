/**
 * translateParagraphs — Stage B of layout-preserving translation.
 *
 * Translates each assembled paragraph text, preserving `{vn}` formula
 * placeholders so Stage C can stitch formulas back in.
 *
 * Two key behaviors from converter.py:
 *   - Pure-formula paragraphs (`{v3}` only, no surrounding text) are skipped —
 *     never sent to the translator (converter.py:351 `re.match(r"^\{v\d+\}$", s)`).
 *   - The translator MUST return `{vn}` tokens verbatim. converter.py relies on
 *     this; the C stage re-parses them with a tolerant regex (converter.py:410-411
 *     `\{\s*v([\d\s]+)\}`). We reinforce this in the system prompt.
 *
 * @module core/pdf/translation/translateParagraphs
 */

// ─── Types ───────────────────────────────────────────────────────────

/** Result of translating a single paragraph. */
export interface ParagraphTranslation {
  translated: string;
  /** True if this paragraph was a pure-formula placeholder and left untranslated. */
  skippedFormula: boolean;
  /** True if translation failed and the original text was kept as fallback. */
  failed: boolean;
}

/**
 * A translator function — injected rather than imported, so the pipeline stays
 * decoupled from the bridge wiring order and is testable with a stub.
 *
 * Implementations typically wrap LeaderoAPI.translate.translateText
 * (src/bridge/LeaderoAPI.ts:524-603), which already resolves the configured model
 * and includes a system prompt. The Phase 1 orchestrator passes a thin wrapper.
 */
export type ParagraphTranslator = (
  text: string,
  targetLanguage: string,
  sourceLanguage?: string,
) => Promise<string>;

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Translate a list of paragraph texts, preserving `{vn}` formula placeholders.
 *
 * @param texts Paragraph texts (possibly containing `{vn}`).
 * @param translate Injected translator.
 * @param targetLanguage e.g. "zh-CN".
 * @param sourceLanguage Optional source language hint.
 * @param concurrency Max parallel translation requests (converter.py uses a
 *   ThreadPoolExecutor). Defaults to 4.
 * @returns Translated texts aligned 1:1 with input; plus per-paragraph status.
 */
export async function translateParagraphs(
  texts: string[],
  translate: ParagraphTranslator,
  targetLanguage: string,
  sourceLanguage?: string,
  concurrency = 4,
): Promise<{ results: string[]; status: ParagraphTranslation[] }> {
  const results: string[] = new Array(texts.length).fill("");
  const status: ParagraphTranslation[] = new Array(texts.length);

  // Identify which paragraphs need translation (skip pure-formula + empty).
  const pureFormulaRe = /^\{v\d+\}$/;
  const tasks: Array<{ index: number; text: string }> = [];
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (!t || t.length === 0 || pureFormulaRe.test(t)) {
      results[i] = t; // passthrough
      status[i] = { translated: t, skippedFormula: pureFormulaRe.test(t), failed: false };
    } else {
      tasks.push({ index: i, text: t });
    }
  }

  // Bounded-concurrency translation pool (converter.py: ThreadPoolExecutor.map)
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < tasks.length) {
      const current = cursor++;
      const { index, text } = tasks[current];
      // One retry with a short backoff before falling back to the original
      // text. This absorbs transient network/rate-limit errors (the audit
      // showed a real "9/9 paragraphs failed" case caused by an API blip)
      // without the complexity of a full exponential-backoff retry policy.
      let out: string | null = null;
      for (let attempt = 0; attempt < 2 && out === null; attempt++) {
        try {
          out = await translate(text, targetLanguage, sourceLanguage);
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 500));
          }
        }
      }
      if (out !== null) {
        results[index] = out;
        status[index] = { translated: out, skippedFormula: false, failed: false };
      } else {
        // Fallback: keep original on failure (better than dropping the paragraph).
        results[index] = text;
        status[index] = { translated: text, skippedFormula: false, failed: true };
      }
    }
  }

  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(concurrency, tasks.length); i++) workers.push(worker());
  await Promise.all(workers);

  return { results, status };
}

// ─── Prompt helper ───────────────────────────────────────────────────

/**
 * Build a system prompt that instructs the model to preserve `{vn}` formula
 * placeholders verbatim. converter.py's default translator doesn't add this
 * (it just says "preserve formulas"), but the placeholder syntax is more fragile
 * than prose formulas — models sometimes expand/rewrite `{v3}` as `{v 3}` or
 * translate the "v". The C stage tolerates spaces but NOT a translated "v",
 * so we make the constraint explicit.
 *
 * Use this when constructing the ParagraphTranslator wrapper.
 */
export function formulaPreservingPrompt(targetLangDesc: string, sourceLangDesc: string): string {
  return (
    `You are a professional translator. Translate the following text from ${sourceLangDesc} to ${targetLangDesc}.\n` +
    `Output ONLY the translated text, no explanations.\n` +
    `CRITICAL: The text contains tokens like {v0}, {v1}, {v2} that mark the position of mathematical formulas. ` +
    `You MUST preserve every such token EXACTLY as-is — same braces, same letter 'v', same number, in the correct ` +
    `position relative to the surrounding translated text. Do not translate, rename, expand, or renumber these tokens. ` +
    `For example, input "The result is {v0} where {v1} denotes..." must keep {v0} and {v1} intact.`
  );
}
