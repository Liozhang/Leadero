/**
 * PaperAnalyzer — Unified paper anatomy extraction.
 *
 * Reads a paper once, splits into context-window-sized chunks (no hard
 * truncation), extracts PMR + Toulmin arguments + uncertainty signals
 * from each chunk, merges results, and stores to DB.
 *
 * Architecture mirrors ConceptExtractor:
 *   gatherContent → resolveTokenBudget → splitIntoChunks → extractChunk × N → merge → store
 *
 * @module core/brain/PaperAnalyzer
 */

import type {
  ExtractedArgument,
  ExtractedPaperStructure,
  ResultMetric,
  ArgumentType,
  Modality,
} from "../../types/paperAnatomy";
import { MODALITY_ORDER, modalityRank } from "../../types/paperAnatomy";
import { hashClaim } from "../research/claimIdHash";
import { PAPER_ANALYZER_PROMPT } from "./PaperAnalyzerPrompt";
import { clampModality } from "./methodTypeModality";

// ── Types ──

interface ContentSegment {
  source: string;
  text: string;
  charCount: number;
  priority: number;
}

interface ChunkResult {
  pmr?: Partial<ExtractedPaperStructure>;
  arguments: ExtractedArgument[];
  signals: { claimText: string; signalType: string; modality?: string; hedgingWords?: string[]; confidence?: number; reason: string }[];
}

export interface PaperAnalyzeResult {
  arguments: number;
  signals: number;
  pmrStored: boolean;
  segments: number;
  tokensUsed: number;
  diagnostic?: string;
}

// ── Validators ──

const VALID_ARGUMENT_TYPES = new Set<ArgumentType>(["deductive", "inductive", "abductive", "analogical"]);
const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);
const VALID_SIGNAL_TYPES = new Set(["hedging", "sample_size", "conflict", "bias", "limitation", "reproducibility"]);

const PAGES_PER_CHUNK = 5;
const CHARS_PER_TOKEN = 2.5;
const SYSTEM_TOKENS = 800; // prompt overhead estimate
const OUTPUT_RESERVE = 4096;

class PaperAnalyzer {
  /**
   * Extract PMR + arguments + uncertainty from a Zotero paper.
   * Splits into chunks if content exceeds the model's context window.
   * No hard truncation — all content is processed.
   */
  async extractFromPaper(itemId: number): Promise<PaperAnalyzeResult> {
    const empty: PaperAnalyzeResult = { arguments: 0, signals: 0, pmrStored: false, segments: 0, tokensUsed: 0 };

    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return { ...empty, diagnostic: "item not found" };

    // 1. Gather content segments
    const { segments, metadataText, diag } = await this.gatherContent(itemId);
    if (segments.length === 0) {
      return { ...empty, diagnostic: `no content [${diag.join(",")}]` };
    }

    // 2. Resolve token budget
    const { contextWindow, maxOutput } = await this.resolveTokenBudget();
    const outputReserve = Math.min(maxOutput, OUTPUT_RESERVE);
    const inputBudget = contextWindow - SYSTEM_TOKENS - outputReserve;
    const inputBudgetChars = Math.floor(inputBudget * CHARS_PER_TOKEN);

    // 3. Split into chunks
    const chunks = this.splitIntoChunks(segments, metadataText, inputBudgetChars);
    Zotero.debug(`[Leadero] PaperAnalyzer: ${chunks.length} chunk(s) for item ${itemId} (budget ${inputBudgetChars} chars)`);

    // 4. Extract from each chunk
    const perChunkResults: ChunkResult[] = [];
    let totalTokens = 0;
    for (let i = 0; i < chunks.length; i++) {
      const result = await this.extractChunk(chunks[i], `chunk ${i + 1}/${chunks.length}`);
      perChunkResults.push(result);
      totalTokens += (result as any)._tokens || 0;
    }

    // 5. Merge results
    const merged = this.mergeResults(perChunkResults, itemId);

    // 6. Clamp modalities by PMR methodType
    if (merged.pmr.methodType) {
      for (const arg of merged.arguments) {
        arg.modality = clampModality(arg.modality, merged.pmr.methodType);
      }
    }

    // 7. Store
    await this.store(itemId, merged);

    return {
      arguments: merged.arguments.length,
      signals: merged.signals.length,
      pmrStored: !!merged.pmr.problem || !!merged.pmr.method || !!merged.pmr.result,
      segments: chunks.length,
      tokensUsed: totalTokens,
    };
  }

  // ── Content Gathering ──

