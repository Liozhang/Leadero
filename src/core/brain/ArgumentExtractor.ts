/**
 * ArgumentExtractor — Toulmin six-tuple argument extraction (claim-level).
 *
 * Extracts Toulmin arguments (claim, datum, warrant, backing, qualifier,
 * rebuttal) from a Zotero item's text. Multiple arguments per paper.
 *
 * Each argument's claimText is hashed via hashClaim to produce claimId,
 * which is the cross-layer join key with EvidenceChain and Uncertainty.
 *
 * @module core/brain/ArgumentExtractor
 */

import type { ExtractedArgument, ArgumentType, Modality } from "../../types/paperAnatomy";
import { MODALITY_ORDER } from "../../types/paperAnatomy";
import { gatherPaperText } from "./paperContent";
import argumentStore from "./ArgumentStore";

const VALID_ARGUMENT_TYPES = new Set<ArgumentType>([
  "deductive",
  "inductive",
  "abductive",
  "analogical",
]);

const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);

const TOULMIN_PROMPT = `You are an argument mining system based on the Toulmin model of argumentation. Your task is to extract the key arguments from the given academic text.

## Toulmin Model

Each argument has six components:
- **Claim (claimText)**: The main assertion or conclusion the author is making.
- **Datum**: The specific evidence, data, or observation from the paper that supports the claim.
- **Warrant**: The logical bridge — WHY does this datum support the claim? What reasoning connects them?
- **Backing**: The deeper foundation for the warrant — field consensus, prior theory, established knowledge.
- **Qualifier**: The strength modifier — "probably", "possibly", "likely", "rarely", "in most cases", "always".
- **Rebuttal**: Conditions or exceptions under which the claim would NOT hold.

## Argument Classification
- deductive: General principle → specific conclusion (necessarily true if premises true)
- inductive: Specific observations → general conclusion (probable)
- abductive: Best explanation for observed evidence
- analogical: Argument by analogy/similarity

## Modality (epistemic strength)
- definitive: "proves", "demonstrates", "establishes", "confirms"
- probable: "strongly suggests", "indicates", "shows", "provides evidence"
- possible: "may", "might", "could suggest", "appears to"
- speculative: "we hypothesize", "we speculate", "remains to be determined"

## Output Format

Return a JSON object:
{
  "arguments": [
    {
      "claimText": "The main assertion (≤300 chars)",
      "datum": "Specific evidence supporting the claim",
      "warrant": "The logical bridge: why datum → claim",
      "backing": "Deeper foundation for the warrant",
      "qualifier": "probably|possibly|likely|rarely|in most cases",
      "rebuttal": "Conditions under which this claim does NOT hold",
      "argumentType": "deductive|inductive|abductive|analogical",
      "modality": "definitive|probable|possible|speculative",
      "confidence": 0.0-1.0,
      "section": "abstract|introduction|methods|results|discussion|conclusion"
    }
  ]
}

## Rules
1. Extract only the MOST IMPORTANT arguments (typically 3-8 per paper).
2. Each claimText must be self-contained and understandable.
3. Be faithful — the datum MUST actually appear in the paper.
4. Do NOT fabricate backing — only reference established knowledge the paper relies on.
5. If the paper makes a claim without clear evidence, still extract it but set modality to "speculative".
6. The rebuttal field is especially valuable — if the paper acknowledges limitations or exceptions, capture them.`;

