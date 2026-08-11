/**
 * PaperStructureExtractor — PMR (Problem-Method-Result-Limitation) extraction.
 *
 * Extracts a paper-level four-tuple structure from a Zotero item.
 * One row per paper (UNIQUE(item_id)). Called alongside or after
 * ConceptExtractor for the same item.
 *
 * Domain specialization: detects domain from metadata keywords, then
 * injects domain-specific extraction instructions (PICO for clinical,
 * hyperparams for CS/ML, theoretical_framework for social science).
 *
 * @module core/brain/PaperStructureExtractor
 */

import type { ExtractedPaperStructure, ResultMetric } from "../../types/paperAnatomy";
import { gatherPaperText } from "./paperContent";
import paperStructureStore from "./PaperStructureStore";

const BASE_PMR_PROMPT = `You are a systematic paper anatomy extraction system. Your task is to extract the four-tuple structure from the given research paper.

## Extraction Schema

Extract a JSON object with this exact structure:
{
  "problem": "What research question, hypothesis, or gap does this paper address? (1-3 sentences)",
  "problemKeywords": ["keyword1", "keyword2"],
  "method": "What approach, design, or methodology was used? Be specific about the experimental design. (2-4 sentences)",
  "methodKeywords": ["keyword1", "keyword2"],
  "methodType": "One of: rct | cohort | case_control | cross_sectional | empirical | simulation | qualitative | theoretical | meta_analysis | review | case_study | mixed_methods | benchmark | survey | lab_experiment | field_study",
  "result": "What are the key findings? Summarize the main conclusions the authors draw. (2-4 sentences)",
  "resultMetrics": [
    {"name": "accuracy", "value": "94.2", "unit": "%", "ci": "[92.1, 96.3]", "significance": "p<0.001"}
  ],
  "limitation": "What limitations, threats to validity, or acknowledged weaknesses are present? (1-3 sentences)",
  "designType": "primary_empirical | secondary_analysis | systematic_review | meta_analysis | theoretical | simulation | replication | protocol | case_report",
  "reproducibility": {
    "codeUrl": "GitHub URL if available, else null",
    "dataUrl": "Dataset URL if available, else null",
    "preregistered": false,
    "seed": "Random seed if mentioned, else null"
  }
}

## Rules
1. Be faithful to the paper — do NOT add information that isn't stated.
2. If a field cannot be determined from the text, set it to null (JSON null).
3. resultMetrics should only include quantitative results actually reported.
4. For methodType, pick the closest match. If none fit, use "empirical".
5. Extract the limitation section even if the paper doesn't explicitly label it — look for "limitations", "future work", or hedged conclusions.`;

const DOMAIN_OVERLAYS: Record<string, string> = {
  medical:
    '## Medical/Clinical Domain Overlay\n\nAlso extract PICO in the domainOverlay field:\n{"pico": {"population": "Who was studied?", "intervention": "What was done?", "comparison": "What was it compared against?", "outcome": "What was measured?"}}',
  "cs/ai/ml":
    '## CS/ML/AI Domain Overlay\n\nAlso extract ML specifics in the domainOverlay field:\n{"hyperparams": {"learningRate": "0.001", "batchSize": "32", "epochs": "100", "optimizer": "Adam", "modelParams": "350M", "hardware": "8x A100 80GB"}}',
  "social science":
    '## Social Science Domain Overlay\n\nAlso extract in domainOverlay:\n{"theoreticalFramework": "Name the theoretical framework used", "paradigm": "positivist | interpretivist | critical | pragmatist", "sampling": "Description of sampling strategy", "sampleSize": "N", "reliability": "interrater reliability or Cronbach alpha if reported"}',
  physics:
    '## Physics/Natural Science Domain Overlay\n\nAlso extract in domainOverlay:\n{"experimentalConditions": {"temperature": "...", "pressure": "...", "instrument": "..."}, "uncertainty": "How is measurement uncertainty handled?"}',
};

/** Detect domain from keywords in title/abstract/tags. */
function detectDomain(text: string): string {
  const lower = text.toLowerCase();
  if (/(patient|clinical|rct|randomized|trial|cohort|diagnos|therap|treatment|disease)/.test(lower))
    return "medical";
  if (/(neural|deep learning|transformer|dataset|benchmark|accuracy|f1|training|model|algorithm)/.test(lower))
    return "cs/ai/ml";
  if (/(qualitative|interview|coding scheme|grounded theory|ethnograph|social|survey questionnaire)/.test(lower))
    return "social science";
  if (/(experiment|measurement|quantum|photon|particle|crystal|spectroscopy|temperature|pressure)/.test(lower))
    return "physics";
  return "";
}