  private async gatherContent(itemId: number): Promise<{
    segments: ContentSegment[];
    metadataText: string;
    diag: string[];
  }> {
    const segments: ContentSegment[] = [];
    const diag: string[] = [];
    let metadataText = "";

    const { default: handlers } = await import("../tool/builtin/handlers/items");

    // 1. Metadata
    try {
      const meta = await handlers.getItem({ itemId });
      const parts: string[] = [];
      if (meta.title) { parts.push(`Title: ${meta.title}`); diag.push(`title:${meta.title.length}`); }
      if (meta.abstractNote) { parts.push(`Abstract: ${meta.abstractNote}`); diag.push(`abstract:${meta.abstractNote.length}`); }
      if (meta.tags?.length) parts.push(`Tags: ${meta.tags.join(", ")}`);
      if (meta.DOI) parts.push(`DOI: ${meta.DOI}`);
      if (meta.date) parts.push(`Date: ${meta.date}`);
      if (meta.itemType) parts.push(`Type: ${meta.itemType}`);
      metadataText = parts.join("\n");
    } catch (e) {
      Zotero.debug("[Leadero] PaperAnalyzer: metadata fetch failed (itemId=" + itemId + "): " + e);
      diag.push("metadata:fail");
    }

    // 2. Notes (priority 8)
    try {
      const notesResult = await handlers.getItemNotes({ itemId });
      if (Array.isArray(notesResult)) {
        const noteTexts: string[] = [];
        for (const note of notesResult) {
          const plain = (note.note || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (plain.length > 20) noteTexts.push(plain);
        }
        if (noteTexts.length > 0) {
          segments.push({ source: "notes", text: `User Notes:\n${noteTexts.join("\n---\n")}`, charCount: noteTexts.join("").length, priority: 8 });
          diag.push(`notes:${noteTexts.length}`);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] PaperAnalyzer: notes fetch failed (itemId=" + itemId + "): " + e);
      diag.push("notes:fail");
    }

    // 3. Annotations (priority 7)
    try {
      const annResult = await handlers.getAnnotations({ itemId });
      if (Array.isArray(annResult)) {
        const annTexts = annResult.filter((a: any) => a.text?.length > 10).map((a: any) => a.text);
        if (annTexts.length > 0) {
          segments.push({ source: "annotations", text: `Annotations:\n${annTexts.join("\n")}`, charCount: annTexts.join("").length, priority: 7 });
          diag.push(`annotations:${annTexts.length}`);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] PaperAnalyzer: annotations fetch failed (itemId=" + itemId + "): " + e);
      diag.push("annotations:fail");
    }

    // 4. PDF full text (priority 5) — split into page-chunks
    try {
      const pdfResult = await handlers.getPdfText({ itemId, maxPages: 50 });
      if (pdfResult?.text && pdfResult.text.length > 100) {
        const pages = this.splitIntoPages(pdfResult.text, 50);
        for (let i = 0; i < pages.length; i += PAGES_PER_CHUNK) {
          const chunkPages = pages.slice(i, i + PAGES_PER_CHUNK);
          const pageText = chunkPages.map((p) => p.text).join("\n\n");
          const startPage = chunkPages[0].pageNumber;
          const endPage = chunkPages[chunkPages.length - 1].pageNumber;
          segments.push({
            source: "pdf",
            text: `PDF Content (pp.${startPage}-${endPage}):\n${pageText}`,
            charCount: pageText.length,
            priority: 5,
          });
        }
        diag.push(`pdf:${pdfResult.text.length}chars/${pages.length}pages/${Math.ceil(pages.length / PAGES_PER_CHUNK)}chunks`);
      }
    } catch (e) {
      Zotero.debug("[Leadero] PaperAnalyzer: PDF text fetch failed (itemId=" + itemId + "): " + e);
      diag.push("pdf:fail");
    }

    return { segments, metadataText, diag };
  }

  private splitIntoPages(text: string, totalPages: number): Array<{ pageNumber: number; text: string }> {
    // Try form-feed split first (real page boundaries)
    const ffPages = text.split("\f");
    if (ffPages.length > 1) {
      return ffPages.filter((p) => p.trim().length > 0).map((p, i) => ({ pageNumber: i + 1, text: p.trim() }));
    }
    // Fallback: proportional split
    const charsPerPage = text.length / totalPages;
    const pages: Array<{ pageNumber: number; text: string }> = [];
    for (let i = 0; i < totalPages; i++) {
      const start = Math.floor(i * charsPerPage);
      const end = Math.min(Math.floor((i + 1) * charsPerPage), text.length);
      const pageText = text.slice(start, end).trim();
      if (pageText.length > 0) pages.push({ pageNumber: i + 1, text: pageText });
    }
    return pages;
  }

  // ── Token Budget ──

  private async resolveTokenBudget(): Promise<{ contextWindow: number; maxOutput: number }> {
    try {
      const { default: modelRouter } = await import("../ai/ModelRouter");
      const provider = modelRouter.resolve("agent.agent");
      if (provider) {
        const contextWindow = provider.getContextWindow?.() || 128000;
        const maxOutput = provider.getMaxOutputTokens?.() || 8192;
        return { contextWindow, maxOutput };
      }
    } catch (e) {
      Zotero.debug("[Leadero] PaperAnalyzer: resolveContextWindow failed: " + e);
      /* fall through to defaults */
    }
    return { contextWindow: 128000, maxOutput: 8192 };
  }

  // ── Chunk Splitting (greedy bin-packing) ──

  private splitIntoChunks(segments: ContentSegment[], metadataText: string, charBudget: number): string[] {
    const metaChars = metadataText.length + 100; // +100 for labels
    const chunkSize = Math.max(1000, charBudget - metaChars);

    // Sort by priority descending
    const sorted = [...segments].sort((a, b) => b.priority - a.priority);

    const chunks: string[] = [];
    let currentParts: string[] = [];
    let currentLen = 0;

    for (const seg of sorted) {
      if (seg.charCount > chunkSize) {
        // This segment alone exceeds the chunk — finalize current, then hard-split
        if (currentParts.length > 0) {
          chunks.push(this.assembleChunk(metadataText, currentParts));
          currentParts = [];
          currentLen = 0;
        }
        for (let i = 0; i < seg.text.length; i += chunkSize) {
          chunks.push(this.assembleChunk(metadataText, [seg.text.slice(i, i + chunkSize)]));
        }
      } else if (currentLen + seg.charCount > chunkSize) {
        // Would overflow — finalize and start new
        chunks.push(this.assembleChunk(metadataText, currentParts));
        currentParts = [seg.text];
        currentLen = seg.charCount;
      } else {
        currentParts.push(seg.text);
        currentLen += seg.charCount;
      }
    }
    if (currentParts.length > 0) {
      chunks.push(this.assembleChunk(metadataText, currentParts));
    }
    return chunks.length > 0 ? chunks : [metadataText];
  }

  private assembleChunk(metadataText: string, parts: string[]): string {
    return [metadataText, ...parts].join("\n\n---\n\n");
  }

  // ── LLM Extraction ──

  private async extractChunk(text: string, label: string): Promise<ChunkResult & { _tokens?: number }> {
    const empty: ChunkResult & { _tokens?: number } = { arguments: [], signals: [] };

    try {
      const { default: modelRouter } = await import("../ai/ModelRouter");
      const provider = modelRouter.resolve("agent.agent");
      if (!provider) {
        Zotero.debug("[Leadero] PaperAnalyzer: no agent model configured");
        return empty;
      }

      const langInstruction = this.resolveLanguageInstruction();

      const result = await provider.execute({
        messages: [
          { role: "system", content: PAPER_ANALYZER_PROMPT + (langInstruction ? "\n\n" + langInstruction : "") },
          { role: "user", content: `Extract paper anatomy from the following text (${label}):\n\n${text}` },
        ],
        temperature: 0.1,
        feature: "brain",
        maxTokens: Math.min(provider.getMaxOutputTokens?.() || 4096, 4096),
      });

      const tokens = result.usage?.totalTokens || 0;
      const content = this.extractContent(result);
      if (!content || content.trim().length === 0) return { ...empty, _tokens: tokens };

      return { ...this.parseChunkResult(content), _tokens: tokens };
    } catch (e) {
      Zotero.debug(`[Leadero] PaperAnalyzer.extractChunk failed: ${e}`);
      return empty;
    }
  }

  private resolveLanguageInstruction(): string {
    const locale = Zotero.locale || "en-US";
    if (locale.startsWith("en")) return "";
    const langNames: Record<string, string> = {
      zh: "Chinese (中文)", "zh-CN": "Chinese (中文)", "zh-TW": "Chinese (繁體中文)",
      ja: "Japanese (日本語)", ko: "Korean (한국어)",
    };
    const label = langNames[locale] || langNames[locale.split("-")[0]] || locale;
    return `## Output Language\n\nOutput ALL extracted text in ${label}.`;
  }

  private extractContent(result: any): string {
    const raw = result.content;
    let content = typeof raw === "string" ? raw
      : Array.isArray(raw) ? raw.map((c: any) => c.text || "").join("")
      : "";
    if (!content?.trim() && result.reasoning && typeof result.reasoning === "string") {
      content = result.reasoning;
    }
    return content;
  }

  // ── Parsing ──

  private parseChunkResult(content: string): ChunkResult {
    try {
      // Extract JSON (fenced or bare)
      const fenceMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      let jsonStr = fenceMatch ? fenceMatch[1].trim() : content;
      const braceMatch = jsonStr.match(/\{[\s\S]*\}/);
      if (!braceMatch) return { arguments: [], signals: [] };
      jsonStr = braceMatch[0];

      // Shrink-to-valid parse
      let parsed: any = null;
      let shrinkAttempts = 0;
      for (let end = jsonStr.length; end > 0; end--) {
        if (jsonStr[end - 1] !== "}") continue;
        shrinkAttempts++;
        try { parsed = JSON.parse(jsonStr.slice(0, end)); break; } catch (e) {           Zotero.debug("[Leadero] src\core\brain\PaperAnalyzer: " + e);  /* shrink */ }
      }
      if (!parsed) {
        Zotero.debug("[Leadero] PaperAnalyzer.parsePaperStructure: JSON.parse failed after " + shrinkAttempts + " shrink attempts");
        return { arguments: [], signals: [] };
      }

      return {
        pmr: parsed.pmr ? this.normalizePMR(parsed.pmr) : undefined,
        arguments: this.normalizeArguments(parsed.arguments),
        signals: this.normalizeSignals(parsed.signals),
      };
    } catch (e) {
      Zotero.debug("[Leadero] PaperAnalyzer.parsePaperStructure failed: " + e);
      return { arguments: [], signals: [] };
    }
  }

  private normalizePMR(raw: any): Partial<ExtractedPaperStructure> {
    const pmr: Partial<ExtractedPaperStructure> = {};
    if (raw.problem) pmr.problem = String(raw.problem).slice(0, 2000);
    if (raw.method) pmr.method = String(raw.method).slice(0, 2000);
    if (raw.methodType) pmr.methodType = String(raw.methodType).slice(0, 100);
    if (raw.result) pmr.result = String(raw.result).slice(0, 3000);
    if (Array.isArray(raw.resultMetrics)) {
      pmr.resultMetrics = raw.resultMetrics
        .filter((m: any) => m?.name && m?.value)
        .slice(0, 50)
        .map((m: any) => ({
          name: String(m.name).slice(0, 200),
          value: String(m.value).slice(0, 200),
          unit: m.unit ? String(m.unit).slice(0, 50) : undefined,
          ci: m.ci ? String(m.ci).slice(0, 100) : undefined,
          significance: m.significance ? String(m.significance).slice(0, 100) : undefined,
        })) as ResultMetric[];
    }
    if (raw.limitation) pmr.limitation = String(raw.limitation).slice(0, 2000);
    return pmr;
  }

  private normalizeArguments(raw: any): ExtractedArgument[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const result: ExtractedArgument[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const claimText = String(item.claim || "").trim().slice(0, 300);
      if (!claimText) continue;
      const key = claimText.toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) continue;
      seen.add(key);
      const modality: Modality = VALID_MODALITIES.has(item.modality) ? item.modality : "probable";
      const argumentType: ArgumentType | undefined = VALID_ARGUMENT_TYPES.has(item.argumentType) ? item.argumentType : undefined;
      result.push({
        claimText,
        datum: typeof item.datum === "string" ? item.datum.slice(0, 1000) : undefined,
        warrant: typeof item.warrant === "string" ? item.warrant.slice(0, 1000) : undefined,
        backing: typeof item.backing === "string" ? item.backing.slice(0, 1000) : undefined,
        qualifier: typeof item.qualifier === "string" ? item.qualifier.slice(0, 200) : undefined,
        rebuttal: typeof item.rebuttal === "string" ? item.rebuttal.slice(0, 1000) : undefined,
        argumentType,
        modality,
        confidence: Math.min(1, Math.max(0, Number(item.confidence) || 0.5)),
      });
    }
    return result;
  }

  private normalizeSignals(raw: any): ChunkResult["signals"] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const result: ChunkResult["signals"] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const claimText = String(item.claim || "").trim().slice(0, 300);
      if (!claimText) continue;
      const signalType = String(item.signalType || "").toLowerCase().trim();
      if (!VALID_SIGNAL_TYPES.has(signalType)) continue;
      const claimId = hashClaim(claimText);
      const dedupKey = `${claimId}|${signalType}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      result.push({
        claimText,
        signalType,
        modality: VALID_MODALITIES.has(item.modality) ? item.modality : undefined,
        hedgingWords: Array.isArray(item.hedgingWords) ? item.hedgingWords.slice(0, 20).map(String) : undefined,
        confidence: item.confidence !== undefined ? Math.min(1, Math.max(0, Number(item.confidence) || 0.5)) : undefined,
        reason: String(item.reason || "").slice(0, 500),
      });
    }
    return result;
  }

  // ── Merge ──

  private mergeResults(perChunk: ChunkResult[], itemId: number): {
    pmr: ExtractedPaperStructure;
    arguments: ExtractedArgument[];
    signals: ChunkResult["signals"];
  } {
    // PMR: take longest non-null for each field
    const pmr: ExtractedPaperStructure = { itemId };
    const pmrFields: (keyof ExtractedPaperStructure)[] = ["problem", "method", "methodType", "result", "limitation"];
    for (const field of pmrFields) {
      let best: string | undefined;
      for (const chunk of perChunk) {
        const val = chunk.pmr?.[field] as string | undefined;
        if (val && val.length > (best?.length || 0)) best = val;
      }
      if (best) (pmr as any)[field] = best;
    }
    // resultMetrics: merge unique by name
    const metricMap = new Map<string, ResultMetric>();
    for (const chunk of perChunk) {
      if (chunk.pmr?.resultMetrics) {
        for (const m of chunk.pmr.resultMetrics) {
          if (!metricMap.has(m.name)) metricMap.set(m.name, m);
        }
      }
    }
    if (metricMap.size > 0) pmr.resultMetrics = Array.from(metricMap.values());

    // Arguments: dedup by claimId, keep highest confidence
    const argMap = new Map<string, ExtractedArgument>();
    for (const chunk of perChunk) {
      for (const arg of chunk.arguments) {
        const claimId = hashClaim(arg.claimText);
        const existing = argMap.get(claimId);
        if (!existing || arg.confidence > existing.confidence) {
          argMap.set(claimId, arg);
        }
      }
    }

    // Signals: dedup by (claimId, signalType)
    const signalMap = new Map<string, ChunkResult["signals"][0]>();
    for (const chunk of perChunk) {
      for (const sig of chunk.signals) {
        const claimId = hashClaim(sig.claimText);
        const key = `${claimId}|${sig.signalType}`;
        if (!signalMap.has(key)) signalMap.set(key, sig);
      }
    }

    return {
      pmr,
      arguments: Array.from(argMap.values()),
      signals: Array.from(signalMap.values()),
    };
  }

  // ── Store ──

  private async store(itemId: number, merged: {
    pmr: ExtractedPaperStructure;
    arguments: ExtractedArgument[];
    signals: ChunkResult["signals"];
  }): Promise<void> {
    // PMR
    if (merged.pmr.problem || merged.pmr.method || merged.pmr.result) {
      try {
        const { default: paperStructureStore } = await import("./PaperStructureStore");
        await paperStructureStore.storeStructure(merged.pmr);
      } catch (e) {
        Zotero.debug(`[Leadero] PaperAnalyzer: PMR store failed: ${e}`);
      }
    }

    // Arguments (with sourceItemId for item-level queries)
    let argCount = 0;
    try {
      const { default: argumentStore } = await import("./ArgumentStore");
      for (const arg of merged.arguments) {
        const id = await argumentStore.storeArgument({ ...arg, sourceItemId: itemId });
        if (id > 0) argCount++;
      }
    } catch (e) {
      Zotero.debug(`[Leadero] PaperAnalyzer: argument store failed: ${e}`);
    }

    // Uncertainty signals
    let sigCount = 0;
    try {
      const { default: uncertaintyStore } = await import("./UncertaintyStore");
      for (const sig of merged.signals) {
        const claimId = hashClaim(sig.claimText);
        await uncertaintyStore.storeSignal({
          targetType: "claim",
          targetId: claimId,
          signalType: sig.signalType as any,
          modality: sig.modality as Modality | undefined,
          hedgingWords: sig.hedgingWords,
          confidence: sig.confidence,
          reason: sig.reason,
          sourceItemId: itemId,
        });
        sigCount++;
      }
    } catch (e) {
      Zotero.debug(`[Leadero] PaperAnalyzer: signal store failed: ${e}`);
    }

    Zotero.debug(`[Leadero] PaperAnalyzer: stored for item ${itemId}: PMR=${!!merged.pmr.problem}, ${argCount} args, ${sigCount} signals`);
  }
}

export default new PaperAnalyzer();
