/**
 * ConceptExtractor - AI-driven five-level abstraction knowledge extraction
 *
 * Extracts academic concepts from papers, annotations, notes, and conversations.
 * Uses the "agent" feature (strongest model) for high-quality extraction.
 *
 * Content gathering strategy:
 *   - ALL text sources: metadata, PDF (full text), annotations, notes,
 *     webpage snapshots, and other text attachments
 *   - No arbitrary truncation — content is delivered in segments if needed
 *   - Each segment includes metadata prefix for context
 *   - Results from multiple segments are merged and deduplicated
 *
 * Token budget:
 *   - Uses model's configured maxOutputTokens (not hardcoded)
 *   - Respects reasoning model's thinking token overhead
 *
 * @module core/brain/ConceptExtractor
 */

import { getPref } from "../../utils/prefs";
import { toErrorMessage } from "../../utils/error";
import type {
  ExtractResult,
  ExtractedConcept,
  ExtractedRelation,
  BrainLevel,
  BrainKnowledgeType,
} from '../../types/brain';

const EXTRACTION_PROMPT = `You are an academic knowledge extraction system. Your task is to extract transferable, public academic knowledge from the given text.

## Abstraction Levels (1=instance → 5=meta-paradigm)

- L5 (Meta-Paradigm): Cross-domain worldview shifts — "from reductionist decomposition to end-to-end learning", "from static benchmarks to dynamic evaluation"
- L4 (Paradigm): Fundamental paradigm shifts within a field — "deep learning moved from supervised to self-supervised"
- L3 (Pattern): Cross-paper transferable methods and theories — "self-attention enables global dependency modeling", "two-stage retrieval: recall then rerank"
- L2 (Concept): Specific instances of methods, theories, or facts — "ResNet skip connection", "BLEU score evaluates machine translation quality"
- L1 (Instance): Specific parameters, configurations, or data values — ONLY extract when detail-level extraction is requested. Covers hyperparameters (lr=0.001), hardware configs (8×A100), dataset facts (ImageNet has 1000 classes), training tricks. Skip trivial specifics like random seeds.

## Knowledge Types

Each concept must also be categorized by type:
- method: Algorithms, techniques, implementation approaches (e.g., "dropout regularization", "WordPiece tokenization", "two-stage retrieval")
- theory: Theoretical frameworks, architectural principles, mathematical foundations (e.g., "self-attention mechanism", "information bottleneck theory")
- fact: Objective domain facts, dataset properties, constants (e.g., "ImageNet has 1000 classes", "COCO contains 80 object categories")
- metric: Evaluation criteria, measurement standards, benchmark definitions (e.g., "BLEU score", "F1 score", "NDCG", "pass@k")
- problem: Open challenges, known limitations, unsolved issues (e.g., "catastrophic forgetting in continual learning", "long-tail distribution in real-world data")
- tool: Research infrastructure, frameworks, platforms (e.g., "PyTorch autograd", "HuggingFace Transformers library")

## Critical Thinking Rules (IMPORTANT)

Knowledge from papers is NOT automatically correct. Apply critical evaluation:
1. Claims contradicted by broader consensus → reduce confidence to ≤0.4 and mark description with "[disputed]"
2. Method-specific claims that don't generalize → assign L1/L2 or skip entirely
3. Overclaimed results (e.g., "state-of-the-art" without robust evidence) → reduce confidence
4. If the paper challenges established knowledge, note this clearly but DO extract it (controversy is valuable)
5. DO NOT blindly accept authors' self-assessments of novelty or superiority

## Extraction Rules

1. Extract concepts that would be useful to ANOTHER researcher in the field
2. Each concept must have BOTH a level (L1-L5) AND a type (method/theory/fact/metric/problem/tool)
3. When detail extraction is NOT requested: Skip L1 instance-level parameters, hardware specs. Still extract important domain facts (e.g., "ImageNet has 1000 classes") at L2+.
4. When detail extraction IS requested: Also extract all L1 concrete parameters — hyperparameters, hardware, training config, data preprocessing details.
5. Each concept should be self-contained and understandable without the source paper
6. Infer relationships between extracted concepts where possible
7. Set confidence based on how well-supported the claim is in the broader literature, not just this one paper

## Output Format

Return a JSON object with exactly this structure:
{
  "concepts": [
    {
      "concept": "short name (2-5 words)",
      "description": "clear 1-2 sentence explanation",
      "level": "L1" | "L2" | "L3" | "L4" | "L5",
      "type": "method" | "theory" | "fact" | "metric" | "problem" | "tool",
      "domain": "field name (e.g., NLP, Computer Vision, Machine Learning)",
      "confidence": 0.0-1.0,
      "keywords": ["keyword1", "keyword2"]
    }
  ],
  "relations": [
    {
      "sourceConcept": "concept name matching above",
      "targetConcept": "concept name matching above",
      "relationType": "extends" | "uses" | "contradicts" | "alternative_to" | "prerequisite" | "related_to",
      "strength": 0.0-1.0,
      "description": "brief explanation of the relationship"
    }
  ]
}`;

