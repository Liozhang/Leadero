/**
 * IntentAnalyzer - Natural language command analysis
 *
 * Parses user natural language input to extract structured intent.
 * Uses generateObject for reliable structured output.
 *
 * @module core/command/IntentAnalyzer
 */

import { z } from 'zod';
import { log, logError } from '../../utils/logger';
import AIProviderRegistry from '../ai/AIProviderRegistryV2';
import { getPref } from '../../utils/prefs';

/**
 * Intent types supported by the command system
 */
export type IntentType =
  | 'search'           // Search for items
  | 'organize'         // Organize items (collections, tags)
  | 'export'           // Export items
  | 'analyze'          // Analyze items
  | 'create-note'      // Create a new note
  | 'update-item'      // Update item metadata
  | 'batch-tag'        // Batch add tags
  | 'summarize'        // Summarize items or notes
  | 'duplicate-check'  // Check for duplicates
  | 'cite'             // Generate citations
  | 'download'         // Download attachments
  | 'unknown';         // Unknown intent

/**
 * Intent analysis result
 */
export interface IntentAnalysis {
  intentType: IntentType;
  confidence: number;
  entities: IntentEntities;
  suggestedSkills: string[];
  reasoning: string;
  rawQuery: string;
}

/**
 * Extracted entities from user input
 */
export interface IntentEntities {
  targetItems?: number[];
  targetCollections?: number[];
  query?: string;
  noteContent?: string;
  tags?: string[];
  outputFormat?: string;
  dateRange?: {
    from?: string;
    to?: string;
  };
  itemCount?: number;
  priority?: 'high' | 'medium' | 'low';
}

/**
 * Zod schema for intent analysis
 */
const IntentAnalysisSchema = z.object({
  intentType: z.enum([
    'search',
    'organize',
    'export',
    'analyze',
    'create-note',
    'update-item',
    'batch-tag',
    'summarize',
    'duplicate-check',
    'cite',
    'download',
    'unknown',
  ]).describe("The user's primary intent type"),
  confidence: z.number().min(0).max(1).describe("Confidence score 0-1"),
  entities: z.object({
    targetItems: z.array(z.number()).optional().describe("Specific item IDs mentioned"),
    targetCollections: z.array(z.number()).optional().describe("Specific collection IDs mentioned"),
    query: z.string().optional().describe("Search query text"),
    noteContent: z.string().optional().describe("Note content to create"),
    tags: z.array(z.string()).optional().describe("Tags to apply"),
    outputFormat: z.string().optional().describe("Desired output format (bibliography, csv, etc.)"),
    dateRange: z.object({
      from: z.string().optional().describe("Start date (YYYY-MM-DD)"),
      to: z.string().optional().describe("End date (YYYY-MM-DD)"),
    }).optional().describe("Date range for filtering"),
    itemCount: z.number().optional().describe("Number of items to process"),
    priority: z.enum(['high', 'medium', 'low']).optional().describe("Task priority"),
  }).optional().describe("Extracted entities from the input"),
  suggestedSkills: z.array(z.string()).describe("Suggested skill names to use"),
  reasoning: z.string().describe("Brief explanation of the analysis"),
});

/**
 * Intent Analyzer
 * Analyzes natural language input to extract structured intent
 */
export class IntentAnalyzer {
  private provider: any = null;

  constructor() {
    this.initialize();
  }

  /**
   * Initialize the analyzer with AI provider
   */
  private initialize(): void {
    // Provider is obtained lazily in analyzeIntent() to avoid
    // accessing Zotero APIs at module load time
  }

  private ensureProvider(): boolean {
    if (!this.provider) {
      this.provider = AIProviderRegistry.getActive();
    }
    return !!this.provider;
  }

  /**
   * Analyze user input to extract intent
   *
   * @param userInput - User's natural language input
   * @param context - Optional context (current selection, active collection, etc.)
   * @returns Structured intent analysis
   */
  async analyzeIntent(
    userInput: string,
    context?: {
      selectedItems?: number[];
      activeCollection?: number;
      recentQueries?: string[];
    }
  ): Promise<IntentAnalysis> {
    if (!this.ensureProvider()) {
      // Fallback to simple keyword matching
      return this.fallbackAnalysis(userInput);
    }

    try {
      // Build context-aware prompt
      const contextPrompt = this.buildContextPrompt(context);

      const result = await this.provider.generateObject(
        {
          messages: [
            {
              role: 'system',
              content: this.getSystemPrompt(),
            },
            {
              role: 'user',
              content: `${contextPrompt}\n\nUser input: "${userInput}"`,
            },
          ],
        },
        IntentAnalysisSchema
      );

      return {
        ...result.object,
        rawQuery: userInput,
      };
    } catch (error: any) {
      logError('[IntentAnalyzer] Analysis failed:', error);
      // Fallback to simple analysis
      return this.fallbackAnalysis(userInput);
    }
  }

  /**
   * Batch analyze multiple inputs
   */
  async analyzeBatch(inputs: string[]): Promise<IntentAnalysis[]> {
    const results: IntentAnalysis[] = [];

    for (const input of inputs) {
      const analysis = await this.analyzeIntent(input);
      results.push(analysis);
    }

    return results;
  }

