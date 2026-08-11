/**
 * UncertaintyDetector — hedging + epistemic modality detection.
 *
 * Three detection paths:
 *   (A) Rule-based hedging word scan — zero LLM cost, always runs.
 *   (B) LLM extraction — deep judgment for claims that rules can't classify.
 *   (C) Cross-layer aggregation — writes modality/evidenceStrength/
 *       uncertaintyScore back to leadero_academic_knowledge.
 *
 * @module core/brain/UncertaintyDetector
 */

import type {
  UncertaintySignal,
  UncertaintySignalType,
  Modality,
  ExtractedArgument,
} from "../../types/paperAnatomy";
import { MODALITY_ORDER, weakerModality } from "../../types/paperAnatomy";
import uncertaintyStore from "./UncertaintyStore";
import argumentStore from "./ArgumentStore";
import { gatherPaperText } from "./paperContent";

const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);

// ─── Hedging word lexicon (bilingual EN+ZH) ──────────────────────────────

interface HedgingEntry {
  words: string[];
  modality: Modality;
}

const HEDGING_LEXICON: HedgingEntry[] = [
  {
    // definitive — strong assertive words (LACK of hedging indicates definitiveness)
    words: ["proves", "demonstrates", "establishes", "confirms", "definitively"],
    modality: "definitive",
  },
  {
    words: [
      "likely", "probably", "suggests", "indicates", "shows",
      "strong evidence", "clearly", "consistently",
      // ZH
      "表明", "显示", "证明", "说明", "证实",
    ],
    modality: "probable",
  },
  {
    words: [
      "may", "might", "could", "possibly", "appears to", "seems to",
      "tends to", "partially", "to some extent",
      // ZH
      "可能", "或许", "似乎", "好像", "也许", "倾向于",
    ],
    modality: "possible",
  },
  {
    words: [
      "speculate", "hypothesize", "remains to be", "warrant further",
      "further investigation", "preliminary", "tentative",
      // ZH
      "推测", "假设", "有待", "初步", "尚待", "尚需",
    ],
    modality: "speculative",
  },
];

/** Negative signals that increase uncertainty beyond just hedging. */
const NEGATIVE_SIGNAL_PATTERNS: Array<{
  regex: RegExp;
  signalType: UncertaintySignalType;
  reason: string;
}> = [
  {
    regex: /small sample|n\s*=\s*\d{1,2}\b|limited sample|few participants/i,
    signalType: "sample_size",
    reason: "Small sample size mentioned",
  },
  {
    regex: /selection bias|confounding|residual confounding|bias/i,
    signalType: "bias",
    reason: "Potential bias acknowledged",
  },
  {
    regex: /not reproduc|failed to replicate|could not replicate/i,
    signalType: "reproducibility",
    reason: "Reproducibility concern",
  },
  {
    regex: /limitation|drawback|shortcoming|caveat|threat to validity/i,
    signalType: "limitation",
    reason: "Explicit limitation acknowledged",
  },
];

class UncertaintyDetector {
  /**
   * (A) Rule-based scan: detect hedging and negative signals in text.
   * Returns signals for the given target. Zero LLM cost.
   */
  scanText(
    text: string,
    targetType: "claim" | "concept" | "result",
    targetId: string,
    sourceItemId?: number,
  ): UncertaintySignal[] {
    if (!text || text.length < 5) return [];
    const lower = text.toLowerCase();
    const signals: UncertaintySignal[] = [];
    const detectedModalities: Modality[] = [];
    const detectedWords: string[] = [];

    // Scan hedging lexicon
    for (const entry of HEDGING_LEXICON) {
      for (const word of entry.words) {
        if (lower.includes(word)) {
          detectedModalities.push(entry.modality);
          detectedWords.push(word);
        }
      }
    }

    if (detectedWords.length > 0) {
      // The modality is the WEAKEST detected (most conservative)
      const modality = detectedModalities.reduce((weakest, m) =>
        weakerModality(weakest, m),
      );
      signals.push({
        targetType,
        targetId,
        signalType: "hedging",
        modality,
        hedgingWords: detectedWords,
        confidence: this.hedgingConfidence(detectedWords.length),
        reason: `Hedging language detected: ${detectedWords.join(", ")}`,
        sourceItemId,
      });
    }

    // Scan negative signals
    for (const pattern of NEGATIVE_SIGNAL_PATTERNS) {
      if (pattern.regex.test(text)) {
        signals.push({
          targetType,
          targetId,
          signalType: pattern.signalType,
          confidence: 0.7,
          reason: pattern.reason,
          sourceItemId,
        });
      }
    }

    return signals;
  }

