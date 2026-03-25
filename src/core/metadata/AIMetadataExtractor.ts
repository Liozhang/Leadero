/**
 * AIMetadataExtractor - AI-powered metadata extraction
 *
 * Uses Vercel AI SDK's generateObject for reliable structured metadata extraction.
 * Complements the Zotero Translate-based extractor for cases where AI can help.
 *
 * @module core/metadata/AIMetadataExtractor
 */

import AIProviderRegistryV2 from '../ai/AIProviderRegistryV2';
import { z } from 'zod';
import {
  ZoteroMetadataSchema,
  QuickMetadataSchema,
  ReferenceSchema,
  BatchReferencesSchema,
  type ZoteroMetadata,
  type QuickMetadata,
  type Reference,
  type BatchReferences,
} from './ZoteroMetadataSchema';
import { log, logError } from '../../utils/logger';
import { getPref } from '../../utils/prefs';

/**
 * AI metadata extraction result
 */
export interface AIMetadataExtractionResult {
  success: boolean;
  metadata?: Partial<ZoteroMetadata>;
  confidence?: number;
  error?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Reference extraction result
 */
export interface ReferenceExtractionResult {
  success: boolean;
  references?: Reference[];
  totalCount?: number;
  confidence?: number;
  error?: string;
}

/**
 * AI-powered Metadata Extractor
 * Extracts structured metadata from unstructured text using AI
 */
export class AIMetadataExtractor {
  private enabled = true;

  constructor() {
    this.checkAvailability();
  }

  /**
   * Check if AI is available
   */
  private checkAvailability(): void {
    const provider = AIProviderRegistryV2.getActive();
    if (!provider) {
      log('[AIMetadataExtractor] No active AI provider, AI extraction disabled');
      this.enabled = false;
    }
  }