// ─── Content Segment Types ──────────────────────────────────────────

interface ContentSegment {
  source: 'metadata' | 'pdf' | 'annotations' | 'notes' | 'snapshot' | 'attachment';
  text: string;
  charCount: number;
  /** Higher = included first in each segment */
  priority: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────

function splitIntoPages(text: string, totalPages: number): Array<{ pageNumber: number; text: string }> {
  const charsPerPage = text.length / totalPages;
  const pages: Array<{ pageNumber: number; text: string }> = [];
  for (let i = 0; i < totalPages; i++) {
    const start = Math.floor(i * charsPerPage);
    const end = Math.min(Math.floor((i + 1) * charsPerPage), text.length);
    const pageText = text.slice(start, end).trim();
    if (pageText.length > 0 || i < totalPages) {
      pages.push({ pageNumber: i + 1, text: pageText });
    }
  }
  return pages;
}

// ─── ConceptExtractor ────────────────────────────────────────────────

class ConceptExtractor {
  // ─── Paper Extraction (entry point) ──────────────────────────────

  /**
   * Extract concepts from a Zotero paper item.
   * Gathers ALL available content and extracts in one or more AI calls.
   */
  async extractFromPaper(itemId: number, signal?: AbortSignal): Promise<ExtractResult> {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return { concepts: [], relations: [], tokensUsed: 0 };

    // 1. Gather all content from all sources
    const { segments, metadataText, diag } = await this.gatherAllContent(itemId, signal);

    if (segments.length === 0) {
      return { concepts: [], relations: [], tokensUsed: 0, _diagnostic: `no content [${diag.join(',')}]` } as ExtractResult & { _diagnostic?: string };
    }

    // 2. Resolve token budget from model configuration
    const { maxOutput, contextWindow } = await this.resolveTokenBudget();
    const SYSTEM_TOKENS = 600; // EXTRACTION_PROMPT approximate tokens
    const outputReserve = Math.min(maxOutput, 4096); // reserve for JSON output
    const inputBudget = contextWindow - SYSTEM_TOKENS - outputReserve;
    const charsPerToken = 2.5; // conservative estimate
    const inputBudgetChars = Math.floor(inputBudget * charsPerToken);

    // 3. Calculate total content size
    const totalContentChars = segments.reduce((sum, s) => sum + s.charCount, 0);
    const totalWithMetaChars = totalContentChars + metadataText.length;

    // 4. Single call or multi-segment
    if (totalWithMetaChars <= inputBudgetChars) {
      // Single call: everything fits
      const text = [metadataText, ...segments.map(s => s.text)].join('\n\n');
      const contentInfo = `[${diag.join(',')}], textLen=${text.length}`;
      const result = await this.extract(text, 'paper');
      if (result.concepts.length === 0) {
        const existing = (result as any)._diagnostic || '';
        (result as any)._diagnostic = existing ? `${existing} | content=${contentInfo}` : `content=${contentInfo}`;
      }
      return result;
    }

    // Multi-segment: split and extract from each
    const segmentTexts = this.splitIntoSegments(segments, metadataText, inputBudgetChars);
    return this.extractMultiSegment(segmentTexts, diag);
  }