class ArgumentExtractor {
  /**
   * Extract Toulmin arguments from a Zotero paper item.
   * Returns the number of arguments stored.
   */
  async extractFromPaper(itemId: number): Promise<number> {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return 0;

    const { text, diagnostic } = await gatherPaperText(itemId);
    if (text.length < 200) {
      Zotero.debug(`[Leadero] ArgumentExtractor: insufficient content (${text.length} chars) [${diagnostic.join(",")}]`);
      return 0;
    }

    try {
      const { default: modelRouter } = await import("../ai/ModelRouter");
      const provider = modelRouter.resolve("agent.agent");
      if (!provider) {
        Zotero.debug("[Leadero] ArgumentExtractor: no agent model configured");
        return 0;
      }

      const langInstruction = this.resolveLanguageInstruction();

      const requestParams: any = {
        messages: [
          {
            role: "system",
            content: TOULMIN_PROMPT + (langInstruction ? "\n\n" + langInstruction : ""),
          },
          {
            role: "user",
            content: `Extract the key arguments from the following text:\n\n${text.slice(0, 50000)}`,
          },
        ],
        temperature: 0.1,
        feature: "brain",
      };

      const configuredMax = provider.getMaxOutputTokens?.();
      if (configuredMax && configuredMax > 0) {
        requestParams.maxTokens = Math.min(configuredMax, 6000);
      }

      const result = await provider.execute(requestParams);
      const content = this.extractContent(result);
      if (!content || content.trim().length === 0) {
        Zotero.debug("[Leadero] ArgumentExtractor: empty AI response");
        return 0;
      }

      const arguments_ = this.parseArguments(content);
      if (arguments_.length === 0) {
        Zotero.debug("[Leadero] ArgumentExtractor: 0 arguments after parsing");
        return 0;
      }

      // Cross-layer constraint: clamp each argument's modality based on the
      // paper's study design (methodType from PMR). A case study claim cannot
      // be "definitive" — the evidence hierarchy forbids it.
      let methodType: string | null = null;
      try {
        const { default: paperStructureStore } = await import("./PaperStructureStore");
        const structure = await paperStructureStore.getStructure(itemId);
        methodType = structure?.methodType ?? null;
      } catch {
        // PMR not yet extracted for this item — no constraint applied
      }
      if (methodType) {
        const { clampModality } = await import("./methodTypeModality");
        for (const arg of arguments_) {
          const original = arg.modality;
          arg.modality = clampModality(arg.modality, methodType);
          if (arg.modality !== original) {
            Zotero.debug(
              `[Leadero] ArgumentExtractor: clamped modality ${original}→${arg.modality} for claim "${arg.claimText.slice(0, 60)}" (methodType=${methodType})`,
            );
          }
        }
      }

      let stored = 0;
      for (const arg of arguments_) {
        const id = await argumentStore.storeArgument({ ...arg, sourceItemId: itemId });
        if (id > 0) stored++;
      }
      Zotero.debug(`[Leadero] ArgumentExtractor: stored ${stored}/${arguments_.length} arguments for item ${itemId}`);
      return stored;
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentExtractor.extractFromPaper failed: ${e}`);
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
    return `## Output Language\n\nOutput ALL argument components (claimText, datum, warrant, backing, rebuttal) in ${label}.`;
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

  private parseArguments(content: string): ExtractedArgument[] {
    try {
      let jsonStr = content;
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1].trim();
      }
      const braceMatch = jsonStr.match(/\{[\s\S]*\}/);
      if (!braceMatch) return [];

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
      if (!parsed || !Array.isArray(parsed.arguments)) return [];

      const args: ExtractedArgument[] = [];
      const seenClaims = new Set<string>();

      for (const a of parsed.arguments) {
        const claimText = String(a.claimText || "").trim().slice(0, 300);
        if (!claimText) continue;
        // Dedup by normalized claim text within this batch
        const claimKey = claimText.toLowerCase().replace(/\s+/g, " ");
        if (seenClaims.has(claimKey)) continue;
        seenClaims.add(claimKey);

        const modality: Modality = VALID_MODALITIES.has(a.modality)
          ? a.modality
          : "probable";
        const argumentType: ArgumentType | undefined = VALID_ARGUMENT_TYPES.has(a.argumentType)
          ? a.argumentType
          : undefined;

        args.push({
          claimText,
          datum: a.datum ? String(a.datum).slice(0, 1000) : undefined,
          warrant: a.warrant ? String(a.warrant).slice(0, 1000) : undefined,
          backing: a.backing ? String(a.backing).slice(0, 1000) : undefined,
          qualifier: a.qualifier ? String(a.qualifier).slice(0, 200) : undefined,
          rebuttal: a.rebuttal ? String(a.rebuttal).slice(0, 1000) : undefined,
          argumentType,
          modality,
          confidence: Math.min(1, Math.max(0, Number(a.confidence) || 0.5)),
          section: a.section ? String(a.section).slice(0, 100) : undefined,
        });
      }

      return args;
    } catch {
      return [];
    }
  }
}

export default new ArgumentExtractor();