  /**
   * (B) LLM extraction: deep uncertainty analysis from full paper text.
   * Used when rule-based scan is insufficient or for batch processing.
   */
  async extractFromPaper(itemId: number): Promise<number> {
    const { text, diagnostic } = await gatherPaperText(itemId);
    if (text.length < 200) {
      Zotero.debug(`[Leadero] UncertaintyDetector: insufficient content [${diagnostic.join(",")}]`);
      return 0;
    }

    try {
      const { default: modelRouter } = await import("../ai/ModelRouter");
      const provider = modelRouter.resolve("agent.agent");
      if (!provider) return 0;

      const result = await provider.execute({
        messages: [
          {
            role: "system",
            content: `You are an uncertainty detection system. Analyze the paper and identify uncertainty signals.

Return JSON:
{
  "signals": [
    {
      "claim": "A specific claim or assertion from the paper (≤200 chars)",
      "modality": "definitive|probable|possible|speculative",
      "signalType": "hedging|sample_size|conflict|bias|limitation|reproducibility",
      "reason": "Why this is uncertain",
      "confidence": 0.0-1.0
    }
  ]
}

Focus on the 5-10 most important uncertainty signals. Be specific about which claim is affected.`,
          },
          {
            role: "user",
            content: `Analyze uncertainty in:\n\n${text.slice(0, 40000)}`,
          },
        ],
        temperature: 0.1,
        feature: "brain",
        maxTokens: 3000,
      });

      const content = this.extractContent(result);
      if (!content) return 0;

      const { hashClaim } = await import("../research/claimIdHash");
      const signals = this.parseSignals(content);
      let stored = 0;
      for (const s of signals) {
        const claimId = hashClaim(s.claim);
        await uncertaintyStore.storeSignal({
          targetType: "claim",
          targetId: claimId,
          signalType: s.signalType,
          modality: s.modality,
          confidence: s.confidence,
          reason: s.reason,
          sourceItemId: itemId,
        });
        stored++;
      }
      return stored;
    } catch (e) {
      Zotero.debug(`[Leadero] UncertaintyDetector.extractFromPaper failed: ${e}`);
      return 0;
    }
  }

  /**
   * (C) Cross-layer aggregation: for a concept, gather all uncertainty
   * signals and arguments, then write modality/evidenceStrength/
   * uncertaintyScore back to leadero_academic_knowledge.
   *
   * Called after extraction completes for a batch of concepts.
   */
  async aggregateForConcepts(conceptIds: number[]): Promise<void> {
    const { default: academicBrainStore } = await import("./AcademicBrainStore");
    for (const conceptId of conceptIds) {
      try {
        const summary = await uncertaintyStore.aggregateForConcept(conceptId);
        await academicBrainStore.updateAnatomy(conceptId, {
          modality: summary.modality,
          evidenceStrength: summary.evidenceStrength,
          uncertaintyScore: summary.uncertaintyScore,
        });
      } catch (e) {
        Zotero.debug(`[Leadero] UncertaintyDetector.aggregateForConcepts failed for ${conceptId}: ${e}`);
      }
    }
  }

  /**
   * Scan a batch of arguments (from Toulmin extraction) and generate
   * uncertainty signals from their modalities.
   */
  async scanArguments(
    arguments_: ExtractedArgument[],
    sourceItemId?: number,
  ): Promise<void> {
    const { hashClaim } = await import("../research/claimIdHash");
    for (const arg of arguments_) {
      const claimId = hashClaim(arg.claimText);
      // The argument's own modality IS a signal
      await uncertaintyStore.storeSignal({
        targetType: "claim",
        targetId: claimId,
        signalType: "hedging",
        modality: arg.modality,
        confidence: arg.confidence,
        reason: `Argument modality: ${arg.modality}`,
        sourceItemId,
      });
      // Scan the datum/backing text for hedging
      const textsToScan = [arg.datum, arg.backing, arg.warrant].filter(Boolean) as string[];
      for (const text of textsToScan) {
        const signals = this.scanText(text, "claim", claimId, sourceItemId);
        for (const s of signals) {
          await uncertaintyStore.storeSignal(s);
        }
      }
      // If there's a rebuttal, that's a limitation signal
      if (arg.rebuttal) {
        await uncertaintyStore.storeSignal({
          targetType: "claim",
          targetId: claimId,
          signalType: "limitation",
          confidence: 0.8,
          reason: `Rebuttal acknowledged: ${arg.rebuttal.slice(0, 200)}`,
          sourceItemId,
        });
      }
    }
  }

  /**
   * Find concept IDs related to a claim (for BeliefRevisor conceptIds).
   */
  async findConceptIdsForClaim(claimId: string): Promise<number[]> {
    return argumentStore.findConceptIdsForClaim(claimId);
  }

  // ─── Private helpers ──────────────────────────────────────────────

  private hedgingConfidence(wordCount: number): number {
    // More hedging words = lower confidence in the claim
    return Math.min(1, 0.3 + wordCount * 0.15);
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

  private parseSignals(
    content: string,
  ): Array<{
    claim: string;
    modality: Modality;
    signalType: UncertaintySignalType;
    reason: string;
    confidence: number;
  }> {
    try {
      let jsonStr = content;
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) jsonStr = jsonMatch[1].trim();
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
      if (!parsed || !Array.isArray(parsed.signals)) return [];

      const validSignalTypes = new Set<UncertaintySignalType>([
        "hedging", "sample_size", "conflict", "bias", "limitation", "reproducibility",
      ]);

      return parsed.signals
        .filter((s: any) => s.claim && s.reason)
        .map((s: any) => ({
          claim: String(s.claim).slice(0, 300),
          modality: VALID_MODALITIES.has(s.modality) ? s.modality : "possible",
          signalType: validSignalTypes.has(s.signalType) ? s.signalType : "hedging",
          reason: String(s.reason).slice(0, 500),
          confidence: Math.min(1, Math.max(0, Number(s.confidence) || 0.5)),
        }));
    } catch {
      return [];
    }
  }
}

export default new UncertaintyDetector();
