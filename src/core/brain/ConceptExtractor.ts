/**
 * ConceptExtractor - AI-driven five-level abstraction knowledge extraction
 *
 * Extracts academic concepts from papers, annotations, notes, and conversations.
 * Uses the "agent" feature (strongest model) for high-quality extraction.
 *
 * Abstraction levels:
 *   L1 = Implementation Detail (configurable)
 *   L2 = Specific Method (conditional)
 *   L3 = Methodology (included)
 *   L4 = Theoretical Framework (included)
 *   L5 = Meta-Paradigm (included)
 *
 * @module core/brain/ConceptExtractor
 */

import { getPref } from "../../utils/prefs";
import type {
  ExtractResult,
  ExtractedConcept,
  ExtractedRelation,
  BrainLevel,
} from '../../types/brain';

const EXTRACTION_PROMPT = `You are an academic knowledge extraction system. Your task is to extract transferable, public academic knowledge from the given text.

## Abstraction Levels

- L5 (Meta-Paradigm): Broad paradigm shifts ("deep learning moved from supervised to self-supervised")
- L4 (Theoretical Framework): Core architectures/theories ("Transformer's self-attention enables global dependency modeling")
- L3 (Methodology): General methods/approaches ("two-stage retrieval: recall then rerank")
- L2 (Specific Method): Only extract if the method appears in 3+ papers or is cross-domain transferable
- L1 (Implementation Detail): Only extract when it represents important domain-specific knowledge (e.g., "ImageNet has 1000 classes", "BERT uses WordPiece tokenization"). Skip trivial specifics like random seeds or hardware configs.

## Critical Thinking Rules (IMPORTANT)

Knowledge from papers is NOT automatically correct. Apply critical evaluation:
1. Claims contradicted by broader consensus → reduce confidence to ≤0.4 and mark description with "[disputed]"
2. Method-specific claims that don't generalize → assign L1/L2 or skip entirely
3. Overclaimed results (e.g., "state-of-the-art" without robust evidence) → reduce confidence
4. If the paper challenges established knowledge, note this clearly but DO extract it (controversy is valuable)
5. DO NOT blindly accept authors' self-assessments of novelty or superiority

## Extraction Rules

1. Extract concepts that would be useful to ANOTHER researcher in the field
2. Focus on: conceptual routes, paradigms, methodologies, processes, theoretical frameworks
3. Skip: specific parameter values, hardware specs, implementation tricks (unless critically important domain knowledge like "ImageNet has 1000 classes")
4. Each concept should be self-contained and understandable without the source paper
5. Infer relationships between extracted concepts where possible
6. Set confidence based on how well-supported the claim is in the broader literature, not just this one paper

## Output Format

Return a JSON object with exactly this structure:
{
  "concepts": [
    {
      "concept": "short name (2-5 words)",
      "description": "clear 1-2 sentence explanation",
      "level": "L3" | "L4" | "L5" | "L2" | "L1",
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

class ConceptExtractor {
  /**
   * Extract concepts from a Zotero paper item.
   * Gathers content from all available sources: metadata, PDF text,
   * annotations, and child notes.
   */
  async extractFromPaper(itemId: number): Promise<ExtractResult> {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return { concepts: [], relations: [], tokensUsed: 0 };

    const parts: string[] = [];
    const diag: string[] = [];

    // Reuse verified atomic handlers from skill system
    const { default: handlers } = await import('../skill/builtin/handlers/items');

    // 1. Metadata via getItem handler (title, abstract, DOI, tags, etc.)
    try {
      const meta = await handlers.getItem({ itemId });
      if (meta.title) { parts.push(`Title: ${meta.title}`); diag.push(`title:${meta.title.length}`); }
      if (meta.abstractNote) { parts.push(`Abstract: ${meta.abstractNote}`); diag.push(`abstract:${meta.abstractNote.length}`); }
      if (meta.tags?.length) diag.push(`tags:${meta.tags.length}`);
    } catch { /* metadata unavailable */ }

    // 2. PDF full text via getPdfText handler (three-layer fallback)
    try {
      const pdf = await handlers.getPdfText({ itemId, maxPages: 5 });
      if (pdf.success && pdf.text?.trim().length > 50) {
        parts.push(`PDF Content: ${pdf.text.trim().slice(0, 3000)}`);
        diag.push(`pdf:${pdf.text.length}`);
      } else if (pdf.error) {
        diag.push(`pdf:err(${pdf.error})`);
      }
    } catch { diag.push('pdf:fail'); }

    // 3. Annotations via getAnnotations handler
    try {
      const annResult = await handlers.getAnnotations({ itemId });
      if (annResult.annotations?.length > 0) {
        const texts = annResult.annotations
          .map((a: any) => a.text || a.comment)
          .filter(Boolean)
          .slice(0, 15);
        if (texts.length > 0) {
          parts.push(`User Annotations: ${texts.join('; ')}`);
          diag.push(`annotations:${texts.length}/${annResult.total}`);
        }
      }
    } catch { diag.push('annotations:fail'); }

    // 4. Child notes via getNotes handler
    try {
      const notesResult = await handlers.getNotes({ itemId });
      if (Array.isArray(notesResult)) {
        for (const note of notesResult.slice(0, 5)) {
          const html = note.note || '';
          const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (plain.length > 20) {
            parts.push(`Note: ${plain.slice(0, 1200)}`);
            diag.push(`note:${plain.length}`);
          }
        }
      }
    } catch { diag.push('notes:fail'); }

    if (parts.length === 0) {
      return { concepts: [], relations: [], tokensUsed: 0, _diagnostic: `no content [${diag.join(',')}]` } as ExtractResult & { _diagnostic?: string };
    }

    const text = parts.join('\n\n');
    const contentInfo = `[${diag.join(',')}], textLen=${text.length}`;
    const result = await this.extract(text, 'paper');
    if (result.concepts.length === 0) {
      const existing = (result as any)._diagnostic || '';
      (result as any)._diagnostic = existing ? `${existing} | content=${contentInfo}` : `content=${contentInfo}`;
    }
    return result;
  }

  /**
   * Extract concepts from an annotation
   */
  async extractFromAnnotation(
    itemId: number,
    annotationText: string,
    context?: string,
  ): Promise<ExtractResult> {
    const parts: string[] = [];
    if (context) parts.push(`Context: ${context}`);
    parts.push(`Annotation: ${annotationText}`);

    return this.extract(parts.join('\n\n'), 'annotation');
  }

  /**
   * Extract concepts from a Zotero note
   */
  async extractFromNote(noteId: number): Promise<ExtractResult> {
    const note = await Zotero.Items.getAsync(noteId);
    if (!note || !note.isNote()) return { concepts: [], relations: [], tokensUsed: 0 };

    const noteText = note.getNote?.() || '';
    if (!noteText.trim()) return { concepts: [], relations: [], tokensUsed: 0 };

    // Strip HTML tags for plain text
    const plainText = noteText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

  /**
   * Core extraction using AI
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

      // Truncate text to reasonable length (8K covers title+abstract+PDF+annotations+notes)
      const truncatedText = text.length > 8000 ? text.slice(0, 8000) + '...' : text;

      const result = await provider.execute({
        messages: [
          { role: 'system', content: EXTRACTION_PROMPT },
          {
            role: 'user',
            content: `Extract academic knowledge from the following ${sourceType}:\n\n${truncatedText}`,
          },
        ],
        temperature: 0.1,
        maxTokens: 4096,
      });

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
        emptyResult._diagnostic = `AI returned empty response (tokens=${tokensUsed}, finish=${finish}, hasReasoning=${hasReasoning}, inputLen=${truncatedText.length})`;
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
      emptyResult._diagnostic = `AI call failed: ${e instanceof Error ? e.message : String(e)}`;
      return emptyResult;
    }
  }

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
      for (let end = fullText.length; end > 0; end--) {
        if (fullText[end - 1] !== '}') continue;
        try {
          parsed = JSON.parse(fullText.slice(0, end));
          break;
        } catch { /* shorten and retry */ }
      }
      if (!parsed) return { concepts: [], relations: [] };

      // Read user-configured thresholds from preferences
      const minConfidence = (getPref('brain.confidenceThreshold') as number) || 0.5;
      const minAbstraction = (getPref('brain.abstractionLevel') as string) || 'L3';
      const levelOrder: Record<string, number> = { L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 };
      const minLevelNum = levelOrder[minAbstraction] ?? 3;

      // Validate and filter concepts
      const concepts: ExtractedConcept[] = (parsed.concepts || [])
        .filter((c: any) => {
          if (!c.concept || !c.description) return false;
          // Filter by user-configured minimum confidence threshold
          const conceptConf = Number(c.confidence);
          if (isNaN(conceptConf) || conceptConf < minConfidence) return false;
          // Filter by user-configured minimum abstraction level
          const conceptLevelNum = levelOrder[c.level] ?? 0;
          if (conceptLevelNum < minLevelNum) return false;
          // Validate level is a recognized BrainLevel
          if (!['L1', 'L2', 'L3', 'L4', 'L5'].includes(c.level)) return false;
          return true;
        })
        .map((c: any) => ({
          concept: String(c.concept).slice(0, 200),
          description: String(c.description).slice(0, 500),
          level: c.level as BrainLevel,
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
      return { concepts: [], relations: [] };
    }
  }
}

export default new ConceptExtractor();