  // ─── Content Gathering ───────────────────────────────────────────

  /**
   * Gather ALL available text content for an item from all sources.
   * No arbitrary truncation — each source returns its full text.
   */
  private async gatherAllContent(itemId: number, signal?: AbortSignal): Promise<{
    segments: ContentSegment[];
    metadataText: string;
    diag: string[];
  }> {
    const segments: ContentSegment[] = [];
    const diag: string[] = [];
    let metadataText = '';

    const { default: handlers } = await import('../tool/builtin/handlers/items');

    // 1. Metadata (priority=10) — title, abstract, tags, DOI
    try {
      const meta = await handlers.getItem({ itemId });
      const parts: string[] = [];
      if (meta.title) { parts.push(`Title: ${meta.title}`); diag.push(`title:${meta.title.length}`); }
      if (meta.abstractNote) { parts.push(`Abstract: ${meta.abstractNote}`); diag.push(`abstract:${meta.abstractNote.length}`); }
      if (meta.tags?.length) { parts.push(`Tags: ${meta.tags.join(', ')}`); diag.push(`tags:${meta.tags.length}`); }
      if (meta.DOI) parts.push(`DOI: ${meta.DOI}`);
      if (meta.date) parts.push(`Date: ${meta.date}`);
      metadataText = parts.join('\n');
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor: metadata fetch failed (itemId=" + itemId + "): " + e);
      diag.push('metadata:fail');
    }

    // 2. Notes (priority=8) — all child notes, no truncation
    try {
      const notesResult = await handlers.getItemNotes({ itemId });
      if (Array.isArray(notesResult)) {
        const noteTexts: string[] = [];
        for (const note of notesResult) {
          const html = note.note || '';
          const plain = this.stripHtml(html);
          if (plain.length > 20) {
            noteTexts.push(plain);
          }
        }
        if (noteTexts.length > 0) {
          segments.push({
            source: 'notes',
            text: `User Notes:\n${noteTexts.join('\n---\n')}`,
            charCount: noteTexts.join('').length,
            priority: 8,
          });
          diag.push(`notes:${noteTexts.length}`);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor: notes fetch failed (itemId=" + itemId + "): " + e);
      diag.push('notes:fail');
    }

    // 3. Annotations (priority=7) — all annotations, no limit
    try {
      const annResult = await handlers.getAnnotations({ itemId });
      if (annResult.annotations?.length > 0) {
        const annTexts = annResult.annotations
          .map((a: any) => {
            const parts: string[] = [];
            if (a.text) parts.push(a.text);
            if (a.comment) parts.push(`[comment: ${a.comment}]`);
            return parts.join(' ');
          })
          .filter((t: string) => t.length > 5);
        if (annTexts.length > 0) {
          const text = `User Annotations:\n${annTexts.join('\n')}`;
          segments.push({
            source: 'annotations',
            text,
            charCount: text.length,
            priority: 7,
          });
          diag.push(`annotations:${annTexts.length}/${annResult.total}`);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor: annotations fetch failed (itemId=" + itemId + "): " + e);
      diag.push('annotations:fail');
    }

    // 4. PDF full text (priority=5) — all pages, grouped in 5-page chunks
    try {
      const { getPdfFullText, getFirstPdfAttachment } = await import('../pdf/PdfTextProvider');
      const attId = getFirstPdfAttachment(itemId);
      if (attId) {
        const pdfResult = await getPdfFullText(attId, null); // null = all pages
        const fullText = pdfResult.text;
        diag.push(`pdf:${fullText.length}chars/${pdfResult.totalPages || '?'}pages`);

        const totalPages = pdfResult.totalPages;
        if (totalPages && totalPages > 1) {
          const PAGES_PER_CHUNK = 5;
          const pages = pdfResult.pages.length > 0
            ? pdfResult.pages
            : splitIntoPages(fullText, totalPages);
          for (let i = 0; i < pages.length; i += PAGES_PER_CHUNK) {
            const chunk = pages.slice(i, i + PAGES_PER_CHUNK);
            const pageRange = `pp.${chunk[0].pageNumber}-${chunk[chunk.length - 1].pageNumber}`;
            const text = `PDF Content (${pageRange}):\n${chunk.map((p: any) => p.text).join('\n')}`;
            segments.push({
              source: 'pdf',
              text,
              charCount: text.length,
              priority: 5,
            });
          }
        } else {
          segments.push({
            source: 'pdf',
            text: `PDF Content:\n${fullText}`,
            charCount: fullText.length,
            priority: 5,
          });
        }
      } else {
        diag.push('pdf:err(No PDF attachment found)');
      }
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor: PDF full text failed (itemId=" + itemId + "): " + e);
      diag.push('pdf:fail');
    }

    // 5. Webpage snapshots & other text attachments (priority=4/3) — NEW
    try {
      const snapshotSegments = await this.gatherAttachmentContent(itemId);
      for (const seg of snapshotSegments) {
        segments.push(seg);
        diag.push(`${seg.source}:${seg.charCount}`);
      }
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor: attachment content failed (itemId=" + itemId + "): " + e);
      diag.push('attachments:fail');
    }

    return { segments, metadataText, diag };
  }

  /**
   * Gather content from webpage snapshots and other non-PDF text attachments.
   */
  private async gatherAttachmentContent(itemId: number): Promise<ContentSegment[]> {
    const segments: ContentSegment[] = [];
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return segments;

    const attachmentIds = item.getAttachments();
    for (const attId of attachmentIds) {
      try {
        const att = Zotero.Items.get(attId);
        if (!att || att.isPDFAttachment()) continue;

        const contentType: string = (att as any).attachmentContentType || '';
        const isHtml = contentType.includes('html');
        const isText = contentType.startsWith('text/') || contentType === 'application/xml';

        if (!isHtml && !isText) continue;

        let text: string | null = null;

        // Try reading file directly
        try {
          const filePath = await (att as any).getFilePathAsync?.();
          if (filePath) {
            text = await this.readTextFile(filePath);
            if (text && isHtml) {
              text = this.stripHtml(text);
            }
          }
        } catch (e) {
          Zotero.debug("[Leadero] ConceptExtractor: file read failed (attId=" + attId + "): " + e);
          /* file not accessible */
        }

        // Fallback: attachmentText getter
        if (!text || text.trim().length < 50) {
          try {
            const attText = await (att as any).attachmentText;
            if (attText && attText.trim().length > 50) {
              text = isHtml ? this.stripHtml(attText) : attText;
            }
          } catch (e) {
            Zotero.debug("[Leadero] ConceptExtractor: attachmentText failed (attId=" + attId + "): " + e);
            /* not indexed */
          }
        }

        if (text && text.trim().length > 50) {
          const label = isHtml ? 'Web Snapshot' : `Attachment (${contentType})`;
          segments.push({
            source: isHtml ? 'snapshot' : 'attachment',
            text: `[${label}]\n${text.trim()}`,
            charCount: text.trim().length,
            priority: isHtml ? 4 : 3,
          });
        }
      } catch (e) {
        Zotero.debug("[Leadero] ConceptExtractor: skip inaccessible attachment (itemId=" + itemId + "): " + e);
        /* skip inaccessible attachment */
      }
    }

    return segments;
  }

  // ─── Segment Splitting ───────────────────────────────────────────

  /**
   * Split content segments into text chunks that fit within charBudget.
   * Each chunk starts with the metadata prefix (title + abstract).
   */
  private splitIntoSegments(
    segments: ContentSegment[],
    metadataText: string,
    charBudget: number,
  ): string[] {
    // Sort by priority descending (highest priority first)
    const sorted = [...segments].sort((a, b) => b.priority - a.priority);

    const results: string[] = [];
    const metaChars = metadataText.length;
    let currentParts: string[] = [metadataText];
    let currentChars = metaChars;

    for (const seg of sorted) {
      // If a single segment exceeds the budget, split it further
      if (seg.charCount > charBudget - metaChars) {
        // Finalize current segment first
        if (currentParts.length > 1) {
          results.push(currentParts.join('\n\n'));
          currentParts = [metadataText];
          currentChars = metaChars;
        }
        // Split this large segment into chunks
        const chunkSize = charBudget - metaChars;
        for (let i = 0; i < seg.text.length; i += chunkSize) {
          const chunk = seg.text.slice(i, i + chunkSize);
          results.push([metadataText, chunk].join('\n\n'));
        }
        continue;
      }

      if (currentChars + seg.charCount > charBudget) {
        // Current segment is full — finalize and start new one
        if (currentParts.length > 1) {
          results.push(currentParts.join('\n\n'));
        }
        currentParts = [metadataText];
        currentChars = metaChars;
      }

      currentParts.push(seg.text);
      currentChars += seg.charCount;
    }

    // Finalize last segment
    if (currentParts.length > 1) {
      results.push(currentParts.join('\n\n'));
    }

    return results;
  }

  // ─── Multi-Segment Extraction ────────────────────────────────────

  /**
   * Extract concepts from multiple text segments and merge results.
   */
  private async extractMultiSegment(
    segmentTexts: string[],
    diag: string[],
  ): Promise<ExtractResult & { _diagnostic?: string }> {
    const allConcepts: ExtractedConcept[] = [];
    const allRelations: ExtractedRelation[] = [];
    let totalTokens = 0;
    let segmentErrors = 0;

    for (const text of segmentTexts) {
      try {
        const result = await this.extract(text, 'paper');
        allConcepts.push(...result.concepts);
        allRelations.push(...result.relations);
        totalTokens += result.tokensUsed;
      } catch (e) {
        Zotero.debug("[Leadero] ConceptExtractor.extractMultiSegment: segment extraction failed: " + e);
        segmentErrors++;
      }
    }

    if (allConcepts.length === 0) {
      const contentInfo = `[${diag.join(',')}], segments=${segmentTexts.length}, errors=${segmentErrors}`;
      return {
        concepts: [],
        relations: [],
        tokensUsed: totalTokens,
        _diagnostic: `multi-segment extraction: 0 concepts from ${segmentTexts.length} segments (${segmentErrors} failed) | content=${contentInfo}`,
      } as ExtractResult & { _diagnostic?: string };
    }

    return this.mergeResults(allConcepts, allRelations, totalTokens);
  }

  /**
   * Merge and deduplicate concepts from multiple extraction segments.
   * Deduplication key: concept name (lowercased) + domain (lowercased).
   */
  private mergeResults(
    concepts: ExtractedConcept[],
    relations: ExtractedRelation[],
    totalTokens: number,
  ): ExtractResult {
    // Deduplicate concepts by name::domain, keep highest confidence
    const seen = new Map<string, ExtractedConcept>();
    for (const c of concepts) {
      const key = `${c.concept.toLowerCase()}::${(c.domain || 'general').toLowerCase()}`;
      const existing = seen.get(key);
      if (!existing || c.confidence > existing.confidence) {
        seen.set(key, c);
      }
    }
    const mergedConcepts = Array.from(seen.values());
    const conceptNames = new Set(mergedConcepts.map(c => c.concept));

    // Deduplicate relations — only keep those referencing existing concepts
    const relSeen = new Map<string, ExtractedRelation>();
    for (const r of relations) {
      if (!conceptNames.has(r.sourceConcept) || !conceptNames.has(r.targetConcept)) continue;
      const key = `${r.sourceConcept}::${r.targetConcept}::${r.relationType}`;
      const existing = relSeen.get(key);
      if (!existing || r.strength > existing.strength) {
        relSeen.set(key, r);
      }
    }

    return {
      concepts: mergedConcepts,
      relations: Array.from(relSeen.values()),
      tokensUsed: totalTokens,
    };
  }

  // ─── Token Budget ────────────────────────────────────────────────

  /**
   * Resolve output token budget from model configuration.
   * Uses user-configured maxOutputTokens, falls back to 8192.
   */
  private async resolveTokenBudget(): Promise<{ maxOutput: number; contextWindow: number }> {
    try {
      const { default: modelRouter } = await import('../ai/ModelRouter');
      const provider = modelRouter.resolve('agent.agent');
      if (provider) {
        const configured = provider.getMaxOutputTokens?.() ?? 0;
        const contextWindow = provider.getContextWindow?.() || 128000;
        return {
          maxOutput: configured > 0 ? configured : 8192,
          contextWindow,
        };
      }
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor.resolveTokenBudget failed: " + e);
      /* fallback */
    }
    return { maxOutput: 8192, contextWindow: 128000 };
  }

  // ─── Other Source Extraction ─────────────────────────────────────

  /**
   * Extract concepts from a Zotero note
   */
  async extractFromNote(noteId: number): Promise<ExtractResult> {
    const note = await Zotero.Items.getAsync(noteId);
    if (!note || !note.isNote()) return { concepts: [], relations: [], tokensUsed: 0 };

    const noteText = note.getNote?.() || '';
    if (!noteText.trim()) return { concepts: [], relations: [], tokensUsed: 0 };

    const plainText = this.stripHtml(noteText);
    return this.extract(plainText, 'note');
  }

  /**
   * Extract concepts from conversation content (conservative)
   */
  async extractFromConversation(
    context: string,
    focus?: string,
  ): Promise<ExtractResult> {
    const parts: string[] = ['Source: AI conversation'];
    if (focus) parts.push(`Focus area: ${focus}`);
    parts.push(`Content: ${context}`);

    return this.extract(parts.join('\n\n'), 'conversation');
  }

  // ─── Core AI Extraction ──────────────────────────────────────────

  /**
   * Core extraction using AI. No hardcoded maxTokens — uses model config.
   */
  private async extract(
    text: string,
    sourceType: string,
  ): Promise<ExtractResult & { _diagnostic?: string }> {
    const emptyResult: ExtractResult & { _diagnostic?: string } = { concepts: [], relations: [], tokensUsed: 0 };

    try {
      const { default: modelRouter } = await import('../ai/ModelRouter');
      const provider = modelRouter.resolve('agent.agent');
      if (!provider) {
        Zotero.debug('[Leadero] ConceptExtractor: no AI provider configured for agent capability. ' +
          'Please configure a model in Settings → Leadero → AI Model → Agent.');
        emptyResult._diagnostic = 'no agent model configured';
        return emptyResult;
      }

      // Build request — no hardcoded maxTokens, let model config decide
      // Resolve output language instruction
      const langInstruction = this.resolveLanguageInstruction();

      // Resolve L1 detail extraction instruction if enabled
      const l1Instruction = this.resolveDetailInstruction();

      const requestParams: any = {
        messages: [
          { role: 'system', content: EXTRACTION_PROMPT + (langInstruction ? '\n\n' + langInstruction : '') + (l1Instruction ? '\n\n' + l1Instruction : '') },
          {
            role: 'user',
            content: `Extract academic knowledge from the following ${sourceType}:\n\n${text}`,
          },
        ],
        temperature: 0.1,
        feature: 'brain',
      };

      // Only pass maxTokens if the model has a configured value
      const configuredMax = provider.getMaxOutputTokens?.();
      if (configuredMax && configuredMax > 0) {
        requestParams.maxTokens = configuredMax;
      }

      const result = await provider.execute(requestParams);

      const tokensUsed = result.usage?.totalTokens ?? 0;

      // Parse JSON response — check content, then reasoning (thinking models)
      const rawContent: any = result.content;
      let content =
        typeof rawContent === 'string'
          ? rawContent
          : Array.isArray(rawContent)
            ? rawContent.map((c: any) => c.text || '').join('')
            : '';

      // If text is empty but reasoning exists (thinking models), try reasoning as fallback
      if (!content || content.trim().length === 0) {
        const reasoning = (result as any).reasoning;
        if (reasoning && typeof reasoning === 'string' && reasoning.trim().length > 0) {
          content = reasoning;
        }
      }

      if (!content || content.trim().length === 0) {
        const finish = (result as any).finishReason || 'unknown';
        const hasReasoning = !!(result as any).reasoning;
        emptyResult._diagnostic = `AI returned empty response (tokens=${tokensUsed}, finish=${finish}, hasReasoning=${hasReasoning}, inputLen=${text.length})`;
        return emptyResult;
      }

      const parsed = this.parseExtractionResult(content);
      if (parsed.concepts.length === 0 && content.length > 10) {
        emptyResult._diagnostic = `AI responded but 0 concepts after parsing (responseLen=${content.length}, preview: ${content.slice(0, 150)})`;
        return emptyResult;
      }
      return {
        ...parsed,
        tokensUsed,
      };
    } catch (e) {
      Zotero.debug(`[Leadero] ConceptExtractor.extract failed: ${e}`);
      emptyResult._diagnostic = `AI call failed: ${toErrorMessage(e)}`;
      return emptyResult;
    }
  }

  // ─── Language Resolution ─────────────────────────────────────────

  /**
   * Resolve output language instruction based on user preference.
   * - "auto": follow Zotero locale
   * - specific code (e.g. "zh-CN", "en"): use that language
   */
  private resolveLanguageInstruction(): string {
    const locale = Zotero.locale || 'en-US';
    if (locale.startsWith('en')) return '';

    const langNames: Record<string, string> = {
      'zh': 'Chinese (中文)', 'zh-CN': 'Chinese (中文)', 'zh-TW': 'Chinese (繁體中文)',
      'ja': 'Japanese (日本語)', 'ko': 'Korean (한국어)',
      'de': 'German (Deutsch)', 'fr': 'French (Français)',
      'es': 'Spanish (Español)', 'pt': 'Portuguese (Português)',
      'ru': 'Russian (Русский)', 'it': 'Italian (Italiano)',
    };
    const label = langNames[locale] || langNames[locale.split('-')[0]] || locale;
    return `## Output Language\n\nOutput ALL concept names, descriptions, keywords, and relation descriptions in ${label}.`;
  }

  /**
   * Resolve L1 detail extraction instruction when brain.extractL1 is enabled.
   */
  private resolveDetailInstruction(): string {
    const extractL1 = !!(getPref('brain.extractL1') as boolean);
    if (!extractL1) return '';
    return `## L1 Detail Extraction Enabled

The user has enabled instance-level extraction. In addition to L2-L5 concepts, extract ALL L1 instance-level details:
- Hyperparameters: learning rates, batch sizes, dropout rates, weight decay, optimizer settings
- Hardware configurations: GPU models, counts, memory, training time
- Training details: number of epochs, warmup steps, learning rate schedules, early stopping criteria
- Data preprocessing: input sizes, normalization parameters, augmentation techniques, tokenization details
- Model-specific constants: layer counts, hidden dimensions, attention heads, vocabulary sizes
- Domain-specific facts: dataset sizes, class counts, benchmark scores

For L1 concepts, use the format: "parameter_name=value" as the concept name, with a brief description of its role in the experiment.`;
  }

  // ─── Response Parsing ────────────────────────────────────────────

  /**
   * Parse AI response into structured extraction result
   */
  private parseExtractionResult(content: string): Omit<ExtractResult, 'tokensUsed'> {
    try {
      // Try to extract JSON from the response
      let jsonStr = content;

      // Handle markdown code blocks
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1].trim();
      }

      // Try to find JSON object in the response
      const braceMatch = jsonStr.match(/\{[\s\S]*\}/);
      if (!braceMatch) return { concepts: [], relations: [] };

      // Find the first valid JSON object by shrinking from the outermost match
      let parsed: any = null;
      const fullText = braceMatch[0];
      let shrinkAttempts = 0;
      for (let end = fullText.length; end > 0; end--) {
        if (fullText[end - 1] !== '}') continue;
        shrinkAttempts++;
        try {
          parsed = JSON.parse(fullText.slice(0, end));
          break;
        } catch (e) {           Zotero.debug("[Leadero] src\core\brain\ConceptExtractor: " + e);  /* shorten and retry */ }
      }
      if (!parsed) {
        if (shrinkAttempts > 0) {
          Zotero.debug("[Leadero] ConceptExtractor.parseExtractionResult: JSON.parse failed after " + shrinkAttempts + " shrink attempts");
        } else {
          Zotero.debug("[Leadero] ConceptExtractor.parseExtractionResult: no JSON object found in response");
        }
        return { concepts: [], relations: [] };
      }

      // Read user-configured thresholds from preferences
      const minConfidence = (getPref('brain.confidenceThreshold') as number) ?? 0.5;
      const minAbstraction = (getPref('brain.abstractionLevel') as string) ?? 'L2';
      const extractL1 = !!(getPref('brain.extractL1') as boolean);
      const levelOrder: Record<string, number> = { L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 };
      const minLevelNum = levelOrder[minAbstraction] ?? 2;
      const validLevels = new Set(['L1', 'L2', 'L3', 'L4', 'L5']);
      const validTypes = new Set(['method', 'theory', 'fact', 'metric', 'problem', 'tool']);

      // Validate and filter concepts
      const concepts: ExtractedConcept[] = (parsed.concepts || [])
        .filter((c: any) => {
          if (!c.concept || !c.description) return false;
          // Filter by user-configured minimum confidence threshold
          const conceptConf = Number(c.confidence);
          if (isNaN(conceptConf) || conceptConf < minConfidence) return false;
          // Filter by user-configured minimum abstraction level
          // L1 bypasses minAbstraction when extractL1 is enabled
          const conceptLevelNum = levelOrder[c.level] ?? 0;
          if (conceptLevelNum < minLevelNum && !(extractL1 && c.level === 'L1')) return false;
          // Validate level is a recognized BrainLevel
          if (!validLevels.has(c.level)) return false;
          return true;
        })
        .map((c: any) => ({
          concept: String(c.concept).slice(0, 200),
          description: String(c.description).slice(0, 500),
          level: c.level as BrainLevel,
          type: (validTypes.has(c.type) ? c.type : 'method') as BrainKnowledgeType,
          domain: String(c.domain || 'general').slice(0, 100),
          confidence: Math.min(1, Math.max(0, Number(c.confidence) || minConfidence)),
          keywords: Array.isArray(c.keywords)
            ? c.keywords.slice(0, 10).map(String)
            : [],
        }));

      // Validate relations
      const conceptNames = new Set(concepts.map((c) => c.concept));
      const relations: ExtractedRelation[] = (parsed.relations || [])
        .filter((r: any) => r.sourceConcept && r.targetConcept)
        .filter(
          (r: any) => conceptNames.has(r.sourceConcept) && conceptNames.has(r.targetConcept),
        )
        .map((r: any) => ({
          sourceConcept: String(r.sourceConcept),
          targetConcept: String(r.targetConcept),
          relationType: [
            'extends',
            'uses',
            'contradicts',
            'alternative_to',
            'prerequisite',
            'related_to',
          ].includes(r.relationType)
            ? r.relationType
            : 'related_to',
          strength: Math.min(1, Math.max(0, Number(r.strength) || 0.5)),
          description: r.description ? String(r.description).slice(0, 200) : undefined,
        }));

      return { concepts, relations };
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor.extractFromConversation failed: " + e);
      return { concepts: [], relations: [] };
    }
  }

  // ─── Utility Methods ─────────────────────────────────────────────

  /** Strip HTML tags and decode common entities */
  private stripHtml(html: string): string {
    return html
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Read a text file via Zotero.File */
  private async readTextFile(filePath: string): Promise<string | null> {
    try {
      const contents = await Zotero.File.getContentsAsync(filePath) as string;
      // Limit to 500K chars per attachment to prevent memory issues
      return typeof contents === 'string' ? contents.slice(0, 500000) : null;
    } catch (e) {
      Zotero.debug("[Leadero] ConceptExtractor.readTextFile(" + filePath + ") failed: " + e);
      return null;
    }
  }
}

export default new ConceptExtractor();