class PaperStructureExtractor {
  /**
   * Extract PMR structure for a Zotero item.
   * Returns the stored row id (0 on failure).
   */
  async extractFromPaper(itemId: number): Promise<number> {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return 0;

    const { text, diagnostic } = await gatherPaperText(itemId);
    if (text.length < 200) {
      Zotero.debug(`[Leadero] PaperStructureExtractor: insufficient content (${text.length} chars) [${diagnostic.join(",")}]`);
      return 0;
    }

    try {
      const { default: modelRouter } = await import("../ai/ModelRouter");
      const provider = modelRouter.resolve("agent.agent");
      if (!provider) {
        Zotero.debug("[Leadero] PaperStructureExtractor: no agent model configured");
        return 0;
      }

      // Detect domain and inject overlay
      const domain = detectDomain(text);
      const overlayInstruction = domain ? DOMAIN_OVERLAYS[domain] || "" : "";

      const langInstruction = this.resolveLanguageInstruction();

      const requestParams: any = {
        messages: [
          {
            role: "system",
            content:
              BASE_PMR_PROMPT +
              (overlayInstruction ? "\n\n" + overlayInstruction : "") +
              (langInstruction ? "\n\n" + langInstruction : ""),
          },
          {
            role: "user",
            content: `Extract the paper anatomy from the following text:\n\n${text.slice(0, 50000)}`,
          },
        ],
        temperature: 0.1,
        feature: "brain",
      };

      const configuredMax = provider.getMaxOutputTokens?.();
      if (configuredMax && configuredMax > 0) {
        requestParams.maxTokens = Math.min(configuredMax, 4096);
      }

      const result = await provider.execute(requestParams);
      const content = this.extractContent(result);
      if (!content || content.trim().length === 0) {
        Zotero.debug("[Leadero] PaperStructureExtractor: empty AI response");
        return 0;
      }

      const parsed = this.parseStructure(content, itemId);
      if (!parsed) return 0;

      return paperStructureStore.storeStructure(parsed);
    } catch (e) {
      Zotero.debug(`[Leadero] PaperStructureExtractor.extractFromPaper failed: ${e}`);
      return 0;
    }
  }

  private resolveLanguageInstruction(): string {
    const locale = Zotero.locale || "en-US";
    if (locale.startsWith("en")) return "";
    const langNames: Record<string, string> = {
      zh: "Chinese (中文)",
      "zh-CN": "Chinese (中文)",
      "zh-TW": "Chinese (繁體中文)",
      ja: "Japanese (日本語)",
      ko: "Korean (한국어)",
    };
    const label = langNames[locale] || langNames[locale.split("-")[0]] || locale;
    return `## Output Language\n\nOutput ALL extracted text (problem, method, result, limitation) in ${label}.`;
  }

  private extractContent(result: any): string {
    const rawContent = result.content;
    let content =
      typeof rawContent === "string"
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent.map((c: any) => c.text || "").join("")
          : "";
    if (!content || content.trim().length === 0) {
      const reasoning = result.reasoning;
      if (reasoning && typeof reasoning === "string" && reasoning.trim().length > 0) {
        content = reasoning;
      }
    }
    return content;
  }

  private parseStructure(content: string, itemId: number): ExtractedPaperStructure | null {
    try {
      let jsonStr = content;
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1].trim();
      }
      const braceMatch = jsonStr.match(/\{[\s\S]*\}/);
      if (!braceMatch) return null;

      let parsed: any = null;
      const fullText = braceMatch[0];
      for (let end = fullText.length; end > 0; end--) {
        if (fullText[end - 1] !== "}") continue;
        try {
          parsed = JSON.parse(fullText.slice(0, end));
          break;
        } catch {
          /* shrink */
        }
      }
      if (!parsed) return null;

      const structure: ExtractedPaperStructure = { itemId };

      if (parsed.problem) {
        structure.problem = String(parsed.problem).slice(0, 2000);
      }
      if (Array.isArray(parsed.problemKeywords)) {
        structure.problemKeywords = parsed.problemKeywords.slice(0, 30).map(String);
      }
      if (parsed.method) {
        structure.method = String(parsed.method).slice(0, 2000);
      }
      if (Array.isArray(parsed.methodKeywords)) {
        structure.methodKeywords = parsed.methodKeywords.slice(0, 30).map(String);
      }
      if (parsed.methodType) {
        structure.methodType = String(parsed.methodType).slice(0, 100);
      }
      if (parsed.result) {
        structure.result = String(parsed.result).slice(0, 3000);
      }
      if (Array.isArray(parsed.resultMetrics)) {
        structure.resultMetrics = parsed.resultMetrics
          .filter((m: any) => m && m.name && m.value)
          .slice(0, 50)
          .map((m: any) => ({
            name: String(m.name).slice(0, 200),
            value: String(m.value).slice(0, 200),
            unit: m.unit ? String(m.unit).slice(0, 50) : undefined,
            ci: m.ci ? String(m.ci).slice(0, 100) : undefined,
            significance: m.significance ? String(m.significance).slice(0, 100) : undefined,
          })) as ResultMetric[];
      }
      if (parsed.limitation) {
        structure.limitation = String(parsed.limitation).slice(0, 2000);
      }
      if (parsed.designType) {
        structure.designType = String(parsed.designType).slice(0, 100);
      }
      if (parsed.domainOverlay && typeof parsed.domainOverlay === "object") {
        structure.domainOverlay = parsed.domainOverlay;
      }
      if (parsed.reproducibility && typeof parsed.reproducibility === "object") {
        structure.reproducibility = {
          codeUrl: parsed.reproducibility.codeUrl || undefined,
          dataUrl: parsed.reproducibility.dataUrl || undefined,
          preregistered: !!parsed.reproducibility.preregistered,
          seed: parsed.reproducibility.seed || undefined,
        };
      }

      return structure;
    } catch {
      return null;
    }
  }
}

export default new PaperStructureExtractor();