  /**
   * Get system prompt for intent analysis
   */
  private getSystemPrompt(): string {
    return `You are an intent analyzer for Zotero, a reference management tool. Your job is to understand user commands and extract structured information.

**Supported Intent Types:**
- search: Find items matching a query (e.g., "search for papers about machine learning", "find articles by Smith")
- organize: Organize items into collections or add tags (e.g., "add these to my AI collection", "tag as important")
- export: Export items in various formats (e.g., "export as bibliography", "save to CSV")
- analyze: Analyze or summarize items (e.g., "analyze these papers", "give me insights")
- create-note: Create a new note (e.g., "create a note about...")
- update-item: Update item metadata (e.g., "change the author to...", "fix the title")
- batch-tag: Add tags to multiple items (e.g., "tag all these as reviewed")
- summarize: Create summaries (e.g., "summarize these papers")
- duplicate-check: Check for duplicate items (e.g., "find duplicates", "check for overlap")
- cite: Generate citations (e.g., "cite this paper", "generate bibliography")
- download: Download attachments or full-text PDFs (e.g., "download PDFs for these")
- unknown: When the intent is unclear

**Entity Extraction:**
- Extract specific item IDs if mentioned (rare in natural language)
- Extract search queries and keywords
- Extract tag names to apply
- Extract collection names or IDs if mentioned
- Extract output format for exports (bibliography, bibtex, csv, etc.)
- Extract date ranges if specified

**Suggested Skills:**
Recommend relevant Zotero Claw skills such as:
- /search: For search intent
- /export: For export intent
- /organize: For organization tasks
- /duplicate: For duplicate checking
- /summarize: For summarization

Provide a clear reasoning for your analysis.`;
  }

  /**
   * Build context information for the prompt
   */
  private buildContextPrompt(context?: {
    selectedItems?: number[];
    activeCollection?: number;
    recentQueries?: string[];
  }): string {
    const parts: string[] = ['Current context:'];

    if (context?.selectedItems && context.selectedItems.length > 0) {
      parts.push(`- User has ${context.selectedItems.length} items selected`);
    }

    if (context?.activeCollection) {
      parts.push(`- Active collection ID: ${context.activeCollection}`);
    }

    if (context?.recentQueries && context.recentQueries.length > 0) {
      parts.push(`- Recent searches: ${context.recentQueries.join(', ')}`);
    }

    return parts.join('\n');
  }

  /**
   * Fallback analysis using simple keyword matching
   * Used when AI analysis fails or is unavailable
   */
  private fallbackAnalysis(userInput: string): Promise<IntentAnalysis> {
    const input = userInput.toLowerCase();
    let intentType: IntentType = 'unknown';
    const suggestedSkills: string[] = [];
    const entities: Partial<IntentEntities> = {};

    // Simple keyword matching
    if (input.includes('search') || input.includes('find') || input.includes('look for')) {
      intentType = 'search';
      suggestedSkills.push('/search');
      // Extract query after keywords
      const match = input.match(/(?:search|find|look for)\s+(.+)/);
      if (match) entities.query = match[1];
    } else if (input.includes('duplicate') || input.includes('same')) {
      intentType = 'duplicate-check';
      suggestedSkills.push('/duplicate');
    } else if (input.includes('export') || input.includes('save as')) {
      intentType = 'export';
      suggestedSkills.push('/export');
      if (input.includes('csv')) entities.outputFormat = 'csv';
      else if (input.includes('bib')) entities.outputFormat = 'bibliography';
    } else if (input.includes('tag') || input.includes('organize') || input.includes('collection')) {
      intentType = 'organize';
      suggestedSkills.push('/organize');
    } else if (input.includes('summarize') || input.includes('summary')) {
      intentType = 'summarize';
      suggestedSkills.push('/summarize');
    } else if (input.includes('cite') || input.includes('bibliography')) {
      intentType = 'cite';
      suggestedSkills.push('/cite');
    } else if (input.includes('download') || input.includes('pdf')) {
      intentType = 'download';
      suggestedSkills.push('/download');
    } else if (input.includes('note')) {
      intentType = 'create-note';
      suggestedSkills.push('/note');
    }

    return Promise.resolve({
      intentType,
      confidence: 0.6, // Lower confidence for keyword matching
      entities,
      suggestedSkills,
      reasoning: 'Analyzed using keyword matching (AI unavailable)',
      rawQuery: userInput,
    });
  }

  /**
   * Check if a retry is needed based on confidence
   */
  shouldRetry(analysis: IntentAnalysis): boolean {
    return analysis.confidence < 0.7 && analysis.intentType !== 'unknown';
  }

  /**
   * Format intent analysis as human-readable text
   */
  formatAnalysis(analysis: IntentAnalysis): string {
    const parts: string[] = [];

    parts.push(`**Intent:** ${analysis.intentType}`);
    parts.push(`**Confidence:** ${(analysis.confidence * 100).toFixed(0)}%`);

    if (analysis.entities.query) {
      parts.push(`**Query:** ${analysis.entities.query}`);
    }

    if (analysis.entities.tags && analysis.entities.tags.length > 0) {
      parts.push(`**Tags:** ${analysis.entities.tags.join(', ')}`);
    }

    if (analysis.suggestedSkills.length > 0) {
      parts.push(`**Suggested Skills:** ${analysis.suggestedSkills.join(', ')}`);
    }

    parts.push(`**Reasoning:** ${analysis.reasoning}`);

    return parts.join('\n');
  }
}

// Export singleton instance
export default new IntentAnalyzer();
