/**
 * LensExternalSourceAdapter - ingest external text into the Lens knowledge base.
 *
 * Bridges user-provided text (pasted_text / imported_file) and the existing
 * ConceptExtractor pipeline. ConceptExtractor itself only parses AI output
 * into structured concepts; persistence into leadero_academic_knowledge is
 * performed by AcademicBrainStore.storeKnowledge (mirrors BrainTriggers.ts).
 *
 * Tagging: each stored knowledge row carries
 *   metadata.lensExternalSourceId = <externalSourceId>
 * so downstream queries can trace concepts back to their external source.
 *
 * Failure modes have visible feedback (returned in IngestResult.reason);
 * empty / missing sources are not silently skipped.
 *
 * @module core/brain/domainLens/LensExternalSourceAdapter
 */

import lensStore from './DomainLensStore';

export interface IngestResult {
  processed: boolean;
  reason?: string;
  conceptsExtracted: number;
  tokensUsed: number;
}

class LensExternalSourceAdapter {
  /**
   * Ingest an external source: fetch text, run ConceptExtractor,
   * persist each concept tagged with metadata.lensExternalSourceId.
   */
  async ingest(externalSourceId: number): Promise<IngestResult> {
    const source = await lensStore.getExternalSource(externalSourceId);
    Zotero.debug(`[Leadero] LensExternalSourceAdapter.ingest id=${externalSourceId} source=${source ? 'found' : 'null'}`);
    if (!source) {
      return {
        processed: false,
        reason: 'not_found',
        conceptsExtracted: 0,
        tokensUsed: 0,
      };
    }
    if (!source.rawText || source.rawText.trim().length === 0) {
      return {
        processed: false,
        reason: 'empty_text',
        conceptsExtracted: 0,
        tokensUsed: 0,
      };
    }

    try {
      // Dynamic imports to avoid loading extractor/store at module init.
      // extractFromConversation is the existing public entry point that
      // accepts arbitrary text (used by the chat handler).
      const { default: conceptExtractor } = await import(
        '../ConceptExtractor'
      );
      const { default: brainStore } = await import('../AcademicBrainStore');

      const focus = source.title ?? undefined;
      const result = await conceptExtractor.extractFromConversation(
        source.rawText,
        focus,
      );

      // Persist each concept, tagged with lensExternalSourceId metadata.
      // storeKnowledge accepts metadata directly, so no separate UPDATE pass.
      let stored = 0;
      for (const concept of result.concepts) {
        const id = await brainStore.storeKnowledge({
          concept: concept.concept,
          description: concept.description,
          level: concept.level,
          knowledgeType: concept.type,
          domain: concept.domain || null,
          confidence: concept.confidence,
          keywords: concept.keywords,
          metadata: { lensExternalSourceId: externalSourceId },
        });
        if (id > 0) stored++;
      }

      return {
        processed: true,
        conceptsExtracted: stored,
        tokensUsed: result.tokensUsed ?? 0,
      };
    } catch (e) {
      Zotero.debug(
        `[Leadero] LensExternalSourceAdapter.ingest failed: ${e}`,
      );
      return {
        processed: false,
        reason: 'extractor_error',
        conceptsExtracted: 0,
        tokensUsed: 0,
      };
    }
  }
}

export default new LensExternalSourceAdapter();