  /**
   * Extract Zotero metadata from text input
   *
   * @param input - Text input (title, abstract, citation, etc.)
   * @param schema - Which schema to use (full or quick)
   * @returns Extracted metadata
   */
  async extractFromText(
    input: string,
    schema: 'full' | 'quick' = 'quick'
  ): Promise<AIMetadataExtractionResult> {
    if (!this.enabled) {
      return {
        success: false,
        error: 'AI provider not configured',
      };
    }

    if (!input || input.trim().length < 10) {
      return {
        success: false,
        error: 'Input text too short for extraction',
      };
    }

    const provider = AIProviderRegistryV2.getActive();
    if (!provider) {
      return {
        success: false,
        error: 'No active AI provider',
      };
    }

    try {
      const selectedSchema = schema === 'full' ? ZoteroMetadataSchema : QuickMetadataSchema;

      const result = await provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: this.getSystemPrompt(),
            },
            {
              role: 'user',
              content: `Extract Zotero metadata from the following text:\n\n${input}`,
            },
          ],
          temperature: 0.1, // Low temperature for consistent extraction
          maxTokens: 2000,
        },
        selectedSchema
      );

      return {
        success: true,
        metadata: result.object,
        confidence: 0.9, // AI extraction typically has high confidence
        usage: result.usage,
      };
    } catch (error: any) {
      logError('[AIMetadataExtractor] Extraction failed:', error);
      return {
        success: false,
        error: error.message || 'Unknown error',
      };
    }
  }

  /**
   * Extract references from bibliography text
   *
   * @param text - Bibliography text containing multiple references
   * @returns Extracted references
   */
  async extractReferences(text: string): Promise<ReferenceExtractionResult> {
    if (!this.enabled) {
      return {
        success: false,
        error: 'AI provider not configured',
      };
    }

    const provider = AIProviderRegistryV2.getActive();
    if (!provider) {
      return {
        success: false,
        error: 'No active AI provider',
      };
    }

    try {
      const result = await provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: this.getReferenceExtractionPrompt(),
            },
            {
              role: 'user',
              content: `Extract references from the following bibliography:\n\n${text}`,
            },
          ],
          temperature: 0.1,
          maxTokens: 4000,
        },
        BatchReferencesSchema
      );

      return {
        success: true,
        references: result.object.references,
        totalCount: result.object.totalCount,
        confidence: result.object.confidence,
      };
    } catch (error: any) {
      logError('[AIMetadataExtractor] Reference extraction failed:', error);
      return {
        success: false,
        error: error.message || 'Unknown error',
      };
    }
  }

  /**
   * Extract metadata from a PDF attachment
   *
   * @param itemID - Zotero item ID
   * @returns Extracted metadata
   */
  async extractFromPDF(itemID: number): Promise<AIMetadataExtractionResult> {
    const item = Zotero.Items.get(itemID);
    if (!item) {
      return {
        success: false,
        error: 'Item not found',
      };
    }

    // Get PDF attachment
    const attachments = item.getAttachments();
    const pdfAttachment = attachments.find((attID: number) => {
      const att = Zotero.Items.get(attID);
      return att && att.isAttachment() && att.attachmentContentType === 'application/pdf';
    });

    if (!pdfAttachment) {
      return {
        success: false,
        error: 'No PDF attachment found',
      };
    }

    // Get full-text content if available
    const fullText = await Zotero.Fulltext.getItemText(pdfAttachment);
    if (!fullText || fullText.length < 100) {
      return {
        success: false,
        error: 'Could not extract text from PDF',
      };
    }

    // Extract from the first 2000 characters (usually contains title and abstract)
    const preview = fullText.substring(0, 2000);
    return this.extractFromText(preview, 'full');
  }

  /**
   * Suggest tags for an item
   *
   * @param itemID - Zotero item ID
   * @param count - Number of tags to suggest
   * @returns Suggested tags
   */
  async suggestTags(itemID: number, count = 5): Promise<string[]> {
    const item = Zotero.Items.get(itemID);
    if (!item) {
      return [];
    }

    const provider = AIProviderRegistryV2.getActive();
    if (!provider) {
      return [];
    }

    try {
      // Build item context
      const title = item.getDisplayName();
      const abstract = item.getField('abstractNote') || '';
      const publicationTitle = item.getField('publicationTitle') || '';

      const text = `Title: ${title}\nPublication: ${publicationTitle}\nAbstract: ${abstract}`;

      // Use TagSuggestionSchema (would need to be defined in ZoteroMetadataSchema)
      // For now, use simple text extraction
      const result = await provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: 'You are a metadata specialist. Suggest relevant tags for academic items.',
            },
            {
              role: 'user',
              content: `Suggest ${count} relevant tags for the following item:\n\n${text}`,
            },
          ],
          temperature: 0.3,
          maxTokens: 500,
        },
        // Using inline schema for simplicity
        {
          suggestedTags: z.array(z.string()).describe('Suggested tags'),
        } as any
      );

      return (result.object as any).suggestedTags || [];
    } catch (error: any) {
      logError('[AIMetadataExtractor] Tag suggestion failed:', error);
      return [];
    }
  }

  /**
   * Detect potential duplicates
   *
   * @param itemID - Item to check
   * @param candidateIDs - Candidate item IDs to compare against
   * @returns Duplicate detection results
   */
  async detectDuplicates(
    itemID: number,
    candidateIDs: number[]
  ): Promise<Array<{ candidateID: number; similarity: number; reason: string }>> {
    const item = Zotero.Items.get(itemID);
    if (!item) {
      return [];
    }

    const provider = AIProviderRegistryV2.getActive();
    if (!provider) {
      return [];
    }

    const title = item.getDisplayName();
    const results: Array<{ candidateID: number; similarity: number; reason: string }> = [];

    for (const candidateID of candidateIDs) {
      const candidate = Zotero.Items.get(candidateID);
      if (!candidate) continue;

      const candidateTitle = candidate.getDisplayName();

      try {
        const result = await provider.generateObject(
          {
            messages: [
              {
                role: 'system',
                content: 'Compare two academic items and determine if they are duplicates.',
              },
              {
                role: 'user',
                content: `Are these the same item?\n\nItem 1: ${title}\nItem 2: ${candidateTitle}`,
              },
            ],
            temperature: 0.1,
            maxTokens: 500,
          },
          {
            isDuplicate: z.boolean().describe('Whether the items are duplicates'),
            similarity: z.number().describe('Similarity score 0-1'),
            reason: z.string().describe('Explanation'),
          } as any
        );

        const comparison = result.object as any;
        if (comparison.isDuplicate || comparison.similarity > 0.85) {
          results.push({
            candidateID,
            similarity: comparison.similarity,
            reason: comparison.reason,
          });
        }
      } catch (error) {
        // Skip this candidate on error
        continue;
      }
    }

    return results.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Batch extract metadata from multiple inputs
   *
   * @param inputs - Array of text inputs
   * @returns Array of extraction results
   */
  async batchExtract(inputs: string[]): Promise<AIMetadataExtractionResult[]> {
    const results: AIMetadataExtractionResult[] = [];

    for (const input of inputs) {
      const result = await this.extractFromText(input);
      results.push(result);

      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return results;
  }

  /**
   * Get system prompt for metadata extraction
   */
  private getSystemPrompt(): string {
    return `You are an expert academic librarian specializing in metadata extraction.
Your task is to extract structured Zotero metadata from unstructured text.

**Important Guidelines:**
- Extract as much information as possible from the input
- Use standardized item types (journalArticle, book, bookSection, conferencePaper, etc.)
- Format author names as firstName/lastName
- Extract DOIs, ISBNs, and other identifiers when present
- If a field is not mentioned in the text, leave it empty (do not make up values)
- For years, extract just the 4-digit number
- Tags should be descriptive keywords or subject areas

**Common Item Types:**
- journalArticle: Articles in journals, magazines, newspapers
- book: Whole books, monographs
- bookSection: Chapters in edited volumes
- conferencePaper: Papers in conference proceedings
- thesis: PhD or Master's theses
- report: Technical or research reports
- webPage: Online resources`;
  }

  /**
   * Get prompt for reference extraction
   */
  private getReferenceExtractionPrompt(): string {
    return `You are an expert academic bibliographer.
Your task is to extract individual references from bibliography text.

**Guidelines:**
- Extract each reference as a separate item
- Include: title, authors, year, source (journal/book), volume, issue, pages, DOI
- Handle various citation formats (APA, MLA, Chicago, IEEE, etc.)
- If a field is not available, leave it empty
- Provide a confidence score for the overall extraction (0-1)`;
  }

  /**
   * Check if AI extraction is enabled
   */
  isEnabled(): boolean {
    return this.enabled && AIProviderRegistryV2.getActive() !== undefined;
  }

  /**
   * Enable or disable AI extraction
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }
}

// Export singleton instance
export default new AIMetadataExtractor();
