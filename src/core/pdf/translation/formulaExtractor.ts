/**
 * formulaExtractor — Convert a formula region crop (PNG data URL) to LaTeX via
 * the configured vision-capable AI model.
 *
 * Motivation: OpenDataLoader's pure heuristic engine does not detect formulas —
 * it folds formula characters (Σ ∫ √ α β …) into ordinary paragraph text, which
 * the translation model then corrupts. To avoid that pollution, the translate
 * pipeline crops each formula-bearing paragraph's bbox to an image and asks the
 * vision model for its LaTeX representation. The LaTeX is spliced back into the
 * paragraph text (wrapped in $...$), where translateParagraphs' formula-preserving
 * prompt keeps it verbatim through translation.
 *
 * Uses the same channel as ImageAnalyzer.deepAnalysis:
 *   AIProviderRegistry.getProviderForFeature("vision"), gated by
 *   vision.enabled + ai.selection.vision. Calls provider.execute directly with an
 *   `images` field — NOT onStream (the streaming path drops images; see
 *   AIProviderRegistry.convertMessagesForStreaming).
 *
 * @module core/pdf/translation/formulaExtractor
 */

import AIProviderRegistry from "../../ai/AIProviderRegistry";
import { getPref } from "../../../utils/prefs";

const FORMULA_TO_LATEX_PROMPT = `You are an OCR engine specialized in mathematical formulas. Look at the formula in the image and convert it to LaTeX.

Rules:
- Output ONLY the LaTeX code, nothing else. No explanations, no markdown fences.
- Wrap inline math in single dollar signs: $...$
- Wrap display/block math in double dollar signs: $$...$$
- Preserve subscripts (_), superscripts (^), fractions (\\frac), sums (\\sum), integrals (\\int), Greek letters (\\alpha, \\beta, ...), and all operators exactly.
- If the image contains no formula or is unreadable, output the single word: NONE`;

/**
 * Resolve the vision provider, returning null (not throwing) when vision is
 * unavailable so the caller can degrade gracefully (skip formula extraction
 * rather than abort the whole translation).
 */
function resolveVisionProvider() {
  const enabled = (getPref("vision.enabled") as boolean) || false;
  if (!enabled) return null;
  return AIProviderRegistry.getProviderForFeature("vision") ?? null;
}

/**
 * Check whether a vision provider is available (for pre-flight gating/UX).
 */
export function isFormulaVisionAvailable(): boolean {
  return resolveVisionProvider() !== null;
}

/**
 * Convert a formula image (PNG data URL) to a LaTeX string via the vision model.
 *
 * @param imageDataUrl `data:image/png;base64,...` crop of the formula region.
 * @returns LaTeX wrapped in `$...$` / `$$...$$`, or the original passthrough
 *   sentinel "NONE" if the model saw no formula. On provider/parse failure, the
 *   thrown error is caught by the caller and the paragraph keeps its original text.
 */
export async function extractFormulaLatex(
  imageDataUrl: string,
): Promise<string> {
  const provider = resolveVisionProvider();
  if (!provider) {
    throw new Error(
      "公式视觉提取不可用：未启用视觉模型（vision.enabled）或未为 vision 功能配置模型。",
    );
  }

  const response = await provider.execute({
    messages: [
      {
        role: "user",
        content: FORMULA_TO_LATEX_PROMPT,
        images: [{ type: "image_url", dataUrl: imageDataUrl }],
      },
    ],
    temperature: 0,
  });

  const latex = (response?.content || "").trim();
  if (!latex) {
    throw new Error("视觉模型返回空结果");
  }
  // The model occasionally wraps output in markdown fences despite the rule;
  // strip them so downstream rendering draws clean LaTeX.
  return latex.replace(/^```[a-zA-Z]*\n?|\n?```$/g, "").trim();
}
